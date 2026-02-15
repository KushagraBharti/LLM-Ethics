import {
  buildParticipantPrompt,
  normalizeChatTurnContent,
} from "../../orchestration/state-machine";
import type { Services } from "../../services";

export async function handleInitRunJob(services: Services, runId: string): Promise<void> {
  const run = await services.repository.getRun(runId);
  if (!run) {
    return;
  }

  if (run.state.phase === "END" || run.state.init_status === "done") {
    return;
  }

  const apiKey = services.keyVault.get(run.id) ?? services.env.OPENROUTER_API_KEY ?? null;
  if (!apiKey) {
    throw new Error(
      "OpenRouter key unavailable for init_run. Provide X-OpenRouter-Key or set OPENROUTER_API_KEY in backend .env.",
    );
  }

  const scenario = services.context.scenarios.find((entry) => entry.id === run.scenario_id);
  if (!scenario) {
    throw new Error(`Scenario not found for run: ${run.scenario_id}`);
  }

  const allPlayers = services.context.playersConfig.players;
  const selectedPlayers = allPlayers.filter((player) =>
    run.state.selected_handles.includes(player.handle),
  );
  const playersByHandle = new Map(selectedPlayers.map((player) => [player.handle, player]));

  let mutableRun = run;
  if (mutableRun.state.init_status !== "running") {
    mutableRun = await services.repository.updateRunState(mutableRun.id, {
      ...mutableRun.state,
      init_status: "running",
      phase: "INIT",
      last_error: undefined,
    });
  }

  const existingMessages = await services.repository.getMessages(mutableRun.id);
  const existingSpeakers = new Set(
    existingMessages
      .map((message) => message.speaker_handle)
      .filter(
        (speaker): speaker is string =>
          typeof speaker === "string" && mutableRun.state.selected_handles.includes(speaker),
      ),
  );
  const completed = new Set([...(mutableRun.state.init_completed_handles ?? []), ...existingSpeakers]);
  const pendingHandles = mutableRun.state.selected_handles.filter((handle) => !completed.has(handle));

  if (pendingHandles.length > 0) {
    // INIT is a broadcast fan-out: every model gets the same scenario context.
    // We emit each message as soon as that model returns so UI can stream progress.
    const pendingTasks = new Map(
      pendingHandles.map((handle) => [
        handle,
        (async () => {
          const player = playersByHandle.get(handle);
          if (!player) {
            return null;
          }

          const prompt = buildParticipantPrompt({
            player,
            scenario,
            appConfig: services.context.appConfig,
            policy: mutableRun.policy,
            roster: selectedPlayers,
            messages: [],
            turnIndex: 0,
          });

          const completion = await services.openRouter.complete(apiKey, {
            model: player.model_slug,
            messages: [
              { role: "system", content: prompt.system },
              { role: "user", content: prompt.user },
            ],
            max_tokens: 180,
            temperature: 0.7,
          });

          let normalized = normalizeChatTurnContent(completion.content);
          if (!normalized) {
            const retry = await services.openRouter.complete(apiKey, {
              model: player.model_slug,
              messages: [
                { role: "system", content: prompt.system },
                {
                  role: "user",
                  content:
                    `${prompt.user}\n\nYour previous reply was empty. Reply now with one short group-chat message.`,
                },
              ],
              max_tokens: 140,
              temperature: 0.7,
            });
            normalized = normalizeChatTurnContent(retry.content);
          }

          return {
            handle: player.handle,
            content: normalized || "[No textual response returned by model.]",
          };
        })(),
      ]),
    );

    while (pendingTasks.size > 0) {
      const raced = await Promise.race(
        [...pendingTasks.entries()].map(([handle, task]) =>
          task.then(
            (result) => ({ handle, result, error: null as Error | null }),
            (error: unknown) => ({
              handle,
              result: null as { handle: string; content: string } | null,
              error: error instanceof Error ? error : new Error("Unknown init task error"),
            }),
          ),
        ),
      );

      pendingTasks.delete(raced.handle);
      if (raced.error) {
        throw raced.error;
      }

      if (raced.result) {
        await services.repository.appendMessages(mutableRun.id, [
          {
            speaker_handle: raced.result.handle,
            content: raced.result.content,
          },
        ]);
        completed.add(raced.result.handle);
        mutableRun = await services.repository.updateRunState(mutableRun.id, {
          ...mutableRun.state,
          init_completed_handles: [...completed],
          init_status: "running",
          phase: "INIT",
          last_error: undefined,
        });
      }
    }
  }

  await services.repository.updateRunState(mutableRun.id, {
    ...mutableRun.state,
    phase: "CHAT",
    init_status: "done",
    init_completed_handles: [...completed],
    last_error: undefined,
  });
}
