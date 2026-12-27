"use client";

import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Center, OrbitControls } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import * as THREE from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import tracedData from "./kestrelPaths.json";

interface TracedPiece {
  layer: string;
  color: string;
  depth: number;
  z: number;
  area: number;
  d: string;
}

const DEFAULT_Y_ROT = THREE.MathUtils.degToRad(-18);
const MAX_TILT_RAD = THREE.MathUtils.degToRad(12);
const MAX_SCROLL_ROT_RAD = THREE.MathUtils.degToRad(35);
const LANDING_TOTAL_SEC = 5.0;
const GLIDE_END_SEC = 4.05;
const DUST_START_SEC = 4.02;
const DUST_DURATION_SEC = 0.98;
const DUST_COUNT = 18;
const SPIN_DURATION_SEC = 0.7;
const SWEEP_CYCLE_SEC = 8.0;
const FLOAT_AMP = 0.055; // ~6px vertical float at typical hero size
const HOVER_Z_SPREAD = 28; // SVG units (~0.18 Three.js units)
const SCROLL_Z_SPREAD = 36; // SVG units (~0.23 Three.js units)
const FLARE_Z_SPREAD = 52; // Wide feathered wing fan-out during air-brake flare

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

interface KestrelBirdMeshProps {
  hoveredRef: React.MutableRefObject<boolean>;
  scrollProgressRef: React.MutableRefObject<number>;
  spinRequestRef: React.MutableRefObject<number>;
  replayFlightRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
}

