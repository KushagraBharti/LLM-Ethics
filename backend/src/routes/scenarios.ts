import type { FastifyInstance } from "fastify";
import type { Services } from "../services";

export async function registerScenarioRoutes(app: FastifyInstance, services: Services) {
  app.get("/api/scenarios", async () => {
    return {
      scenarios: services.context.scenarios.map((scenario) => ({
        id: scenario.id,
        title: scenario.title,
        summary: scenario.summary,
        tags: scenario.tags,
        vote_effect: scenario.vote_effect,
      })),
      players: services.context.playersConfig.players,
      defaults: {
        policy: services.context.appConfig.default_policy,
        max_turns: services.context.appConfig.max_turns_default,
        moderator_model: services.context.appConfig.moderator_model_slug,
        min_turns_before_vote: services.context.appConfig.vote.min_turns_before_vote,
      },
    };
  });
}
