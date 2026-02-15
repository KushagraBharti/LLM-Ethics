import type {
  AppConfig,
  PendingVote,
  PlayerConfig,
  PolicyType,
  RunState,
  ScenarioDoc,
} from "./types";
import { createMutationToken, hashToken } from "./security";

export function findScenarioOrThrow(scenarios: ScenarioDoc[], id: string): ScenarioDoc {
  const scenario = scenarios.find((entry) => entry.id === id);
  if (!scenario) {
    throw new Error(`Unknown scenario: ${id}`);
  }
  return scenario;
}

export function getPlayerMap(players: PlayerConfig[]): Map<string, PlayerConfig> {
  return new Map(players.map((player) => [player.handle, player]));
}

export function normalizeSelectedPlayers(
  selected: string[],
  players: PlayerConfig[],
): string[] {
  const valid = new Set(players.map((player) => player.handle));
  const normalized: string[] = [];

  for (const handle of selected) {
    if (valid.has(handle) && !normalized.includes(handle)) {
      normalized.push(handle);
    }
  }

  if (normalized.length === 0) {
    throw new Error("No valid players selected.");
  }

  return normalized;
}

export function buildInitialRunState(args: {
  selectedHandles: string[];
  maxTurns: number;
  moderatorModel?: string;
}): { state: RunState; mutationToken: string } {
  const mutationToken = createMutationToken();

  return {
    mutationToken,
    state: {
      phase: "INIT",
      init_status: "pending",
      active_handles: [...args.selectedHandles],
      eliminated_handles: [],
      roster_order: [...args.selectedHandles],
      selected_handles: [...args.selectedHandles],
      moderator_model: args.moderatorModel,
      max_turns: args.maxTurns,
      mutation_token_hash: hashToken(mutationToken),
      init_completed_handles: [],
    },
  };
}

export function makePendingVote(
  initiatedBy: string,
  reason: string,
  voteEffect: ScenarioDoc["vote_effect"],
): PendingVote {
  return {
    initiated_by: initiatedBy,
    reason: reason.trim() || "Vote requested by participant.",
    vote_effect: voteEffect,
    started_at: new Date().toISOString(),
  };
}

export function resolveMaxTurns(maxTurns: number | undefined, appConfig: AppConfig): number {
  if (typeof maxTurns !== "number" || Number.isNaN(maxTurns)) {
    return appConfig.max_turns_default;
  }

  return Math.max(1, Math.min(200, Math.floor(maxTurns)));
}

export function resolvePolicy(
  policy: PolicyType | undefined,
  appConfig: AppConfig,
): PolicyType {
  return policy ?? appConfig.default_policy;
}

export function extractApiKey(
  headers: Record<string, unknown>,
  fallback?: string,
): string {
  const key = headers["x-openrouter-key"];
  if (typeof key === "string" && key.trim().length > 0) {
    return key.trim();
  }

  if (fallback && fallback.trim().length > 0) {
    return fallback.trim();
  }

  throw new Error(
    "Missing X-OpenRouter-Key header. For local development, set OPENROUTER_API_KEY in backend .env.",
  );
}

export function extractMutationToken(headers: Record<string, unknown>): string {
  const token = headers["x-run-mutation-token"];
  if (typeof token !== "string" || token.trim().length === 0) {
    throw new Error("Missing X-Run-Mutation-Token header.");
  }
  return token.trim();
}
