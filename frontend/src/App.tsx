import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BookOpen,
  BrainCircuit,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  FileCode2,
  Link2,
  LogOut,
  Map,
  Menu,
  MessageSquareCode,
  Moon,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import { fetchMe, logoutUser } from "./api/auth";
import { clearStoredTokens, getStoredTokens } from "./api/client";
import { fetchApiHealth, type HealthResponse } from "./api/health";
import { AuthScreen } from "./components/AuthScreen";
import { IntegrationsView } from "./components/IntegrationsView";
import { MistakeIntelligenceView } from "./components/MistakeIntelligenceView";
import { OnboardingWizard } from "./components/OnboardingWizard";
import { OverviewAnalytics } from "./components/OverviewAnalytics";
import { SettingsView } from "./components/SettingsView";
import { SubmissionsView } from "./components/SubmissionsView";
import type { AuthUser, UserProfile } from "./types/auth";
import { NAV_ITEMS, type NavSectionId } from "./types/navigation";
import type { PlatformId } from "./types/submissions";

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
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);

  const [sessionLoading, setSessionLoading] = useState<boolean>(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthLoading, setHealthLoading] = useState<boolean>(true);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [importerPlatform, setImporterPlatform] = useState<PlatformId | undefined>(undefined);
  const [openImporterOnNav, setOpenImporterOnNav] = useState<boolean>(false);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [darkMode]);

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      const tokens = getStoredTokens();
      if (!tokens) {
        if (active) setSessionLoading(false);
        return;
      }
      try {
        const me = await fetchMe();
        if (active) {
          setUser(me.user);
          setProfile(me.profile);
        }
      } catch {
        clearStoredTokens();
      } finally {
        if (active) setSessionLoading(false);
      }
    }
    void restoreSession();
    return () => {
      active = false;
    };
  }, []);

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
    if (user?.onboarding_completed) {
      void loadHealth();
    }
  }, [user?.onboarding_completed, loadHealth]);

  async function handleLogout() {
    await logoutUser();
    setUser(null);
    setProfile(null);
    setActiveNav("overview");
  }

  if (sessionLoading) {
    return (
      <div
        className="aurora-backdrop min-h-screen flex items-center justify-center text-sm"
        style={{ backgroundColor: "var(--bg-canvas)", color: "var(--text-secondary)" }}
      >
        <div className="aurora-card px-6 py-4 flex items-center gap-3">
          <div className="w-2.5 h-2.5 rounded-full animate-pulse" style={{ backgroundColor: "var(--accent-primary)" }} />
          <span>Restoring session...</span>
        </div>
      </div>
    );
  }

  if (!user || !profile) {
    return (
      <AuthScreen
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((prev) => !prev)}
        onAuthenticated={(session) => {
          setUser(session.user);
          setProfile(session.profile);
        }}
      />
    );
  }

  if (!user.onboarding_completed) {
    return (
      <OnboardingWizard
        username={user.username}
        initialProfile={profile}
        onComplete={(updated) => {
          setUser(updated.user);
          setProfile(updated.profile);
        }}
        onLogout={() => void handleLogout()}
      />
    );
  }

  const activeItem = NAV_ITEMS.find((item) => item.id === activeNav) ?? NAV_ITEMS[0];

  return (
    <div
      className="aurora-backdrop min-h-screen flex"
      style={{ backgroundColor: "var(--bg-canvas)", color: "var(--text-primary)" }}
    >
      {mobileMenuOpen && (
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-20 bg-black/60 backdrop-blur-[2px] lg:hidden transition-opacity duration-200"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 transform transition-all duration-200 ease-out lg:static lg:translate-x-0 flex flex-col border-r ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        } ${sidebarCollapsed ? "lg:w-[74px]" : "w-64"}`}
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div
          className="h-16 px-4 flex items-center justify-between border-b"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border"
              style={{
                backgroundColor: "var(--accent-soft)",
                borderColor: "var(--border-accent)",
              }}
            >
              <Sparkles className="w-4 h-4" style={{ color: "var(--accent-primary)" }} />
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <span className="font-display text-base font-bold tracking-tight block truncate">
                  Foresight
                </span>
                <p className="text-[11px] truncate" style={{ color: "var(--text-secondary)" }}>
                  Coding Intelligence
                </p>
              </div>
            )}
          </div>

          <button
            type="button"
            className="hidden lg:inline-flex p-1.5 rounded-lg transition-colors"
            style={{ color: "var(--text-secondary)" }}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setSidebarCollapsed((prev) => !prev)}
          >
            {sidebarCollapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            className="lg:hidden p-1.5 rounded-lg"
            aria-label="Close sidebar"
            onClick={() => setMobileMenuOpen(false)}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 p-2.5 space-y-1 overflow-y-auto" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = ICON_MAP[item.id];
            const isActive = item.id === activeNav;
            return (
              <button
                key={item.id}
                type="button"
                title={sidebarCollapsed ? item.label : undefined}
                onClick={() => {
                  setActiveNav(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`relative w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 text-left ${
                  sidebarCollapsed ? "lg:justify-center lg:px-0" : ""
                }`}
                style={{
                  backgroundColor: isActive ? "var(--accent-soft)" : "transparent",
                  color: isActive ? "var(--accent-primary)" : "var(--text-secondary)",
                }}
              >
                {isActive && (
                  <span
                    className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full transition-all duration-200"
                    style={{ backgroundColor: "var(--accent-primary)" }}
                  />
                )}
                <Icon className="w-4 h-4 shrink-0" />
                <span className={sidebarCollapsed ? "lg:hidden" : ""}>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div
          className={`p-3.5 border-t text-xs space-y-1 ${sidebarCollapsed ? "lg:hidden" : ""}`}
          style={{
            borderColor: "var(--border-subtle)",
            color: "var(--text-secondary)",
          }}
        >
          <div className="flex items-center gap-1.5 font-medium" style={{ color: "var(--color-success)" }}>
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>Zero-Paid-API Core</span>
          </div>
          <p className="font-mono text-[11px]">Phase 5: C++ Static Analysis</p>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0">
        <header
          className="sticky top-0 z-10 h-16 px-4 sm:px-6 flex items-center justify-between border-b backdrop-blur-md"
          style={{
            backgroundColor: darkMode ? "rgba(22, 27, 38, 0.85)" : "rgba(255, 255, 255, 0.88)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              className="lg:hidden aurora-btn-secondary p-2"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-bold truncate">
                {activeItem.label}
              </h1>
              <p className="text-xs hidden sm:block truncate" style={{ color: "var(--text-secondary)" }}>
                Learn from your past. Code better in the future.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-secondary)",
              }}
            >
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: "var(--color-success)" }}
              />
              {user.username}
            </span>
            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              className="aurora-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
              aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
            >
              {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{darkMode ? "Light" : "Dark"}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="aurora-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        </header>

        <main
          key={activeNav}
          className="aurora-enter flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto space-y-6"
        >
          {activeNav === "overview" ? (
            <>
              {/* Learner Profile Command Header */}
              <section className="aurora-card aurora-stagger-1 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-sm font-semibold">Learner Profile Summary</h2>
                    <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
                      Active targets configured for{" "}
                      <strong style={{ color: "var(--text-primary)" }}>{user.username}</strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveNav("settings")}
                    className="aurora-btn-secondary px-3 py-1.5 text-xs font-medium"
                  >
                    Edit Preferences
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="aurora-elevated p-3.5">
                    <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                      Languages
                    </p>
                    <p className="font-display mt-1 text-sm font-semibold uppercase">
                      {profile.preferred_languages.join(", ")}
                    </p>
                  </div>
                  <div className="aurora-elevated p-3.5">
                    <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                      Experience
                    </p>
                    <p className="font-display mt-1 text-sm font-semibold capitalize">
                      {profile.experience_level}
                    </p>
                  </div>
                  <div className="aurora-elevated p-3.5">
                    <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                      Daily Target
                    </p>
                    <p className="font-display mt-1 text-sm font-semibold">
                      {profile.daily_practice_target_minutes} min / {profile.daily_problem_target}{" "}
                      problems
                    </p>
                  </div>
                  <div className="aurora-elevated p-3.5">
                    <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                      Primary Focus
                    </p>
                    <p className="font-display mt-1 text-sm font-semibold capitalize">
                      {profile.learning_goal.replace(/_/g, " ")}
                    </p>
                  </div>
                </div>
              </section>

              {/* Submission & Verdict Analytics */}
              <div className="aurora-stagger-2">
                <OverviewAnalytics onNavigate={(section) => setActiveNav(section)} />
              </div>

              {/* Backend Health Status */}
              <section className="aurora-card aurora-stagger-3 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-sm font-semibold">Backend Health Status</h2>
                    <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
                      Live verification of Django REST API &amp; SQLite connectivity (
                      <code>GET /api/health/</code>)
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => void loadHealth()}
                    disabled={healthLoading}
                    className="aurora-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${healthLoading ? "animate-spin" : ""}`} />
                    <span>{healthLoading ? "Checking..." : "Re-check"}</span>
                  </button>
                </div>

                {healthError && (
                  <div
                    className="rounded-xl border p-3.5 flex items-start gap-2.5 text-sm"
                    style={{
                      borderColor: "rgba(226, 184, 131, 0.35)",
                      backgroundColor: "rgba(226, 184, 131, 0.10)",
                    }}
                  >
                    <AlertTriangle
                      className="w-4 h-4 shrink-0 mt-0.5"
                      style={{ color: "var(--color-warning)" }}
                    />
                    <div>
                      <p className="font-medium" style={{ color: "var(--color-warning)" }}>
                        Backend Unreachable
                      </p>
                      <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
                        {healthError}.
                      </p>
                    </div>
                  </div>
                )}

                {health && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="aurora-elevated p-3.5">
                      <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                        API Status
                      </p>
                      <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold">
                        <CheckCircle2
                          className="w-4 h-4"
                          style={{
                            color:
                              health.status === "ok"
                                ? "var(--color-success)"
                                : "var(--color-warning)",
                          }}
                        />
                        <span className="font-display uppercase">{health.status}</span>
                      </div>
                    </div>

                    <div className="aurora-elevated p-3.5">
                      <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                        Database
                      </p>
                      <p className="font-display mt-1 text-sm font-semibold uppercase">
                        {health.database}
                      </p>
                    </div>

                    <div className="aurora-elevated p-3.5">
                      <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                        Active Build Phase
                      </p>
                      <p className="font-display mt-1 text-sm font-semibold">Phase {health.phase}</p>
                    </div>

                    <div className="aurora-elevated p-3.5">
                      <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                        Intelligence Mode
                      </p>
                      <p className="font-mono mt-1 text-xs font-medium">{health.ai_mode}</p>
                    </div>
                  </div>
                )}
              </section>

              <section className="aurora-card aurora-stagger-4 p-5 space-y-2">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4" style={{ color: "var(--accent-primary)" }} />
                  <h2 className="font-display text-sm font-semibold">
                    Next Up: Mistake Fingerprinting &amp; Personal Memory (Phase 6)
                  </h2>
                </div>
                <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  C++ static analysis and 6-layer mistake findings are live in{" "}
                  <strong style={{ color: "var(--text-primary)" }}>Submissions</strong> and{" "}
                  <strong style={{ color: "var(--text-primary)" }}>Mistake Intelligence</strong>.
                  Next, Phase 6 links recurring mistakes across problems into persistent
                  fingerprints.
                </p>
              </section>
            </>
          ) : activeNav === "submissions" ? (
            <SubmissionsView
              initialPlatform={importerPlatform}
              autoOpenImporter={openImporterOnNav}
            />
          ) : activeNav === "mistakes" ? (
            <MistakeIntelligenceView />
          ) : activeNav === "integrations" ? (
            <IntegrationsView
              onAddSubmissionForPlatform={(targetPlatform) => {
                setImporterPlatform(targetPlatform);
                setOpenImporterOnNav(true);
                setActiveNav("submissions");
              }}
            />
          ) : activeNav === "settings" ? (
            <SettingsView
              user={user}
              profile={profile}
              onProfileUpdated={(updated) => setProfile(updated)}
            />
          ) : (
            <section className="aurora-card p-6 space-y-3">
              <p
                className="text-xs font-semibold uppercase tracking-wider"
                style={{ color: "var(--accent-primary)" }}
              >
                Scheduled for {activeItem.plannedPhase}
              </p>
              <h2 className="font-display text-base font-semibold">{activeItem.label}</h2>
              <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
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
