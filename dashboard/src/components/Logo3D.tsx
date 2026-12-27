"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { playKiteFlightSound } from "@/lib/kite-sound";

interface Logo3DProps {
  size?: number;
  className?: string;
}

const FLIGHT_DURATION_SEC = 5.0;

const StaticFallback = ({ size }: { size: number }) => (
  <img
    src="/images/kestrel_k_transparent.png"
    alt="Kertex K bird mark"
    width={size}
    height={Math.round(size * (538 / 653))}
    draggable={false}
    className="h-full w-full object-contain select-none"
  />
);

const Logo3DScene = dynamic(() => import("./Logo3DScene"), {
  ssr: false,
  loading: () => (
    <img
      src="/images/kestrel_k_transparent.png"
      alt="Kertex K bird mark"
      draggable={false}
      className="h-full w-full object-contain select-none"
    />
  ),
});

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext("webgl2") || canvas.getContext("webgl")),
    );
  } catch {
    return false;
  }
}

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

export function Logo3D({ size = 340, className = "" }: Logo3DProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const flightWrapRef = useRef<HTMLDivElement>(null);
  const hoveredRef = useRef(false);
  const scrollProgressRef = useRef(0);
  const spinRequestRef = useRef(0);
  const replayFlightRef = useRef(0);
  const stopSoundRef = useRef<(() => void) | null>(null);
  const soundPlayedRef = useRef(false);

  const [webglReady, setWebglReady] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const [inView, setInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    setWebglReady(hasWebGL());
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onMqChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onMqChange);

    // Play realistic kite soaring sound once at beginning (and unlock silently on first gesture if autoplay blocked)
    if (!mq.matches) {
      soundPlayedRef.current = true;
      stopSoundRef.current = playKiteFlightSound(FLIGHT_DURATION_SEC);

      const unlockOnce = () => {
        if (!soundPlayedRef.current) return;
        stopSoundRef.current?.();
        stopSoundRef.current = playKiteFlightSound(2.2);
        soundPlayedRef.current = false;
      };
      window.addEventListener("pointerdown", unlockOnce, { once: true, passive: true });
      window.addEventListener("keydown", unlockOnce, { once: true });

      return () => {
        mq.removeEventListener("change", onMqChange);
        stopSoundRef.current?.();
        window.removeEventListener("pointerdown", unlockOnce);
        window.removeEventListener("keydown", unlockOnce);
      };
    }

    return () => {
      mq.removeEventListener("change", onMqChange);
      stopSoundRef.current?.();
    };
  }, []);

  // Full-hero 5-second flight trajectory:
  // right corner -> flies across hero to LEFT side -> sweeps back RIGHT -> lands at real resting spot (0, 0)
  useEffect(() => {
    const el = flightWrapRef.current;
    if (!el || reducedMotion || webglReady === false) return;

    const isMobile = window.innerWidth < 768;
    const startX = isMobile ? window.innerWidth * 0.42 : window.innerWidth * 0.24;
    const leftX = isMobile ? -window.innerWidth * 0.34 : -window.innerWidth * 0.56;
    const startY = isMobile ? -120 : -110;
    const midY = isMobile ? -30 : -18;

    let rafId = 0;
    const startTs = performance.now();

    const tick = (now: number) => {
      const elapsed = (now - startTs) / 1000;
      if (elapsed >= FLIGHT_DURATION_SEC) {
        el.style.transform = "translate3d(0px, 0px, 0px) scale(1)";
        el.style.zIndex = "10";
        return;
      }

      let x = 0;
      let y = 0;
      let sc = 1;

      if (elapsed < 2.2) {
        // Leg 1: Right corner -> sweep across hero to LEFT side
        const u = elapsed / 2.2;
        const e = easeInOutSine(u);
        x = startX + (leftX - startX) * e;
        y = startY + (midY - startY) * e - Math.sin(u * Math.PI) * 58;
        sc = 0.55 + u * 0.28;
      } else if (elapsed < 4.15) {
        // Leg 2: Sweep gracefully from LEFT back to RIGHT landing spot (0, 0)
        const u = (elapsed - 2.2) / 1.95;
        const e = easeOutCubic(u);
        x = leftX * (1 - e);
        y = midY * (1 - e) - Math.sin(u * Math.PI) * 46;
        sc = 0.83 + e * 0.17;
      } else {
        // Touchdown micro-settle at (0, 0)
        const u = Math.min((elapsed - 4.15) / 0.85, 1);
        const damp = Math.exp(-5 * u);
        y = Math.sin(u * Math.PI * 2) * damp * 10;
        sc = 1;
      }

      el.style.zIndex = "30";
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0px) scale(${sc.toFixed(3)})`;
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      el.style.transform = "translate3d(0px, 0px, 0px) scale(1)";
      el.style.zIndex = "10";
    };
  }, [reducedMotion, webglReady]);

  // Pause rendering when off screen
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]) setInView(entries[0].isIntersecting);
      },
      { threshold: 0.01 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Pause rendering when tab is hidden
  useEffect(() => {
    const onVisibility = () => setTabVisible(!document.hidden);
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  // Passive scroll progress over hero: 0 -> 1
  useEffect(() => {
    const el = wrapperRef.current;
    const updateScroll = () => {
      if (reducedMotion) {
        scrollProgressRef.current = 0;
        if (el) el.style.opacity = "1";
        return;
      }
      const denom = Math.max(window.innerHeight * 0.75, 420);
      const p = Math.min(Math.max(window.scrollY / denom, 0), 1);
      scrollProgressRef.current = p;
      if (el) el.style.opacity = (1 - p * 0.45).toFixed(3);
    };

    updateScroll();
    window.addEventListener("scroll", updateScroll, { passive: true });
    window.addEventListener("resize", updateScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", updateScroll);
      window.removeEventListener("resize", updateScroll);
    };
  }, [reducedMotion]);

  const handleClick = () => {
    if (reducedMotion) return;
    spinRequestRef.current += 1;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      handleClick();
    }
  };

  const aspectHeight = Math.round(size * (538 / 653));
  const isActive = inView && tabVisible;

  return (
    <div
      ref={flightWrapRef}
      style={{ willChange: "transform" }}
      className="relative z-10 inline-flex items-center justify-center"
    >
      <div
        ref={wrapperRef}
        style={{
          width: "100%",
          maxWidth: Math.round(size * 1.12),
          aspectRatio: "1 / 1",
          minHeight: Math.min(aspectHeight, 220),
          opacity: 1,
        }}
        className={`relative inline-flex shrink-0 cursor-grab select-none items-center justify-center border-0 bg-transparent shadow-none outline-none active:cursor-grabbing focus:outline-none focus-visible:outline-none ${className}`}
        aria-label="Kertex 3D K bird mark"
        role="img"
        tabIndex={0}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        onPointerEnter={(e) => {
          if (e.pointerType !== "touch") hoveredRef.current = true;
        }}
        onPointerLeave={() => {
          hoveredRef.current = false;
        }}
      >
        {webglReady === false || failed ? (
          <StaticFallback size={size} />
        ) : (
          <Logo3DScene
            onError={() => setFailed(true)}
            active={isActive}
            reducedMotion={reducedMotion}
            hoveredRef={hoveredRef}
            scrollProgressRef={scrollProgressRef}
            spinRequestRef={spinRequestRef}
            replayFlightRef={replayFlightRef}
          />
        )}
      </div>
    </div>
  );
}
