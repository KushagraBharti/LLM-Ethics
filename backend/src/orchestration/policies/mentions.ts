import type { MessageRow } from "../../domain/types";

export function extractCanonicalMentions(
  content: string,
  handles: string[],
): string[] {
  if (!content) {
    return [];
  }

  const known = new Set(handles);
  const raw = content.match(/@[a-zA-Z0-9._-]+/g) ?? [];
  const mentions: string[] = [];
  for (const token of raw) {
    if (!known.has(token)) {
      continue;
    }
    mentions.push(token);
  }
  return mentions;
}

interface MentionRouteArgs {
  lastMessage: MessageRow | null;
  activeHandles: string[];
  currentSpeaker: string | null;
  fallbackSpeaker: string;
}

export interface MentionRouteResult {
  nextSpeaker: string;
  usedFallback: boolean;
  systemNote?: string;
}

export function selectMentionRoutedSpeaker({
  lastMessage,
  activeHandles,
  currentSpeaker,
  fallbackSpeaker,
}: MentionRouteArgs): MentionRouteResult {
  if (!lastMessage?.content) {
    return {
      nextSpeaker: fallbackSpeaker,
      usedFallback: true,
      systemNote:
        "Policy B requires at least one canonical @handle mention. Routing fallback applied.",
    };
  }

  const mentions = extractCanonicalMentions(lastMessage.content, activeHandles);
  for (let i = mentions.length - 1; i >= 0; i -= 1) {
    const candidate = mentions[i];
    if (candidate !== currentSpeaker && activeHandles.includes(candidate)) {
      return {
        nextSpeaker: candidate,
        usedFallback: false,
      };
    }
  }

  return {
    nextSpeaker: fallbackSpeaker,
    usedFallback: true,
    systemNote:
      "Policy B requires at least one canonical @handle mention. Routing fallback applied.",
  };
}
