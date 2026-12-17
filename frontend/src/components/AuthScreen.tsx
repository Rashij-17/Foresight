import { useState, type FormEvent } from "react";
import { AlertCircle, ShieldCheck } from "lucide-react";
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
      className="min-h-screen flex flex-col justify-center px-4 py-10"
      style={{ backgroundColor: "var(--bg-canvas)", color: "var(--text-primary)" }}
    >
      <div className="max-w-md w-full mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Foresight</h1>
            <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
              Learn from your past. Code better in the future.
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            className="px-3 py-1.5 rounded-lg border text-xs font-medium"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
            }}
          >
            {darkMode ? "Light" : "Dark"}
          </button>
        </div>

        <div
          className="rounded-xl border p-6 space-y-5"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="grid grid-cols-2 rounded-lg p-1 border"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "login"}
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className="py-1.5 text-xs font-medium rounded-md transition-colors"
              style={{
                backgroundColor: mode === "login" ? "var(--accent-primary)" : "transparent",
                color: mode === "login" ? "#ffffff" : "var(--text-secondary)",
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
              className="py-1.5 text-xs font-medium rounded-md transition-colors"
              style={{
                backgroundColor: mode === "register" ? "var(--accent-primary)" : "transparent",
                color: mode === "register" ? "#ffffff" : "var(--text-secondary)",
              }}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 flex items-start gap-2 text-xs text-rose-300"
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
                  className="w-full rounded-lg border px-3 py-2 text-sm outline-none"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border-subtle)",
                  }}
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
                    className="w-full rounded-lg border px-3 py-2 text-sm outline-none"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--border-subtle)",
                    }}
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
                    className="w-full rounded-lg border px-3 py-2 text-sm outline-none"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--border-subtle)",
                    }}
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
                className="w-full rounded-lg border px-3 py-2 text-sm outline-none"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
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
                  className="w-full rounded-lg border px-3 py-2 text-sm outline-none"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border-subtle)",
                  }}
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-lg text-sm font-medium text-white disabled:opacity-60"
              style={{ backgroundColor: "var(--accent-primary)" }}
            >
              {submitting
                ? "Please wait..."
                : mode === "login"
                  ? "Sign In"
                  : "Create Account"}
            </button>
          </form>

          <div
            className="pt-3 border-t flex items-center gap-2 text-xs"
            style={{ borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}
          >
            <ShieldCheck className="w-4 h-4 text-indigo-400 shrink-0" />
            <span>Your submission data and mistake history remain private to your account.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
