import { loadRuntimeConfig } from "./config/loaders";
import type { RouteContext } from "./domain/types";
import { getEnv, type Env } from "./env";
import { OpenRouterClient } from "./openrouter/client";
import { ApiKeyVault } from "./openrouter/key-vault";
import { SupabaseRepository } from "./supabase/repository";

export interface Services {
  env: Env;
  context: RouteContext;
  repository: SupabaseRepository;
  openRouter: OpenRouterClient;
  keyVault: ApiKeyVault;
}

let cachedServices: Services | null = null;

export function createServices(): Services {
  const env = getEnv();
  const context = loadRuntimeConfig(env.CONFIG_DIR);

  return {
    env,
    context,
    repository: new SupabaseRepository(env),
    openRouter: new OpenRouterClient(env),
    keyVault: new ApiKeyVault(),
  };
}

export function getServices(): Services {
  if (cachedServices) {
    return cachedServices;
  }
  cachedServices = createServices();
  return cachedServices;
}
