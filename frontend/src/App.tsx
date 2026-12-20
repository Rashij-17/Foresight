import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { LogOut, Link2, Settings, BrainCircuit, Map } from "lucide-react";
import { fetchMe, logoutUser } from "./api/auth";
import {
  clearStoredTokens,
  getAccessToken,
  hasSessionHint,
  onSessionExpired,
  refreshAccessToken,
} from "./api/client";
import { fetchApiHealth, type HealthResponse } from "./api/health";
import { AuthScreen } from "./components/AuthScreen";
import { BrandLoadingScreen } from "./components/BrandLoadingScreen";
import { ExtensionDownloadSection } from "./components/ExtensionDownloadSection";
import { InstallPrompt } from "./components/InstallPrompt";
import { OfflineBanner } from "./components/OfflineBanner";
import { OnboardingWizard } from "./components/OnboardingWizard";
import { OverviewDashboard } from "./components/OverviewDashboard";
import type { AuthUser, UserProfile } from "./types/auth";
import { NAV_ITEMS, type NavSectionId } from "./types/navigation";
import type { PlatformId } from "./types/submissions";

// Route-level code splitting (H-19) so initial Overview load stays lean.
const SubmissionsView = lazy(() =>
  import("./components/SubmissionsView").then((m) => ({ default: m.SubmissionsView }))
);
const PatternsView = lazy(() =>
  import("./components/PatternsView").then((m) => ({ default: m.PatternsView }))
);
const PracticeView = lazy(() =>
  import("./components/PracticeView").then((m) => ({ default: m.PracticeView }))
);
const IntegrationsView = lazy(() =>
  import("./components/IntegrationsView").then((m) => ({ default: m.IntegrationsView }))
);
const SettingsView = lazy(() =>
  import("./components/SettingsView").then((m) => ({ default: m.SettingsView }))
);

const PATH_TO_NAV: Record<string, NavSectionId> = {
  "/": "overview",
  "/overview": "overview",
  "/submissions": "submissions",
  "/patterns": "mistakes",
  "/mistakes": "mistakes",
  "/knowledge": "knowledge",
  "/practice": "recommendations",
  "/recommendations": "recommendations",
  "/revision": "revision",
  "/mentor": "mentor",
  "/integrations": "integrations",
  "/extension": "integrations",
  "/settings": "settings",
};

const NAV_TO_PATH: Record<NavSectionId, string> = {
  overview: "/",
  submissions: "/submissions",
  mistakes: "/patterns",
  knowledge: "/knowledge",
  recommendations: "/practice",
  revision: "/revision",
  mentor: "/mentor",
  integrations: "/integrations",
  settings: "/settings",
};

function readInitialNav(): NavSectionId {
  if (typeof window === "undefined") return "overview";
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  return PATH_TO_NAV[path] ?? "overview";
}

const TOP_NAV: Array<{ id: NavSectionId; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "submissions", label: "Submissions" },
  { id: "mistakes", label: "Mistake Intelligence" },
  { id: "knowledge", label: "Knowledge Map" },
  { id: "recommendations", label: "Practice" },
  { id: "integrations", label: "Integrations" },
];

