import { Router, type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import os from 'node:os';
import fs from 'node:fs';
import { execWacli, postSendWaitArgs } from '../wacli/commands.js';
import { modeManager } from '../wacli/mode.js';
import { keepScheduledAttachment, scheduler } from '../wacli/scheduler.js';
import { activityStore } from '../wacli/activity.js';
import type { WacliProcessManager } from '../wacli/process-manager.js';
import { sentMessageIdFrom } from '../wacli/normalize.js';
import { wacliSupports } from '../wacli/capabilities.js';
import { isRetryableUploadStatus, mediaUploadStatus } from '../wacli/failures.js';
import { logger } from '../logger.js';
import { queryString } from './query.js';

/**
 * A query-string page size, or undefined to let the store pick its default.
 * Anything that is not a positive integer is treated as absent rather than
 * coerced, so `?limit=abc` does not silently become a page of NaN.
 */
function parsePositiveInt(raw: unknown): number | undefined {
  if (typeof raw !== 'string') return undefined;
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : undefined;
}

const upload = multer({
  dest: os.tmpdir(),
  limits: {
    fileSize: 100 * 1024 * 1024, // 100 MiB cap per wacli spec
  },
});

/**
 * How long a file send waits before its one retry of a refused upload. An
 * object so tests can shorten it; a live refusal cleared after about a minute,
 * and a retry inside a few seconds only has to beat the brief ones.
 */
export const sendFileTiming = { uploadRetryDelayMs: 4000 };

/** What the console shows when WhatsApp's media server would not take a file. */
function uploadRefusalMessage(status: number): string {
  if (status === 429) {
    return 'WhatsApp is rate-limiting media uploads (HTTP 429). Nothing was sent; wait a few minutes before trying again.';
  }
  const tried = isRetryableUploadStatus(status) ? ', even after a retry' : '';
  return `WhatsApp's media server refused the upload (HTTP ${status})${tried}. Nothing was sent; wait a minute and try again.`;
}

/** What `wacli send status --background-color` takes. */
const STATUS_BACKGROUND = /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

/**
 * The text-status fonts WhatsApp defines (whatsmeow's
 * ExtendedTextMessage_FontType). wacli passes `--font` straight into that enum
 * without checking it, so anything else would post a status no phone can draw.
 */
const STATUS_FONTS = new Set([0, 1, 2, 6, 7, 8, 9, 10]);

/**
 * A phone number for a contact card: international, with the separators people
 * write, and 7–15 digits (E.164). wacli validates it too; this keeps anything
 * that is not a number off its command line.
 */
const CARD_PHONE = /^\+?[\d\s().-]{7,25}$/;
const CARD_MAX_PHONES = 5;
const CARD_MAX_TEXT = 200;

function cardPhoneOk(value: unknown): value is string {
  if (typeof value !== 'string' || !CARD_PHONE.test(value.trim())) return false;
  const digits = value.replace(/\D/g, '').length;
  return digits >= 7 && digits <= 15;
}

/** A name or organisation: one line, not empty, not a flag. */
function cardText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > CARD_MAX_TEXT || /[\r\n]/.test(trimmed) || trimmed.startsWith('-')) return null;
  return trimmed;
}

/** Who a private reply can go to, and where the message it quotes can be. */
const USER_JID = /^\d{5,20}@(?:lid|s\.whatsapp\.net)$/;
const GROUP_JID = /^[\d-]{5,40}@g\.us$/;

/**
 * Why wacli would not quote a group message privately, or null for any other
 * failure. wacli checks the author before it sends, so each of these means
 * nothing went out.
 */
function privateReplyRefusal(err: unknown): string | null {
  const message = err instanceof Error ? err.message : String(err);
  if (message.includes('cannot verify the original author')) {
    return "wacli did not save this author's WhatsApp ID, so it can't quote the message privately. That is so for messages received before wacli 0.31, and in groups that still use phone numbers. Nothing was sent; you can still write to them directly.";
  }
  const refused = ['did not write quoted message', 'not found in local store for group', 'cannot quote message', 'of quoted message'];
  return refused.some((pattern) => message.includes(pattern)) ? message : null;
}

/** Statuses are photos and videos; documents and audio go to chats. */
const STATUS_MEDIA_MIME = /^(?:image|video)\/[\w.+-]+$/;