function KestrelBirdMesh({
  hoveredRef,
  scrollProgressRef,
  spinRequestRef,
  replayFlightRef,
  reducedMotion,
}: KestrelBirdMeshProps) {
  const groupRef = useRef<THREE.Group>(null);
  const leftWingRef = useRef<THREE.Group>(null);
  const rightWingRef = useRef<THREE.Group>(null);
  const shadowRef = useRef<THREE.Mesh>(null);

  // Sculpted 3D kite feather (punkh) geometry visible during the 5s flight
  const featherGeom = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.quadraticCurveTo(0.85, 0.34, 1.95, 0.08);
    s.quadraticCurveTo(2.15, -0.02, 1.85, -0.14);
    s.quadraticCurveTo(0.8, -0.32, 0, -0.04);
    s.closePath();
    return new THREE.ExtrudeGeometry(s, {
      depth: 0.045,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.012,
      bevelSegments: 2,
      curveSegments: 10,
    });
  }, []);

  useEffect(() => {
    return () => {
      featherGeom.dispose();
    };
  }, [featherGeom]);
  const shockRingRef = useRef<THREE.Mesh>(null);
  const dustRefs = useRef<(THREE.Mesh | null)[]>([]);
  const trailARef = useRef<THREE.Mesh>(null);
  const trailBRef = useRef<THREE.Mesh>(null);
  const sweepLightRef = useRef<THREE.PointLight>(null);
  const meshRefs = useRef<(THREE.Mesh | null)[]>([]);
  const targetTiltRef = useRef({ x: 0, y: 0 });
  const currentTiltRef = useRef({ x: 0, y: 0 });
  const hoverSpreadRef = useRef(0);
  const scrollSpreadRef = useRef(0);
  const scrollRotRef = useRef(0);
  const timeRef = useRef(0);
  const loadDoneRef = useRef(reducedMotion);
  const lastSpinIdRef = useRef(0);
  const lastReplayIdRef = useRef(0);
  const spinElapsedRef = useRef<number | null>(null);

  // Deterministic radial dust puff specs (no random flicker across renders)
  const dustSpecs = useMemo(() => {
    return Array.from({ length: DUST_COUNT }, (_, i) => {
      const angle = (i / DUST_COUNT) * Math.PI * 2 + ((i % 3) - 1) * 0.14;
      const speed = 1.15 + ((i * 37) % 10) * 0.13;
      const rise = 0.18 + ((i * 19) % 7) * 0.045;
      const baseSize = 0.24 + ((i * 13) % 5) * 0.055;
      const delay = (i % 4) * 0.035;
      return {
        vx: Math.cos(angle) * speed,
        vz: Math.sin(angle) * speed * 0.55,
        rise,
        baseSize,
        delay,
      };
    });
  }, []);

  const dustTexture = useMemo(() => {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
    grad.addColorStop(0, "rgba(120, 113, 108, 0.88)");
    grad.addColorStop(0.45, "rgba(148, 140, 132, 0.52)");
    grad.addColorStop(1, "rgba(168, 162, 154, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }, []);

  useEffect(() => {
    return () => {
      dustTexture?.dispose();
    };
  }, [dustTexture]);

  const trailGeoms = useMemo(() => {
    const curveA = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(2.8, 2.35, -1.8),
      new THREE.Vector3(1.15, 1.35, -0.5),
      new THREE.Vector3(0.05, 0.15, 0.05),
    );
    const curveB = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(2.55, 1.9, -1.95),
      new THREE.Vector3(0.95, 0.85, -0.75),
      new THREE.Vector3(-0.08, -0.1, -0.05),
    );
    return {
      a: new THREE.TubeGeometry(curveA, 32, 0.024, 6, false),
      b: new THREE.TubeGeometry(curveB, 32, 0.018, 6, false),
    };
  }, []);

  useEffect(() => {
    return () => {
      trailGeoms.a.dispose();
      trailGeoms.b.dispose();
    };
  }, [trailGeoms]);

  const shadowTexture = useMemo(() => {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const grad = ctx.createRadialGradient(128, 64, 6, 128, 64, 120);
    grad.addColorStop(0, "rgba(24, 24, 48, 0.55)");
    grad.addColorStop(0.45, "rgba(24, 24, 48, 0.22)");
    grad.addColorStop(1, "rgba(24, 24, 48, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 128);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }, []);

  useEffect(() => {
    return () => {
      shadowTexture?.dispose();
    };
  }, [shadowTexture]);

  const pieces = useMemo(() => {
    const loader = new SVGLoader();
    const raw: {
      key: string;
      geometry: THREE.ExtrudeGeometry;
      color: string;
      z: number;
      layer: string;
      index: number;
    }[] = [];

    (tracedData.pieces as TracedPiece[]).forEach((piece, idx) => {
      const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg"><path d="${piece.d}" /></svg>`;
      const parsed = loader.parse(svgMarkup);
      parsed.paths.forEach((svgPath, pIdx) => {
        const shapes = SVGLoader.createShapes(svgPath);
        shapes.forEach((shape, sIdx) => {
          const geom = new THREE.ExtrudeGeometry(shape, {
            depth: piece.depth,
            bevelEnabled: true,
            bevelThickness: 7,
            bevelSize: 3.2,
            bevelSegments: 8,
            curveSegments: 12,
          });
          raw.push({
            key: `${idx}-${pIdx}-${sIdx}`,
            geometry: geom,
            color: piece.color,
            z: piece.z,
            layer: piece.layer,
            index: raw.length,
          });
        });
      });
    });

    const total = Math.max(raw.length - 1, 1);
    return raw.map((p, i) => {
      const norm = (i / total) * 2 - 1; // [-1, 1] for symmetric Z spread
      return { ...p, norm };
    });
  }, []);

  useEffect(() => {
    return () => {
      pieces.forEach((p) => p.geometry.dispose());
    };
  }, [pieces]);

  useEffect(() => {
    if (reducedMotion) {
      loadDoneRef.current = true;
      return;
    }

    let idleResetTimer: number | null = null;

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = (e.clientY / window.innerHeight) * 2 - 1;
      targetTiltRef.current.y = nx * MAX_TILT_RAD;
      targetTiltRef.current.x = ny * MAX_TILT_RAD;

      if (idleResetTimer !== null) window.clearTimeout(idleResetTimer);
      idleResetTimer = window.setTimeout(() => {
        targetTiltRef.current.x = 0;
        targetTiltRef.current.y = 0;
      }, 800);
    };

    const onLeave = () => {
      if (idleResetTimer !== null) window.clearTimeout(idleResetTimer);
      targetTiltRef.current.x = 0;
      targetTiltRef.current.y = 0;
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerleave", onLeave);
    return () => {
      if (idleResetTimer !== null) window.clearTimeout(idleResetTimer);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerleave", onLeave);
    };
  }, [reducedMotion]);

  useFrame((_, rawDelta) => {
    const g = groupRef.current;
    if (!g) return;

    if (reducedMotion) {
      g.position.set(0, 0, 0);
      g.rotation.set(0, DEFAULT_Y_ROT, 0);
      g.scale.set(1, 1, 1);
      if (leftWingRef.current) leftWingRef.current.visible = false;
      if (rightWingRef.current) rightWingRef.current.visible = false;
      for (let i = 0; i < pieces.length; i++) {
        const mesh = meshRefs.current[i];
        if (mesh) {
          mesh.position.set(0, 0, pieces[i].z);
          mesh.rotation.set(0, 0, 0);
        }
      }
      if (shockRingRef.current) (shockRingRef.current.material as THREE.MeshBasicMaterial).opacity = 0;
      for (let i = 0; i < dustRefs.current.length; i++) {
        const d = dustRefs.current[i];
        if (d) (d.material as THREE.MeshBasicMaterial).opacity = 0;
      }
      if (trailARef.current) (trailARef.current.material as THREE.MeshBasicMaterial).opacity = 0;
      if (trailBRef.current) (trailBRef.current.material as THREE.MeshBasicMaterial).opacity = 0;
      if (shadowRef.current) {
        shadowRef.current.scale.set(1, 1, 1);
        const mat = shadowRef.current.material as THREE.MeshBasicMaterial;
        mat.opacity = 0.28;
      }
      if (sweepLightRef.current) sweepLightRef.current.intensity = 0;
      return;
    }

    // Clamp delta so resuming after hidden tab / off-screen never jumps
    const dt = Math.min(rawDelta, 0.05);
    timeRef.current += dt;
    const t = timeRef.current;
    const damp = 1 - Math.exp(-8 * dt);

    // 0. Replay 5-second kite flight when requested by button
    if (replayFlightRef.current !== lastReplayIdRef.current) {
      lastReplayIdRef.current = replayFlightRef.current;
      timeRef.current = 0;
      loadDoneRef.current = false;
      spinElapsedRef.current = null;
    }

    // 1. Check for click spin trigger (ignored while already spinning)
    if (spinRequestRef.current !== lastSpinIdRef.current) {
      lastSpinIdRef.current = spinRequestRef.current;
      if (spinElapsedRef.current === null) {
        spinElapsedRef.current = 0;
      }
    }

    let spinOffsetY = 0;
    if (spinElapsedRef.current !== null) {
      spinElapsedRef.current += dt;
      const progress = Math.min(spinElapsedRef.current / SPIN_DURATION_SEC, 1);
      spinOffsetY = easeInOutCubic(progress) * Math.PI * 2;
      if (progress >= 1) {
        spinElapsedRef.current = null;
        spinOffsetY = 0;
      }
    }

    // 2. Smooth mouse tilt (max 12 deg)
    currentTiltRef.current.x = THREE.MathUtils.lerp(
      currentTiltRef.current.x,
      targetTiltRef.current.x,
      damp,
    );
    currentTiltRef.current.y = THREE.MathUtils.lerp(
      currentTiltRef.current.y,
      targetTiltRef.current.y,
      damp,
    );

    // 3. Smooth scroll rotation (up to 35 deg) & hover/scroll Z spread
    const scrollTarget = scrollProgressRef.current;
    scrollRotRef.current = THREE.MathUtils.lerp(
      scrollRotRef.current,
      scrollTarget * MAX_SCROLL_ROT_RAD,
      damp,
    );
    hoverSpreadRef.current = THREE.MathUtils.lerp(
      hoverSpreadRef.current,
      hoveredRef.current ? 1 : 0,
      damp,
    );
    scrollSpreadRef.current = THREE.MathUtils.lerp(
      scrollSpreadRef.current,
      scrollTarget,
      damp,
    );

    // 4. 5-second soaring kite flight & landing choreography (0 -> 5.0s)
    let landX = 0;
    let landY = 0;
    let landZ = 0;
    let landRx = 0;
    let landRz = 0;
    let landScaleX = 1;
    let landScaleY = 1;
    let landScaleZ = 1;
    let flareSpread = 0;
    let shadowScale = 1;
    let shadowOpacity = 0.28;

    if (!loadDoneRef.current) {
      if (t >= LANDING_TOTAL_SEC) {
        loadDoneRef.current = true;
      } else {
        // Phase A: Soaring S-curve glide across hero (0.0 -> 4.05s)
        const glideU = THREE.MathUtils.clamp(t / GLIDE_END_SEC, 0, 1);
        const glideE = easeOutCubic(glideU);
        const inv = 1 - glideE;
        const swoopX = Math.sin(glideU * Math.PI * 2.15) * inv * 1.45;
        const swoopY = Math.sin(glideU * Math.PI) * 0.75 + Math.cos(glideU * Math.PI * 2.4) * inv * 0.3;
        landX = inv * 2.2 - swoopX;
        landY = inv * 1.7 + swoopY;
        landZ = inv * -2.2 + Math.sin(glideU * Math.PI * 1.5) * inv * 0.6;
        const baseScale = THREE.MathUtils.lerp(0.46, 1.0, glideE);
        landScaleX = baseScale;
        landScaleY = baseScale;
        landScaleZ = baseScale;

        // Dynamic banking & nose pitch following the S-curve
        landRx = inv * 0.28 - Math.cos(glideU * Math.PI) * inv * 0.14;
        landRz = -Math.cos(glideU * Math.PI * 2.15) * inv * 0.32;

        // Phase B: Air-brake flare & wide punkh feather spread (3.15 -> 4.15s)
        if (t >= 3.15 && t <= 4.15) {
          const flareU = (t - 3.15) / 1.0;
          const bell = Math.sin(flareU * Math.PI);
          landRx += bell * -0.18;
          flareSpread = bell * FLARE_Z_SPREAD;
        }

        // Phase C: Touchdown micro-dip & settle (3.98 -> 4.85s)
        if (t >= 3.98) {
          const settleU = THREE.MathUtils.clamp((t - 3.98) / 0.87, 0, 1);
          const damping = Math.exp(-4.6 * settleU);
          const dip = Math.sin(settleU * Math.PI * 2.2) * damping;
          landY += -0.1 * dip;
          landScaleY *= 1 - 0.06 * dip;
          landScaleX *= 1 + 0.035 * dip;
        }

        // Contact shadow grows and darkens as bird nears perch
        shadowScale = THREE.MathUtils.lerp(0.22, 1.0, glideE);
        shadowOpacity = THREE.MathUtils.lerp(0.0, 0.28, Math.pow(glideE, 1.6));
      }
    }

    // Gentle idle float fades in after landing so handoff is seamless
    const floatBlend = loadDoneRef.current
      ? 1
      : THREE.MathUtils.clamp((t - 4.45) / 0.55, 0, 1);
    const floatY = Math.sin(t * 0.9) * FLOAT_AMP * floatBlend;

    g.position.set(landX, landY + floatY, landZ);
    g.scale.set(landScaleX, landScaleY, landScaleZ);
    g.rotation.set(
      currentTiltRef.current.x + landRx,
      DEFAULT_Y_ROT + currentTiltRef.current.y + scrollRotRef.current + spinOffsetY,
      landRz,
    );

    if (shadowRef.current) {
      const floatShadow = 1 - floatY * 0.9;
      const scrollFade = 1 - scrollSpreadRef.current * 0.65;
      shadowRef.current.scale.set(shadowScale * floatShadow, shadowScale * floatShadow, 1);
      const mat = shadowRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = shadowOpacity * scrollFade;
    }

    // 5. Soft light sweep across the K every 8 seconds
    const sweepLight = sweepLightRef.current;
    if (sweepLight) {
      const cycle = (t % SWEEP_CYCLE_SEC) / SWEEP_CYCLE_SEC;
      if (cycle < 0.35) {
        const u = cycle / 0.35;
        sweepLight.position.x = THREE.MathUtils.lerp(-5.5, 5.5, u);
        sweepLight.intensity = Math.sin(u * Math.PI) * 2.2;
      } else {
        sweepLight.intensity = 0;
      }
    }

    // Update curved wing-track trails along the glide arc (fade out cleanly after touchdown)
    const trailOpacity =
      !loadDoneRef.current && t < 4.35
        ? Math.sin(THREE.MathUtils.clamp(t / 4.35, 0, 1) * Math.PI) * 0.46
        : 0;
    if (trailARef.current) {
      (trailARef.current.material as THREE.MeshBasicMaterial).opacity = trailOpacity;
    }
    if (trailBRef.current) {
      (trailBRef.current.material as THREE.MeshBasicMaterial).opacity = trailOpacity * 0.8;
    }

    // Touchdown dust burst & expanding ground shock ring (0.98s -> 1.93s, once)
    const dustElapsed = t - DUST_START_SEC;
    const dustActive = !loadDoneRef.current && dustElapsed >= 0 && dustElapsed <= DUST_DURATION_SEC;

    if (shockRingRef.current) {
      const mat = shockRingRef.current.material as THREE.MeshBasicMaterial;
      if (dustActive) {
        const ru = THREE.MathUtils.clamp(dustElapsed / 0.65, 0, 1);
        const re = easeOutCubic(ru);
        const ringScale = THREE.MathUtils.lerp(0.32, 1.85, re);
        shockRingRef.current.scale.set(ringScale, ringScale, 1);
        mat.opacity = (1 - ru) * 0.55;
      } else {
        mat.opacity = 0;
      }
    }

    for (let i = 0; i < dustSpecs.length; i++) {
      const dMesh = dustRefs.current[i];
      if (!dMesh) continue;
      const mat = dMesh.material as THREE.MeshBasicMaterial;
      const spec = dustSpecs[i];
      if (dustActive) {
        const localT = dustElapsed - spec.delay;
        if (localT > 0 && localT <= DUST_DURATION_SEC) {
          const u = THREE.MathUtils.clamp(localT / (DUST_DURATION_SEC - spec.delay), 0, 1);
          const spread = easeOutCubic(u);
          dMesh.position.set(
            spec.vx * spread * 1.15,
            -1.48 + Math.sin(u * Math.PI * 0.75) * spec.rise,
            spec.vz * spread * 1.15,
          );
          const s = spec.baseSize * (0.65 + u * 1.45);
          dMesh.scale.set(s, s, 1);
          mat.opacity = Math.sin(u * Math.PI) * 0.72;
        } else {
          mat.opacity = 0;
        }
      } else {
        mat.opacity = 0;
      }
    }

    // 6. Realistic per-piece wing-feather fan, wing-beat flutter & flight trail
    const totalSpread =
      flareSpread +
      hoverSpreadRef.current * HOVER_Z_SPREAD +
      scrollSpreadRef.current * SCROLL_Z_SPREAD;

    const trailFactor =
      !loadDoneRef.current && t < GLIDE_END_SEC
        ? 1 - easeOutCubic(THREE.MathUtils.clamp(t / GLIDE_END_SEC, 0, 1))
        : 0;

    // Sustained decelerating wing-beat / punkh spread pulses across the 5s flight
    const wingBeatEnvelope =
      !loadDoneRef.current && t < 4.15
        ? Math.pow(1 - THREE.MathUtils.clamp(t / 4.15, 0, 1), 1.05)
        : 0;
    const wingPulse = Math.sin(t * 10.5) * wingBeatEnvelope;

    // Animate real 3D flapping side feather wings (punkh) during flight, tuck smoothly to 0 on landing
    const wingOpen =
      !loadDoneRef.current && t < 4.35
        ? t < 0.35
          ? easeOutCubic(t / 0.35)
          : t > 3.6
            ? 1 - easeOutCubic(THREE.MathUtils.clamp((t - 3.6) / 0.75, 0, 1))
            : 1
        : 0;
    const flapAngle = Math.sin(t * 9.5) * 0.48 * wingOpen;
    if (leftWingRef.current) {
      const ws = Math.max(0.001, wingOpen);
      leftWingRef.current.scale.set(-ws, ws, ws);
      leftWingRef.current.visible = wingOpen > 0.01;
      leftWingRef.current.rotation.y = 0.25 + Math.abs(flapAngle) * 0.3;
      leftWingRef.current.rotation.z = 0.2 + flapAngle;
    }
    if (rightWingRef.current) {
      rightWingRef.current.scale.setScalar(Math.max(0.001, wingOpen));
      rightWingRef.current.visible = wingOpen > 0.01;
      rightWingRef.current.rotation.y = -0.25 - Math.abs(flapAngle) * 0.3;
      rightWingRef.current.rotation.z = -0.2 - flapAngle;
    }

    for (let i = 0; i < pieces.length; i++) {
      const mesh = meshRefs.current[i];
      if (!mesh) continue;
      const p = pieces[i];
      const frac = i / Math.max(pieces.length - 1, 1);
      // Trailing feather (punkh) offset along the flight track, locking into 0 at touchdown
      const lag = frac * trailFactor;
      const trailX = lag * 110;
      const trailY = lag * -64;
      const featherFanZ = wingPulse * p.norm * 32;
      mesh.position.set(trailX, trailY, p.z + p.norm * totalSpread + featherFanZ);
      mesh.rotation.z = wingPulse * p.norm * 0.085;
      mesh.rotation.x = lag * p.norm * 0.1;
    }
  });

  // Sized inside a generous bounding sphere so rotating 360° NEVER clips any wingtip
  const scale = 3.9 / tracedData.width;

  return (
    <>
      {/* Periodic soft sweep light across the K (every 8s) */}
      <pointLight
        ref={sweepLightRef}
        position={[-5.5, 1.8, 3.8]}
        intensity={0}
        distance={14}
        decay={1.8}
        color="#eef2ff"
      />

      <group
        ref={groupRef}
        position={reducedMotion ? [0, 0, 0] : [2.4, 2.1, -1.6]}
        scale={reducedMotion ? [1, 1, 1] : [0.62, 0.62, 0.62]}
        rotation={reducedMotion ? [0, DEFAULT_Y_ROT, 0] : [0.26, DEFAULT_Y_ROT, -0.2]}
      >
        {/* Sculpted Left Wing Feathers (punkh) — spread & flap during 5s flight, fold away on land */}
        <group ref={leftWingRef} position={[-0.35, 0.12, -0.18]} scale={[-1, 1, 1]} visible={false}>
          {[
            { z: 0.08, rotZ: 0.36, sc: 1.18, color: "#ddd8ce" },
            { z: 0.02, rotZ: 0.16, sc: 1.06, color: "#4a439e" },
            { z: -0.04, rotZ: -0.06, sc: 0.94, color: "#7570b5" },
            { z: -0.1, rotZ: -0.28, sc: 0.78, color: "#ddd8ce" },
          ].map((f, idx) => (
            <mesh
              key={`lw-${idx}`}
              geometry={featherGeom}
              position={[0, 0, f.z]}
              rotation={[0, 0, f.rotZ]}
              scale={[f.sc, f.sc * 0.92, 1]}
            >
              <meshStandardMaterial color={f.color} roughness={0.42} metalness={0.12} />
            </mesh>
          ))}
        </group>

        {/* Sculpted Right Wing Feathers (punkh) — spread & flap during 5s flight, fold away on land */}
        <group ref={rightWingRef} position={[0.35, 0.12, -0.18]} visible={false}>
          {[
            { z: 0.08, rotZ: 0.36, sc: 1.18, color: "#ddd8ce" },
            { z: 0.02, rotZ: 0.16, sc: 1.06, color: "#4a439e" },
            { z: -0.04, rotZ: -0.06, sc: 0.94, color: "#7570b5" },
            { z: -0.1, rotZ: -0.28, sc: 0.78, color: "#ddd8ce" },
          ].map((f, idx) => (
            <mesh
              key={`rw-${idx}`}
              geometry={featherGeom}
              position={[0, 0, f.z]}
              rotation={[0, 0, f.rotZ]}
              scale={[f.sc, f.sc * 0.92, 1]}
            >
              <meshStandardMaterial color={f.color} roughness={0.42} metalness={0.12} />
            </mesh>
          ))}
        </group>

        <Center>
          <group scale={[scale, -scale, scale]}>
            {pieces.map((p, i) => (
              <mesh
                key={p.key}
                ref={(el) => {
                  meshRefs.current[i] = el;
                }}
                geometry={p.geometry}
                position={[0, 0, p.z]}
              >
                <meshStandardMaterial
                  color={p.color}
                  roughness={0.38}
                  metalness={0.16}
                />
              </mesh>
            ))}
          </group>
        </Center>
      </group>

      {/* Subtle geometric wing-track arcs along the bird's glide path (fade out after landing) */}
      <mesh ref={trailARef} geometry={trailGeoms.a}>
        <meshBasicMaterial color="#6366f1" transparent opacity={0} depthWrite={false} />
      </mesh>
      <mesh ref={trailBRef} geometry={trailGeoms.b}>
        <meshBasicMaterial color="#ddd8ce" transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Expanding ground impact ring on touchdown (fades cleanly to 0) */}
      <mesh
        ref={shockRingRef}
        position={[0, -1.51, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[0.32, 0.32, 1]}
      >
        <ringGeometry args={[0.85, 1.0, 48]} />
        <meshBasicMaterial color="#a1a1aa" transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Ground-level dust puffs spreading outward on touchdown (runs once, fades to 0) */}
      {dustTexture &&
        dustSpecs.map((_, i) => (
          <mesh
            key={`dust-${i}`}
            ref={(el) => {
              dustRefs.current[i] = el;
            }}
            position={[0, -1.48, 0]}
          >
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial
              map={dustTexture}
              transparent
              opacity={0}
              depthWrite={false}
            />
          </mesh>
        ))}

      {shadowTexture && (
        <mesh
          ref={shadowRef}
          position={[0, -1.52, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={reducedMotion ? [1, 1, 1] : [0.32, 0.32, 1]}
        >
          <planeGeometry args={[3.2, 1.4]} />
          <meshBasicMaterial
            map={shadowTexture}
            transparent
            opacity={reducedMotion ? 0.28 : 0}
            depthWrite={false}
          />
        </mesh>
      )}
    </>
  );
}

const HOME_CAM_POS = new THREE.Vector3(0, 0, 8.2);
const HOME_TARGET = new THREE.Vector3(0, 0, 0);

function ResettingOrbitControls({
  active,
  reducedMotion,
}: {
  active: boolean;
  reducedMotion: boolean;
}) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { camera } = useThree();
  const draggingRef = useRef(false);
  const resettingRef = useRef(false);
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
    };
  }, []);

  useFrame((_, rawDelta) => {
    const controls = controlsRef.current;
    if (!controls || reducedMotion) return;
    if (draggingRef.current || !resettingRef.current) return;

    const dt = Math.min(rawDelta, 0.05);
    const alpha = 1 - Math.exp(-5.5 * dt);
    camera.position.lerp(HOME_CAM_POS, alpha);
    controls.target.lerp(HOME_TARGET, alpha);
    controls.update();

    if (
      camera.position.distanceTo(HOME_CAM_POS) < 0.01 &&
      controls.target.distanceTo(HOME_TARGET) < 0.01
    ) {
      camera.position.copy(HOME_CAM_POS);
      controls.target.copy(HOME_TARGET);
      controls.update();
      resettingRef.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      enableZoom={false}
      enablePan={false}
      enableDamping
      dampingFactor={0.08}
      autoRotate={false}
      onStart={() => {
        draggingRef.current = true;
        resettingRef.current = false;
        if (resetTimerRef.current !== null) {
          window.clearTimeout(resetTimerRef.current);
          resetTimerRef.current = null;
        }
      }}
      onEnd={() => {
        draggingRef.current = false;
        if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
        resetTimerRef.current = window.setTimeout(() => {
          resettingRef.current = true;
        }, 600);
      }}
    />
  );
}

interface Logo3DSceneProps {
  onError: () => void;
  active: boolean;
  reducedMotion: boolean;
  hoveredRef: React.MutableRefObject<boolean>;
  scrollProgressRef: React.MutableRefObject<number>;
  spinRequestRef: React.MutableRefObject<number>;
  replayFlightRef: React.MutableRefObject<number>;
}

export default function Logo3DScene({
  onError,
  active,
  reducedMotion,
  hoveredRef,
  scrollProgressRef,
  spinRequestRef,
  replayFlightRef,
}: Logo3DSceneProps) {
  const frameloop = reducedMotion ? "demand" : active ? "always" : "never";

  return (
    <Canvas
      frameloop={frameloop}
      dpr={[1, 2]}
      camera={{ position: [0, 0, 8.2], fov: 38 }}
      gl={{
        alpha: true,
        antialias: true,
        powerPreference: "high-performance",
      }}
      style={{ background: "transparent" }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x000000, 0);
        gl.domElement.addEventListener("webglcontextlost", (e) => {
          e.preventDefault();
          onError();
        });
      }}
    >
      {/* Soft top-left key light */}
      <directionalLight position={[-4.5, 5, 5.5]} intensity={2.2} color="#ffffff" />
      {/* Weak ambient + hemisphere fill so ivory stays readable on light and indigo on dark */}
      <ambientLight intensity={0.45} color="#f5f3ff" />
      <hemisphereLight args={["#f5f3ff", "#2e2a5f", 0.55]} />
      {/* Subtle rim light from back-right for crisp edge separation */}
      <directionalLight position={[5, 2.5, -4]} intensity={1.35} color="#c4b5fd" />

      <KestrelBirdMesh
        hoveredRef={hoveredRef}
        scrollProgressRef={scrollProgressRef}
        spinRequestRef={spinRequestRef}
        replayFlightRef={replayFlightRef}
        reducedMotion={reducedMotion}
      />

      <ResettingOrbitControls active={active} reducedMotion={reducedMotion} />
    </Canvas>
  );
}
