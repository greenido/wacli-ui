import { Router, type Request, type Response, type NextFunction } from 'express';
import { execWacli } from '../wacli/commands.js';
import { modeManager } from '../wacli/mode.js';
import { normalizeContact, normalizeGroup } from '../wacli/normalize.js';
import { tagStore, normalizeTag } from '../wacli/tags.js';
import { wacliSupports } from '../wacli/capabilities.js';
import { fetchWhatsAppLists } from '../wacli/whatsapp-lists.js';
import { logger } from '../logger.js';
import type { WacliProcessManager } from '../wacli/process-manager.js';
import type { RawContact, RawGroup } from '../types.js';
import { queryString } from './query.js';

/**
 * An alias is written into wacli's own contact table, so it is a mutation. Tags
 * are not: they live in Mission Control's file and never reach wacli or
 * WhatsApp, so they stay available in safe read-only mode, exactly like
 * bookmarks.
 */
function requireMutationPermission(req: Request, res: Response, next: NextFunction): void {
  if (modeManager.isReadOnly()) {
    res.status(403).json({
      success: false,
      data: null,
      error: 'Safe read-only mode is active. Aliases are written to the wacli store and are disabled.',
    });
    return;
  }

  next();
}

export function createContactsRouter(processManager: WacliProcessManager): Router {
  const router = Router();

  // GET /api/contacts/show - one contact's local metadata
  router.get('/contacts/show', async (req, res, next) => {
    try {
      const jid = queryString(req, 'jid');
      if (!jid) {
        res.status(400).json({ success: false, data: null, error: 'Query parameter "jid" is required.' });
        return;
      }

      try {
        const raw = await execWacli<RawContact>(['contacts', 'show', '--jid', jid]);
        res.json({
          success: true,
          data: { ...normalizeContact(raw), tags: tagStore.get(jid) },
          error: null,
        });
      } catch (err) {
        // wacli answers "sql: no rows in result set" for a JID it has never
        // synced. That is an ordinary state for a new conversation, not a
        // failure worth a 500 — answer with what is actually known.
        const message = err instanceof Error ? err.message : String(err);
        if (!message.includes('no rows in result set')) throw err;

        res.json({
          success: true,
          data: {
            jid,
            phone: jid.split('@')[0],
            name: '',
            alias: '',
            systemName: '',
            updatedAt: null,
            tags: tagStore.get(jid),
            known: false,
          },
          error: null,
        });
      }
    } catch (err) {
      next(err);
    }
  });

  // GET /api/groups - local group metadata
  router.get('/groups', async (req, res, next) => {
    try {
      const query = queryString(req, 'query');
      const args = ['groups', 'list', '--limit', '200'];
      if (query) args.push('--query', query);

      const raw = await execWacli<RawGroup[]>(args);
      const groups = (Array.isArray(raw) ? raw : []).map(normalizeGroup);

      res.json({ success: true, data: groups, error: null });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/contacts/alias - set or clear the local alias wacli stores
  router.post('/contacts/alias', requireMutationPermission, async (req, res, next) => {
    try {
      const { jid, alias } = req.body as { jid?: string; alias?: string };

      if (!jid || typeof jid !== 'string') {
        res.status(400).json({ success: false, data: null, error: 'Field "jid" is required.' });
        return;
      }

      const trimmed = (alias ?? '').trim();
      const args = trimmed
        ? ['contacts', 'alias', 'set', '--jid', jid, '--alias', trimmed]
        : ['contacts', 'alias', 'rm', '--jid', jid];

      logger.info('api', trimmed ? 'Setting local alias' : 'Clearing local alias', { jid });

      await processManager.executeExclusive(async () => {
        await execWacli(args, { allowMutation: true });
      });

      res.json({ success: true, data: { jid, alias: trimmed }, error: null });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/lists - the operator's own WhatsApp Lists and the chats in each.
  // Read only, and kept apart from tags: those are this machine's, these the phone's.
  router.get('/lists', async (req, res, next) => {
    try {
      if (!(await wacliSupports('whatsappLists'))) {
        res.json({ success: true, data: { supported: false, lists: [] }, error: null });
        return;
      }
      const fresh = req.query.fresh === '1' || req.query.fresh === 'true';
      const lists = await fetchWhatsAppLists({ fresh });
      res.json({ success: true, data: { supported: true, lists }, error: null });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/tags - every tag in use, plus the full jid -> tags map
  router.get('/tags', (_req, res) => {
    res.json({
      success: true,
      data: { tags: tagStore.allTags(), byJid: tagStore.all() },
      error: null,
    });
  });

  // POST /api/tags - add or remove one of this machine's own labels
  router.post('/tags', (req: Request, res: Response) => {
    const { jid, tag, add } = req.body as { jid?: string; tag?: string; add?: boolean };

    if (!jid || !tag) {
      res.status(400).json({ success: false, data: null, error: 'Both "jid" and "tag" are required.' });
      return;
    }

    const tags = add === false ? tagStore.remove(jid, tag) : tagStore.add(jid, tag);
    res.json({ success: true, data: { jid, tags }, error: null });
  });

  /*
   * The two routes below act on a tag across every chat at once, which the
   * per-chat POST above cannot express: correcting a label the operator has
   * already spread over a dozen conversations, or retiring one entirely.
   * Still Mission Control's own file, so still allowed in safe read-only mode.
   */

  // POST /api/tags/rename - rename one label everywhere it is used
  router.post('/tags/rename', (req: Request, res: Response) => {
    const { from, to } = req.body as { from?: string; to?: string };

    if (!from || !to) {
      res.status(400).json({ success: false, data: null, error: 'Both "from" and "to" are required.' });
      return;
    }

    const before = normalizeTag(from);
    const after = normalizeTag(to);

    // A name that is only whitespace folds away to nothing, so the check is on
    // what would actually be stored rather than on what was sent.
    if (!before || !after) {
      res.status(400).json({
        success: false,
        data: null,
        error: 'A tag needs at least one character that is not whitespace.',
      });
      return;
    }

    const { renamed, merged } = tagStore.rename(before, after);
    res.json({ success: true, data: { from: before, to: after, renamed, merged }, error: null });
  });

  // POST /api/tags/delete - drop one label from every chat carrying it
  router.post('/tags/delete', (req: Request, res: Response) => {
    const { tag } = req.body as { tag?: string };

    if (!tag) {
      res.status(400).json({ success: false, data: null, error: 'Field "tag" is required.' });
      return;
    }

    const normalized = normalizeTag(tag);
    const removed = tagStore.deleteTag(normalized);
    res.json({ success: true, data: { tag: normalized, removed }, error: null });
  });

  return router;
}
