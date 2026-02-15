export interface Env {
  PORT: number;
  HOST: string;
  FRONTEND_ORIGIN: string;
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  OPENROUTER_API_KEY?: string;
  OPENROUTER_BASE_URL: string;
  HTTP_REFERER: string;
  OPENROUTER_TITLE: string;
  CONFIG_DIR: string;
  MAX_JOB_ATTEMPTS: number;
  WORKER_POLL_MS: number;
  START_WORKER: boolean;
}

let cachedEnv: Env | null = null;

export function getEnv(): Env {
  if (cachedEnv) {
    return cachedEnv;
  }

  const supabaseUrl =
    process.env.SUPABASE_URL?.trim() ||
    process.env.VITE_SUPABASE_URL?.trim() ||
    "";
  const supabaseServiceRole =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY?.trim() ||
    "";

  if (!supabaseUrl) {
    throw new Error(
      "Missing required environment variable: SUPABASE_URL (or VITE_SUPABASE_URL fallback).",
    );
  }
  if (!supabaseServiceRole) {
    throw new Error(
      "Missing required environment variable: SUPABASE_SERVICE_ROLE_KEY (or VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY fallback).",
    );
  }

  const port = toPositiveInt(process.env.PORT, 3005, "PORT");
  const maxJobAttempts = toPositiveInt(process.env.MAX_JOB_ATTEMPTS, 3, "MAX_JOB_ATTEMPTS");
  const workerPoll = toPositiveInt(process.env.WORKER_POLL_MS, 1500, "WORKER_POLL_MS");

  cachedEnv = {
    PORT: port,
    HOST: process.env.HOST?.trim() || "0.0.0.0",
    FRONTEND_ORIGIN: process.env.FRONTEND_ORIGIN?.trim() || "http://localhost:5173",
    SUPABASE_URL: supabaseUrl,
    SUPABASE_SERVICE_ROLE_KEY: supabaseServiceRole,
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY?.trim() || undefined,
    OPENROUTER_BASE_URL:
      process.env.OPENROUTER_BASE_URL?.trim() || "https://openrouter.ai/api/v1",
    HTTP_REFERER: process.env.HTTP_REFERER?.trim() || "http://localhost:5173",
    OPENROUTER_TITLE: process.env.OPENROUTER_TITLE?.trim() || "LLM EthicLab",
    CONFIG_DIR: process.env.CONFIG_DIR?.trim() || "../config",
    MAX_JOB_ATTEMPTS: maxJobAttempts,
    WORKER_POLL_MS: workerPoll,
    START_WORKER: (process.env.START_WORKER ?? "true").toLowerCase() !== "false",
  };

  return cachedEnv;
}

function toPositiveInt(raw: string | undefined, fallback: number, field: string): number {
  if (!raw || raw.trim().length === 0) {
    return fallback;
  }

  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Invalid ${field}: ${raw}`);
  }

  return parsed;
}
