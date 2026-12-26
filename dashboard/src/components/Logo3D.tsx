"use client";

import { useEffect, useRef } from "react";

interface Logo3DProps {
  size?: number;
  className?: string;
}

const SLICE_DEPTHS = [-7, -5.25, -3.5, -1.75, 0, 1.75, 3.5, 5.25, 7];
const SLICE_COLORS = [
  "#140f26",
  "#1c1438",
  "#25194a",
  "#2f205e",
  "#3b2772",
  "#2f205e",
  "#25194a",
  "#1e153c",
  "#2b1e54",
];

export function Logo3D({ size = 88, className = "" }: Logo3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const slabRef = useRef<HTMLDivElement>(null);
  const sheenRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const slab = slabRef.current;
    const sheen = sheenRef.current;
    if (!slab) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      slab.style.transform = "rotateX(-6deg) rotateY(10deg)";
      if (sheen) {
        sheen.style.background =
          "radial-gradient(circle at 32% 28%, rgba(255,255,255,0.22), transparent 58%)";
      }
      return;
    }

    let targetX = -6;
    let targetY = 10;
    let currentX = -6;
    let currentY = 10;
    let sheenX = 35;
    let sheenY = 30;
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

      targetY = dx * 28;
      targetX = -dy * 24;
      sheenX = 50 + dx * 42;
      sheenY = 50 + dy * 42;
      lastMove = performance.now();
    };

    const tick = (now: number) => {
      const idleElapsed = now - lastMove;
      const t = (now - start) / 1000;

      if (idleElapsed > 2200) {
        targetY = Math.sin(t * 0.85) * 14;
        targetX = Math.cos(t * 0.65) * 8;
        sheenX = 50 + Math.sin(t * 0.85) * 28;
        sheenY = 44 + Math.cos(t * 0.65) * 22;
      }

      currentX += (targetX - currentX) * 0.08;
      currentY += (targetY - currentY) * 0.08;
      const floatY = Math.sin(t * 1.1) * 2.5;

      slab.style.transform = `translateY(${floatY.toFixed(2)}px) rotateX(${currentX.toFixed(2)}deg) rotateY(${currentY.toFixed(2)}deg)`;

      if (sheen) {
        const angleBoost = Math.min(0.32, (Math.abs(currentX) + Math.abs(currentY)) * 0.008 + 0.1);
        sheen.style.background = `radial-gradient(circle at ${sheenX.toFixed(1)}% ${sheenY.toFixed(1)}%, rgba(255,255,255,${angleBoost.toFixed(3)}), transparent 60%)`;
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

  const radius = "23%";

  return (
    <div
      ref={containerRef}
      style={{
        width: size,
        height: size,
        perspective: "1000px",
      }}
      className={`relative inline-flex select-none items-center justify-center ${className}`}
      aria-label="Kertex 3D emblem"
      role="img"
    >
      {/* Subtle neutral ground shadow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-2.5 h-3 w-[74%] rounded-full bg-black/25 blur-md dark:bg-black/60"
      />

      {/* Rotating 3D slab */}
      <div
        ref={slabRef}
        style={{
          width: size,
          height: size,
          transformStyle: "preserve-3d",
          willChange: "transform",
          transform: "rotateX(-6deg) rotateY(10deg)",
        }}
        className="relative"
      >
        {/* Back face */}
        <div
          aria-hidden="true"
          style={{
            borderRadius: radius,
            transform: "translateZ(-8px) rotateY(180deg)",
            backfaceVisibility: "hidden",
          }}
          className="absolute inset-0 overflow-hidden bg-[#0b0816] ring-1 ring-white/15"
        >
          <img
            src="/images/kestrel_logo.jpg"
            alt=""
            draggable={false}
            className="h-full w-full scale-[1.82] object-cover brightness-75"
          />
        </div>

        {/* Extruded bevel slices for physical slab depth */}
        {SLICE_DEPTHS.map((z, idx) => (
          <div
            key={z}
            aria-hidden="true"
            style={{
              borderRadius: radius,
              transform: `translateZ(${z}px)`,
              backgroundColor: SLICE_COLORS[idx],
              boxShadow: "inset 0 0 0 1px rgba(196,181,253,0.16)",
            }}
            className="absolute inset-0"
          />
        ))}

        {/* Front glossy face */}
        <div
          style={{
            borderRadius: radius,
            transform: "translateZ(8px)",
            backfaceVisibility: "hidden",
          }}
          className="absolute inset-0 overflow-hidden bg-[#0b0816] shadow-[0_14px_30px_-14px_rgba(0,0,0,0.45)] ring-1 ring-white/25"
        >
          <img
            src="/images/kestrel_logo.jpg"
            alt="Kertex"
            draggable={false}
            className="h-full w-full scale-[1.82] object-cover"
          />
          <div
            ref={sheenRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
          />
        </div>
      </div>
    </div>
  );
}
