"use client";

import { useEffect, useId, useRef } from "react";

interface Logo3DProps {
  size?: number;
  className?: string;
}

/**
 * Custom winged "K" monogram matching the Kertex/Kestrel glossy violet-indigo mark.
 * Rendered as 18 stacked SVG extrusion layers in CSS 3D space for a solid metallic sculpture.
 */
function WingedKPaths({
  fill,
  stroke,
  strokeWidth = 0,
  gloss = false,
  glossId,
}: {
  fill: string;
  stroke?: string;
  strokeWidth?: number;
  gloss?: boolean;
  glossId?: string;
}) {
  return (
    <>
      {/* Left swept spine */}
      <path
        d="M22 18 L42 18 L46 46 L42 82 L22 82 L29 50 Z"
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
      {/* Upper wing arm */}
      <path
        d="M36 49 L68 17 L86 17 L56 50 Z"
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
      {/* Lower wing arm */}
      <path
        d="M38 47 L56 47 L86 83 L66 83 Z"
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
      {/* Sharp center chevron accent */}
      <path
        d="M42 48 L62 28 L55 48 L62 72 Z"
        fill={fill}
        fillOpacity={gloss ? 0.35 : 0.9}
      />
      {gloss && glossId && (
        <path
          d="M22 18 L42 18 L46 46 L42 82 L22 82 L29 50 Z M36 49 L68 17 L86 17 L56 50 Z M38 47 L56 47 L86 83 L66 83 Z"
          fill={`url(#${glossId})`}
        />
      )}
    </>
  );
}

const LAYER_COUNT = 16;
const HALF_DEPTH = 14;

export function Logo3D({ size = 136, className = "" }: Logo3DProps) {
  const uid = useId().replace(/:/g, "");
  const frontGradId = `kertex-k-front-${uid}`;
  const glossGradId = `kertex-k-gloss-${uid}`;
  const containerRef = useRef<HTMLDivElement>(null);
  const sculptureRef = useRef<HTMLDivElement>(null);
  const sheenRef = useRef<SVGLinearGradientElement>(null);

  useEffect(() => {
    const sculpture = sculptureRef.current;
    if (!sculpture) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      sculpture.style.transform = "rotateX(-8deg) rotateY(-18deg)";
      return;
    }

    let targetX = -8;
    let targetY = -18;
    let currentX = -8;
    let currentY = -18;
    let lastMove = 0;
    let rafId = 0;
    const start = performance.now();

    const onPointerMove = (e: PointerEvent) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = Math.max(-1, Math.min(1, (e.clientX - cx) / (window.innerWidth * 0.45)));
      const dy = Math.max(-1, Math.min(1, (e.clientY - cy) / (window.innerHeight * 0.45)));

      targetY = dx * 34;
      targetX = -dy * 26;
      lastMove = performance.now();
    };

    const tick = (now: number) => {
      const t = (now - start) / 1000;
      if (now - lastMove > 2200) {
        targetY = -14 + Math.sin(t * 0.75) * 20;
        targetX = -6 + Math.cos(t * 0.55) * 10;
      }

      currentX += (targetX - currentX) * 0.08;
      currentY += (targetY - currentY) * 0.08;
      const floatY = Math.sin(t * 1.15) * 4;

      sculpture.style.transform = `translateY(${floatY.toFixed(2)}px) rotateX(${currentX.toFixed(2)}deg) rotateY(${currentY.toFixed(2)}deg)`;

      // Sweep metallic specular highlight across the front K face
      if (sheenRef.current) {
        const shift = 50 + currentY * 1.2;
        sheenRef.current.setAttribute("x1", `${Math.max(0, shift - 35).toFixed(1)}%`);
        sheenRef.current.setAttribute("x2", `${Math.min(100, shift + 35).toFixed(1)}%`);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  const layers = Array.from({ length: LAYER_COUNT }, (_, i) => {
    const ratio = i / (LAYER_COUNT - 1); // 0 = back, 1 = just behind front
    const z = -HALF_DEPTH + ratio * (HALF_DEPTH * 2);
    // Smooth dark indigo -> rich royal violet gradient for solid side walls
    const r = Math.round(18 + ratio * 58);
    const g = Math.round(12 + ratio * 38);
    const b = Math.round(42 + ratio * 130);
    return {
      z,
      color: `rgb(${r}, ${g}, ${b})`,
      rim: i === LAYER_COUNT - 1 ? "rgba(196, 181, 253, 0.55)" : undefined,
    };
  });

  return (
    <div
      ref={containerRef}
      style={{
        width: size,
        height: size,
        perspective: "950px",
      }}
      className={`relative inline-flex shrink-0 select-none items-center justify-center ${className}`}
      aria-label="Kertex 3D K emblem"
      role="img"
    >
      {/* Subtle grounded shadow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-1 h-4 w-[66%] rounded-full bg-indigo-950/30 blur-lg dark:bg-indigo-500/20"
      />

      <div
        ref={sculptureRef}
        style={{
          width: size,
          height: size,
          transformStyle: "preserve-3d",
          willChange: "transform",
          transform: "rotateX(-8deg) rotateY(-18deg)",
        }}
        className="relative"
      >
        {/* Solid extruded side depth slices */}
        {layers.map((layer, idx) => (
          <svg
            key={idx}
            viewBox="0 0 100 100"
            aria-hidden="true"
            style={{
              transform: `translateZ(${layer.z.toFixed(2)}px)`,
            }}
            className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          >
            <WingedKPaths
              fill={layer.color}
              stroke={layer.rim}
              strokeWidth={layer.rim ? 1.2 : 0}
            />
          </svg>
        ))}

        {/* Glossy chrome front face */}
        <svg
          viewBox="0 0 100 100"
          aria-hidden="true"
          style={{
            transform: `translateZ(${(HALF_DEPTH + 1.2).toFixed(2)}px)`,
            filter: "drop-shadow(0 12px 24px rgba(79, 70, 229, 0.28))",
          }}
          className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
        >
          <defs>
            <linearGradient id={frontGradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#E0E7FF" />
              <stop offset="28%" stopColor="#A5B4FC" />
              <stop offset="55%" stopColor="#6366F1" />
              <stop offset="82%" stopColor="#4338CA" />
              <stop offset="100%" stopColor="#312E81" />
            </linearGradient>
            <linearGradient
              ref={sheenRef}
              id={glossGradId}
              x1="15%"
              y1="0%"
              x2="85%"
              y2="100%"
            >
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
              <stop offset="48%" stopColor="#FFFFFF" stopOpacity="0.45" />
              <stop offset="54%" stopColor="#FFFFFF" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>
          <WingedKPaths
            fill={`url(#${frontGradId})`}
            stroke="rgba(224, 231, 255, 0.8)"
            strokeWidth={1.1}
            gloss
            glossId={glossGradId}
          />
        </svg>
      </div>
    </div>
  );
}
