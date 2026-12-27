"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { Volume2 } from "lucide-react";
import { playKiteFlightSound } from "@/lib/kite-sound";

interface Logo3DProps {
  size?: number;
  className?: string;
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

export function Logo3D({ size = 340, className = "" }: Logo3DProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const hoveredRef = useRef(false);
  const scrollProgressRef = useRef(0);
  const spinRequestRef = useRef(0);
  const replayFlightRef = useRef(0);
  const stopSoundRef = useRef<(() => void) | null>(null);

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

    // Try playing the 5s kite flight sound gently on load (silently skipped if autoplay blocked)
    if (!mq.matches) {
      stopSoundRef.current = playKiteFlightSound(5.0);
    }

    return () => {
      mq.removeEventListener("change", onMqChange);
      stopSoundRef.current?.();
    };
  }, []);

  // Pause rendering when off screen
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]) {
          setInView(entries[0].isIntersecting);
        }
      },
      { threshold: 0.01 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Pause rendering when tab is hidden
  useEffect(() => {
    const onVisibility = () => {
      setTabVisible(!document.hidden);
    };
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
      if (el) {
        el.style.opacity = (1 - p * 0.45).toFixed(3);
      }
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

  const handleReplayFlight = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setReducedMotion(false);
    stopSoundRef.current?.();
    replayFlightRef.current += 1;
    stopSoundRef.current = playKiteFlightSound(5.0);
  };

  const aspectHeight = Math.round(size * (538 / 653));
  const isActive = inView && tabVisible;

  return (
    <div className="relative flex flex-col items-center">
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

      {webglReady !== false && !failed && (
        <button
          type="button"
          onClick={handleReplayFlight}
          className="mt-1 inline-flex h-8 items-center gap-1.5 rounded border border-border bg-surface px-3 font-mono text-xs text-fg-muted transition-colors hover:border-border-strong hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          aria-label="Replay 5-second kite flight with sound"
        >
          <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Replay flight</span>
        </button>
      )}
    </div>
  );
}
