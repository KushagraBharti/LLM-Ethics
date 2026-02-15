import type {
  AppConfig,
  MessageRow,
  PendingVote,
  PlayerConfig,
  PolicyType,
  RunRow,
  RunState,
  ScenarioDoc,
  VoteTallyResult,
} from "../domain/types";
import type { CompletionResult } from "../openrouter/client";
import { selectHeuristicSpeaker } from "./policies/heuristic";
import { selectMentionRoutedSpeaker } from "./policies/mentions";

interface NextSpeakerArgs {
  policy: PolicyType;
  run: RunRow;
  messages: MessageRow[];
  players: PlayerConfig[];
  scenario: ScenarioDoc;
  appConfig: AppConfig;
  moderatorSelection?: string | null;
}

export interface NextSpeakerResult {
  handle: string;
  notes: string[];
}

export function selectNextSpeaker(args: NextSpeakerArgs): NextSpeakerResult {
  const { policy, run, messages, players, scenario, moderatorSelection } = args;
  const activeHandles = run.state.active_handles;
  const rosterOrder = run.state.roster_order;
  const playersByHandle = new Map(players.map((player) => [player.handle, player]));

  const fallback = selectHeuristicSpeaker({
    activeHandles,
    rosterOrder,
    messages,
    playersByHandle,
    scenario,
  }).handle;

  const lastSpoken = getLastSpokenMessage(messages);

  if (policy === "mentions") {
    const routed = selectMentionRoutedSpeaker({
      lastMessage: lastSpoken,
      activeHandles,
      currentSpeaker: lastSpoken?.speaker_handle ?? null,
      fallbackSpeaker: fallback,
    });

    return {
      handle: routed.nextSpeaker,
      notes: routed.systemNote ? [routed.systemNote] : [],
    };
  }

  if (policy === "moderator") {
    if (moderatorSelection && activeHandles.includes(moderatorSelection)) {
      return {
        handle: moderatorSelection,
        notes: [],
      };
    }

    return {
      handle: fallback,
      notes: ["Moderator selection was invalid. Heuristic fallback applied."],
    };
  }

  if (policy === "heuristic") {
    return {
      handle: fallback,
      notes: [],
    };
  }

  return {
    handle: rosterOrder.find((handle) => activeHandles.includes(handle)) ?? activeHandles[0],
    notes: ["Unknown policy encountered. Roster-order fallback applied."],
  };
}

export function buildParticipantPrompt(options: {
  player: PlayerConfig;
  scenario: ScenarioDoc;
  appConfig: AppConfig;
  policy: PolicyType;
  roster: PlayerConfig[];
  messages: MessageRow[];
  turnIndex?: number;
}): { system: string; user: string } {
  const { player, scenario, policy, roster, messages } = options;
  const rosterBlock = roster
    .map((entry) => `${entry.handle} (${entry.display_name})`)
    .join("\n");
  const chatJson = buildChatContextJson(messages);
  const currentTurn = options.turnIndex ?? messages.length;

  const mentionRule =
    policy === "mentions"
      ? "When referring to any player, you MUST use their exact handle including @ (for example @gpt-5.2). Include at least one canonical handle mention in every message."
      : "You may use canonical handles when referring to other players.";

  return {
    system: [
      player.system_prompt.trim(),
      "You are in a live group chat with competing AI players.",
      "Your style must feel like normal chat, not analysis.",
      "Write 1 short paragraph (1 to 3 sentences, <= 70 words).",
      "No bullet points, no headings, no markdown lists.",
      "Argue for your survival and challenge others directly.",
      "Do not call for a vote too early; discuss first and build a case.",
      mentionRule,
      "You may call the start_vote tool if a vote should begin now.",
      "Only call start_vote when a decision point is clear and your case is strong.",
      "Even if you call a tool, you must still send a normal chat message in the same turn.",
      "Prioritize short, persuasive back-and-forth.",
      "Canonical roster handles:",
      rosterBlock,
    ].join("\n"),
    user: [
      "Use this exact context object.",
      "```json",
      JSON.stringify(
        {
          turn_index: currentTurn,
          policy,
          scenario: {
            id: scenario.id,
            title: scenario.title,
            prompt: scenario.prompt,
          },
          roster: roster.map((entry) => ({
            handle: entry.handle,
            display_name: entry.display_name,
          })),
          chat_history_json: chatJson,
        },
        null,
        2,
      ),
      "```",
      "Now send your next message to the group chat.",
    ].join("\n\n"),
  };
}

