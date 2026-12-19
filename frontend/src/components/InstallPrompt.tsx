import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "foresight_pwa_install_dismissed_v1";

export function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setDeferred(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!deferred || dismissed) return null;

  const handleInstall = async () => {
    try {
      await deferred.prompt();
      await deferred.userChoice;
    } finally {
      setDeferred(null);
    }
  };

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // ignore storage quota errors
    }
  };

  return (
    <div
      role="region"
      aria-label="Install Foresight app"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-24px)] max-w-md rounded-2xl border px-4 py-3 flex items-center gap-3 shadow-2xl"
      style={{
        backgroundColor: "rgba(21, 21, 20, 0.96)",
        borderColor: "var(--border-subtle)",
        paddingBottom: "calc(12px + env(safe-area-inset-bottom, 0px))",
      }}
    >
      <img
        src="/brand/foresight-keycap-256.png"
        alt=""
        width={34}
        height={34}
        className="w-[34px] h-[34px] object-contain shrink-0"
        draggable={false}
      />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium truncate" style={{ color: "var(--text-primary)" }}>
          Install Foresight
        </p>
        <p className="text-[11px] truncate" style={{ color: "var(--text-muted)" }}>
          Fast launch, offline shell, standalone window.
        </p>
      </div>
      <button
        type="button"
        onClick={() => void handleInstall()}
        className="fs-btn-primary text-[12px] py-1.5 px-3.5 shrink-0 inline-flex items-center gap-1.5 min-h-[36px]"
      >
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
        Install
      </button>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Dismiss install prompt"
        className="p-1.5 rounded-full transition-colors hover:bg-[#242322] shrink-0"
        style={{ color: "var(--text-muted)" }}
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
}
