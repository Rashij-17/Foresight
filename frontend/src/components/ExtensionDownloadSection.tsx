import { useState } from "react";
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  FolderOpen,
  Puzzle,
  ShieldCheck,
} from "lucide-react";

const EXTENSION_DOWNLOAD_URL = "/downloads/foresight-sync-v0.2.0-prod.zip";
const EXTENSION_DOWNLOAD_FILENAME = "foresight-sync-v0.3.2.zip";
const BACKEND_URL = "https://foresight-8st1.onrender.com";

const INSTALL_STEPS: Array<{ title: string; detail: string; code?: string }> = [
  {
    title: "Download & unzip to a permanent folder",
    detail:
      "Extract the downloaded ZIP (e.g. to Documents\\Foresight-Extension). Do not delete or move this folder after installing — your browser loads the extension directly from it.",
  },
  {
    title: "Open your browser's Extensions page",
    detail:
      "Visit the extensions URL in a new tab (use edge://extensions on Edge or brave://extensions on Brave) and toggle Developer mode ON.",
    code: "chrome://extensions",
  },
  {
    title: "Load unpacked & pin Foresight Sync",
    detail:
      "Click Load unpacked, select the extracted folder containing manifest.json, and pin the Foresight Sync coral keycap icon to your toolbar.",
  },
  {
    title: "Sign in with your Foresight account",
    detail:
      "Click the toolbar icon, keep the Backend URL set to the address below, and sign in with your Foresight username/email and password.",
    code: BACKEND_URL,
  },
  {
    title: "Capture new attempts & import LeetCode history",
    detail:
      "Open a signed-in leetcode.com tab and click Import LeetCode History ↗ in the popup to bring over solved problems in one click (no cookies sent). New LeetCode submissions capture automatically, and Codeforces submission pages include a 1-click Sync code to Foresight ↗ button.",
  },
];

interface ExtensionDownloadSectionProps {
  standalone?: boolean;
  onBack?: () => void;
}

