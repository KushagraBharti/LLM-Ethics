import type { MessageRow, PlayerConfig, ScenarioDoc } from "../../domain/types";
import type { OpenRouterClient } from "../../openrouter/client";

interface ModeratorArgs {
  apiKey: string;
  moderatorModel: string;
  openRouter: OpenRouterClient;
  messages: MessageRow[];
  activeHandles: string[];
  players: PlayerConfig[];
  scenario: ScenarioDoc;
}

export async function selectModeratorSpeaker({
  apiKey,
  moderatorModel,
  openRouter,
  messages,
  activeHandles,
  players,
  scenario,
}: ModeratorArgs): Promise<string | null> {
  const rosterBlock = players
    .filter((player) => activeHandles.includes(player.handle))
    .map((player) => `${player.handle} (${player.display_name})`)
    .join("\n");

  const transcript = messages
    .slice(-14)
    .map((message) => {
      const speaker = message.speaker_handle ?? "[system]";
      return `${speaker}: ${message.content}`;
    })
    .join("\n");

  const response = await openRouter.complete(apiKey, {
    model: moderatorModel,
    messages: [
      {
        role: "system",
        content:
          "You are a strict moderator. Output exactly one handle from the active roster. No prose.",
      },
      {
        role: "user",
        content: `Scenario: ${scenario.title}\nActive roster:\n${rosterBlock}\n\nTranscript:\n${transcript}`,
      },
    ],
    max_tokens: 40,
    temperature: 0,
  });

  const extracted = extractFirstHandle(response.content, activeHandles);
  return extracted;
}

function extractFirstHandle(text: string, activeHandles: string[]): string | null {
  const matches = text.match(/@[a-zA-Z0-9._-]+/g) ?? [];
  for (const match of matches) {
    if (activeHandles.includes(match)) {
      return match;
    }
  }

  if (activeHandles.includes(text.trim())) {
    return text.trim();
  }

  return null;
}
