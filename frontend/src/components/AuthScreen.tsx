import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, Download, ShieldCheck } from "lucide-react";
import { loginUser, registerUser } from "../api/auth";
import { fetchApiHealth } from "../api/health";
import type { AuthSessionPayload } from "../types/auth";
import { CopperArtwork } from "./CopperArtwork";

interface AuthScreenProps {
  onAuthenticated: (session: AuthSessionPayload) => void;
  onOpenExtension?: () => void;
  motionPaused?: boolean;
}

export function AuthScreen({
  onAuthenticated,
  onOpenExtension,
  motionPaused = false,
}: AuthScreenProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [slowHint, setSlowHint] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Warm up the backend while the user types credentials so free-tier cold starts feel faster.
  useEffect(() => {
    if (import.meta.env.MODE === "test") return;
    const controller = new AbortController();
    void fetchApiHealth(controller.signal).catch(() => {});
    return () => controller.abort();
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (mode === "register" && password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    setSlowHint(false);
    const slowTimer = window.setTimeout(() => setSlowHint(true), 3000);
    try {
      const session =
        mode === "login"
          ? await loginUser({ identifier: identifier.trim(), password })
          : await registerUser({
              username: username.trim(),
              email: email.trim().toLowerCase(),
              password,
            });
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      window.clearTimeout(slowTimer);
      setSlowHint(false);
      setSubmitting(false);
    }
  }

  return (
    <div
      className="min-h-screen relative isolate overflow-hidden flex flex-col justify-between px-6 py-8"
      style={{ backgroundColor: "var(--bg-primary)", color: "var(--text-primary)" }}
    >
      {/* Ambient real-time molten copper artwork */}
      <div
        className="pointer-events-none absolute inset-y-0 right-[-12%] w-[90%] lg:w-[68%] z-[-1] opacity-75"
        style={{
          maskImage: "linear-gradient(90deg, transparent 0%, #000 32%, #000 100%)",
          WebkitMaskImage: "linear-gradient(90deg, transparent 0%, #000 32%, #000 100%)",
        }}
      >
        <CopperArtwork variant={0} paused={motionPaused} className="w-full h-full" />
      </div>

      {/* Header wordmark with approved brand icon */}
      <header className="fs-container flex items-center justify-between py-2">
        <span className="inline-flex items-center gap-2.5">
          <img
            src="/brand/foresight-keycap-256.png"
            alt="Foresight"
            width={26}
            height={26}
            className="w-[26px] h-[26px] object-contain shrink-0"
            draggable={false}
          />
          <span className="fs-wordmark">foresight</span>
        </span>
        <div className="flex items-center gap-4">
          <span className="fs-eyebrow hidden sm:inline">Coding mistake intelligence</span>
          {onOpenExtension && (
            <button
              type="button"
              onClick={onOpenExtension}
              className="aurora-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
            >
              <Download className="w-3.5 h-3.5" style={{ color: "var(--accent-primary)" }} aria-hidden="true" />
              <span>Extension</span>
            </button>
          )}
        </div>
      </header>

      {/* Main split content */}
      <main className="fs-container my-auto py-12 grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-12 items-center">
        <div className="space-y-5 max-w-xl fs-enter">
          <div
            className="inline-flex items-center gap-2.5 fs-eyebrow"
            style={{ color: "#ff946f" }}
          >
            <svg width="23" height="18" viewBox="0 0 23 18" aria-hidden="true">
              <path
                d="M0 9H5L8 2L13 16L16 9H23"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="fs-wave-path"
              />
            </svg>
            <span>Reflective practice</span>
          </div>

          <h1
            className="font-display font-medium tracking-[-0.06em] leading-[0.94]"
            style={{ fontSize: "clamp(48px, 6.2vw, 96px)" }}
          >
            Learn from
            <br />
            <em className="font-serif-accent">your past.</em>
          </h1>

          <p className="text-[15px] leading-relaxed max-w-md" style={{ color: "var(--text-secondary)" }}>
            Track cross-platform submissions, uncover recurring C++ mistakes, and build lasting
            problem-solving discipline without distractions.
          </p>
        </div>

        {/* Auth Form Panel */}
        <div
          className="fs-enter w-full max-w-md lg:ml-auto rounded-2xl border p-6 sm:p-8 space-y-6"
          style={{
            backgroundColor: "rgba(21, 21, 20, 0.9)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="flex items-center gap-6 pb-3 fs-rule-bottom"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "login"}
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className="inline-flex items-center gap-2 text-sm pb-1 transition-colors"
              style={{
                color: mode === "login" ? "var(--text-primary)" : "var(--text-muted)",
                fontWeight: mode === "login" ? 500 : 400,
              }}
            >
              {mode === "login" && <span className="fs-nav-dot" />}
              <span>Sign In</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "register"}
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              className="inline-flex items-center gap-2 text-sm pb-1 transition-colors"
              style={{
                color: mode === "register" ? "var(--text-primary)" : "var(--text-muted)",
                fontWeight: mode === "register" ? 500 : 400,
              }}
            >
              {mode === "register" && <span className="fs-nav-dot" />}
              <span>Create Account</span>
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="fs-enter rounded-lg border p-3.5 flex items-start gap-2.5 text-xs"
              style={{
                borderColor: "var(--color-error-border)",
                backgroundColor: "var(--color-error-soft)",
                color: "var(--color-error)",
              }}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {mode === "login" ? (
              <div className="space-y-1.5">
                <label htmlFor="auth-identifier" className="block fs-eyebrow">
                  Username or Email
                </label>
                <input
                  id="auth-identifier"
                  type="text"
                  required
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="fs-input w-full px-3.5 py-3 text-sm"
                />
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="auth-username" className="block fs-eyebrow">
                    Username
                  </label>
                  <input
                    id="auth-username"
                    type="text"
                    required
                    minLength={3}
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="fs-input w-full px-3.5 py-3 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="auth-email" className="block fs-eyebrow">
                    Email
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="fs-input w-full px-3.5 py-3 text-sm"
                  />
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="block fs-eyebrow">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={8}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="fs-input w-full px-3.5 py-3 text-sm"
              />
              {mode === "register" && (
                <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                  At least 8 characters — avoid common words or your username.
                </p>
              )}
            </div>

            {mode === "register" && (
              <div className="space-y-1.5">
                <label htmlFor="auth-confirm-password" className="block fs-eyebrow">
                  Confirm Password
                </label>
                <input
                  id="auth-confirm-password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="fs-input w-full px-3.5 py-3 text-sm"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="fs-cta w-full justify-center mt-2 min-h-[46px]"
            >
              <span>
                {submitting
                  ? slowHint
                    ? "Connecting to server..."
                    : "Please wait..."
                  : mode === "login"
                    ? "Sign In"
                    : "Create Account"}
              </span>
              {!submitting && (
                <span className="fs-arrow" aria-hidden="true">
                  ↗
                </span>
              )}
            </button>
          </form>

          <div
            className="pt-4 fs-rule-top flex items-center gap-2.5 text-xs"
            style={{ color: "var(--text-muted)" }}
          >
            <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: "var(--color-success)" }} />
            <span>Your submission data and mistake history remain private to your account.</span>
          </div>
        </div>
      </main>

      <footer className="fs-container py-3 flex items-center justify-between fs-eyebrow">
        <span>Foresight</span>
        <span>Deterministic Core</span>
      </footer>
    </div>
  );
}
