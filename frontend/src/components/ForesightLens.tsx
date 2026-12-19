import { useEffect, useRef } from "react";

interface LensExample {
  id: string;
  lines: string[];
  bugLineIndex: number;
  badToken: string;
  goodToken: string;
  fixLabel: string;
  note: string;
  mode: "replace" | "dissolve";
}

const EXAMPLES: Record<string, LensExample> = {
  off_by_one: {
    id: "off_by_one",
    lines: [
      "int n = a.size();",
      "int sum = 0;",
      "for (int i = 0; i <= n; ++i) {",
      "  sum += a[i];",
      "}",
    ],
    bugLineIndex: 2,
    badToken: "<=",
    goodToken: "<",
    fixLabel: "i < n",
    note: "Index n is out of bounds",
    mode: "replace",
  },
  tle: {
    id: "tle",
    lines: [
      "for (int x : queries) {",
      "  auto end = a.end();",
      "  auto it = find(a.begin(), end, x);",
      "  if (it != end) ++hits;",
      "}",
    ],
    bugLineIndex: 2,
    badToken: "find(a.begin(), end, x)",
    goodToken: "seen.count(x) > 0",
    fixLabel: "seen.count(x)",
    note: "Linear search on every pass",
    mode: "replace",
  },
  overflow: {
    id: "overflow",
    lines: [
      "int width = 70000;",
      "int height = 50000;",
      "long long area = width * height;",
      "return area;",
      "",
    ],
    bugLineIndex: 2,
    badToken: "width * height",
    goodToken: "1LL * width * height",
    fixLabel: "1LL * width * height",
    note: "Product exceeds 32-bit int",
    mode: "replace",
  },
  memory: {
    id: "memory",
    lines: [
      "void solve(vector<int> a) {",
      "  int n = a.size();",
      "  vector<int> copy = a;",
      "  sort(copy.begin(), copy.end());",
      "}",
    ],
    bugLineIndex: 2,
    badToken: "vector<int> copy = a;",
    goodToken: "// reuse a in-place",
    fixLabel: "sort(a.begin(), a.end())",
    note: "Extra copy costs O(n) space",
    mode: "dissolve",
  },
  edge_cases: {
    id: "edge_cases",
    lines: [
      "int firstElement(const vector<int>& a) {",
      "  int best = a[0];",
      "  if (a.empty()) return -1;",
      "  for (int x : a) best = min(best, x);",
      "  return best;",
    ],
    bugLineIndex: 1,
    badToken: "a[0]",
    goodToken: "a.empty() ? -1 : a[0]",
    fixLabel: "guard a.empty() first",
    note: "Empty input triggers UB",
    mode: "replace",
  },
  initialization: {
    id: "initialization",
    lines: [
      "int countPositive(const vector<int>& a) {",
      "  int cnt;",
      "  for (int x : a) {",
      "    if (x > 0) ++cnt;",
      "  }",
    ],
    bugLineIndex: 1,
    badToken: "int cnt;",
    goodToken: "int cnt = 0;",
    fixLabel: "int cnt = 0",
    note: "Uninitialized local value",
    mode: "replace",
  },
  logic: {
    id: "logic",
    lines: [
      "int mid = (lo + hi) / 2;",
      "if (a[mid] < target) {",
      "  lo = mid;",
      "} else {",
      "  hi = mid;",
    ],
    bugLineIndex: 2,
    badToken: "lo = mid;",
    goodToken: "lo = mid + 1;",
    fixLabel: "lo = mid + 1",
    note: "Loop can stall when lo + 1 == hi",
    mode: "replace",
  },
};

function resolveExample(labelHint: string, variant: number): LensExample {
  const low = (labelHint || "").toLowerCase();
  if (low.includes("off-by-one") || low.includes("boundary") || low.includes("index")) {
    return EXAMPLES.off_by_one;
  }
  if (low.includes("time") || low.includes("limit") || low.includes("complex") || low.includes("tle")) {
    return EXAMPLES.tle;
  }
  if (low.includes("overflow") || low.includes("integer")) {
    return EXAMPLES.overflow;
  }
  if (low.includes("memory") || low.includes("overhead") || low.includes("mle") || low.includes("space")) {
    return EXAMPLES.memory;
  }
  if (low.includes("edge") || low.includes("missing") || low.includes("empty")) {
    return EXAMPLES.edge_cases;
  }
  if (low.includes("init") || low.includes("uninit")) {
    return EXAMPLES.initialization;
  }
  if (low.includes("logic") || low.includes("runtime") || low.includes("wrong")) {
    return EXAMPLES.logic;
  }
  const ordered = [
    EXAMPLES.off_by_one,
    EXAMPLES.tle,
    EXAMPLES.overflow,
    EXAMPLES.memory,
    EXAMPLES.edge_cases,
  ];
  return ordered[Math.abs(variant) % ordered.length];
}

