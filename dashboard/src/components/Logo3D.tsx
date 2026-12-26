"use client";

import { useEffect, useRef } from "react";

interface Logo3DProps {
  size?: number;
  className?: string;
}

export function Logo3D({ size = 220, className = "" }: Logo3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const sheenRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const frame = frameRef.current;
    const sheen = sheenRef.current;
    if (!frame) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      frame.style.transform = "rotateX(-5deg) rotateY(-10deg)";
      return;
    }

    let targetX = -5;
    let targetY = -10;
    let currentX = -5;
    let currentY = -10;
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

      targetY = dx * 22;
      targetX = -dy * 18;
      sheenX = 50 + dx * 40;
      sheenY = 50 + dy * 40;
      lastMove = performance.now();
    };

    const tick = (now: number) => {
      const t = (now - start) / 1000;
      if (now - lastMove > 2200) {
        targetY = Math.sin(t * 0.75) * 12;
        targetX = Math.cos(t * 0.55) * 7;
        sheenX = 50 + Math.sin(t * 0.75) * 26;
        sheenY = 44 + Math.cos(t * 0.55) * 20;
      }

      currentX += (targetX - currentX) * 0.08;
      currentY += (targetY - currentY) * 0.08;
      const floatY = Math.sin(t * 1.1) * 3.5;

      frame.style.transform = `translateY(${floatY.toFixed(2)}px) rotateX(${currentX.toFixed(2)}deg) rotateY(${currentY.toFixed(2)}deg)`;

      if (sheen) {
        sheen.style.background = `radial-gradient(circle at ${sheenX.toFixed(1)}% ${sheenY.toFixed(1)}%, rgba(255,255,255,0.18), transparent 58%)`;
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

  return (
    <div
      ref={containerRef}
      style={{
        width: size,
        height: size,
        perspective: "1000px",
      }}
      className={`relative inline-flex shrink-0 select-none items-center justify-center ${className}`}
      aria-label="Kertex 3D winged K logo"
      role="img"
    >
      {/* Subtle grounded shadow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-2 h-4 w-[70%] rounded-full bg-indigo-950/35 blur-lg dark:bg-indigo-500/20"
      />

      <div
        ref={frameRef}
        style={{
          width: size,
          height: size,
          transformStyle: "preserve-3d",
          willChange: "transform",
          transform: "rotateX(-5deg) rotateY(-10deg)",
        }}
        className="relative overflow-hidden rounded-[26px] bg-[#0b0b0d] shadow-[0_24px_50px_-20px_rgba(0,0,0,0.65)] ring-1 ring-white/15 dark:ring-white/15"
      >
        <img
          src="/images/kestrel_3d_logo.jpg"
          alt="Kertex 3D logo"
          draggable={false}
          className="h-full w-full scale-[1.18] object-cover"
        />
        <div
          ref={sheenRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
        />
      </div>
    </div>
  );
}
