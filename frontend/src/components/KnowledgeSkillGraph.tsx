import { useMemo, useState } from "react";
import type { ConceptMasteryItem, DiagnosticStatusCode } from "../types/knowledge";

const TIER_HEADERS: Array<{ tier: number; title: string; subtitle: string }> = [
  { tier: 1, title: "1. Basics", subtitle: "Core building blocks" },
  { tier: 2, title: "2. Patterns", subtitle: "Fast scans & search" },
  { tier: 3, title: "3. Structures", subtitle: "Stacks, heaps & trees" },
  { tier: 4, title: "4. Advanced", subtitle: "Graphs, DP & recursion" },
];

const GRAPH_STATUS_META: Record<
  DiagnosticStatusCode,
  { short: string; stroke: string; glow: string; bg: string }
> = {
  PROFICIENT: {
    short: "Strong",
    stroke: "#AFC999",
    glow: "rgba(175, 201, 153, 0.25)",
    bg: "rgba(175, 201, 153, 0.12)",
  },
  IMPLEMENTATION_WEAKNESS: {
    short: "Fix Bugs",
    stroke: "#EBBE7D",
    glow: "rgba(235, 190, 125, 0.25)",
    bg: "rgba(235, 190, 125, 0.12)",
  },
  CONCEPTUAL_WEAKNESS: {
    short: "Needs Study",
    stroke: "#FF9076",
    glow: "rgba(255, 144, 118, 0.28)",
    bg: "rgba(255, 144, 118, 0.12)",
  },
  LIMITED_PRACTICE: {
    short: "Practicing",
    stroke: "#D8C7B2",
    glow: "rgba(216, 199, 178, 0.22)",
    bg: "rgba(216, 199, 178, 0.10)",
  },
  INSUFFICIENT_DATA: {
    short: "New",
    stroke: "#6B6862",
    glow: "rgba(170, 166, 159, 0.14)",
    bg: "rgba(170, 166, 159, 0.08)",
  },
};

const CANVAS_W = 1080;
const CANVAS_H = 560;
const NODE_W = 200;
const NODE_H = 66;
const COL_CENTERS = [122, 400, 678, 956];

interface PositionedNode {
  concept: ConceptMasteryItem;
  cx: number;
  cy: number;
}

interface KnowledgeSkillGraphProps {
  concepts: ConceptMasteryItem[];
  selectedSlug: string | null;
  statusFilter: string;
  onSelectConcept: (slug: string) => void;
}

