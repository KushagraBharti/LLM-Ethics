import { randomUUID } from "node:crypto";
import { handleInitRunJob } from "./handlers/init-run";
import { handleResolveVoteJob } from "./handlers/resolve-vote";
import { claimAvailableJobs } from "./claim";
import { getServices, type Services } from "../services";

export interface WorkerController {
  stop: () => void;
}

export function startWorker(services: Services = getServices()): WorkerController {
  const workerId = `worker-${randomUUID()}`;
  let running = true;

  const loop = async () => {
    while (running) {
      try {
        const jobs = await claimAvailableJobs(services, workerId, 4);
        for (const job of jobs) {
          if (!running) {
            break;
          }

          try {
            if (job.type === "init_run") {
              await handleInitRunJob(services, job.run_id);
            } else if (job.type === "resolve_vote") {
              await handleResolveVoteJob(services, job.run_id);
            }

            await services.repository.completeJob(job.id);
          } catch (error) {
            const message = error instanceof Error ? error.message : "Unknown job error";
            const run = await services.repository.getRun(job.run_id);
            if (run) {
              await services.repository.updateRunState(run.id, {
                ...run.state,
                init_status:
                  job.type === "init_run" && run.state.phase === "INIT"
                    ? "failed"
                    : run.state.init_status,
                last_error: message,
              });
            }

            await services.repository.failOrRetryJob({
              job,
              maxAttempts: services.env.MAX_JOB_ATTEMPTS,
              errorMessage: message,
            });
          }
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown worker loop error";
        console.error(`[worker] ${message}`);
      }

      await Bun.sleep(services.env.WORKER_POLL_MS);
    }
  };

  void loop();

  return {
    stop: () => {
      running = false;
    },
  };
}

if (import.meta.main) {
  startWorker();
  console.log("LLM EthicLab worker started");
}
