import { JobsService } from '../services/jobs.service.ts';
import { runStandaloneJob } from './job-runner.ts';

await runStandaloneJob('owner', 'nightly', async (app) => {
  const summary = await app.get(JobsService).runNightly();
  return {
    ok: summary.failedSteps.length === 0,
    summary: {
      stepsRun: summary.results.length,
      failedSteps: summary.failedSteps,
    },
  };
});
