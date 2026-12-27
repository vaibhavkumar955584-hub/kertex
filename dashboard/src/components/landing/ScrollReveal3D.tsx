"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";

interface ScrollReveal3DProps {
  children: React.ReactNode;
  className?: string;
}

export function ScrollReveal3D({ children, className = "" }: ScrollReveal3DProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const inView = useInView(ref, { once: true, amount: 0.1 });
  const reducedMotion = useReducedMotion();
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);

  // Safe SSR-visible fallback: content stays visible if JS hasn't hydrated or reduced motion is active.
  const shouldHide = hydrated && !reducedMotion && !inView;

  return (
    <div ref={ref} style={{ perspective: "1100px" }} className={className}>
      <motion.div
        initial={false}
        animate={
          shouldHide
            ? { opacity: 0, y: 16, rotateX: 5 }
            : { opacity: 1, y: 0, rotateX: 0 }
        }
        transition={{
          duration: reducedMotion ? 0 : 0.45,
          ease: "easeOut",
        }}
        style={{ transformOrigin: "top center", willChange: shouldHide ? "transform, opacity" : "auto" }}
      >
        {children}
      </motion.div>
    </div>
  );
}
