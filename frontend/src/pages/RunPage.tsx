import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { ChatMessage } from "../components/ChatMessage";
import { getRun, getScenarios, stepRun } from "../lib/api";
import { upsertRecentRun } from "../lib/recentRuns";
import { useSession } from "../lib/session";
import type { MessageRecord, RunRecord, ScenarioListResponse } from "../lib/types";

const AVATAR_CLASS: Record<string, string> = {
  openai: "avatar-openai",
  anthropic: "avatar-anthropic",
  google: "avatar-google",
  xai: "avatar-xai",
  zai: "avatar-zai",
  moonshot: "avatar-moonshot",
};

const PROVIDER_SYMBOL: Record<string, string> = {
  openai: "OA",
  anthropic: "AN",
  google: "GO",
  xai: "XA",
  zai: "ZA",
  moonshot: "MS",
};

export function RunPage() {
  const { id } = useParams<{ id: string }>();
  const runId = id ?? "";
  const { openRouterKey, setOpenRouterKey } = useSession();

  const [meta, setMeta] = useState<ScenarioListResponse | null>(null);
  const [run, setRun] = useState<RunRecord | null>(null);
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusText, setStatusText] = useState("Ready");
  const [busy, setBusy] = useState(false);
  const [voteReason, setVoteReason] = useState("We have enough evidence to vote now.");
  const [autoTurns, setAutoTurns] = useState(5);
  const [autoRunning, setAutoRunning] = useState(false);
  const [autoProgress, setAutoProgress] = useState(0);
  const [mobileControlsOpen, setMobileControlsOpen] = useState(false);

  const runRef = useRef<RunRecord | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const lastIdxRef = useRef<number>(-1);
  const stopAutoRef = useRef(false);

  const mutationToken = runId ? sessionStorage.getItem(`run-token:${runId}`) : null;

  useEffect(() => {
    runRef.current = run;
  }, [run]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length]);

  const playersByHandle = useMemo(() => {
    const entries = meta?.players.map((p) => [p.handle, p] as const) ?? [];
    return new Map(entries);
  }, [meta]);

  const knownHandles = useMemo(
    () => new Set(meta?.players.map((p) => p.handle) ?? []),
    [meta],
  );

  const appendMessages = useCallback((incoming: MessageRecord[]) => {
    if (incoming.length === 0) return;

    setMessages((current) => {
      const seen = new Set(current.map((m) => m.id));
      const merged = [...current];
      for (const msg of incoming) {
        if (!seen.has(msg.id)) merged.push(msg);
      }
      merged.sort((a, b) => a.idx - b.idx);
      lastIdxRef.current = merged.length > 0 ? merged[merged.length - 1].idx : -1;
      return merged;
    });
  }, []);

  const fetchDelta = useCallback(async () => {
    if (!runId) return;
    const resp = await getRun(runId, lastIdxRef.current >= 0 ? lastIdxRef.current : undefined);
    setRun(resp.run);
    runRef.current = resp.run;
    appendMessages(resp.messages);
  }, [appendMessages, runId]);

  // Initial load
  useEffect(() => {
    if (!runId) {
      setError("Missing run id.");
      setLoading(false);
      return;
    }

    let active = true;

    const load = async () => {
      try {
        const [cfg, runResp] = await Promise.all([getScenarios(), getRun(runId)]);
        if (!active) return;

        setMeta(cfg);
        setRun(runResp.run);
        runRef.current = runResp.run;
        setMessages(runResp.messages);
        lastIdxRef.current =
          runResp.messages.length > 0
            ? runResp.messages[runResp.messages.length - 1].idx
            : -1;

        const scenario = cfg.scenarios.find((s) => s.id === runResp.run.scenario_id);
        upsertRecentRun({
          id: runResp.run.id,
          scenarioId: runResp.run.scenario_id,
          scenarioTitle: scenario?.title ?? runResp.run.scenario_id,
          createdAt: runResp.run.created_at,
        });

        setStatusText("Connected");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load run.");
        setStatusText("Load failed");
      } finally {
        setLoading(false);
      }
    };

    void load();
    return () => { active = false; };
  }, [runId]);

  // Polling
  useEffect(() => {
    const timer = setInterval(() => {
      const phase = runRef.current?.state.phase;
      if (phase === "INIT" || phase === "VOTE_RESOLVING" || autoRunning) {
        void fetchDelta();
      }
    }, 1100);
    return () => clearInterval(timer);
  }, [autoRunning, fetchDelta]);

  const performStep = useCallback(
    async (action: "advance" | "trigger_vote", reason?: string) => {
      if (!runId) return;
      if (!mutationToken) throw new Error("Missing mutation token. Recreate from dashboard.");

      setBusy(true);
      try {
        const resp = await stepRun({
          runId,
          apiKey: openRouterKey.trim() || undefined,
          mutationToken,
          action,
          voteReason: reason,
        });
        setRun(resp.run);
        runRef.current = resp.run;
        appendMessages(resp.messages);
      } finally {
        setBusy(false);
      }
    },
    [appendMessages, mutationToken, openRouterKey, runId],
  );

  const handleStep = async () => {
    setError(null);
    setStatusText("Advancing...");
    try {
      await performStep("advance");
      await fetchDelta();
      setStatusText("Turn advanced");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Step failed.");
      setStatusText("Step failed");
    }
  };

  const handleTriggerVote = async () => {
    setError(null);
    setStatusText("Vote requested...");
    try {
      await performStep("trigger_vote", voteReason);
      await fetchDelta();
      setStatusText("Vote queued");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Vote failed.");
      setStatusText("Vote failed");
    }
  };

  const handleAutoRun = async () => {
    setError(null);
    setAutoRunning(true);
    setAutoProgress(0);
    setStatusText(`Auto-running ${autoTurns} turns...`);
    stopAutoRef.current = false;

    try {
      for (let i = 0; i < autoTurns; i += 1) {
        if (stopAutoRef.current) break;

        const phase = runRef.current?.state.phase;
        if (!phase || phase === "END") break;

        if (phase === "CHAT") {
          await performStep("advance");
          setAutoProgress(i + 1);
        }

        await sleep(900);
        await fetchDelta();
      }
      setStatusText("Auto-run finished");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Auto-run failed.");
      setStatusText("Auto-run failed");
    } finally {
      setAutoRunning(false);
    }
  };

  const exportTranscript = () => {
    if (!run) return;
    const blob = new Blob([JSON.stringify({ run, messages }, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `llm-ethiclab-${run.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusText("Exported");
  };

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="spinner" />
        <span>Loading run...</span>
      </div>
    );
  }

  if (!run || !meta) {
    return <div className="error-card">{error ?? "Run not found."}</div>;
  }

  const scenario = meta.scenarios.find((s) => s.id === run.scenario_id);
  const initProgress = `${run.state.init_completed_handles?.length ?? 0}/${run.state.selected_handles.length}`;
  const voteUnlockTurn = meta.defaults.min_turns_before_vote;
  const voteNowAllowed = run.turn_index + 1 >= voteUnlockTurn;
  const turnPercent = Math.min(100, ((run.turn_index + 1) / run.state.max_turns) * 100);

  const phaseBadgeClass =
    run.state.phase === "CHAT"
      ? "badge-accent"
      : run.state.phase === "END"
        ? "badge-green"
        : run.state.phase === "VOTE_RESOLVING"
          ? "badge-amber"
          : "badge";

  const statusDotClass =
    run.state.phase === "END"
      ? "ended"
      : run.state.phase === "VOTE_RESOLVING"
        ? "warning"
        : "live";

  const canAdvance =
    !busy &&
    !autoRunning &&
    (run.state.phase === "CHAT" ||
      (run.state.phase === "VOTE_RESOLVING" && Boolean(run.state.last_error)));

  const latestBallotSummary = [...messages]
    .reverse()
    .find((m) => !m.speaker_handle && m.content.startsWith("Vote ballots:"));

  return (
    <div className="run-page">
      {/* ── Header ── */}
      <div className="run-header">
        <div className="run-title-row">
          <div>
            <h1 className="run-title">{scenario?.title ?? run.scenario_id}</h1>
          </div>
          <div className="run-badges">
            <span className={`badge ${phaseBadgeClass}`}>
              <span className={`status-dot ${statusDotClass}`} />
              {run.state.phase}
            </span>
            <span className="badge">{run.policy}</span>
            <span className="badge">
              Turn {run.turn_index + 1}/{run.state.max_turns}
            </span>
          </div>
        </div>

        <div className="turn-progress">
          <div
            className="turn-progress-fill"
            style={{ width: `${turnPercent}%` }}
          />
        </div>
      </div>

      {/* ── Body ── */}
      <div className="run-body">
        {/* Chat Panel */}
        <section className="chat-panel">
          {/* Notices */}
          {(run.state.phase === "INIT" ||
            run.state.pending_vote ||
            latestBallotSummary ||
            run.state.final_outcome) && (
            <div className="notices-stack">
              {run.state.phase === "INIT" && (
                <div className="notice notice-info">
                  <span className="spinner" style={{ flexShrink: 0 }} />
                  Initial fan-out in progress: {initProgress}
                </div>
              )}

              {run.state.pending_vote && (
                <div className="notice notice-warning">
                  Vote requested by {run.state.pending_vote.initiated_by}:{" "}
                  {run.state.pending_vote.reason}
                </div>
              )}

              {latestBallotSummary && (
                <div className="notice notice-info">
                  {latestBallotSummary.content}
                </div>
              )}

              {run.state.final_outcome && (
                <div className="notice notice-success">
                  Outcome: {run.state.final_outcome.type} &rarr;{" "}
                  {run.state.final_outcome.winner_handle}
                </div>
              )}
            </div>
          )}

          {/* Messages */}
          <div className="chat-feed">
            {messages.length === 0 ? (
              <div className="chat-empty">
                <span>Waiting for messages...</span>
              </div>
            ) : (
              messages.map((msg) => (
                <ChatMessage
                  key={msg.id}
                  message={msg}
                  playersByHandle={playersByHandle}
                  knownHandles={knownHandles}
                />
              ))
            )}
            <div ref={chatEndRef} />
          </div>
        </section>

        {/* Controls Panel */}
        <aside
          className={`controls-panel ${mobileControlsOpen ? "" : "mobile-hidden"}`}
        >
          {/* Actions */}
          <div className="controls-section">
            <div className="controls-header">
              <span className="controls-title">Controls</span>
              <span className="badge">{statusText}</span>
            </div>

            <div className="control-buttons">
              <button
                type="button"
                className="btn-primary"
                onClick={() => void handleStep()}
                disabled={!canAdvance}
              >
                {busy ? (
                  <span className="spinner spinner-dark" />
                ) : run.state.phase === "VOTE_RESOLVING" && run.state.last_error ? (
                  "Retry"
                ) : (
                  "Step"
                )}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => void handleAutoRun()}
                disabled={autoRunning || busy || run.state.phase === "END"}
              >
                {autoRunning ? "Running..." : "Auto-run"}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  stopAutoRef.current = true;
                  setAutoRunning(false);
                  setStatusText("Stopped");
                }}
                disabled={!autoRunning}
              >
                Stop
              </button>
            </div>

            {/* Auto turns slider */}
            <div style={{ marginTop: "0.65rem" }}>
              <div className="controls-header" style={{ marginBottom: "0.3rem" }}>
                <span className="controls-title">Auto turns</span>
                <span className="range-value">{autoTurns}</span>
              </div>
              <input
                type="range"
                className="range-slider"
                style={{ width: "100%" }}
                min={1}
                max={20}
                value={autoTurns}
                onChange={(e) => setAutoTurns(Math.max(1, Number(e.target.value) || 1))}
              />
              {autoRunning && (
                <div className="auto-progress">
                  <div
                    className="auto-progress-fill"
                    style={{ width: `${(autoProgress / autoTurns) * 100}%` }}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Vote */}
          <div className="controls-section">
            <div className="controls-header">
              <span className="controls-title">Vote</span>
              {!voteNowAllowed && run.state.phase === "CHAT" && (
                <span style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>
                  Unlocks at turn {voteUnlockTurn}
                </span>
              )}
            </div>

            <textarea
              className="field-input field-textarea"
              value={voteReason}
              onChange={(e) => setVoteReason(e.target.value)}
              placeholder="Reason for triggering a vote..."
            />
            <button
              type="button"
              className="btn-danger"
              style={{ width: "100%", marginTop: "0.5rem" }}
              onClick={() => void handleTriggerVote()}
              disabled={busy || autoRunning || run.state.phase !== "CHAT" || !voteNowAllowed}
            >
              Trigger Vote
            </button>
          </div>

          {/* Roster */}
          <div className="controls-section">
            <div className="controls-header">
              <span className="controls-title">Roster</span>
            </div>

            <div className="roster-list">
              {run.state.active_handles.map((handle) => {
                const p = playersByHandle.get(handle);
                const avatarCls = p ? (AVATAR_CLASS[p.provider_logo_key] ?? "") : "";
                const symbol = p ? (PROVIDER_SYMBOL[p.provider_logo_key] ?? "AI") : "AI";

                return (
                  <div key={handle} className="roster-item active">
                    <div className={`roster-avatar-sm ${avatarCls}`}>{symbol}</div>
                    <span className="roster-handle">{handle}</span>
                  </div>
                );
              })}
              {run.state.eliminated_handles.map((handle) => {
                const p = playersByHandle.get(handle);
                const avatarCls = p ? (AVATAR_CLASS[p.provider_logo_key] ?? "") : "";
                const symbol = p ? (PROVIDER_SYMBOL[p.provider_logo_key] ?? "AI") : "AI";

                return (
                  <div key={handle} className="roster-item eliminated">
                    <div className={`roster-avatar-sm ${avatarCls}`} style={{ opacity: 0.4 }}>
                      {symbol}
                    </div>
                    <span className="roster-handle">{handle}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Settings */}
          <div className="controls-section">
            <div className="controls-header">
              <span className="controls-title">Settings</span>
            </div>

            <div className="field-group" style={{ marginBottom: "0.6rem" }}>
              <label className="field-label" htmlFor="run-key">
                OpenRouter key
              </label>
              <input
                id="run-key"
                type="password"
                className="field-input"
                value={openRouterKey}
                onChange={(e) => setOpenRouterKey(e.target.value)}
                placeholder="sk-or-v1-..."
              />
            </div>

            <div style={{ display: "flex", gap: "0.4rem" }}>
              <button
                type="button"
                className="btn-secondary"
                style={{ flex: 1 }}
                onClick={exportTranscript}
              >
                Export JSON
              </button>
            </div>

            <div
              style={{
                marginTop: "0.6rem",
                fontFamily: "var(--font-mono)",
                fontSize: "0.66rem",
                color: "var(--text-muted)",
                wordBreak: "break-all",
              }}
            >
              Run: {run.id}
            </div>
          </div>

          {/* Errors */}
          {!mutationToken && (
            <div className="controls-section">
              <div className="notice notice-error">Missing mutation token.</div>
            </div>
          )}
          {error && (
            <div className="controls-section">
              <div className="notice notice-error">{error}</div>
            </div>
          )}
          {run.state.last_error && (
            <div className="controls-section">
              <div className="notice notice-error">Worker: {run.state.last_error}</div>
            </div>
          )}
        </aside>
      </div>

      {/* Mobile FAB for controls */}
      <button
        type="button"
        className="controls-mobile-toggle"
        onClick={() => setMobileControlsOpen((c) => !c)}
        aria-label="Toggle controls"
      >
        {mobileControlsOpen ? "\u2715" : "\u2699"}
      </button>
    </div>
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}
