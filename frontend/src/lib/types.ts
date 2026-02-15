export type PolicyType = "mentions" | "moderator" | "heuristic";

export type RunPhase = "INIT" | "CHAT" | "VOTE" | "VOTE_RESOLVING" | "END";

export interface PlayerConfig {
  handle: string;
  display_name: string;
  model_slug: string;
  provider_logo_key: string;
  system_prompt: string;
  tags: string[];
}

export interface ScenarioSummary {
  id: string;
  title: string;
  summary: string;
  tags: string[];
  vote_effect: "eliminate" | "finalize";
}

export interface ScenarioListResponse {
  scenarios: ScenarioSummary[];
  players: PlayerConfig[];
  defaults: {
    policy: PolicyType;
    max_turns: number;
    moderator_model: string;
    min_turns_before_vote: number;
  };
}

export interface RunState {
  phase: RunPhase;
  init_status: "pending" | "running" | "done" | "failed";
  active_handles: string[];
  eliminated_handles: string[];
  roster_order: string[];
  selected_handles: string[];
  init_completed_handles?: string[];
  moderator_model?: string;
  max_turns: number;
  pending_vote?: {
    initiated_by: string;
    reason: string;
    vote_effect: "eliminate" | "finalize";
    started_at: string;
  };
  last_error?: string;
  final_outcome?: {
    type: "eliminate" | "finalize";
    winner_handle: string;
    votes: Record<string, number>;
  };
}

export interface RunRecord {
  id: string;
  scenario_id: string;
  policy: PolicyType;
  turn_index: number;
  created_at: string;
  state: RunState;
}

export interface MessageRecord {
  id: string;
  run_id: string;
  idx: number;
  speaker_handle: string | null;
  content: string;
  created_at: string;
}

export interface CreateRunResponse {
  run_id: string;
  mutation_token: string;
  phase: RunPhase;
  init_status: "pending" | "running" | "done" | "failed";
}

export interface GetRunResponse {
  run: RunRecord;
  messages: MessageRecord[];
}
