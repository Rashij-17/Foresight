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
  const [dailyMinutes, setDailyMinutes] = useState<string>(
    String(initialProfile.daily_practice_target_minutes)
  );
  const [dailyProblems, setDailyProblems] = useState<string>(
    String(initialProfile.daily_problem_target)
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleLanguage(lang: SupportedLanguage) {
    setLanguages((prev) =>
      prev.includes(lang) ? (prev.length > 1 ? prev.filter((l) => l !== lang) : prev) : [...prev, lang]
    );
  }

  function sanitizeIntInput(raw: string): string {
    if (raw === "") return "";
    return raw.replace(/^0+(?=\d)/, "");
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    const parsedMinutes = Number.parseInt(dailyMinutes, 10);
    const parsedProblems = Number.parseInt(dailyProblems, 10);
    if (!Number.isInteger(parsedMinutes) || parsedMinutes < 5 || parsedMinutes > 600) {
      setError("Daily practice target must be a whole number between 5 and 600 minutes.");
      return;
    }
    if (!Number.isInteger(parsedProblems) || parsedProblems < 1 || parsedProblems > 50) {
      setError("Daily problem target must be a whole number between 1 and 50 problems.");
      return;
    }

    setSubmitting(true);

    try {
      const updated = await completeOnboarding({
        preferred_languages: languages,
        experience_level: experienceLevel,
        learning_goal: learningGoal,
        interview_goal: interviewGoal,
        daily_practice_target_minutes: parsedMinutes,
        daily_problem_target: parsedProblems,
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
      style={{
        backgroundColor: "var(--bg-primary)",
        color: "var(--text-primary)",
      }}
    >
      <div
        className="fs-enter relative z-10 max-w-xl w-full rounded-2xl border p-6 sm:p-8 space-y-6"
        style={{ backgroundColor: "var(--bg-secondary)", borderColor: "var(--border-subtle)" }}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="fs-eyebrow" style={{ color: "var(--accent-peach)" }}>
              Learner Onboarding
            </p>
            <h1 className="font-display text-2xl font-medium tracking-[-0.03em] mt-2">
              Welcome to Foresight, {username}
            </h1>
            <p className="text-xs mt-1 leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Configure your baseline targets so diagnostics and future recommendations match your
              goals.
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="aurora-btn-secondary text-xs px-3 py-1.5"
            style={{ color: "var(--text-secondary)" }}
          >
            Sign out
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="aurora-enter rounded-xl border p-3.5 flex items-start gap-2.5 text-xs"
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

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
          <div className="space-y-2">
            <span className="block text-xs font-medium">Preferred Programming Languages</span>
            <div className="grid grid-cols-2 gap-2.5">
              {LANGUAGE_OPTIONS.map((option) => {
                const selected = languages.includes(option.id);
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => toggleLanguage(option.id)}
                    className="flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs transition-all duration-150"
                    style={{
                      backgroundColor: selected ? "var(--accent-soft)" : "var(--bg-elevated)",
                      borderColor: selected ? "var(--accent-primary)" : "var(--border-subtle)",
                    }}
                  >
                    <div>
                      <p className="font-semibold">{option.label}</p>
                      <p style={{ color: "var(--text-secondary)" }}>{option.note}</p>
                    </div>
                    {selected && (
                      <Check className="w-4 h-4 shrink-0" style={{ color: "var(--accent-primary)" }} />
                    )}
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
                className="aurora-input w-full px-3.5 py-2.5 text-sm"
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
                className="aurora-input w-full px-3.5 py-2.5 text-sm"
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
              className="aurora-input w-full px-3.5 py-2.5 text-sm"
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
                inputMode="numeric"
                required
                min={5}
                max={600}
                value={dailyMinutes}
                onChange={(e) => setDailyMinutes(sanitizeIntInput(e.target.value))}
                className="aurora-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="onboard-problems" className="block text-xs font-medium">
                Daily Problem Target
              </label>
              <input
                id="onboard-problems"
                type="number"
                inputMode="numeric"
                required
                min={1}
                max={50}
                value={dailyProblems}
                onChange={(e) => setDailyProblems(sanitizeIntInput(e.target.value))}
                className="aurora-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="aurora-btn-primary w-full py-2.5 text-sm disabled:opacity-60"
          >
            {submitting ? "Saving Profile..." : "Complete Onboarding"}
          </button>
        </form>
      </div>
    </div>
  );
}
