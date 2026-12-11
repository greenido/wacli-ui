import { Router, type Request, type Response } from 'express';
import { ProjectStatsError, ProjectStatsSource } from '../project-stats.js';

/**
 * Help > Project pulse: the project's public npm and GitHub numbers. Nothing
 * to do with wacli or WhatsApp, so it stays open in safe mode and asleep.
 */
export function createProjectStatsRouter(source: ProjectStatsSource = new ProjectStatsSource()): Router {
  const router = Router();

  router.get('/project-stats', async (_req: Request, res: Response) => {
    try {
      res.json({ success: true, data: await source.get(), error: null });
    } catch (err) {
      if (err instanceof ProjectStatsError) {
        res.status(502).json({ success: false, data: null, error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ success: false, data: null, error: 'Could not load the project stats.' });
    }
  });

  return router;
}
