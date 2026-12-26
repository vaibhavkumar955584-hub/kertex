"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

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
  const [webglReady, setWebglReady] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setWebglReady(hasWebGL());
  }, []);

  const aspectHeight = Math.round(size * (538 / 653));

  return (
    <div
      style={{
        width: "100%",
        maxWidth: size,
        aspectRatio: "653 / 538",
        minHeight: Math.min(aspectHeight, 180),
      }}
      className={`relative inline-flex shrink-0 select-none items-center justify-center bg-transparent ${className}`}
      aria-label="Kertex 3D K bird mark"
      role="img"
    >
      {webglReady === false || failed ? (
        <StaticFallback size={size} />
      ) : (
        <Logo3DScene onError={() => setFailed(true)} />
      )}
    </div>
  );
}
