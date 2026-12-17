import { useState, type FormEvent } from "react";
import { AlertCircle, Moon, ShieldCheck, Sparkles, Sun } from "lucide-react";
import { loginUser, registerUser } from "../api/auth";
import type { AuthSessionPayload } from "../types/auth";

interface AuthScreenProps {
  onAuthenticated: (session: AuthSessionPayload) => void;
  darkMode: boolean;
  onToggleTheme: () => void;
}

export function AuthScreen({ onAuthenticated, darkMode, onToggleTheme }: AuthScreenProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (mode === "register" && password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const session =
        mode === "login"
          ? await loginUser({ identifier, password })
          : await registerUser({ username, email, password });
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="aurora-backdrop min-h-screen flex flex-col justify-center px-4 py-12"
      style={{ backgroundColor: "var(--bg-canvas)", color: "var(--text-primary)" }}
    >
      <div className="relative z-10 max-w-md w-full mx-auto space-y-6 aurora-enter">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center border"
              style={{
                backgroundColor: "var(--accent-soft)",
                borderColor: "var(--border-accent)",
              }}
            >
              <Sparkles className="w-5 h-5" style={{ color: "var(--accent-primary)" }} />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight">Foresight</h1>
              <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
                Learn from your past. Code better in the future.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            className="aurora-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
            aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
          >
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{darkMode ? "Light" : "Dark"}</span>
          </button>
        </div>

        <div className="aurora-card rounded-2xl p-6 sm:p-7 space-y-5">
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="aurora-elevated grid grid-cols-2 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "login"}
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className="py-2 text-xs font-semibold rounded-[10px] transition-all duration-200"
              style={{
                backgroundColor: mode === "login" ? "var(--accent-primary)" : "transparent",
                color: mode === "login" ? "#0D1117" : "var(--text-secondary)",
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "register"}
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              className="py-2 text-xs font-semibold rounded-[10px] transition-all duration-200"
              style={{
                backgroundColor: mode === "register" ? "var(--accent-primary)" : "transparent",
                color: mode === "register" ? "#0D1117" : "var(--text-secondary)",
              }}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="aurora-enter rounded-xl border p-3.5 flex items-start gap-2.5 text-xs"
              style={{
                borderColor: "rgba(217, 142, 154, 0.35)",
                backgroundColor: "rgba(217, 142, 154, 0.10)",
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
                <label htmlFor="auth-identifier" className="block text-xs font-medium">
                  Username or Email
                </label>
                <input
                  id="auth-identifier"
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="aurora-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="auth-username" className="block text-xs font-medium">
                    Username
                  </label>
                  <input
                    id="auth-username"
                    type="text"
                    required
                    minLength={3}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="aurora-input w-full px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="auth-email" className="block text-xs font-medium">
                    Email
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="aurora-input w-full px-3.5 py-2.5 text-sm"
                  />
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="block text-xs font-medium">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="aurora-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>

            {mode === "register" && (
              <div className="space-y-1.5">
                <label htmlFor="auth-confirm-password" className="block text-xs font-medium">
                  Confirm Password
                </label>
                <input
                  id="auth-confirm-password"
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="aurora-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="aurora-btn-primary w-full py-2.5 text-sm disabled:opacity-60"
            >
              {submitting
                ? "Please wait..."
                : mode === "login"
                  ? "Sign In"
                  : "Create Account"}
            </button>
          </form>

          <div
            className="pt-3.5 border-t flex items-center gap-2.5 text-xs"
            style={{ borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}
          >
            <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: "var(--color-success)" }} />
            <span>Your submission data and mistake history remain private to your account.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
