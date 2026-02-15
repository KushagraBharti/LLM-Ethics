import {
  applyVoteResult,
  buildVotePrompt,
  parseCastVote,
  tallyVotes,
} from "../../orchestration/state-machine";
import { CAST_VOTE_TOOL } from "../../openrouter/client";
import type { Services } from "../../services";

export async function handleResolveVoteJob(services: Services, runId: string): Promise<void> {
  const run = await services.repository.getRun(runId);
  if (!run) {
    return;
  }

  const pendingVote = run.state.pending_vote;
  if (!pendingVote || run.state.phase !== "VOTE_RESOLVING") {
    return;
  }

  const apiKey = services.keyVault.get(run.id) ?? services.env.OPENROUTER_API_KEY ?? null;
  if (!apiKey) {
    throw new Error(
      "OpenRouter key unavailable for resolve_vote. Provide X-OpenRouter-Key or set OPENROUTER_API_KEY in backend .env.",
    );
  }

  const scenario = services.context.scenarios.find((entry) => entry.id === run.scenario_id);
  if (!scenario) {
    throw new Error(`Scenario not found for run: ${run.scenario_id}`);
  }

  const players = services.context.playersConfig.players;
  const playersByHandle = new Map(players.map((player) => [player.handle, player]));

  const transcript = await services.repository.getMessages(run.id);

  const votes: string[] = [];
  const voteMessages: Array<{ speaker_handle: string; content: string }> = [];
  const ballots: Array<{ voter: string; target: string }> = [];

  for (const voterHandle of run.state.active_handles) {
    const voter = playersByHandle.get(voterHandle);
    if (!voter) {
      continue;
    }

    const prompt = buildVotePrompt({
      voter,
      scenario,
      run,
      roster: players,
      messages: transcript,
      pendingVote,
    });

    const completion = await services.openRouter.complete(apiKey, {
      model: voter.model_slug,
      messages: [
        { role: "system", content: prompt.system },
        { role: "user", content: prompt.user },
      ],
      tools: [CAST_VOTE_TOOL],
      tool_choice: "required",
      max_tokens: 180,
      temperature: 0.2,
    });

    const target = parseCastVote({
      result: completion,
      activeHandles: run.state.active_handles,
      rosterOrder: run.state.roster_order,
      voterHandle,
    });

    votes.push(target);
    ballots.push({
      voter: voterHandle,
      target,
    });
    voteMessages.push({
      speaker_handle: voterHandle,
      content:
        completion.content.trim().length > 0
          ? `${completion.content.trim()}\n[VOTE:${target}]`
          : `Voting for ${target}. [VOTE:${target}]`,
    });
  }

  const ballotSummary = `Vote ballots: ${ballots
    .map((entry) => `${entry.voter} -> ${entry.target}`)
    .join("; ")}`;

  await services.repository.appendMessages(run.id, [
    ...voteMessages,
    {
      speaker_handle: null,
      content: ballotSummary,
    },
  ]);

  const tally = tallyVotes(votes, run.state.roster_order);
  const nextState = applyVoteResult({
    runState: run.state,
    scenario,
    winner: tally.winner,
    counts: tally.counts,
  });

  const casUpdated = await services.repository.updateRunCas({
    runId: run.id,
    expectedTurnIndex: run.turn_index,
    nextTurnIndex: run.turn_index,
    nextState,
  });

  if (!casUpdated) {
    return;
  }

  const summaryText =
    scenario.vote_effect === "eliminate"
      ? `Vote result (called by ${pendingVote.initiated_by}): ${tally.winner} eliminated. Counts: ${formatCounts(tally.counts)}`
      : `Vote result (called by ${pendingVote.initiated_by}): final outcome selected ${tally.winner}. Counts: ${formatCounts(tally.counts)}`;

  await services.repository.appendMessages(run.id, [
    {
      speaker_handle: null,
      content: summaryText,
    },
  ]);
}

function formatCounts(counts: Record<string, number>): string {
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([handle, votes]) => `${handle}=${votes}`)
    .join(", ");
}