export function App() {
  const [activeNav, setActiveNav] = useState<NavSectionId>(readInitialNav);
  const [showExtensionPage, setShowExtensionPage] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.location.pathname.replace(/\/+$/, "") === "/extension";
  });
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [motionPaused, setMotionPaused] = useState<boolean>(() => {
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
    return false;
  });

  const [sessionLoading, setSessionLoading] = useState<boolean>(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthLoading, setHealthLoading] = useState<boolean>(true);
  const [healthError, setHealthError] = useState<string | null>(null);

  const [importerPlatform, setImporterPlatform] = useState<PlatformId | undefined>(undefined);
  const [openImporterOnNav, setOpenImporterOnNav] = useState<boolean>(false);
  const [pendingSubmissionId, setPendingSubmissionId] = useState<number | undefined>(undefined);
  const [pendingVerdictFilter, setPendingVerdictFilter] = useState<string | undefined>(undefined);

  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.documentElement.classList.add("dark");
  }, []);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAccountMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [accountMenuOpen]);

  useEffect(() => {
    return onSessionExpired(() => {
      setUser(null);
      setProfile(null);
      setActiveNav("overview");
    });
  }, []);

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      if (!hasSessionHint()) {
        if (active) setSessionLoading(false);
        return;
      }
      try {
        if (!getAccessToken()) {
          const refreshed = await refreshAccessToken();
          if (!refreshed) {
            return;
          }
        }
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

  useEffect(() => {
    const onPopState = () => {
      setActiveNav(readInitialNav());
      setShowExtensionPage(window.location.pathname.replace(/\/+$/, "") === "/extension");
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const navigateTo = useCallback(
    (section: NavSectionId, opts?: { submissionId?: number; verdict?: string }) => {
      setAccountMenuOpen(false);
      setPendingSubmissionId(opts?.submissionId);
      setPendingVerdictFilter(opts?.verdict);
      if (section !== "submissions") {
        setOpenImporterOnNav(false);
      }
      setActiveNav(section);
      if (typeof window !== "undefined") {
        const nextPath = NAV_TO_PATH[section] ?? "/";
        if (window.location.pathname !== nextPath && window.history?.pushState) {
          window.history.pushState({ section }, "", nextPath);
        }
        if (typeof window.scrollTo === "function") {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      }
    },
    []
  );

  async function handleLogout() {
    setAccountMenuOpen(false);
    await logoutUser();
    setUser(null);
    setProfile(null);
    setActiveNav("overview");
  }

  if (sessionLoading) {
    return <BrandLoadingScreen />;
  }

  if ((!user || !profile) && showExtensionPage) {
    return (
      <ExtensionDownloadSection
        standalone
        onBack={() => {
          setShowExtensionPage(false);
          if (typeof window !== "undefined") {
            window.history.pushState({}, "", "/");
          }
        }}
      />
    );
  }

  if (!user || !profile) {
    return (
      <AuthScreen
        motionPaused={motionPaused}
        onOpenExtension={() => {
          setShowExtensionPage(true);
          if (typeof window !== "undefined") {
            window.history.pushState({}, "", "/extension");
          }
        }}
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
  const avatarInitial = (user.username || "U").slice(0, 1).toUpperCase();

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: "var(--bg-primary)", color: "var(--text-primary)" }}
    >
      <OfflineBanner />
      {/* Minimal Editorial Horizontal Navigation Bar */}
      <header className="fs-container">
        <div className="flex flex-wrap lg:flex-nowrap items-center justify-between gap-x-6 gap-y-4 py-4 lg:py-0 lg:h-[84px] fs-rule-bottom">
          {/* Left: Lowercase typographic wordmark */}
          <button
            type="button"
            onClick={() => navigateTo("overview")}
            className="fs-wordmark hover:opacity-85 transition-opacity shrink-0"
            aria-label="Foresight Home"
          >
            foresight
          </button>

          {/* Center: Minimal primary navigation */}
          <nav
            aria-label="Main navigation"
            className="order-3 lg:order-2 w-full lg:w-auto flex items-center justify-start lg:justify-center gap-5 xl:gap-7 pt-2 lg:pt-0 border-t lg:border-t-0 overflow-x-auto"
            style={{ borderColor: "var(--border-row)" }}
          >
            {TOP_NAV.map((item) => {
              const isActive =
                activeNav === item.id ||
                (item.id === "recommendations" &&
                  (activeNav === "revision" || activeNav === "mentor"));
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  aria-current={isActive ? "page" : undefined}
                  className="inline-flex items-center gap-2 text-[13px] min-h-[44px] transition-colors whitespace-nowrap shrink-0"
                  style={{
                    color: isActive ? "var(--text-primary)" : "var(--text-muted)",
                    fontWeight: isActive ? 500 : 400,
                  }}
                >
                  {isActive && <span className="fs-nav-dot" aria-hidden="true" />}
                  <span className="hover:text-[#F6F2EA] transition-colors">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right: Username & Circular Profile Avatar Menu */}
          <div className="order-2 lg:order-3 relative flex items-center gap-3 shrink-0" ref={menuRef}>
            <span
              className="hidden sm:inline font-mono text-[11px] uppercase tracking-[0.12em]"
              style={{ color: "var(--text-muted)" }}
            >
              {user.username}
            </span>
            <button
              type="button"
              className="fs-avatar"
              aria-label="Open account menu"
              aria-expanded={accountMenuOpen}
              onClick={() => setAccountMenuOpen((prev) => !prev)}
            >
              {avatarInitial}
            </button>

            {accountMenuOpen && (
              <div
                className="fs-enter absolute right-0 top-[calc(100%+10px)] z-40 w-56 rounded-xl border py-2 shadow-2xl"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-control)",
                }}
              >
                <div className="px-4 py-2.5 fs-rule-bottom">
                  <p className="text-sm font-medium truncate">{user.username}</p>
                  <p
                    className="font-mono text-[11px] truncate mt-0.5"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {user.email}
                  </p>
                </div>

                <div className="py-1.5">
                  <button
                    type="button"
                    onClick={() => navigateTo("mistakes")}
                    className="w-full px-4 py-2 text-left text-xs flex items-center gap-2.5 hover:bg-white/[0.04] transition-colors"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <BrainCircuit className="w-3.5 h-3.5" />
                    <span>Mistake Intelligence</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateTo("knowledge")}
                    className="w-full px-4 py-2 text-left text-xs flex items-center gap-2.5 hover:bg-white/[0.04] transition-colors"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <Map className="w-3.5 h-3.5" />
                    <span>Knowledge Map</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateTo("integrations")}
                    className="w-full px-4 py-2 text-left text-xs flex items-center gap-2.5 hover:bg-white/[0.04] transition-colors"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Integrations</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateTo("settings")}
                    className="w-full px-4 py-2 text-left text-xs flex items-center gap-2.5 hover:bg-white/[0.04] transition-colors"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <Settings className="w-3.5 h-3.5" />
                    <span>Account Settings</span>
                  </button>
                </div>

                <div className="pt-1.5 fs-rule-top">
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    className="w-full px-4 py-2 text-left text-xs flex items-center gap-2.5 hover:bg-white/[0.04] transition-colors"
                    style={{ color: "var(--color-error)" }}
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign out</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main key={activeNav} className="fs-container flex-1 min-w-0 fs-enter">
        <Suspense
          fallback={
            <div className="py-16 flex items-center justify-center gap-3 fs-eyebrow" style={{ color: "var(--text-muted)" }}>
              <span className="fs-nav-dot animate-pulse" />
              <span>Loading view</span>
            </div>
          }
        >
        {activeNav === "overview" ? (
          <OverviewDashboard
            user={user}
            profile={profile}
            health={health}
            healthLoading={healthLoading}
            healthError={healthError}
            onRecheckHealth={() => void loadHealth()}
            motionPaused={motionPaused}
            onNavigate={navigateTo}
          />
        ) : activeNav === "submissions" ? (
          <div className="py-8 md:py-12 space-y-8">
            <header className="space-y-3 pb-8 fs-rule-bottom">
              <p className="fs-eyebrow">Cross-platform history</p>
              <h1 className="fs-page-title">
                Submission
                <br />
                <em>history.</em>
              </h1>
            </header>
            <SubmissionsView
              initialPlatform={importerPlatform}
              autoOpenImporter={openImporterOnNav}
              initialSubmissionId={pendingSubmissionId}
              initialVerdictFilter={pendingVerdictFilter}
            />
          </div>
        ) : activeNav === "mistakes" || activeNav === "knowledge" ? (
          <PatternsView
            initialTab={activeNav === "knowledge" ? "knowledge" : "mistakes"}
            onTabChange={(tab) => setActiveNav(tab === "knowledge" ? "knowledge" : "mistakes")}
          />
        ) : activeNav === "recommendations" ||
          activeNav === "revision" ||
          activeNav === "mentor" ? (
          <PracticeView
            onOpenSubmissions={(submissionId) => navigateTo("submissions", { submissionId })}
            onOpenKnowledgeMap={() => navigateTo("knowledge")}
          />
        ) : activeNav === "integrations" ? (
          <div className="py-8 md:py-12 space-y-8">
            <header className="space-y-3 pb-8 fs-rule-bottom">
              <p className="fs-eyebrow">Connected judges &amp; imports</p>
              <h1 className="fs-page-title">
                Platform
                <br />
                <em>integrations.</em>
              </h1>
            </header>
            <IntegrationsView
              onAddSubmissionForPlatform={(targetPlatform) => {
                setImporterPlatform(targetPlatform);
                setOpenImporterOnNav(true);
                setActiveNav("submissions");
              }}
            />
          </div>
        ) : activeNav === "settings" ? (
          <div className="py-8 md:py-12 space-y-8">
            <header className="space-y-3 pb-8 fs-rule-bottom">
              <p className="fs-eyebrow">Preferences &amp; privacy</p>
              <h1 className="fs-page-title">
                Account &amp;
                <br />
                <em>settings.</em>
              </h1>
            </header>
            <SettingsView
              user={user}
              profile={profile}
              onProfileUpdated={(updated) => setProfile(updated)}
            />
          </div>
        ) : (
          <section className="py-12 space-y-3">
            <p className="fs-eyebrow" style={{ color: "var(--accent-peach)" }}>
              Scheduled for {activeItem.plannedPhase}
            </p>
            <h2 className="text-2xl font-medium">{activeItem.label}</h2>
            <p className="text-sm leading-relaxed max-w-xl" style={{ color: "var(--text-secondary)" }}>
              {activeItem.summary}
            </p>
          </section>
        )}
        </Suspense>
      </main>

      <InstallPrompt />

      {/* Minimal Editorial Footer & Motion Control */}
      <footer className="fs-container mt-12">
        <div className="py-6 fs-rule-top flex flex-col sm:flex-row sm:items-center justify-between gap-4 fs-eyebrow">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <span style={{ color: "var(--text-secondary)" }}>Foresight</span>
            <button
              type="button"
              onClick={() => navigateTo("settings")}
              className="hover:text-[#FFC3A0] transition-colors uppercase tracking-[0.12em]"
            >
              Settings
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMotionPaused((prev) => !prev)}
            className="self-start sm:self-auto hover:text-[#FFC3A0] transition-colors uppercase tracking-[0.12em] whitespace-nowrap"
          >
            {motionPaused ? "▷ Play motion" : "Ⅱ Pause motion"}
          </button>
        </div>
      </footer>
    </div>
  );
}

export default App;