const KEYWORD_RE = /^(int|long|for|auto|return|vector|void|if|else|const|min)$/;
const NUMBER_RE = /^\d+$/;

function drawTokenizedLine(
  ctx: CanvasRenderingContext2D,
  line: string,
  startX: number,
  y: number,
  cw: number,
  opts: {
    lineIndex: number;
    bugLineIndex: number;
    badToken: string;
    goodToken: string;
    fixProgress: number;
    detectGlow: number;
    dimFactor: number;
    isDissolve: boolean;
  }
) {
  const isBugLine = opts.lineIndex === opts.bugLineIndex;
  const badPos = isBugLine && opts.badToken ? line.indexOf(opts.badToken) : -1;

  // Render line number
  ctx.fillStyle = isBugLine ? "rgba(255, 195, 160, 0.72)" : `rgba(136, 118, 107, ${0.85 * opts.dimFactor})`;
  ctx.fillText(String(opts.lineIndex + 1).padStart(2, "0"), startX - 42, y);

  if (badPos === -1) {
    // Normal syntax-highlighted line
    const tokens = line.split(/(\b(?:int|long|for|auto|return|vector|void|if|else|const|min)\b|\b\d+\b)/g);
    let px = startX;
    for (const part of tokens) {
      if (!part) continue;
      if (KEYWORD_RE.test(part)) {
        ctx.fillStyle = `rgba(223, 145, 110, ${opts.dimFactor})`;
      } else if (NUMBER_RE.test(part)) {
        ctx.fillStyle = `rgba(255, 219, 184, ${opts.dimFactor})`;
      } else {
        ctx.fillStyle = `rgba(181, 170, 161, ${opts.dimFactor})`;
      }
      ctx.fillText(part, px, y);
      px += part.length * cw;
    }
    return;
  }

  // Bug line: split into prefix, badToken, suffix
  const prefix = line.slice(0, badPos);
  const suffix = line.slice(badPos + opts.badToken.length);
  let px = startX;

  const paintChunk = (text: string, baseColor: string) => {
    const tokens = text.split(/(\b(?:int|long|for|auto|return|vector|void|if|else|const|min)\b|\b\d+\b)/g);
    for (const part of tokens) {
      if (!part) continue;
      if (KEYWORD_RE.test(part)) {
        ctx.fillStyle = "#e69a74";
      } else if (NUMBER_RE.test(part)) {
        ctx.fillStyle = "#ffdbb8";
      } else {
        ctx.fillStyle = baseColor;
      }
      ctx.fillText(part, px, y);
      px += part.length * cw;
    }
  };

  paintChunk(prefix, "#fff1df");

  const showFix = opts.fixProgress > 0.02;
  const activeToken = opts.fixProgress > 0.5 ? opts.goodToken : opts.badToken;
  const badW = opts.badToken.length * cw;
  const goodW = opts.goodToken.length * cw;
  const boxW = (opts.fixProgress > 0.5 ? goodW : badW) + 8;

  // Highlight backdrop & underline
  if (opts.fixProgress <= 0.5) {
    const a = (0.18 + 0.14 * opts.detectGlow) * (1 - opts.fixProgress * 1.4);
    if (a > 0.01) {
      ctx.fillStyle = `rgba(255, 92, 62, ${a.toFixed(3)})`;
      ctx.fillRect(px - 4, y - 13, badW + 8, 26);
      ctx.fillStyle = `rgba(255, 117, 79, ${Math.min(1, 0.55 + 0.45 * opts.detectGlow).toFixed(3)})`;
      ctx.fillRect(px - 4, y + 12, badW + 8, 1.8);
    }
  } else {
    const g = Math.min(1, (opts.fixProgress - 0.5) * 2);
    ctx.fillStyle = `rgba(175, 201, 153, ${(0.18 * g).toFixed(3)})`;
    ctx.fillRect(px - 4, y - 13, boxW, 26);
    ctx.fillStyle = `rgba(175, 201, 153, ${(0.85 * g).toFixed(3)})`;
    ctx.fillRect(px - 4, y + 12, boxW, 1.8);
  }

  // Draw bad or corrected expression
  if (opts.isDissolve && opts.fixProgress > 0.05 && opts.fixProgress <= 0.55) {
    const fade = Math.max(0, 1 - opts.fixProgress * 2.1);
    ctx.fillStyle = `rgba(255, 133, 95, ${fade.toFixed(3)})`;
    ctx.fillText(opts.badToken, px, y);
  } else if (showFix && opts.fixProgress > 0.5) {
    const fadeIn = Math.min(1, (opts.fixProgress - 0.45) * 2.2);
    ctx.fillStyle = `rgba(195, 224, 173, ${fadeIn.toFixed(3)})`;
    ctx.fillText(activeToken, px, y);
  } else {
    ctx.fillStyle = "#ff855f";
    ctx.fillText(opts.badToken, px, y);
  }

  px += (opts.fixProgress > 0.5 ? goodW : badW);
  paintChunk(suffix, "#fff1df");
}

