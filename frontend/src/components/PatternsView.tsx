import { useState } from "react";
import { KnowledgeMapView } from "./KnowledgeMapView";
import { MistakeIntelligenceView } from "./MistakeIntelligenceView";

interface PatternsViewProps {
  initialTab?: "mistakes" | "knowledge";
  onTabChange?: (tab: "mistakes" | "knowledge") => void;
}

export function PatternsView({ initialTab = "mistakes", onTabChange }: PatternsViewProps) {
  const [tab, setTab] = useState<"mistakes" | "knowledge">(initialTab);

  const switchTab = (next: "mistakes" | "knowledge") => {
    setTab(next);
    onTabChange?.(next);
  };

  return (
    <div className="space-y-8 fs-enter py-8 md:py-12">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 fs-rule-bottom">
        <div className="space-y-3">
          <p className="fs-eyebrow">Diagnostic report</p>
          <h1 className="fs-page-title">
            Your recurring
            <br />
            <em>patterns.</em>
          </h1>
        </div>

        <div className="inline-flex items-center gap-6" role="tablist" aria-label="Pattern views">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "mistakes"}
            onClick={() => switchTab("mistakes")}
            className="inline-flex items-center gap-2 text-[14px] pb-2 border-b transition-colors min-h-[44px]"
            style={{
              color: tab === "mistakes" ? "var(--text-primary)" : "var(--text-muted)",
              borderColor: tab === "mistakes" ? "var(--accent-orange)" : "transparent",
            }}
          >
            {tab === "mistakes" && <span className="fs-nav-dot" />}
            <span>Mistake Intelligence</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === "knowledge"}
            onClick={() => switchTab("knowledge")}
            className="inline-flex items-center gap-2 text-[14px] pb-2 border-b transition-colors min-h-[44px]"
            style={{
              color: tab === "knowledge" ? "var(--text-primary)" : "var(--text-muted)",
              borderColor: tab === "knowledge" ? "var(--accent-orange)" : "transparent",
            }}
          >
            {tab === "knowledge" && <span className="fs-nav-dot" />}
            <span>Knowledge Map</span>
          </button>
        </div>
      </header>

      {tab === "mistakes" ? (
        <MistakeIntelligenceView onOpenKnowledgeMap={() => switchTab("knowledge")} />
      ) : (
        <KnowledgeMapView />
      )}
    </div>
  );
}
