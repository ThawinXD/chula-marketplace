import { JobsService } from '../services/jobs.service.ts';
import { runStandaloneJob } from './job-runner.ts';

await runStandaloneJob('api', 'reindex', async (app) => {
  const summary = await app.get(JobsService).runReindex();
  return { ok: true, summary };
});
