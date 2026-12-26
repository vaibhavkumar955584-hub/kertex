"use client";

import React, { useEffect, useRef } from "react";

type SpotlightTint = "accent" | "failed" | "ready";

interface TiltCard3DProps {
  maxTilt?: number;
  spotlight?: boolean;
  spotlightTint?: SpotlightTint;
  className?: string;
  children: React.ReactNode;
}

const TINT_VARS: Record<SpotlightTint, { spot: string; border: string }> = {
  accent: {
    spot: "var(--spotlight-color)",
    border: "var(--spotlight-border)",
  },
  failed: {
    spot: "var(--spotlight-failed)",
    border: "var(--spotlight-border-failed)",
  },
  ready: {
    spot: "var(--spotlight-ready)",
    border: "var(--spotlight-border-ready)",
  },
};

export function TiltCard3D({
  maxTilt = 4,
  spotlight = true,
  spotlightTint = "accent",
  className = "",
  children,
}: TiltCard3DProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const reducedMotionRef = useRef(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    reducedMotionRef.current = mq.matches;
    const onChange = (e: MediaQueryListEvent) => {
      reducedMotionRef.current = e.matches;
    };
    mq.addEventListener("change", onChange);
    return () => {
      mq.removeEventListener("change", onChange);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotionRef.current || e.pointerType === "touch") return;
    const el = cardRef.current;
    if (!el) return;

    const clientX = e.clientX;
    const clientY = e.clientY;

    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const px = Math.min(Math.max((clientX - rect.left) / rect.width, 0), 1);
      const py = Math.min(Math.max((clientY - rect.top) / rect.height, 0), 1);
      const rx = ((0.5 - py) * 2 * maxTilt).toFixed(2);
      const ry = ((px - 0.5) * 2 * maxTilt).toFixed(2);

      el.dataset.tilting = "true";
      el.style.setProperty("--rx", `${rx}deg`);
      el.style.setProperty("--ry", `${ry}deg`);
      el.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
      el.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
      el.style.setProperty("--hover", "1");
    });
  };

  const handlePointerLeave = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const el = cardRef.current;
    if (!el) return;
    el.dataset.tilting = "false";
    el.style.setProperty("--rx", "0deg");
    el.style.setProperty("--ry", "0deg");
    el.style.setProperty("--hover", "0");
  };

  const tint = TINT_VARS[spotlightTint];

  return (
    <div className="tilt-wrapper h-full">
      <div
        ref={cardRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        style={
          {
            "--spot": tint.spot,
            "--spot-border": tint.border,
          } as React.CSSProperties
        }
        className={`tilt-surface h-full ${className}`}
      >
        {spotlight && (
          <>
            <div className="tilt-spotlight" aria-hidden="true" />
            <div className="tilt-border-glow" aria-hidden="true" />
          </>
        )}
        <div className="relative z-[3] flex h-full flex-col">{children}</div>
      </div>
    </div>
  );
}