export function KnowledgeSkillGraph({
  concepts,
  selectedSlug,
  statusFilter,
  onSelectConcept,
}: KnowledgeSkillGraphProps) {
  const [hoveredSlug, setHoveredSlug] = useState<string | null>(null);
  const focusSlug = hoveredSlug ?? selectedSlug;

  const { nodesBySlug, positionedNodes, edges } = useMemo(() => {
    const byTier = new Map<number, ConceptMasteryItem[]>();
    for (const tier of [1, 2, 3, 4]) byTier.set(tier, []);
    for (const c of concepts) {
      const t = Math.min(4, Math.max(1, c.difficulty_tier || 1));
      byTier.get(t)!.push(c);
    }

    const posMap = new Map<string, PositionedNode>();
    const allPos: PositionedNode[] = [];

    for (const tier of [1, 2, 3, 4]) {
      const list = byTier.get(tier) ?? [];
      const count = list.length;
      const topPad = 78;
      const usableH = CANVAS_H - topPad - 30;
      const stepY = count > 1 ? usableH / count : 0;

      list.forEach((concept, idx) => {
        const cx = COL_CENTERS[tier - 1];
        const cy = count === 1 ? topPad + usableH / 2 : topPad + stepY * (idx + 0.5);
        const node = { concept, cx, cy };
        posMap.set(concept.slug, node);
        allPos.push(node);
      });
    }

    const builtEdges: Array<{ from: PositionedNode; to: PositionedNode; id: string }> = [];
    for (const node of allPos) {
      for (const prereqSlug of node.concept.prerequisites) {
        const from = posMap.get(prereqSlug);
        if (from) {
          builtEdges.push({
            id: `${prereqSlug}->${node.concept.slug}`,
            from,
            to: node,
          });
        }
      }
    }

    return { nodesBySlug: posMap, positionedNodes: allPos, edges: builtEdges };
  }, [concepts]);

  const relatedSlugs = useMemo(() => {
    if (!focusSlug) return null;
    const set = new Set<string>([focusSlug]);
    const focused = nodesBySlug.get(focusSlug);
    if (focused) {
      focused.concept.prerequisites.forEach((p) => set.add(p));
    }
    for (const edge of edges) {
      if (edge.from.concept.slug === focusSlug) {
        set.add(edge.to.concept.slug);
      }
    }
    return set;
  }, [focusSlug, nodesBySlug, edges]);

  return (
    <section
      className="aurora-card p-4 sm:p-5 space-y-3"
      aria-label="Interactive Skill Tree Graph"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span style={{ color: "var(--text-secondary)" }}>
          Hover or click any topic to light up what you need first and what it unlocks next.
        </span>
        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          {(Object.entries(GRAPH_STATUS_META) as Array<
            [DiagnosticStatusCode, (typeof GRAPH_STATUS_META)[DiagnosticStatusCode]]
          >).map(([code, meta]) => (
            <span key={code} className="inline-flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-full inline-block"
                style={{ backgroundColor: meta.stroke }}
              />
              <span style={{ color: "var(--text-secondary)" }}>{meta.short}</span>
            </span>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="relative min-w-[820px] rounded-xl border p-2" style={{ borderColor: "var(--border-subtle)", backgroundColor: "#101010" }}>
          {/* Tier Column Labels */}
          <div className="grid grid-cols-4 gap-2 px-3 pt-1 pb-2 text-center">
            {TIER_HEADERS.map((col) => (
              <div key={col.tier}>
                <div className="font-display text-xs font-semibold" style={{ color: "var(--text-primary)" }}>
                  {col.title}
                </div>
                <div className="text-[10px]" style={{ color: "var(--text-secondary)" }}>
                  {col.subtitle}
                </div>
              </div>
            ))}
          </div>

          <svg
            viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
            className="w-full h-auto select-none"
            role="img"
            aria-label="Topic prerequisite flow graph"
          >
            <defs>
              <filter id="auroraNodeGlow" x="-25%" y="-25%" width="150%" height="150%">
                <feGaussianBlur stdDeviation="5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
              <marker
                id="arrowMuted"
                markerWidth="6"
                markerHeight="6"
                refX="5"
                refY="3"
                orient="auto"
              >
                <path d="M0,0 L6,3 L0,6 Z" fill="rgba(170, 166, 159, 0.35)" />
              </marker>
              <marker
                id="arrowActive"
                markerWidth="7"
                markerHeight="7"
                refX="5"
                refY="3.5"
                orient="auto"
              >
                <path d="M0,0 L7,3.5 L0,7 Z" fill="#FF9959" />
              </marker>
            </defs>

            {/* Prerequisite Curves */}
            <g>
              {edges.map((edge) => {
                const x1 = edge.from.cx + NODE_W / 2 - 2;
                const y1 = edge.from.cy;
                const x2 = edge.to.cx - NODE_W / 2 - 4;
                const y2 = edge.to.cy;
                const dx = (x2 - x1) * 0.55;
                const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;

                const isEdgeActive =
                  focusSlug !== null &&
                  (edge.from.concept.slug === focusSlug || edge.to.concept.slug === focusSlug);
                const isDimmed = focusSlug !== null && !isEdgeActive;

                return (
                  <g key={edge.id}>
                    <path
                      d={d}
                      fill="none"
                      stroke={isEdgeActive ? "rgba(255, 153, 89, 0.36)" : "rgba(170, 166, 159, 0.16)"}
                      strokeWidth={isEdgeActive ? 3.5 : 1.3}
                      opacity={isDimmed ? 0.25 : 1}
                      markerEnd={isEdgeActive ? "url(#arrowActive)" : "url(#arrowMuted)"}
                      style={{ transition: "opacity 180ms ease, stroke 180ms ease" }}
                    />
                    {isEdgeActive && (
                      <path
                        d={d}
                        fill="none"
                        stroke="#FFC3A0"
                        strokeWidth={2}
                        className="aurora-graph-edge-active"
                      />
                    )}
                  </g>
                );
              })}
            </g>

            {/* Interactive Topic Nodes */}
            <g>
              {positionedNodes.map(({ concept, cx, cy }) => {
                const isHistoricalOnly =
                  concept.evidence_mode === "historical_only" ||
                  (concept.proficiency_available === false &&
                    (concept.unique_solved_count ?? 0) > 0);
                const meta = isHistoricalOnly
                  ? {
                      short: "History",
                      stroke: "#D8C7B2",
                      glow: "rgba(216, 199, 178, 0.22)",
                      bg: "rgba(216, 199, 178, 0.10)",
                    }
                  : GRAPH_STATUS_META[concept.diagnostic_status] ??
                    GRAPH_STATUS_META.INSUFFICIENT_DATA;
                const isSelected = selectedSlug === concept.slug;
                const isHovered = hoveredSlug === concept.slug;
                const matchesFilter = !statusFilter || concept.diagnostic_status === statusFilter;
                const inFocusPath = !relatedSlugs || relatedSlugs.has(concept.slug);
                const opacity = !matchesFilter ? 0.2 : inFocusPath ? 1 : 0.42;

                const ringR = 14;
                const ringCirc = 2 * Math.PI * ringR;
                const pct = Math.min(100, Math.max(0, Math.round(concept.proficiency_score)));
                const dashOffset = isHistoricalOnly ? ringCirc * 0.72 : ringCirc * (1 - pct / 100);
                const uniqueSolved = concept.unique_solved_count ?? concept.accepted_count;
                const histOnlySolved = concept.historical_only_solved_count ?? 0;

                const left = cx - NODE_W / 2;
                const top = cy - NODE_H / 2;

                const nodeStatusLabel =
                  concept.diagnostic_status === "CONCEPTUAL_WEAKNESS" && !isHistoricalOnly
                    ? "Study"
                    : meta.short;
                const subtext = isHistoricalOnly
                  ? `${uniqueSolved} solved · Hist`
                  : histOnlySolved > 0
                    ? `${nodeStatusLabel} · ${uniqueSolved} solved`
                    : `${nodeStatusLabel} · ${concept.accepted_count}/${concept.distinct_problems_count} AC`;

                return (
                  <g
                    key={concept.slug}
                    transform={`translate(${left}, ${top})`}
                    style={{
                      cursor: "pointer",
                      opacity,
                      transition: "opacity 180ms ease, transform 180ms ease",
                    }}
                    onMouseEnter={() => setHoveredSlug(concept.slug)}
                    onMouseLeave={() => setHoveredSlug(null)}
                    onClick={() => onSelectConcept(concept.slug)}
                    role="button"
                    tabIndex={0}
                    aria-label={concept.name}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelectConcept(concept.slug);
                      }
                    }}
                  >
                    <title>{concept.name}</title>
                    {/* Ambient Glow when selected/hovered */}
                    {(isSelected || isHovered) && (
                      <rect
                        x={-3}
                        y={-3}
                        width={NODE_W + 6}
                        height={NODE_H + 6}
                        rx={16}
                        fill="none"
                        stroke={isSelected ? "#FF9959" : meta.stroke}
                        strokeWidth={1.6}
                        opacity={0.7}
                      />
                    )}

                    {/* Node Card Body */}
                    <rect
                      x={0}
                      y={0}
                      width={NODE_W}
                      height={NODE_H}
                      rx={10}
                      fill={isSelected ? "#23211F" : "#171615"}
                      stroke={isSelected ? "#FFC3A0" : meta.stroke}
                      strokeOpacity={isSelected ? 0.9 : 0.45}
                      strokeWidth={isSelected ? 1.6 : 1.1}
                      strokeDasharray={isHistoricalOnly ? "4 3" : undefined}
                    />

                    {/* Circular Progress Ring */}
                    <g transform="translate(26, 33)">
                      <circle
                        r={ringR}
                        fill={meta.bg}
                        stroke="rgba(170, 166, 159, 0.2)"
                        strokeWidth={3}
                      />
                      <circle
                        r={ringR}
                        fill="none"
                        stroke={meta.stroke}
                        strokeWidth={3}
                        strokeLinecap="round"
                        strokeDasharray={isHistoricalOnly ? "3 4" : ringCirc}
                        strokeDashoffset={dashOffset}
                        transform="rotate(-90)"
                        style={{ transition: "stroke-dashoffset 400ms ease" }}
                      />
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill="#F6F2EA"
                        fontSize={isHistoricalOnly ? "9" : "9.5"}
                        fontWeight="600"
                        fontFamily="Geist Mono, monospace"
                      >
                        {isHistoricalOnly ? uniqueSolved : `${pct}%`}
                      </text>
                    </g>

                    {/* Human-Friendly Topic Label + Plain Subtext */}
                    <text
                      x={48}
                      y={27}
                      fill="#F6F2EA"
                      fontSize="11.5"
                      fontWeight="500"
                      fontFamily="Geist, Inter, sans-serif"
                    >
                      {concept.name.length > 21 ? `${concept.name.slice(0, 19)}…` : concept.name}
                    </text>

                    <text
                      x={48}
                      y={46}
                      fill={meta.stroke}
                      fontSize="9.2"
                      fontWeight="500"
                      fontFamily="Geist Mono, monospace"
                    >
                      {subtext}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>
        </div>
      </div>
    </section>
  );
}
