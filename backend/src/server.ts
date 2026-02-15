import Fastify from "fastify";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import { registerScenarioRoutes } from "./routes/scenarios";
import { registerRunRoutes } from "./routes/runs";
import { registerStepRoutes } from "./routes/step";
import { getServices } from "./services";
import { fastifyLoggerOptions } from "./logger";
import { startWorker } from "./jobs/worker";

const services = getServices();

const app = Fastify({
  logger: fastifyLoggerOptions(),
  disableRequestLogging: true,
});

await app.register(cors, {
  origin: (origin, callback) => {
    // Allow non-browser clients (no Origin header) and local dev ports.
    if (!origin) {
      callback(null, true);
      return;
    }

    const configuredOrigin = services.env.FRONTEND_ORIGIN;
    const localDevPattern = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;
    const allowed = origin === configuredOrigin || localDevPattern.test(origin);
    callback(null, allowed);
  },
  methods: ["GET", "POST"],
  allowedHeaders: ["Content-Type", "X-OpenRouter-Key", "X-Run-Mutation-Token"],
});

await app.register(rateLimit, {
  max: 120,
  timeWindow: "1 minute",
});

app.get("/health", async () => ({ ok: true }));

await registerScenarioRoutes(app, services);
await registerRunRoutes(app, services);
await registerStepRoutes(app, services);

const workerController = services.env.START_WORKER ? startWorker(services) : null;

const close = async () => {
  workerController?.stop();
  await app.close();
};

process.on("SIGINT", () => void close());
process.on("SIGTERM", () => void close());

try {
  await app.listen({
    port: services.env.PORT,
    host: services.env.HOST,
  });
  app.log.info(`LLM EthicLab backend listening on ${services.env.HOST}:${services.env.PORT}`);
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
