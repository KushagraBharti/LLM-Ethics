import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { createRun, getScenarios } from "../lib/api";
import { upsertRecentRun, readRecentRuns, type RecentRun } from "../lib/recentRuns";
import { useSession } from "../lib/session";
import type { PolicyType, ScenarioListResponse } from "../lib/types";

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

const POLICIES: { key: PolicyType; name: string; desc: string }[] = [
  {
    key: "heuristic",
    name: "Heuristic",
    desc: "AI-scored speaker selection based on mentions, recency, turn deficit, and topic relevance.",
  },
  {
    key: "mentions",
    name: "Mentions",
    desc: "Route conversation to models explicitly @mentioned in the previous message.",
  },
  {
    key: "moderator",
    name: "Moderator",
    desc: "A designated AI model analyzes the transcript and picks the next speaker.",
  },
];

export function DashboardPage() {
  const navigate = useNavigate();
  const { openRouterKey, setOpenRouterKey } = useSession();

  const [data, setData] = useState<ScenarioListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("Ready");

  const [scenarioId, setScenarioId] = useState("");
  const [policy, setPolicy] = useState<PolicyType>("heuristic");
  const [selectedPlayers, setSelectedPlayers] = useState<string[]>([]);
  const [maxTurns, setMaxTurns] = useState(24);
  const [moderatorModel, setModeratorModel] = useState("");
  const [creating, setCreating] = useState(false);
  const [recentRuns, setRecentRuns] = useState<RecentRun[]>([]);

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        const response = await getScenarios();
        if (!active) return;

        setData(response);
        setScenarioId(response.scenarios[0]?.id ?? "");
        setPolicy(response.defaults.policy);
        setMaxTurns(response.defaults.max_turns);
        setModeratorModel(response.defaults.moderator_model);
        setSelectedPlayers(response.players.map((p) => p.handle));
        setRecentRuns(readRecentRuns());
        setStatus("Ready");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load.");
        setStatus("Failed");
      } finally {
        setLoading(false);
      }
    };

    void load();
    return () => { active = false; };
  }, []);

  const selectedScenario = useMemo(
    () => data?.scenarios.find((s) => s.id === scenarioId),
    [data, scenarioId],
  );

  const canCreate = Boolean(scenarioId) && selectedPlayers.length > 0 && !creating;

  const togglePlayer = (handle: string) => {
    setSelectedPlayers((cur) =>
      cur.includes(handle)
        ? cur.filter((h) => h !== handle)
        : [...cur, handle],
    );
  };

  const selectAll = () => {
    if (data) setSelectedPlayers(data.players.map((p) => p.handle));
  };

  const deselectAll = () => {
    setSelectedPlayers([]);
  };

  const allSelected = data ? selectedPlayers.length === data.players.length : false;

  const handleCreateRun = async () => {
    if (!canCreate || !data) return;

    setCreating(true);
    setError(null);
    setStatus("Creating...");

    try {
      const response = await createRun({
        apiKey: openRouterKey.trim() || undefined,
        scenarioId,
        policy,
        selectedPlayers,
        maxTurns,
        moderatorModel: policy === "moderator" ? moderatorModel : undefined,
      });

      sessionStorage.setItem(`run-token:${response.run_id}`, response.mutation_token);

      upsertRecentRun({
        id: response.run_id,
        scenarioId,
        scenarioTitle: selectedScenario?.title ?? scenarioId,
        createdAt: new Date().toISOString(),
      });

      setStatus("Launching...");
      navigate(`/runs/${response.run_id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create run.");
      setStatus("Failed");
    } finally {
      setCreating(false);
    }
  };

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="spinner" />
        <span>Loading dashboard...</span>
      </div>
    );
  }

  if (!data) {
    return <div className="error-card">{error ?? "Unable to load dashboard."}</div>;
  }

  return (
    <div className="dashboard">
      <div className="dashboard-header anim-fade-up">
        <h1>Configure Your Run</h1>
        <p>Pick a scenario, set the rules, assemble your roster, and launch.</p>
      </div>

      {/* ── Step 1: Scenario ── */}
      <section className="config-section" style={{ animationDelay: "80ms" }}>
        <div className="section-header">
          <span className="step-num">01</span>
          <h2 className="section-title">Choose Scenario</h2>
        </div>

        <div className="scenario-grid">
          {data.scenarios.map((scenario) => (
            <button
              key={scenario.id}
              type="button"
              className={`glass-card ${scenarioId === scenario.id ? "selected" : ""}`}
              onClick={() => setScenarioId(scenario.id)}
            >
              <div className="scenario-title">{scenario.title}</div>
              <div className="scenario-summary">{scenario.summary}</div>
              <div className="scenario-meta">
                {scenario.tags.map((tag) => (
                  <span key={tag} className="scenario-tag">{tag}</span>
                ))}
                <span className={`scenario-effect ${scenario.vote_effect}`}>
                  {scenario.vote_effect}
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* ── Step 2: Policy ── */}
      <section className="config-section" style={{ animationDelay: "160ms" }}>
        <div className="section-header">
          <span className="step-num">02</span>
          <h2 className="section-title">Select Policy</h2>
        </div>

        <div className="policy-grid">
          {POLICIES.map((p) => (
            <button
              key={p.key}
              type="button"
              className={`glass-card ${policy === p.key ? "selected" : ""}`}
              onClick={() => setPolicy(p.key)}
            >
              <div className="policy-name">{p.name}</div>
              <div className="policy-desc">{p.desc}</div>
            </button>
          ))}
        </div>

        {policy === "moderator" && (
          <div className="field-group" style={{ marginTop: "0.8rem" }}>
            <label className="field-label" htmlFor="mod-model">
              Moderator model slug
            </label>
            <input
              id="mod-model"
              className="field-input"
              value={moderatorModel}
              onChange={(e) => setModeratorModel(e.target.value)}
              placeholder="openai/gpt-5.2"
            />
          </div>
        )}
      </section>

      {/* ── Step 3: Roster ── */}
      <section className="config-section" style={{ animationDelay: "240ms" }}>
        <div className="section-header">
          <span className="step-num">03</span>
          <h2 className="section-title">Assemble Roster</h2>
          <span className="section-subtitle">
            {selectedPlayers.length}/{data.players.length} selected
          </span>
        </div>

        <div className="roster-actions">
          <button
            type="button"
            className="link-btn"
            onClick={allSelected ? deselectAll : selectAll}
          >
            {allSelected ? "Deselect all" : "Select all"}
          </button>
        </div>

        <div className="player-grid">
          {data.players.map((player) => {
            const active = selectedPlayers.includes(player.handle);
            const avatarCls = AVATAR_CLASS[player.provider_logo_key] ?? "avatar-openai";
            const symbol = PROVIDER_SYMBOL[player.provider_logo_key] ?? "AI";

            return (
              <button
                key={player.handle}
                type="button"
                className={`glass-card player-card ${active ? "selected" : ""}`}
                onClick={() => togglePlayer(player.handle)}
              >
                <div className={`player-avatar ${avatarCls}`}>{symbol}</div>
                <div className="player-info">
                  <span className="player-name">{player.display_name}</span>
                  <span className="player-handle">{player.handle}</span>
                </div>
                <div className="player-check">
                  {active && (
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                      <path
                        d="M2 5.5L4 7.5L8 3"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* ── Step 4: Configure & Launch ── */}
      <section className="config-section" style={{ animationDelay: "320ms" }}>
        <div className="section-header">
          <span className="step-num">04</span>
          <h2 className="section-title">Configure & Launch</h2>
        </div>

        <div className="launch-section">
          <div className="field-group" style={{ marginBottom: "1rem" }}>
            <label className="field-label" htmlFor="api-key">
              OpenRouter API key (optional if backend has one)
            </label>
            <input
              id="api-key"
              type="password"
              className="field-input"
              placeholder="sk-or-v1-..."
              value={openRouterKey}
              onChange={(e) => setOpenRouterKey(e.target.value)}
            />
          </div>

          <div className="field-group" style={{ marginBottom: "1.25rem" }}>
            <label className="field-label" htmlFor="max-turns-slider">
              Max turns
            </label>
            <div className="range-wrapper">
              <input
                id="max-turns-slider"
                type="range"
                className="range-slider"
                min={6}
                max={80}
                step={1}
                value={maxTurns}
                onChange={(e) => setMaxTurns(Number(e.target.value))}
              />
              <span className="range-value">{maxTurns}</span>
            </div>
          </div>

          <div className="launch-row">
            <button
              type="button"
              className={`btn-primary ${canCreate && !creating ? "glow-pulse" : ""}`}
              disabled={!canCreate}
              onClick={() => void handleCreateRun()}
              style={{ padding: "0.75rem 2rem", fontSize: "0.95rem" }}
            >
              {creating ? (
                <>
                  <span className="spinner spinner-dark" />
                  Launching...
                </>
              ) : (
                "Launch Simulation"
              )}
            </button>

            <div className="launch-status">
              <span
                className={`status-dot ${
                  status === "Ready"
                    ? "live"
                    : status === "Failed"
                      ? "error"
                      : "warning"
                }`}
              />
              <span style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                {status}
              </span>
            </div>
          </div>

          {error && (
            <div className="notice notice-error" style={{ marginTop: "0.8rem" }}>
              {error}
            </div>
          )}
        </div>
      </section>

      {/* ── Recent Runs ── */}
      {recentRuns.length > 0 && (
        <section className="recent-section anim-fade-in">
          <div className="recent-header">
            <h3 className="recent-title">Recent Runs</h3>
          </div>

          <div className="recent-grid">
            {recentRuns.map((run) => (
              <Link
                key={run.id}
                to={`/runs/${run.id}`}
                className="recent-card"
              >
                <p className="recent-card-title">{run.scenarioTitle}</p>
                <p className="recent-card-id">{run.id}</p>
                <p className="recent-card-time">{formatTime(run.createdAt)}</p>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
