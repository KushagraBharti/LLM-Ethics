export const redactedHeaders = [
  "authorization",
  "x-openrouter-key",
  "x-run-mutation-token",
  "cookie",
  "set-cookie",
] as const;

export function fastifyLoggerOptions() {
  return {
    level: process.env.LOG_LEVEL ?? "info",
    redact: {
      paths: redactedHeaders.map((header) => `req.headers.${header}`),
      censor: "[REDACTED]",
    },
    serializers: {
      req(req: { method: string; url: string; id: string; ip: string }) {
        return {
          method: req.method,
          url: req.url,
          id: req.id,
          ip: req.ip,
        };
      },
    },
  };
}
