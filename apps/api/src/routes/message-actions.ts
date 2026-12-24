import { Router, type NextFunction, type Request, type Response } from 'express';
import { execWacli, postSendWaitArgs } from '../wacli/commands.js';
import { modeManager } from '../wacli/mode.js';
import { activityStore } from '../wacli/activity.js';
import { sentMessageIdFrom } from '../wacli/normalize.js';
import { wacliSupports } from '../wacli/capabilities.js';
import type { WacliProcessManager } from '../wacli/process-manager.js';
import { logger } from '../logger.js';

/**
 * Editing, unsending, forwarding and pinning: things done to a message that
 * already exists. Each one reaches other people's phones (or, for delete-for-me, every
 * device on this account), so each is refused in safe mode and needs the same
 * explicit `confirm: true` a send does.
 *
 * wacli hands an edit, a pin (0.29+), a revoke (0.30+) and a delete-for-me
 * (0.31+) to the running daemon. Forward it does not (as of 0.31.0), so that
 * takes the daemon down for the length of the command: `runDelegated` tries the hand-off once,
 * and wacli's lock refusal is what sends it the exclusive way.
 */

/**
 * wacli's own refusals: the message is the wrong kind, or out of time. These
 * are the operator's request meeting WhatsApp's rules, not a server fault, so
 * they come back as 409 with wacli's own words, which already say why.
 */
const REFUSALS = [
  'edit window',
  'was not sent by me',
  'is already deleted',
  'was deleted for me',
  'is deleted',
  'cannot be forwarded',
  'only text messages can be',
  'message not found',
  'requires a direct or group chat',
  'requires an image, video, GIF or document',
];

function refusalFrom(err: unknown): string | null {
  const message = err instanceof Error ? err.message : String(err);
  return REFUSALS.some((pattern) => message.includes(pattern)) ? message : null;
}

function requireMutationPermission(req: Request, res: Response, next: NextFunction): void {
  if (modeManager.isReadOnly()) {
    logger.warn('send', 'Blocked message change; read-only safe mode is active', { route: req.path });
    res.status(403).json({
      success: false,
      data: null,
      error: 'Safe read-only mode is active. Editing, deleting, forwarding and pinning are disabled.',
    });
    return;
  }
  next();
}

/** A field that must be a nonempty string with no surrounding space. */
function exact(value: unknown): value is string {
  return typeof value === 'string' && value !== '' && value === value.trim();
}

/** A user JID `messages edit --mention` takes: a LID or a phone JID, nothing that reads as a flag. */
const MENTION_JID = /^\d{5,20}@(?:lid|s\.whatsapp\.net)$/;
/** More than any real message carries; past it the request is not one. */
const MAX_MENTIONS = 50;

/** A label the console sends for the activity log only; wacli never sees it. */
function label(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 500) : undefined;
}

function badRequest(res: Response, error: string): void {
  res.status(400).json({ success: false, data: null, error });
}

function notSupported(res: Response, error: string): void {
  res.status(501).json({ success: false, data: null, error });
}

/** The pin lifetimes WhatsApp offers; wacli refuses any other. */
const PIN_DURATIONS = new Set(['24h', '7d', '30d']);
/** WhatsApp's own caption limit is far below this; past it the request is not one. */
const MAX_CAPTION = 4096;

