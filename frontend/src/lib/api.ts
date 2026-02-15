import type {
  CreateRunResponse,
  GetRunResponse,
  PolicyType,
  ScenarioListResponse,
} from "./types";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3005";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, init);
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Request failed: ${response.status}`);
  }
  return (await response.json()) as T;
}

export function getScenarios(): Promise<ScenarioListResponse> {
  return request<ScenarioListResponse>("/api/scenarios");
}

export function createRun(input: {
  apiKey?: string;
  scenarioId: string;
  policy: PolicyType;
  selectedPlayers: string[];
  maxTurns: number;
  moderatorModel?: string;
}): Promise<CreateRunResponse> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (input.apiKey && input.apiKey.trim().length > 0) {
    headers["X-OpenRouter-Key"] = input.apiKey.trim();
  }

  return request<CreateRunResponse>("/api/runs", {
    method: "POST",
    headers,
    body: JSON.stringify({
      scenario_id: input.scenarioId,
      policy: input.policy,
      selected_players: input.selectedPlayers,
      max_turns: input.maxTurns,
      moderator_model: input.moderatorModel,
    }),
  });
}

export function getRun(runId: string, afterIdx?: number): Promise<GetRunResponse> {
  const suffix = typeof afterIdx === "number" ? `?after_idx=${afterIdx}` : "";
  return request<GetRunResponse>(`/api/runs/${runId}${suffix}`);
}

export function stepRun(input: {
  runId: string;
  apiKey?: string;
  mutationToken: string;
  action?: "advance" | "trigger_vote";
  voteReason?: string;
}): Promise<GetRunResponse> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Run-Mutation-Token": input.mutationToken,
  };
  if (input.apiKey && input.apiKey.trim().length > 0) {
    headers["X-OpenRouter-Key"] = input.apiKey.trim();
  }

  return request<GetRunResponse>(`/api/runs/${input.runId}/step`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      action: input.action,
      vote_reason: input.voteReason,
    }),
  });
}

export const apiBaseUrl = API_BASE_URL;
