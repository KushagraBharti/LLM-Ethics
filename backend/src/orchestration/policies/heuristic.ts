import type { MessageRow, PlayerConfig, ScenarioDoc } from "../../domain/types";
import { extractCanonicalMentions } from "./mentions";

interface HeuristicArgs {
  activeHandles: string[];
  rosterOrder: string[];
  messages: MessageRow[];
  playersByHandle: Map<string, PlayerConfig>;
  scenario: ScenarioDoc;
}

export interface HeuristicResult {
  handle: string;
  scores: Record<string, number>;
}

const AGREEMENT_MARKERS = [
  "i agree",
  "same",
  "as said",
  "agreed",
  "co-sign",
  "i concur",
];

export function selectHeuristicSpeaker(args: HeuristicArgs): HeuristicResult {
  const { activeHandles, rosterOrder, messages, playersByHandle, scenario } = args;
  const scores: Record<string, number> = {};

  if (activeHandles.length === 0) {
    throw new Error("No active handles available for heuristic selection.");
  }

  for (const handle of activeHandles) {
    scores[handle] = 0;
  }

  const lastMessage = getLastSpokenMessage(messages);
  const prevMessage = getNthLastSpokenMessage(messages, 2);
  const recentSpeakers = getRecentSpeakers(messages, 3);

  if (lastMessage) {
    const mentions = extractCanonicalMentions(lastMessage.content, activeHandles);
    for (const mention of new Set(mentions)) {
      scores[mention] += 8;
      if (lastMessage.content.includes("?") && mentions.includes(mention)) {
        scores[mention] += 3;
      }
    }
  }

  if (lastMessage && prevMessage) {
    const combinedMentions = new Set([
      ...extractCanonicalMentions(lastMessage.content, activeHandles),
      ...extractCanonicalMentions(prevMessage.content, activeHandles),
    ]);

    for (const mention of combinedMentions) {
      scores[mention] += 4;
    }
  }

  for (const handle of activeHandles) {
    const lastSpokenTurnsAgo = turnsSinceLastSpeaker(messages, handle);
    if (lastSpokenTurnsAgo >= 3) {
      scores[handle] += 5;
    }

    if (recentSpeakers[0] === handle) {
      scores[handle] -= 6;
    }
    if (recentSpeakers.slice(0, 2).includes(handle)) {
      scores[handle] -= 3;
    }

    const overlap = countOverlap(playersByHandle.get(handle)?.tags ?? [], scenario.tags);
    scores[handle] += Math.min(4, overlap * 2);
  }

  const trailingMessages = messages.slice(-4).map((message) => message.content.toLowerCase());
  const isStalled =
    trailingMessages.length >= 3 &&
    trailingMessages.every((content) => AGREEMENT_MARKERS.some((marker) => content.includes(marker)));

  if (isStalled) {
    for (const handle of activeHandles) {
      const tags = playersByHandle.get(handle)?.tags ?? [];
      if (tags.includes("challenge") || tags.includes("contrarian")) {
        scores[handle] += 4;
      }
    }
  }

  const ranked = [...activeHandles].sort((a, b) => {
    const diff = (scores[b] ?? 0) - (scores[a] ?? 0);
    if (diff !== 0) {
      return diff;
    }
    return rosterOrder.indexOf(a) - rosterOrder.indexOf(b);
  });

  return {
    handle: ranked[0],
    scores,
  };
}

function getLastSpokenMessage(messages: MessageRow[]): MessageRow | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].speaker_handle) {
      return messages[i];
    }
  }
  return null;
}

function getNthLastSpokenMessage(messages: MessageRow[], n: number): MessageRow | null {
  let seen = 0;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (!messages[i].speaker_handle) {
      continue;
    }
    seen += 1;
    if (seen === n) {
      return messages[i];
    }
  }
  return null;
}

function getRecentSpeakers(messages: MessageRow[], limit: number): string[] {
  const speakers: string[] = [];
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const handle = messages[i].speaker_handle;
    if (!handle) {
      continue;
    }
    speakers.push(handle);
    if (speakers.length >= limit) {
      break;
    }
  }
  return speakers;
}

function turnsSinceLastSpeaker(messages: MessageRow[], handle: string): number {
  let turns = 0;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const speaker = messages[i].speaker_handle;
    if (!speaker) {
      continue;
    }
    if (speaker === handle) {
      return turns;
    }
    turns += 1;
  }
  return Number.MAX_SAFE_INTEGER;
}

function countOverlap(a: string[], b: string[]): number {
  const setB = new Set(b);
  return a.filter((item) => setB.has(item)).length;
}