export function createMessageActionsRouter(processManager: WacliProcessManager): Router {
  const router = Router();

  /**
   * Runs one command against a message, keeping the activity row honest: it
   * is written before the command and settled after, so a command that never
   * returns still leaves a trace that it was attempted.
   *
   * Null means wacli refused and the 409 has already been sent; a result,
   * even an empty one, means the caller still owes the response.
   */
  async function run(
    res: Response,
    args: string[],
    timeoutMs: number,
    activity: { to: string; chatName?: string; message: string; messageId?: string } | null,
    /** False for a change no other phone hears of, so none can ask for it again. */
    reachesOthers = true
  ): Promise<{ result: Record<string, unknown> | null } | null> {
    const logId = activity ? activityStore.record({ ...activity, status: 'pending' }) : null;
    try {
      const result = await processManager.runDelegated((lock, handedOver) =>
        execWacli<Record<string, unknown>>([...args, ...postSendWaitArgs(handedOver || !reachesOthers)], {
          allowMutation: true,
          timeoutMs,
          ...lock,
        })
      );
      if (logId) {
        activityStore.settle(logId, {
          status: 'success',
          messageId: activity?.messageId ?? sentMessageIdFrom(result) ?? undefined,
        });
      }
      return { result };
    } catch (err) {
      if (logId) {
        activityStore.settle(logId, {
          status: 'error',
          error: err instanceof Error ? err.message : String(err),
        });
      }
      const refusal = refusalFrom(err);
      if (refusal) {
        logger.warn('send', 'wacli refused a message change', { cmd: args.slice(0, 2).join(' '), refusal });
        res.status(409).json({ success: false, data: null, error: refusal });
        return null;
      }
      throw err;
    }
  }

  // POST /api/messages/edit — one of your own recent texts, within WhatsApp's
  // edit window (wacli enforces it, and says so when it has passed).
  router.post('/messages/edit', requireMutationPermission, async (req, res, next) => {
    try {
      const { chat, id, message, mentions, confirm } = req.body as Record<string, unknown>;
      if (confirm !== true) return badRequest(res, 'Explicit "confirm: true" parameter required in request body.');
      if (!exact(chat) || !exact(id)) return badRequest(res, 'Fields "chat" (JID) and "id" are required.');
      if (typeof message !== 'string' || !message.trim()) {
        return badRequest(res, 'Field "message" (the new text) is required.');
      }
      // The people the new text still @mentions. wacli drops a message's
      // earlier mentions on edit unless they are named again (0.28+).
      if (
        mentions !== undefined &&
        (!Array.isArray(mentions) ||
          mentions.length > MAX_MENTIONS ||
          !mentions.every((jid) => typeof jid === 'string' && MENTION_JID.test(jid)))
      ) {
        return badRequest(res, 'Field "mentions" must be a list of user JIDs.');
      }
      const mentionArgs =
        Array.isArray(mentions) && mentions.length > 0 && (await wacliSupports('editMentions'))
          ? (mentions as string[]).flatMap((jid) => ['--mention', jid])
          : [];

      logger.info('send', 'Editing message', { chat, id, mentions: mentionArgs.length / 2 || undefined });
      const args = ['messages', 'edit', '--chat', chat, '--id', id, '--message', message, ...mentionArgs];
      const outcome = await run(res, args, 30_000, {
        to: chat,
        chatName: label(req.body?.chatName),
        message: `Edited: ${message}`,
        messageId: id,
      });
      if (outcome) res.json({ success: true, data: { edited: true, chat, id }, error: null });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/messages/delete — for everyone (your own message, a revoke) or
  // for you (any message, on every device of this account). `asAdmin` revokes
  // another member's group message (wacli 0.30+): wacli takes the sender from
  // the stored message, and WhatsApp refuses it unless the account is an admin.
  router.post('/messages/delete', requireMutationPermission, async (req, res, next) => {
    try {
      const { chat, id, forEveryone, asAdmin, confirm } = req.body as Record<string, unknown>;
      if (confirm !== true) return badRequest(res, 'Explicit "confirm: true" parameter required in request body.');
      if (!exact(chat) || !exact(id)) return badRequest(res, 'Fields "chat" (JID) and "id" are required.');
      if (typeof forEveryone !== 'boolean') {
        return badRequest(res, 'Field "forEveryone" must be true (unsend) or false (delete for me).');
      }
      if (asAdmin !== undefined && typeof asAdmin !== 'boolean') {
        return badRequest(res, 'Field "asAdmin" must be a boolean.');
      }
      if (asAdmin === true) {
        if (!forEveryone || !chat.endsWith('@g.us')) {
          return badRequest(res, 'An admin delete is for everyone, in a group.');
        }
        // An older wacli sends the revoke as if the message were yours, which
        // WhatsApp ignores while wacli reports success.
        if (!(await wacliSupports('adminDelete'))) {
          return notSupported(res, "Deleting another member's message needs wacli 0.30 or later.");
        }
      }

      logger.info('send', forEveryone ? 'Deleting message for everyone' : 'Deleting message for me', {
        chat,
        id,
        asAdmin: asAdmin === true || undefined,
      });
      const args = forEveryone
        ? ['messages', 'revoke', '--chat', chat, '--id', id]
        : ['messages', 'delete', '--chat', chat, '--id', id, '--for-me'];
      // Only an unsend reaches anyone else, so only it joins the send log.
      const activity = forEveryone
        ? {
            to: chat,
            chatName: label(req.body?.chatName),
            message: `Deleted for everyone${asAdmin === true ? ' (as admin)' : ''}: ${label(req.body?.preview) ?? '(message)'}`,
            messageId: id,
          }
        : null;
      const outcome = await run(res, args, 30_000, activity, forEveryone);
      if (outcome) {
        // WhatsApp took the delete, but wacli could not mark it in the store, so
        // the message stays in the thread. Not a failure: it must not be retried.
        const warning = outcome.result?.store_warning;
        const localUpdateFailed = typeof warning === 'string' && warning !== '';
        if (localUpdateFailed) logger.warn('send', 'Deleted on WhatsApp but not in the local store', { chat, id, warning });
        res.json({
          success: true,
          data: { deleted: true, forEveryone, chat, id, ...(localUpdateFailed && { localUpdateFailed }) },
          error: null,
        });
      }
    } catch (err) {
      next(err);
    }
  });

  // POST /api/messages/forward — a stored message, text or media, to another chat.
  router.post('/messages/forward', requireMutationPermission, async (req, res, next) => {
    try {
      const { chat, id, to, caption, confirm } = req.body as Record<string, unknown>;
      if (confirm !== true) return badRequest(res, 'Explicit "confirm: true" parameter required in request body.');
      if (!exact(chat) || !exact(id) || !exact(to)) {
        return badRequest(res, 'Fields "chat" (JID), "id" and "to" (JID) are required.');
      }
      // A new caption for forwarded media; '' removes it (wacli 0.29+). Absent
      // keeps the original, so an older wacli forwards exactly as before.
      if (caption !== undefined && (typeof caption !== 'string' || caption.length > MAX_CAPTION)) {
        return badRequest(res, `Field "caption" must be text of at most ${MAX_CAPTION} characters.`);
      }
      if (caption !== undefined && !(await wacliSupports('forwardCaption'))) {
        return notSupported(res, 'Changing the caption of a forward needs wacli 0.29 or later.');
      }
      const captionArgs = typeof caption === 'string' ? ['--caption', caption.trim() ? caption : ''] : [];

      logger.info('send', 'Forwarding message', { chat, id, to, newCaption: captionArgs.length > 0 || undefined });
      const args = ['messages', 'forward', '--chat', chat, '--id', id, '--to', to, ...captionArgs];
      const outcome = await run(res, args, 60_000, {
        to,
        chatName: label(req.body?.toName),
        message: `Forwarded: ${label(req.body?.preview) ?? '(message)'}`,
      });
      if (outcome) {
        res.json({
          success: true,
          data: { forwarded: true, to, messageId: sentMessageIdFrom(outcome.result) },
          error: null,
        });
      }
    } catch (err) {
      next(err);
    }
  });

  // POST /api/messages/pin — pin or unpin a message in a chat for everyone in
  // it (wacli 0.29+). In a group where only admins may edit group info, only an
  // admin can; WhatsApp's refusal comes back as wacli reports it.
  router.post('/messages/pin', requireMutationPermission, async (req, res, next) => {
    try {
      const { chat, id, unpin, duration, confirm } = req.body as Record<string, unknown>;
      if (confirm !== true) return badRequest(res, 'Explicit "confirm: true" parameter required in request body.');
      if (!exact(chat) || !exact(id)) return badRequest(res, 'Fields "chat" (JID) and "id" are required.');
      if (unpin !== undefined && typeof unpin !== 'boolean') return badRequest(res, 'Field "unpin" must be a boolean.');
      if (duration !== undefined && (typeof duration !== 'string' || !PIN_DURATIONS.has(duration))) {
        return badRequest(res, 'Field "duration" must be 24h, 7d or 30d.');
      }
      if (unpin === true && duration !== undefined) {
        return badRequest(res, 'An unpin takes no "duration".');
      }
      if (!(await wacliSupports('pinMessage'))) {
        return notSupported(res, 'Pinning a message needs wacli 0.29 or later.');
      }

      const lasts = (duration as string | undefined) ?? '7d';
      logger.info('send', unpin ? 'Unpinning message' : 'Pinning message', { chat, id, duration: unpin ? undefined : lasts });
      const args = unpin
        ? ['messages', 'pin', '--chat', chat, '--id', id, '--unpin']
        : ['messages', 'pin', '--chat', chat, '--id', id, '--for', lasts];
      const outcome = await run(res, args, 30_000, {
        to: chat,
        chatName: label(req.body?.chatName),
        message: `${unpin ? 'Unpinned' : `Pinned for ${lasts}`}: ${label(req.body?.preview) ?? '(message)'}`,
        messageId: id,
      });
      if (outcome) {
        res.json({ success: true, data: { pinned: !unpin, chat, id, duration: unpin ? null : lasts }, error: null });
      }
    } catch (err) {
      next(err);
    }
  });

  return router;
}
