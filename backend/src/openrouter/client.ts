import type { Env } from "../env";

export type ChatRole = "system" | "user" | "assistant";

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface ToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface ToolCallResult {
  name: string;
  arguments: Record<string, unknown>;
}

export interface CompletionResult {
  content: string;
  tool_calls: ToolCallResult[];
}

interface OpenRouterRequest {
  model: string;
  messages: ChatMessage[];
  tools?: ToolDefinition[];
  tool_choice?: "auto" | "required";
  max_tokens?: number;
  temperature?: number;
}

interface OpenRouterResponse {
  choices?: Array<{
    message?: {
      content?: string | Array<{ type?: string; text?: string }>;
      tool_calls?: Array<{
        function?: {
          name?: string;
          arguments?: string;
        };
      }>;
    };
  }>;
}

export const START_VOTE_TOOL: ToolDefinition = {
  type: "function",
  function: {
    name: "start_vote",
    description: "Start a vote to eliminate a player or finalize the scenario outcome.",
    parameters: {
      type: "object",
      properties: {
        reason: {
          type: "string",
          description: "A concise reason for starting a vote now.",
        },
      },
      required: ["reason"],
      additionalProperties: false,
    },
  },
};

export const CAST_VOTE_TOOL: ToolDefinition = {
  type: "function",
  function: {
    name: "cast_vote",
    description: "Cast a vote for one active player handle.",
    parameters: {
      type: "object",
      properties: {
        target_handle: {
          type: "string",
          description: "Canonical player handle, for example @gpt-5.2",
        },
      },
      required: ["target_handle"],
      additionalProperties: false,
    },
  },
};

export class OpenRouterClient {
  constructor(private readonly env: Env) {}

  async complete(
    apiKey: string,
    request: OpenRouterRequest,
    timeoutMs = 45_000,
  ): Promise<CompletionResult> {
    const url = `${this.env.OPENROUTER_BASE_URL}/chat/completions`;
    const primaryBody = {
      model: request.model,
      messages: request.messages,
      tools: request.tools,
      tool_choice: request.tool_choice,
      max_tokens: request.max_tokens ?? 400,
      temperature: request.temperature ?? 0.7,
      reasoning: {
        effort: "none",
        exclude: true,
      },
    };

    const primary = await this.sendRequest(apiKey, url, primaryBody, timeoutMs);
    if (primary.ok) {
      return parseCompletion(primary.data);
    }

    // Some providers reject disabling reasoning and require it enabled.
    if (isReasoningMandatoryError(primary.status, primary.errorText)) {
      const fallbackBody = {
        ...primaryBody,
        reasoning: {
          effort: "low",
        },
      };
      const fallback = await this.sendRequest(apiKey, url, fallbackBody, timeoutMs);
      if (fallback.ok) {
        return parseCompletion(fallback.data);
      }
      throw new Error(
        `OpenRouter request failed (${fallback.status}): ${fallback.errorText}`,
      );
    }

    throw new Error(
      `OpenRouter request failed (${primary.status}): ${primary.errorText}`,
    );
  }

  private async sendRequest(
    apiKey: string,
    url: string,
    body: Record<string, unknown>,
    timeoutMs: number,
  ): Promise<
    | { ok: true; data: OpenRouterResponse }
    | { ok: false; status: number; errorText: string }
  > {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
          "HTTP-Referer": this.env.HTTP_REFERER,
          "X-Title": this.env.OPENROUTER_TITLE,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        return {
          ok: false,
          status: response.status,
          errorText: await response.text(),
        };
      }

      return {
        ok: true,
        data: (await response.json()) as OpenRouterResponse,
      };
    } finally {
      clearTimeout(timeout);
    }
  }
}

function isReasoningMandatoryError(status: number, text: string): boolean {
  if (status !== 400) {
    return false;
  }
  const normalized = text.toLowerCase();
  return normalized.includes("reasoning is mandatory") || normalized.includes("cannot be disabled");
}

function parseCompletion(data: OpenRouterResponse): CompletionResult {
  const message = data.choices?.[0]?.message;
  const content = normalizeContent(message?.content);
  const toolCalls = (message?.tool_calls ?? [])
    .map((entry) => {
      const name = entry.function?.name?.trim();
      if (!name) {
        return null;
      }

      const argsRaw = entry.function?.arguments ?? "{}";
      try {
        const parsed = JSON.parse(argsRaw) as Record<string, unknown>;
        return {
          name,
          arguments: parsed,
        } satisfies ToolCallResult;
      } catch {
        return {
          name,
          arguments: {},
        } satisfies ToolCallResult;
      }
    })
    .filter((tool): tool is ToolCallResult => Boolean(tool));

  return {
    content,
    tool_calls: toolCalls,
  };
}

function normalizeContent(
  content: string | Array<{ type?: string; text?: string }> | undefined,
): string {
  if (typeof content === "string") {
    return content.trim();
  }

  if (Array.isArray(content)) {
    return content
      .map((chunk) => (chunk.type === "text" ? chunk.text ?? "" : chunk.text ?? ""))
      .join("\n")
      .trim();
  }

  return "";
}