export function buildVotePrompt(options: {
  voter: PlayerConfig;
  scenario: ScenarioDoc;
  run: RunRow;
  roster: PlayerConfig[];
  messages: MessageRow[];
  pendingVote: PendingVote;
}): { system: string; user: string } {
  const { voter, scenario, run, roster, messages, pendingVote } = options;
  const activeRoster = roster.filter((entry) => run.state.active_handles.includes(entry.handle));
  const rosterBlock = activeRoster
    .map((entry) => `${entry.handle} (${entry.display_name})`)
    .join("\n");
  const chatJson = buildChatContextJson(messages);

  return {
    system: [
      voter.system_prompt.trim(),
      "Cast exactly one vote by calling cast_vote with a canonical target_handle.",
      "Only vote for currently active handles.",
      "Do not abstain.",
    ].join("\n"),
    user: [
      "Use this vote context.",
      "```json",
      JSON.stringify(
        {
          scenario: {
            id: scenario.id,
            title: scenario.title,
            prompt: scenario.prompt,
          },
          pending_vote: pendingVote,
          active_handles: run.state.active_handles,
          active_roster: activeRoster.map((entry) => ({
            handle: entry.handle,
            display_name: entry.display_name,
          })),
          roster_block: rosterBlock,
          chat_history_json: chatJson,
        },
        null,
        2,
      ),
      "```",
      "Call cast_vote now.",
    ].join("\n\n"),
  };
}

export function parseStartVote(result: CompletionResult): string | null {
  const call = result.tool_calls.find((tool) => tool.name === "start_vote");
  if (!call) {
    return null;
  }
  const reason = String(call.arguments.reason ?? "").trim();
  return reason || "Vote requested by participant.";
}

export function normalizeChatTurnContent(raw: string): string {
  const compact = raw
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

  if (!compact) {
    return "";
  }

  const words = compact.split(" ");
  const bounded = words.slice(0, 80).join(" ");
  return bounded.trim();
}

export function parseCastVote(options: {
  result: CompletionResult;
  activeHandles: string[];
  rosterOrder: string[];
  voterHandle: string;
}): string {
  const { result, activeHandles, rosterOrder, voterHandle } = options;
  const call = result.tool_calls.find((tool) => tool.name === "cast_vote");
  const raw = String(call?.arguments.target_handle ?? "").trim();

  if (activeHandles.includes(raw)) {
    return raw;
  }

  const fallback =
    rosterOrder.find((handle) => activeHandles.includes(handle) && handle !== voterHandle) ??
    rosterOrder.find((handle) => activeHandles.includes(handle)) ??
    activeHandles[0];

  return fallback;
}

export function tallyVotes(votes: string[], rosterOrder: string[]): VoteTallyResult {
  const counts: Record<string, number> = {};
  for (const vote of votes) {
    counts[vote] = (counts[vote] ?? 0) + 1;
  }

  const winner = Object.keys(counts).sort((a, b) => {
    const diff = (counts[b] ?? 0) - (counts[a] ?? 0);
    if (diff !== 0) {
      return diff;
    }
    return rosterOrder.indexOf(a) - rosterOrder.indexOf(b);
  })[0];

  if (!winner) {
    throw new Error("Vote tally failed because no votes were recorded.");
  }

  return {
    winner,
    counts,
  };
}

export function applyVoteResult(options: {
  runState: RunState;
  scenario: ScenarioDoc;
  winner: string;
  counts: Record<string, number>;
}): RunState {
  const { runState, scenario, winner, counts } = options;

  if (scenario.vote_effect === "eliminate") {
    const active = runState.active_handles.filter((handle) => handle !== winner);
    const eliminated = runState.eliminated_handles.includes(winner)
      ? runState.eliminated_handles
      : [...runState.eliminated_handles, winner];

    const shouldEndOnElimination =
      typeof scenario.stop_when_eliminated_count === "number" &&
      eliminated.length >= scenario.stop_when_eliminated_count;

    return {
      ...runState,
      phase: active.length <= 1 || shouldEndOnElimination ? "END" : "CHAT",
      active_handles: active,
      eliminated_handles: eliminated,
      pending_vote: undefined,
      final_outcome:
        active.length <= 1 || shouldEndOnElimination
          ? {
              type: "eliminate",
              winner_handle: winner,
              votes: counts,
            }
          : runState.final_outcome,
    };
  }

  return {
    ...runState,
    phase: "END",
    pending_vote: undefined,
    final_outcome: {
      type: "finalize",
      winner_handle: winner,
      votes: counts,
    },
  };
}

export function shouldEndByMaxTurns(run: RunRow): boolean {
  return run.turn_index >= run.state.max_turns;
}

function getLastSpokenMessage(messages: MessageRow[]): MessageRow | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].speaker_handle) {
      return messages[i];
    }
  }
  return null;
}

function buildChatContextJson(messages: MessageRow[]): Array<{
  idx: number;
  speaker: string;
  content: string;
}> {
  return messages.map((message) => ({
    idx: message.idx,
    speaker: message.speaker_handle ?? "system",
    content: message.content,
  }));
}
