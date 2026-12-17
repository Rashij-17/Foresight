import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  BookOpen,
  BrainCircuit,
  CalendarClock,
  CheckCircle2,
  Compass,
  FileCode2,
  Link2,
  Map,
  Menu,
  MessageSquareCode,
  Moon,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sun,
  X,
  AlertTriangle,
} from "lucide-react";
import { fetchApiHealth, type HealthResponse } from "./api/health";
import { NAV_ITEMS, type NavSectionId } from "./types/navigation";

const ICON_MAP: Record<NavSectionId, typeof Activity> = {
  overview: Activity,
  submissions: FileCode2,
  mistakes: BrainCircuit,
  knowledge: Map,
  recommendations: Compass,
  revision: CalendarClock,
  mentor: MessageSquareCode,
  integrations: Link2,
  settings: Settings,
};

export function App() {
  const [activeNav, setActiveNav] = useState<NavSectionId>("overview");
  const [darkMode, setDarkMode] = useState<boolean>(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthLoading, setHealthLoading] = useState<boolean>(true);
  const [healthError, setHealthError] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [darkMode]);

  const loadHealth = useCallback(async () => {
    const controller = new AbortController();
    setHealthLoading(true);
    setHealthError(null);

    try {
      const data = await fetchApiHealth(controller.signal);
      setHealth(data);
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setHealth(null);
        setHealthError(
          err instanceof Error
            ? err.message
            : "Unable to reach Django backend at /api/health/."
        );
      }
    } finally {
      setHealthLoading(false);
    }

    return () => controller.abort();
  }, []);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  const activeItem = NAV_ITEMS.find((item) => item.id === activeNav) ?? NAV_ITEMS[0];

  return (
    <div
      className="min-h-screen flex"
      style={{ backgroundColor: "var(--bg-canvas)", color: "var(--text-primary)" }}
    >
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-20 bg-black/50 lg:hidden"
        />
      )}

      {/* Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 w-64 transform transition-transform duration-150 lg:static lg:translate-x-0 flex flex-col border-r ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div
          className="h-16 px-5 flex items-center justify-between border-b"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div>
            <span className="text-base font-semibold tracking-tight">Foresight</span>
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              Coding Intelligence
            </p>
          </div>
          <button
            type="button"
            className="lg:hidden p-1.5 rounded-md"
            aria-label="Close sidebar"
            onClick={() => setMobileMenuOpen(false)}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = ICON_MAP[item.id];
            const isActive = item.id === activeNav;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveNav(item.id);
                  setMobileMenuOpen(false);
                }}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors text-left"
                style={{
                  backgroundColor: isActive ? "var(--accent-soft)" : "transparent",
                  color: isActive ? "var(--accent-primary)" : "var(--text-secondary)",
                }}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div
          className="p-4 border-t text-xs space-y-1"
          style={{
            borderColor: "var(--border-subtle)",
            color: "var(--text-secondary)",
          }}
        >
          <div className="flex items-center gap-1.5 font-medium">
            <ShieldCheck className="w-3.5 h-3.5 text-indigo-400" />
            <span>Zero-Paid-API Core</span>
          </div>
          <p>Phase 1 Foundation</p>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        <header
          className="h-16 px-4 sm:px-6 flex items-center justify-between border-b"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="lg:hidden p-2 rounded-md border"
              style={{ borderColor: "var(--border-subtle)" }}
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
            >
              <Menu className="w-4 h-4" />
            </button>
            <div>
              <h1 className="text-base sm:text-lg font-semibold">{activeItem.label}</h1>
              <p className="text-xs hidden sm:block" style={{ color: "var(--text-secondary)" }}>
                Learn from your past. Code better in the future.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setDarkMode((prev) => !prev)}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-primary)",
            }}
            aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
          >
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{darkMode ? "Light" : "Dark"}</span>
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto space-y-6">
          {activeNav === "overview" ? (
            <>
              {/* Live Backend Health Panel */}
              <section
                className="rounded-xl border p-5 space-y-4"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold">Backend Health Status</h2>
                    <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
                      Live verification of Django REST API &amp; SQLite database connectivity (
                      <code>GET /api/health/</code>)
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => void loadHealth()}
                    disabled={healthLoading}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white disabled:opacity-60"
                    style={{ backgroundColor: "var(--accent-primary)" }}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${healthLoading ? "animate-spin" : ""}`} />
                    <span>{healthLoading ? "Checking..." : "Re-check"}</span>
                  </button>
                </div>

                {healthLoading && !health && !healthError && (
                  <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
                    Checking backend service...
                  </p>
                )}

                {healthError && (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-sm">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-medium text-amber-300">Backend Unreachable</p>
                      <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
                        {healthError}. Start the Django server with{" "}
                        <code>python manage.py runserver</code> inside <code>backend/</code>.
                      </p>
                    </div>
                  </div>
                )}

                {health && (
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div
                      className="rounded-lg border p-3"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        borderColor: "var(--border-subtle)",
                      }}
                    >
                      <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                        API Status
                      </p>
                      <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold">
                        <CheckCircle2
                          className={`w-4 h-4 ${
                            health.status === "ok" ? "text-emerald-400" : "text-amber-400"
                          }`}
                        />
                        <span className="uppercase">{health.status}</span>
                      </div>
                    </div>

                    <div
                      className="rounded-lg border p-3"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        borderColor: "var(--border-subtle)",
                      }}
                    >
                      <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                        Database
                      </p>
                      <p className="mt-1 text-sm font-semibold uppercase">{health.database}</p>
                    </div>

                    <div
                      className="rounded-lg border p-3"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        borderColor: "var(--border-subtle)",
                      }}
                    >
                      <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                        Active Build Phase
                      </p>
                      <p className="mt-1 text-sm font-semibold">Phase {health.phase}</p>
                    </div>

                    <div
                      className="rounded-lg border p-3"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        borderColor: "var(--border-subtle)",
                      }}
                    >
                      <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                        Intelligence Mode
                      </p>
                      <p className="mt-1 text-sm font-semibold">{health.ai_mode}</p>
                    </div>
                  </div>
                )}
              </section>

              {/* Honest Phase 1 Architecture Summary */}
              <section
                className="rounded-xl border p-5 space-y-3"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <div className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-indigo-400" />
                  <h2 className="text-sm font-semibold">Phase 1 Workspace Initialized</h2>
                </div>
                <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  No synthetic submissions or placeholder charts are displayed here. Analytics,
                  mistake recurrence trends, and problem recommendations populate only after real
                  authentication (Phase 2), Codeforces/manual ingestion (Phase 3), and C++ static
                  analysis (Phase 5) are implemented.
                </p>
              </section>
            </>
          ) : (
            <section
              className="rounded-xl border p-6 space-y-3"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <p
                className="text-xs font-medium uppercase tracking-wider"
                style={{ color: "var(--accent-primary)" }}
              >
                Scheduled for {activeItem.plannedPhase}
              </p>
              <h2 className="text-base font-semibold">{activeItem.label}</h2>
              <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
                {activeItem.summary}
              </p>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
