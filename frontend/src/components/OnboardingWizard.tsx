import { useState, type FormEvent } from "react";
import { AlertCircle, Check } from "lucide-react";
import { completeOnboarding } from "../api/auth";
import type {
  AuthUser,
  ExperienceLevel,
  InterviewGoal,
  LearningGoal,
  SupportedLanguage,
  UserProfile,
} from "../types/auth";

interface OnboardingWizardProps {
  username: string;
  initialProfile: UserProfile;
  onComplete: (payload: { user: AuthUser; profile: UserProfile }) => void;
  onLogout: () => void;
}

const LANGUAGE_OPTIONS: { id: SupportedLanguage; label: string; note: string }[] = [
  { id: "cpp", label: "C++", note: "Primary static analysis target" },
  { id: "python", label: "Python", note: "Planned Phase 14" },
  { id: "java", label: "Java", note: "Planned Phase 14" },
  { id: "javascript", label: "JavaScript", note: "Preference tracking" },
];

export function OnboardingWizard({
  username,
  initialProfile,
  onComplete,
  onLogout,
}: OnboardingWizardProps) {
  const [languages, setLanguages] = useState<SupportedLanguage[]>(
    initialProfile.preferred_languages.length ? initialProfile.preferred_languages : ["cpp"]
  );
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>(
    initialProfile.experience_level
  );
  const [learningGoal, setLearningGoal] = useState<LearningGoal>(initialProfile.learning_goal);
  const [interviewGoal, setInterviewGoal] = useState<InterviewGoal>(initialProfile.interview_goal);
  const [dailyMinutes, setDailyMinutes] = useState<number>(
    initialProfile.daily_practice_target_minutes
  );
  const [dailyProblems, setDailyProblems] = useState<number>(initialProfile.daily_problem_target);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleLanguage(lang: SupportedLanguage) {
    setLanguages((prev) =>
      prev.includes(lang) ? (prev.length > 1 ? prev.filter((l) => l !== lang) : prev) : [...prev, lang]
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const updated = await completeOnboarding({
        preferred_languages: languages,
        experience_level: experienceLevel,
        learning_goal: learningGoal,
        interview_goal: interviewGoal,
        daily_practice_target_minutes: dailyMinutes,
        daily_problem_target: dailyProblems,
      });
      onComplete(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save onboarding settings.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="min-h-screen px-4 py-10 flex items-center justify-center"
      style={{ backgroundColor: "var(--bg-canvas)", color: "var(--text-primary)" }}
    >
      <div
        className="max-w-xl w-full rounded-xl border p-6 space-y-6"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-indigo-400">
              Learner Onboarding
            </p>
            <h1 className="text-xl font-semibold mt-1">Welcome to Foresight, {username}</h1>
            <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
              Configure your baseline targets so diagnostics and future recommendations match your
              goals.
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="text-xs px-2.5 py-1 rounded border"
            style={{ borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}
          >
            Sign out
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

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
          <div className="space-y-2">
            <span className="block text-xs font-medium">Preferred Programming Languages</span>
            <div className="grid grid-cols-2 gap-2">
              {LANGUAGE_OPTIONS.map((option) => {
                const selected = languages.includes(option.id);
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => toggleLanguage(option.id)}
                    className="flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs"
                    style={{
                      backgroundColor: selected ? "var(--accent-soft)" : "var(--bg-elevated)",
                      borderColor: selected ? "var(--accent-primary)" : "var(--border-subtle)",
                    }}
                  >
                    <div>
                      <p className="font-medium">{option.label}</p>
                      <p style={{ color: "var(--text-secondary)" }}>{option.note}</p>
                    </div>
                    {selected && <Check className="w-4 h-4 text-indigo-400 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="onboard-experience" className="block text-xs font-medium">
                Experience Level
              </label>
              <select
                id="onboard-experience"
                value={experienceLevel}
                onChange={(e) => setExperienceLevel(e.target.value as ExperienceLevel)}
                className="w-full rounded-lg border px-3 py-2 text-sm"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
                <option value="competitive">Competitive Programmer</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="onboard-learning-goal" className="block text-xs font-medium">
                Primary Learning Goal
              </label>
              <select
                id="onboard-learning-goal"
                value={learningGoal}
                onChange={(e) => setLearningGoal(e.target.value as LearningGoal)}
                className="w-full rounded-lg border px-3 py-2 text-sm"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <option value="mistake_reduction">Reduce Recurring Mistakes</option>
                <option value="dsa_fundamentals">DSA Fundamentals</option>
                <option value="competitive_programming">Competitive Programming</option>
                <option value="interview_prep">Interview Preparation</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="onboard-interview-goal" className="block text-xs font-medium">
              Interview Preparation Goal
            </label>
            <select
              id="onboard-interview-goal"
              value={interviewGoal}
              onChange={(e) => setInterviewGoal(e.target.value as InterviewGoal)}
              className="w-full rounded-lg border px-3 py-2 text-sm"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <option value="none">Not Targeting Interviews Right Now</option>
              <option value="internship">Software Engineering Internship</option>
              <option value="new_grad">New Grad / Entry-Level SWE</option>
              <option value="experienced">Experienced SWE / Senior Roles</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="onboard-minutes" className="block text-xs font-medium">
                Daily Practice Target (minutes)
              </label>
              <input
                id="onboard-minutes"
                type="number"
                min={5}
                max={600}
                value={dailyMinutes}
                onChange={(e) => setDailyMinutes(Number(e.target.value))}
                className="w-full rounded-lg border px-3 py-2 text-sm"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="onboard-problems" className="block text-xs font-medium">
                Daily Problem Target
              </label>
              <input
                id="onboard-problems"
                type="number"
                min={1}
                max={50}
                value={dailyProblems}
                onChange={(e) => setDailyProblems(Number(e.target.value))}
                className="w-full rounded-lg border px-3 py-2 text-sm"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-lg text-sm font-medium text-white disabled:opacity-60"
            style={{ backgroundColor: "var(--accent-primary)" }}
          >
            {submitting ? "Saving Profile..." : "Complete Onboarding"}
          </button>
        </form>
      </div>
    </div>
  );
}
