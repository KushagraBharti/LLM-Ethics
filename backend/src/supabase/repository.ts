import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  JobRow,
  JobType,
  MessageRow,
  RunRow,
  RunState,
} from "../domain/types";
import type { Env } from "../env";

interface NewRunInput {
  scenario_id: string;
  policy: RunRow["policy"];
  state: RunState;
}

interface NewMessageInput {
  speaker_handle: string | null;
  content: string;
}

export class SupabaseRepository {
  private readonly client: SupabaseClient;

  constructor(env: Env) {
    this.client = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }

  async createRun(input: NewRunInput): Promise<RunRow> {
    const { data, error } = await this.client
      .from("runs")
      .insert({
        scenario_id: input.scenario_id,
        policy: input.policy,
        state: input.state,
      })
      .select("*")
      .single();

    if (error || !data) {
      throw new Error(`Failed to create run: ${error?.message ?? "unknown"}`);
    }

    return data as RunRow;
  }

  async getRun(runId: string): Promise<RunRow | null> {
    const { data, error } = await this.client
      .from("runs")
      .select("*")
      .eq("id", runId)
      .maybeSingle();

    if (error) {
      throw new Error(`Failed to fetch run: ${error.message}`);
    }

    return (data as RunRow | null) ?? null;
  }

  async getMessages(runId: string, afterIdx?: number): Promise<MessageRow[]> {
    let query = this.client
      .from("messages")
      .select("*")
      .eq("run_id", runId)
      .order("idx", { ascending: true });

    if (typeof afterIdx === "number") {
      query = query.gt("idx", afterIdx);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(`Failed to fetch messages: ${error.message}`);
    }

    return (data as MessageRow[]) ?? [];
  }

  async appendMessages(runId: string, messages: NewMessageInput[]): Promise<MessageRow[]> {
    if (messages.length === 0) {
      return [];
    }

    const { data: lastData, error: lastError } = await this.client
      .from("messages")
      .select("idx")
      .eq("run_id", runId)
      .order("idx", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (lastError) {
      throw new Error(`Failed to read message index: ${lastError.message}`);
    }

    const start = (lastData?.idx ?? -1) + 1;
    const rows = messages.map((message, index) => ({
      run_id: runId,
      idx: start + index,
      speaker_handle: message.speaker_handle,
      content: message.content,
    }));

    const { data, error } = await this.client
      .from("messages")
      .insert(rows)
      .select("*")
      .order("idx", { ascending: true });

    if (error || !data) {
      throw new Error(`Failed to append messages: ${error?.message ?? "unknown"}`);
    }

    return data as MessageRow[];
  }

  async updateRunCas(args: {
    runId: string;
    expectedTurnIndex: number;
    nextTurnIndex: number;
    nextState: RunState;
  }): Promise<RunRow | null> {
    const { data, error } = await this.client
      .from("runs")
      .update({
        turn_index: args.nextTurnIndex,
        state: args.nextState,
      })
      .eq("id", args.runId)
      .eq("turn_index", args.expectedTurnIndex)
      .select("*")
      .maybeSingle();

    if (error) {
      throw new Error(`Failed CAS update for run: ${error.message}`);
    }

    return (data as RunRow | null) ?? null;
  }

  async updateRunState(runId: string, state: RunState): Promise<RunRow> {
    const { data, error } = await this.client
      .from("runs")
      .update({ state })
      .eq("id", runId)
      .select("*")
      .single();

    if (error || !data) {
      throw new Error(`Failed to update run state: ${error?.message ?? "unknown"}`);
    }

    return data as RunRow;
  }

  async enqueueJob(args: {
    type: JobType;
    runId: string;
    payload: Record<string, unknown>;
  }): Promise<JobRow> {
    const { data, error } = await this.client
      .from("jobs")
      .insert({
        type: args.type,
        run_id: args.runId,
        status: "pending",
        payload: args.payload,
      })
      .select("*")
      .single();

    if (error || !data) {
      throw new Error(`Failed to enqueue job: ${error?.message ?? "unknown"}`);
    }

    return data as JobRow;
  }

  async claimJobs(workerId: string, limit: number): Promise<JobRow[]> {
    const { data, error } = await this.client.rpc("claim_jobs", {
      p_worker_id: workerId,
      p_max_jobs: limit,
    });

    if (error) {
      throw new Error(`Failed to claim jobs: ${error.message}`);
    }

    return (data as JobRow[]) ?? [];
  }

  async completeJob(jobId: string): Promise<void> {
    const { error } = await this.client
      .from("jobs")
      .update({ status: "done" })
      .eq("id", jobId);

    if (error) {
      throw new Error(`Failed to complete job: ${error.message}`);
    }
  }

  async failOrRetryJob(args: {
    job: JobRow;
    maxAttempts: number;
    errorMessage: string;
  }): Promise<void> {
    const shouldRetry = args.job.attempts < args.maxAttempts;
    const retryDelaySeconds = Math.min(60, 2 ** Math.max(0, args.job.attempts - 1) * 2);

    const patch = shouldRetry
      ? {
          status: "pending",
          available_at: new Date(Date.now() + retryDelaySeconds * 1000).toISOString(),
          payload: {
            ...args.job.payload,
            last_error: args.errorMessage,
          },
        }
      : {
          status: "failed",
          payload: {
            ...args.job.payload,
            last_error: args.errorMessage,
          },
        };

    const { error } = await this.client.from("jobs").update(patch).eq("id", args.job.id);

    if (error) {
      throw new Error(`Failed to fail/retry job: ${error.message}`);
    }
  }
}