interface DissolveParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
}

export interface ForesightLensProps {
  variant?: number;
  labelHint?: string;
  paused?: boolean;
  className?: string;
}

export function ForesightLens({
  variant = 0,
  labelHint = "",
  paused = false,
  className = "",
}: ForesightLensProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });
  const exampleRef = useRef<LensExample>(resolveExample(labelHint, variant));
  const timeRef = useRef<number>(0);

  useEffect(() => {
    exampleRef.current = resolveExample(labelHint, variant);
  }, [labelHint, variant]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      ctx = null;
    }
    if (!ctx) return;
    const c = ctx;

    const prefersReduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Seed deterministic dissolve particles (used primarily for Memory Overhead)
    const particles: DissolveParticle[] = Array.from({ length: 26 }, (_, i) => {
      const ang = (i / 26) * Math.PI * 2;
      const spd = 28 + ((i * 19) % 44);
      return {
        x: ((i * 17) % 140) - 70,
        y: ((i * 7) % 14) - 7,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 14,
        size: 1.2 + (i % 3) * 0.65,
        phase: (i * 0.37) % 1,
      };
    });

    // Ambient depth dust specks (subtle, restrained)
    const specks = Array.from({ length: 18 }, (_, i) => ({
      x: ((i * 97) % 620) - 310,
      y: ((i * 53) % 340) - 170,
      r: 0.7 + (i % 3) * 0.45,
      spd: 0.4 + (i % 4) * 0.18,
      off: i * 1.1,
    }));

    let frameId = 0;
    let lastMs = -100;
    let tabHidden = typeof document !== "undefined" ? document.hidden : false;
    let inViewport = true;
    let smoothPx = 0;
    let smoothPy = 0;

    const shouldAnimate = () => !paused && !prefersReduced && !tabHidden && inViewport;

    const disk = (x: number, y: number, r: number, fill?: string | CanvasGradient | null, stroke?: string | CanvasGradient | null, lw = 1) => {
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      if (fill) {
        c.fillStyle = fill;
        c.fill();
      }
      if (stroke) {
        c.strokeStyle = stroke;
        c.lineWidth = lw;
        c.stroke();
      }
    };

    const glow = (x: number, y: number, r: number, color: string) => {
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, color);
      g.addColorStop(1, "transparent");
      disk(x, y, r, g);
    };

    const paintFrame = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w <= 0 || h <= 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(w * dpr);
      const targetH = Math.round(h * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const t = timeRef.current;
      const ex = exampleRef.current;
      const isCompact = w < 520;
      const s = Math.min(w / 760, h / 460) * dpr;

      // Smooth pointer parallax
      const pt = pointerRef.current;
      const lerpP = shouldAnimate() ? 0.06 : 1;
      smoothPx += ((pt.active ? pt.x : 0) - smoothPx) * lerpP;
      smoothPy += ((pt.active ? pt.y : 0) - smoothPy) * lerpP;

      c.setTransform(s, 0, 0, s, canvas.width / 2, canvas.height / 2 - 8 * s);
      c.clearRect(-w * dpr / s, -h * dpr / s, (2 * w * dpr) / s, (2 * h * dpr) / s);

      const { sin, cos, PI } = Math;

      // 10-second cinematic cycle:
      // 0.00 - 0.30: Lens sweeps in & scans code
      // 0.30 - 0.46: Stops & magnifies buggy expression (coral highlight pulse)
      // 0.46 - 0.72: Transforms expression into fix (+ dissolve particles for Memory)
      // 0.72 - 0.88: Hold clean fixed state with subtle orbital pulse
      // 0.88 - 1.00: Smoothly reset & repeat
      const cycle = prefersReduced ? 0.38 : (t % 10.5) / 10.5;
      const detectGlow =
        cycle > 0.25 && cycle < 0.65
          ? Math.sin(Math.min(1, Math.max(0, (cycle - 0.25) / 0.4)) * PI)
          : 0;
      const fixProgress =
        cycle < 0.45
          ? 0
          : cycle < 0.62
            ? (cycle - 0.45) / 0.17
            : cycle < 0.86
              ? 1
              : Math.max(0, 1 - (cycle - 0.86) / 0.14);
      const orbitPulse =
        cycle > 0.55 && cycle < 0.9
          ? Math.sin(((cycle - 0.55) / 0.35) * PI)
          : 0;
      const dimFactor = 0.82 - 0.26 * detectGlow;

      // Warm ambient backdrop glow (blends seamlessly into #101010)
      glow(28 + smoothPx * 14, -4 + smoothPy * 10, 310, "rgba(168, 60, 25, 0.22)");
      if (orbitPulse > 0.05) {
        glow(28, 0, 260, `rgba(255, 138, 88, ${(0.09 * orbitPulse).toFixed(3)})`);
      }

      // Precision faint dot grid
      const gxStep = isCompact ? 26 : 20;
      const gxMax = isCompact ? 11 : 16;
      const gyMax = isCompact ? 7 : 9;
      for (let i = -gxMax; i <= gxMax; i++) {
        for (let k = -gyMax; k <= gyMax; k++) {
          const dist = Math.hypot(i, k);
          if (dist > gxMax + 1) continue;
          const fade = Math.max(0, 1 - dist / (gxMax + 1));
          disk(
            i * gxStep - smoothPx * 5,
            k * gxStep - smoothPy * 4,
            0.85,
            `rgba(234, 195, 168, ${(0.14 * fade).toFixed(3)})`
          );
        }
      }

      // Delicate revolving orbital strands
      c.save();
      c.globalCompositeOperation = "lighter";
      const strandCount = isCompact ? 26 : 48;
      const segments = isCompact ? 110 : 180;
      for (let b = 0; b < 2; b++) {
        for (let i = 0; i < strandCount; i++) {
          const u = i / Math.max(1, strandCount - 1);
          const phase = t * 0.42 + b * PI + u * 0.65;
          const getPt = (v: number): [number, number] => {
            const a = v + phase;
            return [
              (322 + 28 * sin(2 * a + phase)) * cos(v) + smoothPx * 10,
              (132 + 34 * cos(2 * a)) * sin(v) - 60 * cos(v) + 30 * sin(a * 3 + u) + smoothPy * 7,
            ];
          };
          c.beginPath();
          for (let n = 0; n <= segments; n++) {
            const [ox, oy] = getPt((n * 2 * PI) / segments);
            if (n === 0) c.moveTo(ox, oy);
            else c.lineTo(ox, oy);
          }
          const highlight = i % 12 === 0;
          c.strokeStyle = highlight
            ? `rgba(255, 152, 99, ${(0.24 + 0.16 * orbitPulse).toFixed(3)})`
            : b
              ? "rgba(255, 64, 22, 0.04)"
              : "rgba(255, 150, 85, 0.045)";
          c.lineWidth = highlight ? 0.95 : 0.78;
          c.stroke();

          if (highlight) {
            const [nx, ny] = getPt(t * 0.36 + i * 1.7 + b);
            glow(nx, ny, 14 + 6 * orbitPulse, "rgba(255, 95, 42, 0.72)");
            disk(nx, ny, 1.85, "#ffdfac");
          }
        }
      }
      c.restore();

      // Subtle floating dust particles
      for (const sp of specks) {
        const py = sp.y + Math.sin(t * sp.spd + sp.off) * 8 + smoothPy * 6;
        const px = sp.x + Math.cos(t * sp.spd * 0.6 + sp.off) * 6 + smoothPx * 8;
        const alpha = 0.14 + 0.12 * Math.sin(t * 0.8 + sp.off);
        disk(px, py, sp.r, `rgba(255, 212, 178, ${alpha.toFixed(3)})`);
      }

      // Compute gentle floating offset for code plane
      const floatY = sin(t * 0.75) * 4.5 + smoothPy * 4;
      const floatX = smoothPx * 6;

      // Measure font metrics once
      c.font = '600 17.5px "Geist Mono", Consolas, ui-monospace, monospace';
      c.textBaseline = "middle";
      const cw = c.measureText("0").width;
      const bugLine = ex.lines[ex.bugLineIndex] ?? "";
      const badIdx = Math.max(0, bugLine.indexOf(ex.badToken));
      const focusCenterX =
        28 + floatX;
      const codeStartX =
        focusCenterX - (badIdx + ex.badToken.length / 2) * cw;
      const bugY = (ex.bugLineIndex - 2) * 34 - 6 + floatY;

      // Lens smooth cinematic orbit + mouse attraction
      const sweep = Math.pow(Math.max(0, cos(t * 0.68 + PI)), 2.8);
      const lensX =
        focusCenterX +
        (cycle < 0.28 || cycle > 0.86 ? 92 * sin(t * 1.15) * (0.4 + 0.6 * sweep) : 0) +
        smoothPx * 28;
      const lensY =
        bugY +
        (cycle < 0.28 || cycle > 0.86 ? -52 * sweep : 0) +
        smoothPy * 20;

      // Helper to render the 5 floating code lines at a given zoom
      const drawCodeLayer = (zoom: number, isMagnified: boolean) => {
        c.save();
        if (isMagnified) {
          c.translate(lensX, lensY);
          c.scale(zoom, zoom);
          c.translate(-lensX, -lensY);
        }
        c.font = '600 17.5px "Geist Mono", Consolas, ui-monospace, monospace';
        c.textBaseline = "middle";

        // Soft scanning sheen passing across the code plane
        const scanY = -110 + ((t * 48) % 240);
        if (!isMagnified) {
          const scanGrad = c.createLinearGradient(0, scanY - 22, 0, scanY + 22);
          scanGrad.addColorStop(0, "transparent");
          scanGrad.addColorStop(0.5, "rgba(255, 160, 110, 0.06)");
          scanGrad.addColorStop(1, "transparent");
          c.fillStyle = scanGrad;
          c.fillRect(-310, scanY - 22, 660, 44);
        }

        for (let i = 0; i < ex.lines.length; i++) {
          const line = ex.lines[i];
          if (!line) continue;
          const py = (i - 2) * 34 - 6 + floatY;
          drawTokenizedLine(c, line, codeStartX, py, cw, {
            lineIndex: i,
            bugLineIndex: ex.bugLineIndex,
            badToken: ex.badToken,
            goodToken: ex.goodToken,
            fixProgress,
            detectGlow,
            dimFactor: isMagnified ? 0.96 : dimFactor,
            isDissolve: ex.mode === "dissolve",
          });
        }
        c.restore();
      };

      // Base code layer
      drawCodeLayer(1, false);

      // Memory overhead dissolve particles bursting off redundant allocation
      if (ex.mode === "dissolve" && fixProgress > 0.08 && fixProgress < 0.85) {
        const dp = (fixProgress - 0.08) / 0.77;
        for (const ptc of particles) {
          const x = focusCenterX + ptc.x + ptc.vx * dp;
          const y = bugY + ptc.y + ptc.vy * dp;
          const a = Math.max(0, 1 - dp) * 0.85;
          disk(
            x,
            y,
            ptc.size,
            dp < 0.45
              ? `rgba(255, 130, 96, ${a.toFixed(3)})`
              : `rgba(255, 224, 184, ${a.toFixed(3)})`
          );
        }
      }

      // THE FORESIGHT LENS — Genuine clipped magnification with glass reflections
      const lensR = 102;
      c.save();
      disk(lensX, lensY, lensR, "rgba(21, 17, 16, 0.92)");
      c.clip();

      // Subtle warm glass tint + top-left specular sheen
      glow(lensX, lensY, lensR + 18, "rgba(130, 48, 25, 0.34)");
      drawCodeLayer(1.52, true);

      const glassRefl = c.createLinearGradient(
        lensX - lensR,
        lensY - lensR,
        lensX + lensR,
        lensY + lensR
      );
      glassRefl.addColorStop(0, "rgba(255, 232, 204, 0.14)");
      glassRefl.addColorStop(0.28, "rgba(255, 224, 192, 0.03)");
      glassRefl.addColorStop(0.75, "transparent");
      glassRefl.addColorStop(1, "rgba(255, 119, 83, 0.1)");
      disk(lensX, lensY, lensR, glassRefl);
      c.restore();

      // Metallic burnt-orange / champagne glass rim
      const rim = c.createLinearGradient(
        lensX - 82,
        lensY - 92,
        lensX + 82,
        lensY + 92
      );
      rim.addColorStop(0, "#ff7440");
      rim.addColorStop(0.24, "#fff5da");
      rim.addColorStop(0.52, "#883520");
      rim.addColorStop(0.78, "#fa632c");
      rim.addColorStop(1, "#ffe1aa");

      c.save();
      c.shadowBlur = 18;
      c.shadowColor = fixProgress > 0.55 ? "rgba(175, 201, 153, 0.5)" : "rgba(255, 95, 34, 0.7)";
      disk(lensX, lensY, lensR + 1.5, null, rim, 2.8);
      c.restore();

      // Precision concentric rings & rotating reticle dial ticks
      disk(lensX, lensY, lensR - 3, null, "rgba(255, 214, 168, 0.28)", 1);
      disk(lensX, lensY, lensR + 9, null, "rgba(255, 180, 129, 0.32)", 1);

      const tickCount = isCompact ? 64 : 100;
      for (let i = 0; i < tickCount; i++) {
        const ang = (i * 2 * PI) / tickCount + t * 0.12;
        const major = i % 5 === 0;
        const rInner = lensR + 12;
        const rOuter = major ? lensR + 20 : lensR + 15.5;
        c.beginPath();
        c.moveTo(lensX + rInner * cos(ang), lensY + rInner * sin(ang));
        c.lineTo(lensX + rOuter * cos(ang), lensY + rOuter * sin(ang));
        c.strokeStyle = major
          ? `rgba(255, 202, 146, ${(0.72 + 0.28 * orbitPulse).toFixed(3)})`
          : "rgba(255, 207, 150, 0.22)";
        c.lineWidth = major ? 1.15 : 0.85;
        c.stroke();
      }

      // Clean floating diagnostic pill beneath lens composition
      c.textAlign = "center";
      c.font = '500 13.5px "Geist Mono", Consolas, ui-monospace, monospace';
      const prefixLabel = fixProgress > 0.5 ? "Fixed: " : "Example fix: ";
      const labelText = `${prefixLabel}${ex.fixLabel}   ·   ${ex.note}`;
      const pillW = c.measureText(labelText).width + 34;
      const pillY = 160;

      c.fillStyle = "rgba(24, 19, 17, 0.9)";
      c.beginPath();
      c.roundRect(18 - pillW / 2, pillY, pillW, 38, 19);
      c.fill();
      c.strokeStyle =
        fixProgress > 0.5
          ? "rgba(175, 201, 153, 0.48)"
          : "rgba(130, 67, 46, 0.85)";
      c.lineWidth = 1;
      c.stroke();

      c.fillStyle = fixProgress > 0.5 ? "#c3e0ad" : "#ffc6a4";
      c.fillText(labelText, 18, pillY + 20);
      c.textAlign = "left";
    };

    const tick = (now: number) => {
      if (!shouldAnimate()) return;
      frameId = requestAnimationFrame(tick);
      if (now - lastMs < 24) return;
      const delta = Math.min(60, Math.max(0, lastMs < 0 ? 16 : now - lastMs));
      lastMs = now;
      timeRef.current += delta / 1000;
      paintFrame();
    };

    const startIfReady = () => {
      cancelAnimationFrame(frameId);
      paintFrame();
      if (shouldAnimate()) {
        frameId = requestAnimationFrame(tick);
      }
    };

    const onPointerMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      pointerRef.current = {
        x: Math.max(-1, Math.min(1, nx)),
        y: Math.max(-1, Math.min(1, ny)),
        active: true,
      };
    };

    const onPointerLeave = () => {
      pointerRef.current.active = false;
    };

    const onVisibility = () => {
      tabHidden = document.hidden;
      if (tabHidden) cancelAnimationFrame(frameId);
      else startIfReady();
    };

    const onResize = () => paintFrame();

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          inViewport = entries.some((entry) => entry.isIntersecting);
          if (!inViewport) cancelAnimationFrame(frameId);
          else startIfReady();
        },
        { threshold: 0.02 }
      );
      observer.observe(canvas);
    }

    canvas.addEventListener("mousemove", onPointerMove);
    canvas.addEventListener("mouseleave", onPointerLeave);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("resize", onResize);

    startIfReady();

    return () => {
      cancelAnimationFrame(frameId);
      canvas.removeEventListener("mousemove", onPointerMove);
      canvas.removeEventListener("mouseleave", onPointerLeave);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("resize", onResize);
      observer?.disconnect();
    };
  }, [paused, variant, labelHint]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={className}
      style={{ display: "block" }}
    />
  );
}
