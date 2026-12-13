import { JobsService } from '../services/jobs.service.ts';
import { runStandaloneJob } from './job-runner.ts';

await runStandaloneJob('owner', 'reapply-erasures', async (app) => {
  const summary = await app.get(JobsService).runReapplyErasures();
  return {
    ok: true,
    summary: {
      reappliedUsers: summary.reappliedUserIds.length,
      removedItems: summary.removedItemIds.length,
    },
  };
});