function requireMutationPermission(req: Request, res: Response, next: NextFunction): void {
  // Read-only global mode check
  if (modeManager.isReadOnly()) {
    logger.warn('send', 'Blocked send attempt; read-only safe mode is active', { route: req.path });
    res.status(403).json({
      success: false,
      data: null,
      error: 'Safe read-only mode is active. Outgoing sends, reactions, and scheduled jobs are disabled.',
    });
    return;
  }

  next();
}

/**
 * Every outgoing command here runs through `runDelegated`.
 *
 * The sync daemon holds the store lock for as long as it is up, and it does not
 * let go between polls — so a send run as a second wacli loses that race every
 * time, and `execWacli`'s own three retries are three more losses, not a
 * recovery. That is what put `503 store is locked (another wacli is running?)`
 * on a plain text send. wacli's answer is to hand the send to the daemon over a
 * socket in the store, and `runDelegated` lets it: the daemon stays connected,
 * and nothing that arrives during the send waits for a respawn.
 *
 * When the daemon cannot take it (not connected yet, or a wacli from before
 * delegation) the send runs the old way: the daemon paused for the duration,
 * queued behind the other exclusive commands. Then the timeouts below are
 * downtime budgets as much as patience settings.
 */
export function createSendRouter(processManager: WacliProcessManager): Router {
  const router = Router();

  // POST /api/send/text
  router.post('/send/text', requireMutationPermission, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { to, message, replyTo, replyToChat, confirm } = req.body as {
        to?: string;
        message?: string;
        replyTo?: string;
        replyToChat?: unknown;
        confirm?: boolean;
      };

      if (confirm !== true) {
        res.status(400).json({
          success: false,
          data: null,
          error: 'Explicit "confirm: true" parameter required in request body.',
        });
        return;
      }

      if (!to || typeof to !== 'string' || typeof message !== 'string' || !message.trim()) {
        res.status(400).json({
          success: false,
          data: null,
          error: 'Both "to" (JID or phone) and "message" are required.',
        });
        return;
      }

      // A private reply: `replyTo` names a message in this group, and `to` is
      // the person who wrote it (wacli 0.31+).
      if (replyToChat !== undefined) {
        const valid =
          typeof replyToChat === 'string' &&
          GROUP_JID.test(replyToChat) &&
          USER_JID.test(to) &&
          typeof replyTo === 'string' &&
          replyTo.trim() !== '';
        if (!valid) {
          res.status(400).json({
            success: false,
            data: null,
            error: 'A private reply needs "replyToChat" (a group JID), "replyTo" (a message in it) and "to" (its author\'s JID).',
          });
          return;
        }
        // An older wacli would refuse the flag with its usage text.
        if (!(await wacliSupports('privateReply'))) {
          res.status(501).json({
            success: false,
            data: null,
            error: 'Replying privately to a group message needs wacli 0.31 or later.',
          });
          return;
        }
      }

      const args = ['send', 'text', '--to', to, '--message', message];
      if (replyTo) {
        args.push('--reply-to', replyTo);
      }
      if (typeof replyToChat === 'string') {
        args.push('--reply-to-chat', replyToChat);
      }

      logger.info('send', 'Dispatching text', { to, replyTo: replyTo || undefined, replyToChat });

      // Recorded before the send, settled after, so a send that never returns
      // leaves a row saying it was attempted rather than no row at all.
      const logId = activityStore.record({
        to,
        chatName: typeof req.body?.chatName === 'string' ? req.body.chatName : undefined,
        message,
        status: 'pending',
      });

      try {
        const result = await processManager.runDelegated((lock, handedOver) =>
          execWacli<Record<string, unknown>>([...args, ...postSendWaitArgs(handedOver)], {
            allowMutation: true,
            timeoutMs: 60000,
            ...lock,
          })
        );

        const messageId = sentMessageIdFrom(result);
        activityStore.settle(logId, { status: 'success', messageId: messageId ?? undefined });

        res.json({
          success: true,
          data: {
            sent: true,
            // Hoisted out of the raw result so the console can jump to what it
            // just sent. Buried inside `details` it was never read, and the send
            // log had no id to point the thread at.
            messageId,
            details: result,
          },
          error: null,
        });
      } catch (err) {
        activityStore.settle(logId, {
          status: 'error',
          error: err instanceof Error ? err.message : String(err),
        });
        const refusal = replyToChat === undefined ? null : privateReplyRefusal(err);
        if (refusal) {
          res.status(409).json({ success: false, data: null, error: refusal });
          return;
        }
        throw err;
      }
    } catch (err) {
      next(err);
    }
  });

  // POST /api/send/file
  // The permission gate runs before multer so a blocked request never writes a
  // temp file that nothing would clean up.
  router.post(
    '/send/file',
    requireMutationPermission,
    upload.single('file'),
    async (req: Request, res: Response, next: NextFunction) => {
      const file = req.file;
      const { to, caption, replyTo, confirm } = req.body as {
        to?: string;
        caption?: string;
        replyTo?: string;
        confirm?: string | boolean;
      };

      if (!file) {
        res.status(400).json({
          success: false,
          data: null,
          error: 'No file attachment provided in "file" field.',
        });
        return;
      }

      if (confirm !== true && confirm !== 'true') {
        // Clean up temp file immediately
        if (file.path && fs.existsSync(file.path)) {
          fs.unlinkSync(file.path);
        }
        res.status(400).json({
          success: false,
          data: null,
          error: 'Explicit "confirm: true" parameter required in request body.',
        });
        return;
      }

      if (!to) {
        if (file.path && fs.existsSync(file.path)) {
          fs.unlinkSync(file.path);
        }
        res.status(400).json({
          success: false,
          data: null,
          error: 'Recipient "to" is required.',
        });
        return;
      }

      // Declared out here so the catch can settle a row the try may not have
      // reached yet — an argument-building throw must not settle nothing.
      let logId: string | undefined;

      try {
        const args = ['send', 'file', '--to', to, '--file', file.path, '--filename', file.originalname];
        if (caption?.trim()) {
          args.push('--caption', caption);
        }
        if (replyTo) {
          args.push('--reply-to', replyTo);
        }

        logger.info('send', 'Dispatching file', { to, file: file.originalname, bytes: file.size });

        // The caption alone would leave an attachment-only send as a blank row,
        // so the filename stands in for what was actually sent.
        logId = activityStore.record({
          to,
          chatName: typeof req.body?.chatName === 'string' ? req.body.chatName : undefined,
          message: caption || file.originalname,
          status: 'pending',
        });

        const sendOnce = () =>
          processManager.runDelegated((lock, handedOver) =>
            execWacli<Record<string, unknown>>([...args, ...postSendWaitArgs(handedOver)], {
              allowMutation: true,
              timeoutMs: 120000,
              ...lock,
            })
          );

        let result: Record<string, unknown>;
        try {
          result = await sendOnce();
        } catch (err) {
          // The upload fails before wacli builds a message, so trying again
          // cannot send the file twice.
          const status = mediaUploadStatus(err instanceof Error ? err.message : String(err));
          if (status === null || !isRetryableUploadStatus(status)) throw err;
          logger.warn('send', 'Media upload refused; retrying once', {
            status,
            delayMs: sendFileTiming.uploadRetryDelayMs,
          });
          await new Promise((resolve) => setTimeout(resolve, sendFileTiming.uploadRetryDelayMs));
          result = await sendOnce();
        }

        const messageId = sentMessageIdFrom(result);
        activityStore.settle(logId, { status: 'success', messageId: messageId ?? undefined });

        res.json({
          success: true,
          data: {
            sent: true,
            messageId,
            details: result,
          },
          error: null,
        });
      } catch (err) {
        const raw = err instanceof Error ? err.message : String(err);
        const uploadStatus = mediaUploadStatus(raw);
        if (uploadStatus !== null) {
          // whatsmeow's own wording left the console showing a bare "400" with
          // no hint that nothing went out or that waiting is the fix.
          const message = uploadRefusalMessage(uploadStatus);
          if (logId) activityStore.settle(logId, { status: 'error', error: message });
          logger.warn('send', 'Media upload refused', { status: uploadStatus });
          res.status(502).json({ success: false, data: null, error: message, code: 'MEDIA_UPLOAD_FAILED' });
          return;
        }
        if (logId) {
          activityStore.settle(logId, {
            status: 'error',
            error: err instanceof Error ? err.message : String(err),
          });
        }
        next(err);
      } finally {
        // Always clean up temp file
        if (file.path && fs.existsSync(file.path)) {
          try {
            fs.unlinkSync(file.path);
          } catch {
            // ignore cleanup error
          }
        }
      }
    }
  );

  // POST /api/send/status
  // A status update: text on a background colour, or a photo or video with an
  // optional caption. WhatsApp shows it to whoever the phone's status privacy
  // allows. wacli 0.27+ hands it to the running sync like any other send; an
  // older one pauses the daemon for it. Gated before multer, like /send/file.
  router.post(
    '/send/status',
    requireMutationPermission,
    upload.single('file'),
    async (req: Request, res: Response, next: NextFunction) => {
      const file = req.file;
      const discardUpload = () => {
        if (file?.path && fs.existsSync(file.path)) {
          try {
            fs.unlinkSync(file.path);
          } catch {
            // ignore cleanup error
          }
        }
      };
      const refuse = (error: string) => {
        discardUpload();
        res.status(400).json({ success: false, data: null, error });
      };

      const { message, backgroundColor, font, confirm } = req.body as {
        message?: string;
        backgroundColor?: string;
        font?: string | number;
        confirm?: string | boolean;
      };
      const text = typeof message === 'string' ? message.trim() : '';

      if (confirm !== true && confirm !== 'true') {
        refuse('Explicit "confirm: true" parameter required in request body.');
        return;
      }
      if (!file && !text) {
        refuse('A status needs "message" text or a "file".');
        return;
      }
      if (file && !STATUS_MEDIA_MIME.test(file.mimetype)) {
        refuse('A status can carry a photo or a video only.');
        return;
      }
      if (!file && backgroundColor && !STATUS_BACKGROUND.test(backgroundColor)) {
        refuse('"backgroundColor" must look like #RRGGBB or #AARRGGBB.');
        return;
      }
      const fontNumber = font === undefined || font === '' ? undefined : Number(font);
      if (!file && fontNumber !== undefined && !STATUS_FONTS.has(fontNumber)) {
        refuse(`"font" must be one of ${[...STATUS_FONTS].join(', ')}.`);
        return;
      }

      try {
        const args = ['send', 'status'];
        if (text) args.push('--message', text);
        if (file) {
          // The upload has no extension to detect from; the browser's type does.
          args.push('--file', file.path, '--mime', file.mimetype);
        } else {
          if (backgroundColor) args.push('--background-color', backgroundColor);
          if (fontNumber !== undefined) args.push('--font', String(fontNumber));
        }

        logger.info('send', 'Dispatching status', {
          kind: file ? 'media' : 'text',
          bytes: file?.size,
        });

        const result = await processManager.runDelegated((lock, handedOver) =>
          execWacli<Record<string, unknown>>([...args, ...postSendWaitArgs(handedOver)], {
            allowMutation: true,
            timeoutMs: file ? 120000 : 60000,
            ...lock,
          })
        );

        res.json({
          success: true,
          data: { sent: true, messageId: sentMessageIdFrom(result), details: result },
          error: null,
        });
      } catch (err) {
        next(err);
      } finally {
        discardUpload();
      }
    }
  );

  // POST /api/send/react
  // POST /api/send/contact - a native contact card (wacli 0.28+)
  router.post('/send/contact', requireMutationPermission, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { to, name, phones, org, confirm } = req.body as Record<string, unknown>;

      if (confirm !== true) {
        res.status(400).json({
          success: false,
          data: null,
          error: 'Explicit "confirm: true" parameter required in request body.',
        });
        return;
      }

      const cardName = cardText(name);
      const cardOrg = org === undefined || org === '' ? null : cardText(org);
      if (
        typeof to !== 'string' ||
        !to ||
        !cardName ||
        (org !== undefined && org !== '' && !cardOrg) ||
        !Array.isArray(phones) ||
        phones.length === 0 ||
        phones.length > CARD_MAX_PHONES ||
        !phones.every(cardPhoneOk)
      ) {
        res.status(400).json({
          success: false,
          data: null,
          error: `Fields "to", "name" and "phones" (1–${CARD_MAX_PHONES} phone numbers in international format) are required.`,
        });
        return;
      }

      if (!(await wacliSupports('sendContact'))) {
        res.status(501).json({
          success: false,
          data: null,
          error: 'Sending a contact card needs wacli 0.28 or later.',
        });
        return;
      }

      const args = [
        'send',
        'contact',
        '--to',
        to,
        '--name',
        cardName,
        ...(phones as string[]).flatMap((phone) => ['--phone', phone.trim()]),
        ...(cardOrg ? ['--org', cardOrg] : []),
      ];

      logger.info('send', 'Dispatching contact card', { to, phones: phones.length });

      const logId = activityStore.record({
        to,
        chatName: typeof req.body?.chatName === 'string' ? req.body.chatName : undefined,
        message: `Contact card: ${cardName}`,
        status: 'pending',
      });

      try {
        const result = await processManager.runDelegated((lock, handedOver) =>
          execWacli<Record<string, unknown>>([...args, ...postSendWaitArgs(handedOver)], {
            allowMutation: true,
            timeoutMs: 60000,
            ...lock,
          })
        );

        const messageId = sentMessageIdFrom(result);
        activityStore.settle(logId, { status: 'success', messageId: messageId ?? undefined });
        res.json({ success: true, data: { sent: true, messageId, details: result }, error: null });
      } catch (err) {
        activityStore.settle(logId, {
          status: 'error',
          error: err instanceof Error ? err.message : String(err),
        });
        throw err;
      }
    } catch (err) {
      next(err);
    }
  });

  router.post('/send/react', requireMutationPermission, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { to, id, reaction, sender, confirm } = req.body as {
        to?: string;
        id?: string;
        reaction?: string;
        sender?: string;
        confirm?: boolean;
      };

      if (confirm !== true) {
        res.status(400).json({
          success: false,
          data: null,
          error: 'Explicit "confirm: true" parameter required.',
        });
        return;
      }

      if (!to || !id) {
        res.status(400).json({
          success: false,
          data: null,
          error: 'Both "to" and "id" are required.',
        });
        return;
      }

      const args = ['send', 'react', '--to', to, '--id', id, '--reaction', reaction ?? '👍'];
      if (sender) {
        args.push('--sender', sender);
      }

      logger.info('send', 'Dispatching reaction', { to, id, reaction: reaction ?? '👍' });

      const result = await processManager.runDelegated((lock, handedOver) =>
        execWacli<Record<string, unknown>>([...args, ...postSendWaitArgs(handedOver)], {
          allowMutation: true,
          timeoutMs: 30000,
          ...lock,
        })
      );

      res.json({
        success: true,
        data: {
          sent: true,
          messageId: sentMessageIdFrom(result),
          details: result,
        },
        error: null,
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/send/schedule (Send Later text)
  router.post('/send/schedule', requireMutationPermission, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { to, recipientName, message, replyTo, scheduledAt, confirm } = req.body as {
        to?: string;
        recipientName?: string;
        message?: string;
        replyTo?: string;
        scheduledAt?: string;
        confirm?: boolean;
      };

      if (confirm !== true) {
        res.status(400).json({
          success: false,
          data: null,
          error: 'Explicit "confirm: true" parameter required in request body.',
        });
        return;
      }

      if (!to || typeof message !== 'string' || !message.trim() || !scheduledAt) {
        res.status(400).json({
          success: false,
          data: null,
          error: 'Fields "to", "message", and "scheduledAt" are required.',
        });
        return;
      }

      const item = scheduler.schedule({
        to,
        recipientName,
        message,
        replyTo,
        scheduledAt,
      });

      res.json({
        success: true,
        data: {
          scheduled: true,
          item,
        },
        error: null,
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/send/schedule-file (Send Later file)
  router.post(
    '/send/schedule-file',
    requireMutationPermission,
    upload.single('file'),
    async (req: Request, res: Response, next: NextFunction) => {
      const file = req.file;
      const { to, recipientName, caption, replyTo, scheduledAt, confirm } = req.body as {
        to?: string;
        recipientName?: string;
        caption?: string;
        replyTo?: string;
        scheduledAt?: string;
        confirm?: string | boolean;
      };

      if (!file) {
        res.status(400).json({
          success: false,
          data: null,
          error: 'No file attachment provided in "file" field.',
        });
        return;
      }

      if (confirm !== true && confirm !== 'true') {
        if (file.path && fs.existsSync(file.path)) {
          fs.unlinkSync(file.path);
        }
        res.status(400).json({
          success: false,
          data: null,
          error: 'Explicit "confirm: true" parameter required in request body.',
        });
        return;
      }

      if (!to || !scheduledAt) {
        if (file.path && fs.existsSync(file.path)) {
          fs.unlinkSync(file.path);
        }
        res.status(400).json({
          success: false,
          data: null,
          error: 'Fields "to" and "scheduledAt" are required.',
        });
        return;
      }

      let keptPath: string | undefined;
      try {
        keptPath = keepScheduledAttachment(file.path, file.originalname);

        const item = scheduler.schedule({
          to,
          recipientName,
          message: caption || '',
          replyTo,
          filePath: keptPath,
          fileName: file.originalname,
          mimeType: file.mimetype,
          scheduledAt,
        });

        res.json({
          success: true,
          data: {
            scheduled: true,
            item,
          },
          error: null,
        });
      } catch (err) {
        // No record owns the kept file, so nothing else would delete it.
        if (keptPath) fs.rmSync(keptPath, { force: true });
        next(err);
      } finally {
        // Gone already when the move worked; still here when it did not.
        fs.rmSync(file.path, { force: true });
      }
    }
  );

  // GET /api/send/scheduled & /api/scheduled - list scheduled messages
  //
  // Everything pending, always, plus one page of resolved history. See
  // Scheduler.getPage for why pending is never paged.
  router.get('/send/scheduled', (req: Request, res: Response) => {
    res.json({
      success: true,
      data: scheduler.getPage({
        chat: queryString(req, 'chat'),
        limit: parsePositiveInt(req.query.limit),
        before: typeof req.query.before === 'string' ? req.query.before : undefined,
      }),
      error: null,
    });
  });

  // GET /api/activity - the send audit stream, newest first
  router.get('/activity', (req: Request, res: Response) => {
    res.json({
      success: true,
      data: activityStore.list({
        limit: parsePositiveInt(req.query.limit),
        before: typeof req.query.before === 'string' ? req.query.before : undefined,
      }),
      error: null,
    });
  });

  /**
   * Answers a request that changed nothing as a failure.
   *
   * These used to reply `success: true` *with* an error string, which the
   * client reads as success and shows as done — so cancelling a message that
   * had already gone out, or discarding one twice, looked like it worked. 409
   * rather than 404 because the id usually does exist; it is the state that
   * refuses, which is what the message has to say.
   */
  function answerStateChange(
    res: Response,
    changed: boolean,
    field: 'cancelled' | 'discarded',
    reason: string
  ): void {
    if (!changed) {
      res.status(409).json({ success: false, data: { [field]: false }, error: reason });
      return;
    }
    res.json({ success: true, data: { [field]: true }, error: null });
  }

  /** Cancels through the scheduler, which says why when it refuses. */
  function cancelScheduled(req: Request, res: Response): void {
    const rawId = req.params.id;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;
    const outcome = id
      ? scheduler.cancel(id)
      : { ok: false as const, error: 'Scheduled message id is required.' };
    answerStateChange(res, outcome.ok, 'cancelled', outcome.ok ? '' : outcome.error);
  }

  // DELETE cancels a scheduled message
  router.delete('/send/scheduled/:id', cancelScheduled);

  // POST resend a failed scheduled message. requireMutationPermission already
  // turns this away in safe read-only mode; the scheduler re-checks anyway so
  // the guarantee does not depend on which door the request came through.
  router.post(
    '/send/scheduled/:id/resend',
    requireMutationPermission,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const rawId = req.params.id;
        const id = Array.isArray(rawId) ? rawId[0] : rawId;
        const { confirm, scheduledAt } = req.body as {
          confirm?: boolean;
          scheduledAt?: string;
        };

        if (confirm !== true) {
          res.status(400).json({
            success: false,
            data: null,
            error: 'Explicit "confirm: true" parameter required in request body.',
          });
          return;
        }

        if (!id) {
          res.status(400).json({
            success: false,
            data: null,
            error: 'Scheduled message id is required.',
          });
          return;
        }

        const outcome = await scheduler.resend(id, scheduledAt ? { scheduledAt } : {});

        if (!outcome.ok) {
          // A rejected resend is the guard doing its job, not a server fault:
          // 409 so the UI can show the reason instead of a generic failure.
          res.status(409).json({
            success: false,
            data: null,
            error: outcome.error,
          });
          return;
        }

        res.json({
          success: true,
          data: {
            resent: outcome.item.status === 'sent',
            item: outcome.item,
          },
          error: null,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST discard a failed scheduled message (drops the record for good)
  router.post('/send/scheduled/:id/discard', (req: Request, res: Response) => {
    const rawId = req.params.id;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;
    const discarded = id ? scheduler.discard(id) : false;
    answerStateChange(
      res,
      discarded,
      'discarded',
      'Scheduled message not found, or not in a failed state.'
    );
  });

  return router;
}