export function ExtensionDownloadSection({
  standalone = false,
  onBack,
}: ExtensionDownloadSectionProps) {
  const [copiedKey, setCopiedKey] = useState<"backend" | "chrome" | null>(null);

  async function copyText(text: string, key: "backend" | "chrome") {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      setCopiedKey(null);
    }
  }

  const card = (
    <section
      className="aurora-card p-6 space-y-5"
      aria-labelledby="extension-download-heading"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Puzzle className="w-4 h-4 shrink-0" style={{ color: "var(--accent-primary)" }} />
            <h2
              id="extension-download-heading"
              className="font-display text-sm sm:text-base font-semibold"
            >
              Foresight Sync Browser Extension
            </h2>
            <span
              className="text-[11px] font-mono px-2 py-0.5 rounded-full border"
              style={{
                backgroundColor: "var(--accent-soft)",
                borderColor: "rgba(255, 119, 83, 0.3)",
                color: "var(--accent-peach)",
              }}
            >
              v0.3.2 · MV3
            </span>
          </div>
          <p className="text-xs leading-relaxed max-w-2xl" style={{ color: "var(--text-secondary)" }}>
            Automatically capture your <strong style={{ color: "var(--text-primary)" }}>LeetCode</strong>{" "}
            and <strong style={{ color: "var(--text-primary)" }}>Codeforces</strong> submissions &amp;
            source code for instant static analysis. Works on Chrome, Edge, Brave, Arc, and other
            Chromium browsers (~45 KB).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <a
            href={EXTENSION_DOWNLOAD_URL}
            download={EXTENSION_DOWNLOAD_FILENAME}
            className="aurora-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download Extension (.zip)</span>
          </a>
          <button
            type="button"
            onClick={() => void copyText(BACKEND_URL, "backend")}
            className="aurora-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs"
          >
            {copiedKey === "backend" ? (
              <>
                <Check className="w-3.5 h-3.5" style={{ color: "var(--color-success)" }} />
                <span>Backend URL Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Backend URL</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div
        className="aurora-elevated p-4 space-y-2.5"
        aria-label="Extracted extension folder contents"
      >
        <div className="flex items-center gap-2 text-xs font-medium">
          <FolderOpen className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--accent-peach)" }} />
          <span>Confirm these files are at the top level after unzipping</span>
        </div>
        <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
          {[
            "manifest.json",
            "background.js",
            "content.js",
            "leetcodeBridge.js",
            "assets/",
            "icons/",
            "src/",
          ].map((item) => (
            <span
              key={item}
              className="px-2 py-1 rounded-md border"
              style={{
                backgroundColor: "var(--bg-code)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-secondary)",
              }}
            >
              {item}
            </span>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-[0.08em]" style={{ color: "var(--text-muted)" }}>
          Installation Instructions
        </h3>
        <ol className="space-y-2.5">
          {INSTALL_STEPS.map((step, index) => (
            <li
              key={step.title}
              className="aurora-elevated p-3.5 flex items-start gap-3 text-xs"
            >
              <span
                className="w-5 h-5 rounded-full flex items-center justify-center font-mono text-[11px] font-semibold shrink-0 mt-0.5"
                style={{
                  backgroundColor: "var(--accent-soft)",
                  color: "var(--accent-primary)",
                }}
              >
                {index + 1}
              </span>
              <div className="space-y-1 min-w-0 flex-1">
                <p className="font-medium" style={{ color: "var(--text-primary)" }}>
                  {step.title}
                </p>
                <p className="leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  {step.detail}
                </p>
                {step.code && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <code
                      className="px-2.5 py-1 rounded-md border text-[11px] font-mono break-all"
                      style={{
                        backgroundColor: "var(--bg-code)",
                        borderColor: "var(--border-subtle)",
                        color: "var(--accent-peach)",
                      }}
                    >
                      {step.code}
                    </code>
                    {step.code === "chrome://extensions" && (
                      <button
                        type="button"
                        onClick={() => void copyText("chrome://extensions", "chrome")}
                        className="inline-flex items-center gap-1 text-[11px] hover:underline"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {copiedKey === "chrome" ? (
                          <>
                            <Check className="w-3 h-3" style={{ color: "var(--color-success)" }} />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>
      </div>

      <div
        className="rounded-xl border p-3.5 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs"
        style={{
          borderColor: "var(--border-subtle)",
          backgroundColor: "rgba(255, 255, 255, 0.02)",
          color: "var(--text-secondary)",
        }}
      >
        <div className="flex items-start gap-2.5">
          <ShieldCheck
            className="w-4 h-4 shrink-0 mt-0.5"
            style={{ color: "var(--color-success)" }}
          />
          <p className="leading-relaxed">
            <strong style={{ color: "var(--text-primary)" }}>Privacy-first:</strong> Only captures
            LeetCode &amp; Codeforces submissions while you are signed in and active. Never collects
            browsing history, passwords, or third-party session cookies.
          </p>
        </div>
        <div className="space-y-1 leading-relaxed">
          <p>
            <strong style={{ color: "var(--text-primary)" }}>Troubleshooting:</strong> Refresh open
            LeetCode tabs once after installing. If the free-tier API is waking up (~30–60s), queued
            submissions stay saved — click <strong>Retry ↗</strong> in the popup to flush them.
          </p>
          <p>
            <strong style={{ color: "var(--text-primary)" }}>Updating:</strong> Unzip a newer ZIP
            over the same folder, open <code>chrome://extensions</code>, and click{" "}
            <strong>Reload</strong> on Foresight Sync.
          </p>
        </div>
      </div>
    </section>
  );

  if (!standalone) return card;

  return (
    <div
      className="min-h-screen px-4 py-8 sm:py-12"
      style={{ backgroundColor: "var(--bg-primary)", color: "var(--text-primary)" }}
    >
      <div className="max-w-4xl mx-auto space-y-6 aurora-enter">
        <div className="flex items-center justify-between gap-4">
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
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="aurora-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Sign In</span>
            </button>
          )}
        </div>
        {card}
      </div>
    </div>
  );
}
