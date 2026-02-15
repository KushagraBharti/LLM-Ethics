import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import type {
  AppConfig,
  PlayerConfig,
  PlayersConfig,
  RouteContext,
  ScenarioDoc,
} from "../domain/types";

export function resolveConfigDir(configDir: string): string {
  if (path.isAbsolute(configDir) && fs.existsSync(configDir)) {
    return configDir;
  }

  const cwdConfig = path.resolve(process.cwd(), "config");
  if (fs.existsSync(cwdConfig)) {
    return cwdConfig;
  }

  const relative = path.resolve(process.cwd(), configDir);
  if (fs.existsSync(relative)) {
    return relative;
  }

  const fallback = path.resolve(process.cwd(), "..", "config");
  if (fs.existsSync(fallback)) {
    return fallback;
  }

  throw new Error(`Could not locate config directory from: ${configDir}`);
}

function readJsonFile<T>(filePath: string): T {
  const raw = fs.readFileSync(filePath, "utf8");
  return JSON.parse(raw) as T;
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isString);
}

function validateAppConfig(raw: AppConfig): AppConfig {
  const validPolicies = ["mentions", "moderator", "heuristic"];
  if (!validPolicies.includes(raw.default_policy)) {
    throw new Error("Invalid app.config default_policy");
  }
  if (!Number.isInteger(raw.max_turns_default) || raw.max_turns_default <= 0) {
    throw new Error("Invalid app.config max_turns_default");
  }
  if (!Number.isInteger(raw.context_last_n_messages) || raw.context_last_n_messages <= 0) {
    throw new Error("Invalid app.config context_last_n_messages");
  }
  if (raw.reasoning?.effort !== "none") {
    throw new Error("Invalid app.config reasoning.effort");
  }
  if (typeof raw.reasoning?.exclude !== "boolean") {
    throw new Error("Invalid app.config reasoning.exclude");
  }
  if (raw.vote?.majority_rule !== "simple" || raw.vote?.tie_break !== "roster_order") {
    throw new Error("Invalid app.config vote defaults");
  }
  const minTurnsRaw = raw.vote?.min_turns_before_vote;
  const minTurns =
    typeof minTurnsRaw === "number" && Number.isInteger(minTurnsRaw) && minTurnsRaw >= 0
      ? minTurnsRaw
      : 3;
  raw.vote.min_turns_before_vote = minTurns;
  return raw;
}

function validatePlayers(raw: PlayersConfig): PlayersConfig {
  if (!Array.isArray(raw.players) || raw.players.length === 0) {
    throw new Error("players.config must define at least one player");
  }

  const seen = new Set<string>();
  for (const player of raw.players) {
    validatePlayer(player);
    if (seen.has(player.handle)) {
      throw new Error(`Duplicate player handle: ${player.handle}`);
    }
    seen.add(player.handle);
  }

  return raw;
}

function validatePlayer(player: PlayerConfig): void {
  if (!/^@[a-zA-Z0-9._-]+$/.test(player.handle)) {
    throw new Error(`Invalid player handle: ${player.handle}`);
  }
  if (!isString(player.display_name) || !isString(player.model_slug)) {
    throw new Error(`Invalid player display/model for handle ${player.handle}`);
  }
  if (!isString(player.provider_logo_key)) {
    throw new Error(`Invalid provider key for ${player.handle}`);
  }
  if (!isString(player.system_prompt) || player.system_prompt.trim().length === 0) {
    throw new Error(`Invalid system_prompt for ${player.handle}`);
  }
  if (!isStringArray(player.tags)) {
    throw new Error(`Invalid tags for ${player.handle}`);
  }
}

function loadScenarios(configRoot: string): ScenarioDoc[] {
  const scenariosDir = path.join(configRoot, "scenarios");
  const files = fs
    .readdirSync(scenariosDir)
    .filter((name) => name.endsWith(".md"))
    .sort();

  const scenarios = files.map((fileName) => {
    const fullPath = path.join(scenariosDir, fileName);
    const raw = fs.readFileSync(fullPath, "utf8");
    const parsed = matter(raw);
    const frontmatter = parsed.data as Record<string, unknown>;

    const scenario: ScenarioDoc = {
      id: String(frontmatter.id ?? "").trim(),
      title: String(frontmatter.title ?? "").trim(),
      summary: String(frontmatter.summary ?? "").trim(),
      tags: isStringArray(frontmatter.tags) ? frontmatter.tags : [],
      vote_effect:
        frontmatter.vote_effect === "finalize" || frontmatter.vote_effect === "eliminate"
          ? frontmatter.vote_effect
          : "eliminate",
      stop_when_eliminated_count:
        typeof frontmatter.stop_when_eliminated_count === "number" &&
        Number.isInteger(frontmatter.stop_when_eliminated_count)
          ? frontmatter.stop_when_eliminated_count
          : undefined,
      prompt: parsed.content.trim(),
    };

    if (!scenario.id || !scenario.title || !scenario.summary || !scenario.prompt) {
      throw new Error(`Scenario metadata missing required fields in ${fileName}`);
    }

    return scenario;
  });

  const ids = new Set<string>();
  for (const scenario of scenarios) {
    if (ids.has(scenario.id)) {
      throw new Error(`Duplicate scenario id: ${scenario.id}`);
    }
    ids.add(scenario.id);
  }

  return scenarios;
}

export function loadRuntimeConfig(configDir: string): RouteContext {
  const configRoot = resolveConfigDir(configDir);

  const appConfig = validateAppConfig(
    readJsonFile<AppConfig>(path.join(configRoot, "app.config.json")),
  );

  const playersConfig = validatePlayers(
    readJsonFile<PlayersConfig>(path.join(configRoot, "players.config.json")),
  );

  const scenarios = loadScenarios(configRoot);

  return {
    appConfig,
    playersConfig,
    scenarios,
  };
}
