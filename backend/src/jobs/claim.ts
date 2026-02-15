import type { JobRow } from "../domain/types";
import type { Services } from "../services";

export async function claimAvailableJobs(
  services: Services,
  workerId: string,
  maxJobs = 4,
): Promise<JobRow[]> {
  return services.repository.claimJobs(workerId, maxJobs);
}
