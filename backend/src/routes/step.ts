import type { FastifyInstance } from "fastify";
import {
  extractApiKey,
  extractMutationToken,
  findScenarioOrThrow,
  getPlayerMap,
  makePendingVote,
} from "../domain/helpers";
import { hashToken, safeEqual } from "../domain/security";
import type { RunState, StepRunRequest } from "../domain/types";
import {
  buildParticipantPrompt,
  normalizeChatTurnContent,
  parseStartVote,
  selectNextSpeaker,
} from "../orchestration/state-machine";
import { selectModeratorSpeaker } from "../orchestration/policies/moderator";
import { START_VOTE_TOOL } from "../openrouter/client";
import type { Services } from "../services";

export async function registerStepRoutes(app: FastifyInstance, services: Services) {
  app.post<{ Params: { id: string }; Body: StepRunRequest }>(
    "/api/runs/:id/step",
    {
      config: {
        rateLimit: {
          max: services.context.appConfig.safety.max_step_per_minute_per_ip,
          timeWindow: "1 minute",
          keyGenerator: (request) => {
            const params = request.params as { id?: string };
            return `${request.ip}:${params.id ?? "unknown"}`;
          },
        },
      },
    },
    async (request, reply) => {
      try {
        const apiKey = extractApiKey(
          request.headers as Record<string, unknown>,
          services.env.OPENROUTER_API_KEY,
        );
        const mutationToken = extractMutationToken(request.headers as Record<string, unknown>);
        const body = parseStepBody(request.body);

        const run = await services.repository.getRun(request.params.id);
        if (!run) {
          return reply.code(404).send({ error: "Run not found" });
        }

        const tokenHash = hashToken(mutationToken);
        if (!safeEqual(tokenHash, run.state.mutation_token_hash)) {
          return reply.code(403).send({ error: "Invalid mutation token" });
        }

        services.keyVault.put(run.id, apiKey);

        if (run.state.phase === "END") {
          return reply.code(409).send({ error: "Run already ended", run, messages: [] });
        }

        if (run.state.phase === "INIT") {
          if (run.state.init_status === "failed") {
            const resetRun = await services.repository.updateRunState(run.id, {
              ...run.state,
              init_status: "pending",
              last_error: undefined,
            });
            await services.repository.enqueueJob({
              type: "init_run",
              runId: run.id,
              payload: {
                requested_at: new Date().toISOString(),
                retried: true,
              },
            });

            return reply
              .code(202)
              .send({ run: resetRun, messages: [], status: "INIT_REQUEUED" });
          }

          return reply
            .code(202)
            .send({ error: "Run init in progress", run, messages: [], status: "INIT_PENDING" });
        }

        if (run.state.phase === "VOTE_RESOLVING") {
          if (run.state.pending_vote && run.state.last_error) {
            const refreshedRun = await services.repository.updateRunState(run.id, {
              ...run.state,
              last_error: undefined,
            });
            await services.repository.enqueueJob({
              type: "resolve_vote",
              runId: run.id,
              payload: {
                reason: run.state.pending_vote.reason,
                initiated_by: run.state.pending_vote.initiated_by,
                requested_at: new Date().toISOString(),
                retried: true,
              },
            });
            return reply.code(202).send({ run: refreshedRun, messages: [], status: "VOTE_REQUEUED" });
          }

          return reply.code(202).send({ run, messages: [], status: "VOTE_RESOLVING" });
        }

        const scenario = findScenarioOrThrow(services.context.scenarios, run.scenario_id);

        if ((body.action ?? "advance") === "trigger_vote") {
          if (run.state.phase !== "CHAT") {
            return reply.code(409).send({ error: "Cannot trigger vote in current phase", run });
          }

          const pendingVote = makePendingVote(
            "[manual]",
            body.vote_reason ?? "Manual vote trigger",
            scenario.vote_effect,
          );

          const casRun = await services.repository.updateRunCas({
            runId: run.id,
            expectedTurnIndex: run.turn_index,
            nextTurnIndex: run.turn_index + 1,
            nextState: {
              ...run.state,
              phase: "VOTE_RESOLVING",
              pending_vote: pendingVote,
              last_error: undefined,
            },
          });

          if (!casRun) {
            return reply.code(409).send({ error: "Concurrent step conflict. Retry." });
          }

          const messages = await services.repository.appendMessages(run.id, [
            {
              speaker_handle: null,
              content: `Vote started by ${pendingVote.initiated_by}: ${pendingVote.reason}`,
            },
          ]);

          await services.repository.enqueueJob({
            type: "resolve_vote",
            runId: run.id,
            payload: {
              reason: pendingVote.reason,
              initiated_by: pendingVote.initiated_by,
              requested_at: new Date().toISOString(),
            },
          });

          return reply.code(202).send({ run: casRun, messages });
        }

        if (run.state.phase !== "CHAT") {
          return reply.code(409).send({ error: `Unsupported phase for advance: ${run.state.phase}` });
        }

        const players = services.context.playersConfig.players.filter((player) =>
          run.state.selected_handles.includes(player.handle),
        );
        const playerMap = getPlayerMap(players);

        const allMessages = await services.repository.getMessages(run.id);

        let moderatorSelection: string | null | undefined;
        if (run.policy === "moderator") {
          moderatorSelection = await selectModeratorSpeaker({
            apiKey,
            moderatorModel: run.state.moderator_model ?? services.context.appConfig.moderator_model_slug,
            openRouter: services.openRouter,
            messages: allMessages,
            activeHandles: run.state.active_handles,
            players,
            scenario,
          });
        }

        const nextSpeaker = selectNextSpeaker({
          policy: run.policy,
          run,
          messages: allMessages,
          players,
          scenario,
          appConfig: services.context.appConfig,
          moderatorSelection,
        });

        const speaker = playerMap.get(nextSpeaker.handle);
        if (!speaker) {
          return reply.code(500).send({ error: `Speaker ${nextSpeaker.handle} not found` });
        }

        const prompt = buildParticipantPrompt({
          player: speaker,
          scenario,
          appConfig: services.context.appConfig,
          policy: run.policy,
          roster: players,
          messages: allMessages,
          turnIndex: run.turn_index + 1,
        });

        const minTurnsBeforeVote = services.context.appConfig.vote.min_turns_before_vote;
        const voteToolEligibleThisTurn =
          services.context.appConfig.vote.enabled &&
          run.turn_index + 1 >= minTurnsBeforeVote;

        const completion = await services.openRouter.complete(apiKey, {
          model: speaker.model_slug,
          messages: [
            { role: "system", content: prompt.system },
            { role: "user", content: prompt.user },
          ],
          tools: voteToolEligibleThisTurn ? [START_VOTE_TOOL] : undefined,
          tool_choice: voteToolEligibleThisTurn ? "auto" : undefined,
          max_tokens: 180,
          temperature: 0.7,
        });

        let content = normalizeChatTurnContent(completion.content);
        const parsedVoteReason = voteToolEligibleThisTurn ? parseStartVote(completion) : null;
        const startVoteReason = parsedVoteReason;

        if (!content) {
          if (parsedVoteReason) {
            content = `I’m calling for a vote now: ${parsedVoteReason}`;
          } else {
            const retry = await services.openRouter.complete(apiKey, {
              model: speaker.model_slug,
              messages: [
                { role: "system", content: prompt.system },
                {
                  role: "user",
                  content:
                    `${prompt.user}\n\nYour previous reply was empty. Send one short chat message now.`,
                },
              ],
              max_tokens: 140,
              temperature: 0.7,
            });
            content = normalizeChatTurnContent(retry.content);
          }
        }

        if (!content) {
          content = "[No textual response returned by model.]";
        }

        const nextTurnIndex = run.turn_index + 1;
        const shouldEnd = nextTurnIndex >= run.state.max_turns;
        const effectiveVoteReason = startVoteReason;

        const nextPhase: RunState["phase"] =
          effectiveVoteReason && services.context.appConfig.vote.enabled
            ? "VOTE_RESOLVING"
            : shouldEnd
              ? "END"
              : "CHAT";

        const nextState: RunState = {
          ...run.state,
          phase: nextPhase,
          pending_vote:
            effectiveVoteReason && services.context.appConfig.vote.enabled
              ? makePendingVote(speaker.handle, effectiveVoteReason, scenario.vote_effect)
              : run.state.pending_vote,
          last_error: undefined,
        };

        const casRun = await services.repository.updateRunCas({
          runId: run.id,
          expectedTurnIndex: run.turn_index,
          nextTurnIndex,
          nextState,
        });

        if (!casRun) {
          return reply.code(409).send({ error: "Concurrent step conflict. Retry." });
        }

        const messagesToInsert = [
          ...nextSpeaker.notes.map((note) => ({ speaker_handle: null as string | null, content: note })),
          {
            speaker_handle: speaker.handle,
            content,
          },
          ...(effectiveVoteReason
            ? [
                {
                  speaker_handle: null as string | null,
                  content: `Vote started by ${speaker.handle}: ${effectiveVoteReason}`,
                },
              ]
            : []),
        ];

        const insertedMessages = await services.repository.appendMessages(run.id, messagesToInsert);

        if (effectiveVoteReason && services.context.appConfig.vote.enabled) {
          await services.repository.enqueueJob({
            type: "resolve_vote",
            runId: run.id,
            payload: {
              reason: effectiveVoteReason,
              initiated_by: speaker.handle,
              requested_at: new Date().toISOString(),
            },
          });
        }

        return {
          run: casRun,
          messages: insertedMessages,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown error";
        return reply.code(400).send({ error: message });
      }
    },
  );
}

function parseStepBody(input: unknown): StepRunRequest {
  if (!input || typeof input !== "object") {
    return {};
  }

  const body = input as Record<string, unknown>;
  const actionRaw = body.action;
  const action = actionRaw === "advance" || actionRaw === "trigger_vote" ? actionRaw : undefined;
  const voteReason =
    typeof body.vote_reason === "string" && body.vote_reason.trim().length > 0
      ? body.vote_reason.trim()
      : undefined;

  return {
    action,
    vote_reason: voteReason,
  };
}
