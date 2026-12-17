import { useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Shield } from "lucide-react";
import { updateProfile } from "../api/auth";
import type {
  AuthUser,
  ExperienceLevel,
  InterviewGoal,
  LearningGoal,
  SupportedLanguage,
  UserProfile,
} from "../types/auth";

interface SettingsViewProps {
  user: AuthUser;
  profile: UserProfile;
  onProfileUpdated: (profile: UserProfile) => void;
}

const LANGUAGES: SupportedLanguage[] = ["cpp", "python", "java", "javascript"];

export function SettingsView({ user, profile, onProfileUpdated }: SettingsViewProps) {
  const [preferredLanguages, setPreferredLanguages] = useState<SupportedLanguage[]>(
    profile.preferred_languages
  );
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>(profile.experience_level);
  const [learningGoal, setLearningGoal] = useState<LearningGoal>(profile.learning_goal);
  const [interviewGoal, setInterviewGoal] = useState<InterviewGoal>(profile.interview_goal);
  const [dailyMinutes, setDailyMinutes] = useState<number>(profile.daily_practice_target_minutes);
  const [dailyProblems, setDailyProblems] = useState<number>(profile.daily_problem_target);
  const [mlConsent, setMlConsent] = useState<boolean>(profile.allow_ml_training_consent);
  const [externalLlmConsent, setExternalLlmConsent] = useState<boolean>(
    profile.allow_external_llm_consent
  );

  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function toggleLang(lang: SupportedLanguage) {
    setPreferredLanguages((prev) =>
      prev.includes(lang) ? (prev.length > 1 ? prev.filter((item) => item !== lang) : prev) : [...prev, lang]
    );
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setError(null);

    try {
      const updated = await updateProfile({
        preferred_languages: preferredLanguages,
        experience_level: experienceLevel,
        learning_goal: learningGoal,
        interview_goal: interviewGoal,
        daily_practice_target_minutes: dailyMinutes,
        daily_problem_target: dailyProblems,
        allow_ml_training_consent: mlConsent,
        allow_external_llm_consent: externalLlmConsent,
      });
      onProfileUpdated(updated);
      setSavedMsg("Profile settings saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSave(e)} className="space-y-6 aurora-enter">
      <section className="aurora-card p-6 space-y-5">
        <div>
          <h2 className="font-display text-base font-semibold">Account &amp; Learning Profile</h2>
          <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
            Signed in as <strong style={{ color: "var(--text-primary)" }}>{user.username}</strong>{" "}
            (<span className="font-mono">{user.email}</span>)
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="aurora-enter rounded-xl border p-3.5 flex items-center gap-2.5 text-xs"
            style={{
              borderColor: "rgba(217, 142, 154, 0.35)",
              backgroundColor: "rgba(217, 142, 154, 0.10)",
              color: "var(--color-error)",
            }}
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {savedMsg && (
          <div
            className="aurora-enter rounded-xl border p-3.5 flex items-center gap-2.5 text-xs"
            style={{
              borderColor: "rgba(131, 201, 180, 0.35)",
              backgroundColor: "rgba(131, 201, 180, 0.10)",
              color: "var(--color-success)",
            }}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{savedMsg}</span>
          </div>
        )}

        <div className="space-y-2">
          <span className="block text-xs font-medium">Preferred Languages</span>
          <div className="flex flex-wrap gap-2">
            {LANGUAGES.map((lang) => {
              const selected = preferredLanguages.includes(lang);
              return (
                <button
                  key={lang}
                  type="button"
                  onClick={() => toggleLang(lang)}
                  className="px-3.5 py-1.5 rounded-xl border text-xs font-semibold uppercase transition-all duration-150"
                  style={{
                    backgroundColor: selected ? "var(--accent-soft)" : "var(--bg-elevated)",
                    borderColor: selected ? "var(--accent-primary)" : "var(--border-subtle)",
                    color: selected ? "var(--accent-primary)" : "var(--text-secondary)",
                  }}
                >
                  {lang}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="settings-experience" className="block text-xs font-medium">
              Experience Level
            </label>
            <select
              id="settings-experience"
              value={experienceLevel}
              onChange={(e) => setExperienceLevel(e.target.value as ExperienceLevel)}
              className="aurora-input w-full px-3.5 py-2.5 text-sm"
            >
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
              <option value="competitive">Competitive Programmer</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="settings-learning-goal" className="block text-xs font-medium">
              Learning Goal
            </label>
            <select
              id="settings-learning-goal"
              value={learningGoal}
              onChange={(e) => setLearningGoal(e.target.value as LearningGoal)}
              className="aurora-input w-full px-3.5 py-2.5 text-sm"
            >
              <option value="mistake_reduction">Reduce Recurring Mistakes</option>
              <option value="dsa_fundamentals">DSA Fundamentals</option>
              <option value="competitive_programming">Competitive Programming</option>
              <option value="interview_prep">Interview Preparation</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="settings-interview-goal" className="block text-xs font-medium">
              Interview Preparation Goal
            </label>
            <select
              id="settings-interview-goal"
              value={interviewGoal}
              onChange={(e) => setInterviewGoal(e.target.value as InterviewGoal)}
              className="aurora-input w-full px-3.5 py-2.5 text-sm"
            >
              <option value="none">Not Targeting Interviews Right Now</option>
              <option value="internship">Software Engineering Internship</option>
              <option value="new_grad">New Grad / Entry-Level SWE</option>
              <option value="experienced">Experienced SWE / Senior Roles</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="settings-minutes" className="block text-xs font-medium">
                Daily Target (min)
              </label>
              <input
                id="settings-minutes"
                type="number"
                min={5}
                max={600}
                value={dailyMinutes}
                onChange={(e) => setDailyMinutes(Number(e.target.value))}
                className="aurora-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="settings-problems" className="block text-xs font-medium">
                Problems / Day
              </label>
              <input
                id="settings-problems"
                type="number"
                min={1}
                max={50}
                value={dailyProblems}
                onChange={(e) => setDailyProblems(Number(e.target.value))}
                className="aurora-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="aurora-card p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4" style={{ color: "var(--color-info)" }} />
          <h2 className="font-display text-base font-semibold">Privacy &amp; AI Consent Controls</h2>
        </div>

        <label className="aurora-elevated p-3.5 flex items-start gap-3 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={mlConsent}
            onChange={(e) => setMlConsent(e.target.checked)}
            className="mt-0.5 accent-[#A78BFA]"
          />
          <span className="leading-relaxed">
            Allow my <strong>user-confirmed mistake labels</strong> to be used for training
            Foresight&apos;s local Scikit-learn classifier (Phase 12, off by default).
          </span>
        </label>

        <label className="aurora-elevated p-3.5 flex items-start gap-3 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={externalLlmConsent}
            onChange={(e) => setExternalLlmConsent(e.target.checked)}
            className="mt-0.5 accent-[#A78BFA]"
          />
          <span className="leading-relaxed">
            Allow optional external LLM provider calls if configured (off by default; local Ollama
            does not require external transmission).
          </span>
        </label>

        <div className="pt-1">
          <button
            type="submit"
            disabled={saving}
            className="aurora-btn-primary px-5 py-2.5 text-xs disabled:opacity-60"
          >
            {saving ? "Saving..." : "Save Settings"}
          </button>
        </div>
      </section>
    </form>
  );
}
