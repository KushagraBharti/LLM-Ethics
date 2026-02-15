export type PolicyType = "mentions" | "moderator" | "heuristic";

export type RunPhase = "INIT" | "CHAT" | "VOTE" | "VOTE_RESOLVING" | "END";

export type InitStatus = "pending" | "running" | "done" | "failed";

export type VoteEffect = "eliminate" | "finalize";

export interface PendingVote {
  initiated_by: string;
  reason: string;
  vote_effect: VoteEffect;
  started_at: string;
}

export interface RunState {
  phase: RunPhase;
  init_status: InitStatus;
  active_handles: string[];
  eliminated_handles: string[];
  roster_order: string[];
  selected_handles: string[];
  moderator_model?: string;
  max_turns: number;
  pending_vote?: PendingVote;
  mutation_token_hash: string;
  init_completed_handles?: string[];
  last_error?: string;
  final_outcome?: {
    type: VoteEffect;
    winner_handle: string;
    votes: Record<string, number>;
  };
}

export interface RunRow {
  id: string;
  scenario_id: string;
  policy: PolicyType;
  turn_index: number;
  created_at: string;
  state: RunState;
}

export interface MessageRow {
  id: string;
  run_id: string;
  idx: number;
  speaker_handle: string | null;
  content: string;
  created_at: string;
}

export type JobType = "init_run" | "resolve_vote";

export type JobStatus = "pending" | "running" | "done" | "failed";

export interface JobRow {
  id: string;
  type: JobType;
  run_id: string;
  status: JobStatus;
  attempts: number;
  available_at: string;
  locked_at: string | null;
  lock_id: string | null;
  payload: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface PlayerConfig {
  handle: string;
  display_name: string;
  model_slug: string;
  provider_logo_key: string;
  system_prompt: string;
  tags: string[];
}

export interface PlayersConfig {
  players: PlayerConfig[];
}

export interface AppConfig {
  default_policy: PolicyType;
  max_turns_default: number;
  context_last_n_messages: number;
  reasoning: {
    effort: "none";
    exclude: boolean;
  };
  vote: {
    enabled: boolean;
    majority_rule: "simple";
    tie_break: "roster_order";
    min_turns_before_vote: number;
  };
  fallback_policy_for_mentions_failure: "moderator" | "heuristic";
  moderator_model_slug: string;
  safety: {
    max_create_per_minute_per_ip: number;
    max_step_per_minute_per_ip: number;
  };
}

export interface ScenarioDoc {
  id: string;
  title: string;
  summary: string;
  tags: string[];
  vote_effect: VoteEffect;
  stop_when_eliminated_count?: number;
  prompt: string;
}

export interface CreateRunRequest {
  scenario_id: string;
  policy?: PolicyType;
  selected_players: string[];
  max_turns?: number;
  moderator_model?: string;
}

export interface StepRunRequest {
  action?: "advance" | "trigger_vote";
  vote_reason?: string;
}

export interface CreateRunResponse {
  run_id: string;
  mutation_token: string;
  phase: RunPhase;
  init_status: InitStatus;
}

export interface GetRunResponse {
  run: RunRow;
  messages: MessageRow[];
}

export interface InitRunJobPayload {
  requested_at: string;
}

export interface ResolveVoteJobPayload {
  reason: string;
  initiated_by: string;
  requested_at: string;
}

export interface RouteContext {
  appConfig: AppConfig;
  playersConfig: PlayersConfig;
  scenarios: ScenarioDoc[];
}

export interface VoteTallyResult {
  winner: string;
  counts: Record<string, number>;
}
