import { useEffect, useRef } from "react";

const SIGNATURE_STOPS = [
  "#92301b",
  "#fe4023",
  "#ff9959",
  "#ffdbb8",
  "#fa4628",
  "#993033",
];

interface ArtworkShape {
  freqA: number;
  freqB: number;
  lobe: number;
  twist: number;
  spread: number;
  tiltX: number;
  tiltY: number;
  ampB: number;
}

const SHAPE_PRESETS: ArtworkShape[] = [
  // 0: Off-by-one / Boundary — intertwined asymmetrical ribbon loop
  { freqA: 3, freqB: 5, lobe: 3, twist: 0.18, spread: 0.26, tiltX: -0.24, tiltY: 0.64, ampB: 0.16 },
  // 1: Time limit exceeded — stretched harmonic wave torus
  { freqA: 4, freqB: 6, lobe: 4, twist: 0.22, spread: 0.3, tiltX: -0.28, tiltY: 0.58, ampB: 0.19 },
  // 2: Integer overflow — sweeping flared double-fold ribbons
  { freqA: 3, freqB: 7, lobe: 5, twist: 0.16, spread: 0.34, tiltX: -0.2, tiltY: 0.68, ampB: 0.14 },
  // 3: Missing edge cases — delicate layered silk braid
  { freqA: 2, freqB: 5, lobe: 4, twist: 0.24, spread: 0.28, tiltX: -0.26, tiltY: 0.6, ampB: 0.21 },
  // 4: Incorrect complexity / logic — open sculptural harmonic knots
  { freqA: 5, freqB: 3, lobe: 3, twist: 0.2, spread: 0.32, tiltX: -0.22, tiltY: 0.62, ampB: 0.17 },
];

export interface CopperArtworkProps {
  variant?: number;
  paused?: boolean;
  className?: string;
}

export function CopperArtwork({
  variant = 0,
  paused = false,
  className = "",
}: CopperArtworkProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetShapeRef = useRef<ArtworkShape>(SHAPE_PRESETS[Math.abs(variant) % SHAPE_PRESETS.length]);
  const currentShapeRef = useRef<ArtworkShape>({ ...targetShapeRef.current });
  const timeRef = useRef<number>(0);

  useEffect(() => {
    targetShapeRef.current = SHAPE_PRESETS[Math.abs(variant) % SHAPE_PRESETS.length];
  }, [variant]);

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
    const context = ctx;

    const prefersReduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let frameId = 0;
    let lastMs = -100;
    let tabHidden = typeof document !== "undefined" ? document.hidden : false;
    let inViewport = true;

    const shouldAnimate = () => !paused && !prefersReduced && !tabHidden && inViewport;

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

      const cur = currentShapeRef.current;
      const tgt = targetShapeRef.current;
      const lerp = shouldAnimate() ? 0.035 : 1;
      cur.freqA += (tgt.freqA - cur.freqA) * lerp;
      cur.freqB += (tgt.freqB - cur.freqB) * lerp;
      cur.lobe += (tgt.lobe - cur.lobe) * lerp;
      cur.twist += (tgt.twist - cur.twist) * lerp;
      cur.spread += (tgt.spread - cur.spread) * lerp;
      cur.tiltX += (tgt.tiltX - cur.tiltX) * lerp;
      cur.tiltY += (tgt.tiltY - cur.tiltY) * lerp;
      cur.ampB += (tgt.ampB - cur.ampB) * lerp;

      const t = timeRef.current;
      const { sin, cos, PI } = Math;

      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, w, h);

      const scaleX = w * 0.36;
      const scaleY = Math.min(h * 0.38, w * 0.25);

      context.save();
      context.translate(w * 0.52, h * 0.49);
      context.scale(scaleX, scaleY);
      context.globalCompositeOperation = "lighter";

      const grad = context.createLinearGradient(-1, 0.45, 1, -0.6);
      SIGNATURE_STOPS.forEach((col, i) => {
        grad.addColorStop(i / (SIGNATURE_STOPS.length - 1), col);
      });

      context.strokeStyle = grad;
      context.lineWidth = 1.05 / Math.max(1, Math.min(scaleX, scaleY));

      const isCompact = w < 520;
      const strandCount = isCompact ? 70 : 120;
      const segments = isCompact ? 160 : 220;

      for (let j = 0; j < strandCount; j++) {
        const v = j / (strandCount - 1);
        const phase = v * 1.9 + t;

        context.beginPath();
        for (let i = 0; i <= segments; i++) {
          const u = (i * 2 * PI) / segments;
          const r =
            0.83 +
            0.26 * cos(cur.freqA * u + phase) +
            cur.ampB * cos(cur.freqB * u + v + t * 0.9);
          const x = r * cos(2 * u) + 0.16 * sin(cur.freqA * u + phase);
          const y =
            r * sin(2 * u) * cur.tiltY +
            0.43 * sin(cur.lobe * u + phase) +
            cur.spread * (v - 0.5);
          const px = x + cur.twist * y;
          const py = y + cur.tiltX * x;
          if (i === 0) {
            context.moveTo(px, py);
          } else {
            context.lineTo(px, py);
          }
        }
        context.closePath();
        context.globalAlpha = 0.17 + 0.4 * Math.pow(cos(v * 9), 6);
        context.stroke();
      }

      context.restore();
    };

    const tick = (ms: number) => {
      if (!shouldAnimate()) return;
      frameId = requestAnimationFrame(tick);
      if (ms - lastMs < 32) return;
      lastMs = ms;
      paintFrame();
      timeRef.current += 0.0046;
    };

    const startIfReady = () => {
      cancelAnimationFrame(frameId);
      paintFrame();
      if (shouldAnimate()) {
        frameId = requestAnimationFrame(tick);
      }
    };

    const handleVisibility = () => {
      tabHidden = document.hidden;
      if (tabHidden) {
        cancelAnimationFrame(frameId);
      } else {
        startIfReady();
      }
    };

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          inViewport = entries.some((entry) => entry.isIntersecting);
          if (!inViewport) {
            cancelAnimationFrame(frameId);
          } else {
            startIfReady();
          }
        },
        { threshold: 0.02 }
      );
      observer.observe(canvas);
    }

    const handleResize = () => paintFrame();

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("resize", handleResize);

    startIfReady();

    return () => {
      cancelAnimationFrame(frameId);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("resize", handleResize);
      observer?.disconnect();
    };
  }, [paused, variant]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={className}
      style={{ display: "block", pointerEvents: "none" }}
    />
  );
}
