"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { playKiteFlightSound } from "@/lib/kite-sound";

interface Logo3DProps {
  size?: number;
  className?: string;
}

const FLIGHT_DURATION_SEC = 5.0;
const FEATHER_COLORS = ["#ddd8ce", "#4a439e", "#7570b5"] as const;

interface FallingFeather {
  id: number;
  x: number;
  y: number;
  rot: number;
  size: number;
  color: string;
  driftX: number;
}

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

function THREE_CLAMP01(t: number): number {
  return Math.min(Math.max(t, 0), 1);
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
  const featherIdRef = useRef(0);

  const [webglReady, setWebglReady] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const [inView, setInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [feathers, setFeathers] = useState<FallingFeather[]>([]);

  useEffect(() => {
    setWebglReady(hasWebGL());
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onMqChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onMqChange);

    // Play kite chi-chi + wind sound once at beginning (unlock silently on first gesture if autoplay blocked)
    if (!mq.matches) {
      soundPlayedRef.current = true;
      stopSoundRef.current = playKiteFlightSound(FLIGHT_DURATION_SEC);

      const unlockOnce = () => {
        if (!soundPlayedRef.current) return;
        stopSoundRef.current?.();
        stopSoundRef.current = playKiteFlightSound(FLIGHT_DURATION_SEC);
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

  // Full-hero 5s infinity (∞) flight trajectory:
  // starts below left navbar -> sweeps down through hero in a smooth ∞ loop -> lands at real resting spot (0, 0)
  // + spawns loose falling feathers (tutte pankh) along the ∞ track!
  useEffect(() => {
    const el = flightWrapRef.current;
    if (!el || reducedMotion || webglReady === false) return;

    const isMobile = window.innerWidth < 768;
    const ampX = isMobile ? window.innerWidth * 0.34 : window.innerWidth * 0.3;
    const ampY = isMobile ? 54 : 88;
    const centerX = isMobile ? 0 : -window.innerWidth * 0.2;
    const centerY = isMobile ? 16 : 36;

    // Parametric lemniscate (∞ shape), shifted so start is on the left below navbar
    // and eased cleanly into exact resting spot (0, 0) at end of 5s flight.
    const infinityPoint = (u: number) => {
      const theta = u * Math.PI * 2; // starts on the RIGHT (+ampX), sweeps ∞, lands at (0, 0)
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      const denom = 1 + sinT * sinT;
      return {
        x: centerX + (ampX * cosT) / denom,
        y: centerY + (ampY * sinT * cosT) / denom,
      };
    };

    let rafId = 0;
    let lastFeatherSpawn = 0;
    const clearTimers: number[] = [];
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

      if (elapsed < 4.15) {
        const u = elapsed / 4.15;
        const e = easeInOutSine(u);
        const pt = infinityPoint(e);
        // Smoothly pull the tail of the ∞ loop right into the real resting location (0, 0)
        const homeBlend = Math.pow(THREE_CLAMP01((u - 0.72) / 0.28), 2);
        x = pt.x * (1 - homeBlend);
        y = Math.max(8, pt.y) * (1 - homeBlend);
        sc = 0.92 + e * 0.08;
      } else {
        // Touchdown micro-settle at exact (0, 0)
        const u = Math.min((elapsed - 4.15) / 0.85, 1);
        const damp = Math.exp(-5 * u);
        y = Math.sin(u * Math.PI * 2) * damp * 10;
        sc = 1;
      }

      // Drop loose falling feathers (tutte pankh) along the flight track
      if (elapsed > 0.15 && elapsed < 4.0 && now - lastFeatherSpawn > 240) {
        lastFeatherSpawn = now;
        const id = ++featherIdRef.current;
        const spreadX = (Math.random() - 0.5) * 70;
        const spreadY = (Math.random() - 0.5) * 45;
        const feather: FallingFeather = {
          id,
          x: x + spreadX,
          y: y + spreadY,
          rot: (Math.random() - 0.5) * 140,
          size: 16 + Math.random() * 14,
          color: FEATHER_COLORS[id % FEATHER_COLORS.length],
          driftX: (Math.random() - 0.5) * 60,
        };
        setFeathers((prev) => [...prev.slice(-13), feather]);
        const tid = window.setTimeout(() => {
          setFeathers((prev) => prev.filter((f) => f.id !== id));
        }, 2300);
        clearTimers.push(tid);
      }

      el.style.zIndex = "30";
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0px) scale(${sc.toFixed(3)})`;
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      clearTimers.forEach((tid) => window.clearTimeout(tid));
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
    <div className="relative inline-flex items-center justify-center">
      {/* Loose falling feathers (tutte pankh) trailing across the hero trajectory */}
      {feathers.length > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 z-20 h-0 w-0"
        >
          {feathers.map((f) => (
            <svg
              key={f.id}
              width={f.size * 1.9}
              height={f.size}
              viewBox="0 0 42 22"
              style={
                {
                  position: "absolute",
                  left: f.x,
                  top: f.y,
                  transform: `translate(-50%, -50%) rotate(${f.rot}deg)`,
                  animation: "kertex-feather-fall 2.2s ease-out forwards",
                  "--drift-x": `${f.driftX}px`,
                } as React.CSSProperties
              }
            >
              <path
                d="M2 14 C10 2, 26 1, 40 8 C31 15, 16 19, 2 14 Z"
                fill={f.color}
                opacity="0.9"
              />
              <path
                d="M3 14 C14 10, 27 9, 39 8"
                stroke="#ffffff"
                strokeWidth="0.9"
                strokeOpacity="0.65"
                fill="none"
              />
            </svg>
          ))}
        </div>
      )}

      <style jsx>{`
        @keyframes kertex-feather-fall {
          0% {
            opacity: 0.92;
            margin-top: 0px;
            margin-left: 0px;
          }
          100% {
            opacity: 0;
            margin-top: 120px;
            margin-left: var(--drift-x, 24px);
          }
        }
      `}</style>

      <div
        ref={flightWrapRef}
        style={{ willChange: "transform" }}
        className="relative z-10 inline-flex items-center justify-center"
      >
        <div
          ref={wrapperRef}
          style={{
            width: "100%",
            maxWidth: Math.round(size * 1.45),
            aspectRatio: "1 / 1",
            minHeight: Math.min(aspectHeight, 260),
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
    </div>
  );
}
