import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { DashboardPage } from "./pages/HomePage";
import { LandingPage } from "./pages/LandingPage";
import { RunPage } from "./pages/RunPage";
import { SessionContext } from "./lib/session";
import { RECENT_RUNS_EVENT, readRecentRuns, type RecentRun } from "./lib/recentRuns";

function App() {
  const [openRouterKey, setOpenRouterKey] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [recentRuns, setRecentRuns] = useState<RecentRun[]>([]);
  const location = useLocation();

  useEffect(() => {
    const refresh = () => setRecentRuns(readRecentRuns());
    refresh();

    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === "ethiclab:recent-runs") {
        refresh();
      }
    };

    window.addEventListener("storage", onStorage);
    window.addEventListener(RECENT_RUNS_EVENT, refresh);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(RECENT_RUNS_EVENT, refresh);
    };
  }, []);

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  const nav = useMemo(
    () => [
      { to: "/", label: "Home" },
      { to: "/dashboard", label: "Dashboard" },
    ],
    [],
  );

  return (
    <SessionContext.Provider value={{ openRouterKey, setOpenRouterKey }}>
      <div className="app-shell">
        <header className="topbar">
          <Link to="/" className="brand-mark">
            LLM <span className="brand-accent">Ethic</span>Lab
          </Link>

          <nav className="topbar-nav" aria-label="Primary">
            {nav.map((item) => {
              const active =
                item.to === "/"
                  ? location.pathname === "/"
                  : location.pathname.startsWith(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`nav-link ${active ? "active" : ""}`}
                >
                  {item.label}
                </Link>
              );
            })}
            <button
              type="button"
              className={`nav-link ${drawerOpen ? "active" : ""}`}
              onClick={() => setDrawerOpen((c) => !c)}
            >
              Runs
              {recentRuns.length > 0 && <span className="nav-dot" />}
            </button>
          </nav>
        </header>

        <main className="page-shell">
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/runs/:id" element={<RunPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>

        {/* Drawer backdrop */}
        <div
          className={`drawer-backdrop ${drawerOpen ? "show" : ""}`}
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />

        {/* Recent runs drawer */}
        <aside
          className={`runs-drawer ${drawerOpen ? "open" : ""}`}
          aria-label="Recent runs"
        >
          <div className="runs-drawer-head">
            <h2>Recent Runs</h2>
            <button
              type="button"
              className="drawer-close-btn"
              onClick={() => setDrawerOpen(false)}
            >
              Close
            </button>
          </div>

          {recentRuns.length === 0 ? (
            <p className="drawer-empty">
              No runs yet. Create one from the dashboard.
            </p>
          ) : (
            <div className="drawer-list">
              {recentRuns.map((run, i) => (
                <Link
                  key={run.id}
                  to={`/runs/${run.id}`}
                  className={`drawer-row anim-fade-up delay-${Math.min(i + 1, 8)}`}
                >
                  <p className="drawer-row-title">{run.scenarioTitle}</p>
                  <p className="drawer-row-id">{run.id}</p>
                  <p className="drawer-row-time">{formatTime(run.createdAt)}</p>
                </Link>
              ))}
            </div>
          )}
        </aside>
      </div>
    </SessionContext.Provider>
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

export default App;
