export interface RecentRun {
  id: string;
  scenarioId: string;
  scenarioTitle: string;
  createdAt: string;
}

export const RECENT_RUNS_KEY = "ethiclab:recent-runs";
export const RECENT_RUNS_EVENT = "ethiclab:runs-updated";

export function readRecentRuns(): RecentRun[] {
  const raw = localStorage.getItem(RECENT_RUNS_KEY);
  if (!raw) {
    return [];
  }

  try {
    const parsed = JSON.parse(raw) as RecentRun[];
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter(
      (item) =>
        item &&
        typeof item.id === "string" &&
        typeof item.scenarioId === "string" &&
        typeof item.scenarioTitle === "string" &&
        typeof item.createdAt === "string",
    );
  } catch {
    return [];
  }
}

export function upsertRecentRun(run: RecentRun): RecentRun[] {
  const merged = [run, ...readRecentRuns().filter((entry) => entry.id !== run.id)].slice(0, 16);
  localStorage.setItem(RECENT_RUNS_KEY, JSON.stringify(merged));
  window.dispatchEvent(new CustomEvent(RECENT_RUNS_EVENT));
  return merged;
}
