import type { FastifyInstance } from "fastify";
import {
  buildInitialRunState,
  extractApiKey,
  findScenarioOrThrow,
  normalizeSelectedPlayers,
  resolveMaxTurns,
  resolvePolicy,
} from "../domain/helpers";
import type { CreateRunRequest } from "../domain/types";
import type { Services } from "../services";

export async function registerRunRoutes(app: FastifyInstance, services: Services) {
  app.post<{ Body: CreateRunRequest }>(
    "/api/runs",
    {
      config: {
        rateLimit: {
          max: services.context.appConfig.safety.max_create_per_minute_per_ip,
          timeWindow: "1 minute",
        },
      },
    },
    async (request, reply) => {
      try {
        const apiKey = extractApiKey(
          request.headers as Record<string, unknown>,
          services.env.OPENROUTER_API_KEY,
        );
        const body = parseCreateRunBody(request.body);

        const scenario = findScenarioOrThrow(services.context.scenarios, body.scenario_id);
        const selectedHandles = normalizeSelectedPlayers(
          body.selected_players,
          services.context.playersConfig.players,
        );

        const maxTurns = resolveMaxTurns(body.max_turns, services.context.appConfig);
        const policy = resolvePolicy(body.policy, services.context.appConfig);
        const moderatorModel = body.moderator_model ?? services.context.appConfig.moderator_model_slug;

        const { state, mutationToken } = buildInitialRunState({
          selectedHandles,
          maxTurns,
          moderatorModel,
        });

        const run = await services.repository.createRun({
          scenario_id: scenario.id,
          policy,
          state,
        });

        services.keyVault.put(run.id, apiKey);

        await services.repository.enqueueJob({
          type: "init_run",
          runId: run.id,
          payload: {
            requested_at: new Date().toISOString(),
          },
        });

        return reply.code(202).send({
          run_id: run.id,
          mutation_token: mutationToken,
          phase: run.state.phase,
          init_status: run.state.init_status,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown error";
        return reply.code(400).send({ error: message });
      }
    },
  );

  app.get<{ Params: { id: string }; Querystring: { after_idx?: string } }>(
    "/api/runs/:id",
    async (request, reply) => {
      try {
        const run = await services.repository.getRun(request.params.id);
        if (!run) {
          return reply.code(404).send({ error: "Run not found" });
        }

        const afterIdx = parseAfterIdx(request.query.after_idx);
        const messages = await services.repository.getMessages(run.id, afterIdx);
        return {
          run,
          messages,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown error";
        return reply.code(400).send({ error: message });
      }
    },
  );
}

function parseCreateRunBody(input: unknown): CreateRunRequest {
  if (!input || typeof input !== "object") {
    throw new Error("Invalid request body.");
  }

  const body = input as Record<string, unknown>;
  const scenarioId = String(body.scenario_id ?? "").trim();
  const selectedPlayers = Array.isArray(body.selected_players)
    ? body.selected_players.map((value) => String(value))
    : [];

  const policyRaw = body.policy;
  const policy =
    policyRaw === "mentions" || policyRaw === "moderator" || policyRaw === "heuristic"
      ? policyRaw
      : undefined;

  const maxTurns =
    typeof body.max_turns === "number" && Number.isFinite(body.max_turns)
      ? body.max_turns
      : undefined;

  const moderatorModel =
    typeof body.moderator_model === "string" && body.moderator_model.trim().length > 0
      ? body.moderator_model.trim()
      : undefined;

  if (!scenarioId) {
    throw new Error("scenario_id is required.");
  }

  if (selectedPlayers.length === 0) {
    throw new Error("selected_players must contain at least one handle.");
  }

  return {
    scenario_id: scenarioId,
    selected_players: selectedPlayers,
    policy,
    max_turns: maxTurns,
    moderator_model: moderatorModel,
  };
}

function parseAfterIdx(raw: string | undefined): number | undefined {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return undefined;
  }

  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error("after_idx must be a non-negative integer");
  }

  return parsed;
}
