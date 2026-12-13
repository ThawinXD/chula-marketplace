import { JobsService } from '../services/jobs.service.ts';
import { runStandaloneJob } from './job-runner.ts';

await runStandaloneJob('api', 'hourly', async (app) => {
  const summary = await app.get(JobsService).runHourly();
  return { ok: true, summary: { ...summary } };
});
