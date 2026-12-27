"use client";

import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Center, OrbitControls } from "@react-three/drei";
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
const LOAD_TOTAL_SEC = 1.2;
const LOAD_PIECE_DUR = 0.85;
const SPIN_DURATION_SEC = 0.7;
const SWEEP_CYCLE_SEC = 8.0;
const FLOAT_AMP = 0.055; // ~6px vertical float at typical hero size
const HOVER_Z_SPREAD = 28; // SVG units (~0.18 Three.js units)
const SCROLL_Z_SPREAD = 36; // SVG units (~0.23 Three.js units)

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
  reducedMotion: boolean;
}

function KestrelBirdMesh({
  hoveredRef,
  scrollProgressRef,
  spinRequestRef,
  reducedMotion,
}: KestrelBirdMeshProps) {
  const groupRef = useRef<THREE.Group>(null);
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
  const spinElapsedRef = useRef<number | null>(null);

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
      const maxDelay = Math.max(0, LOAD_TOTAL_SEC - LOAD_PIECE_DUR);
      const delay = (i / total) * maxDelay;
      const sign = i % 2 === 0 ? 1 : -1;
      const layerBoost = p.layer.toLowerCase().includes("front") ? 28 : 0;
      const loadOffsetZ = sign * (75 + Math.abs(norm) * 55 + layerBoost);

      return {
        ...p,
        norm,
        delay,
        loadOffsetZ,
      };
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

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = (e.clientY / window.innerHeight) * 2 - 1;
      targetTiltRef.current.y = nx * MAX_TILT_RAD;
      targetTiltRef.current.x = ny * MAX_TILT_RAD;
    };

    const onLeave = () => {
      targetTiltRef.current.x = 0;
      targetTiltRef.current.y = 0;
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerleave", onLeave);
    };
  }, [reducedMotion]);

  useFrame((_, rawDelta) => {
    const g = groupRef.current;
    if (!g) return;

    if (reducedMotion) {
      g.position.y = 0;
      g.rotation.x = 0;
      g.rotation.y = DEFAULT_Y_ROT;
      for (let i = 0; i < pieces.length; i++) {
        const mesh = meshRefs.current[i];
        if (mesh) mesh.position.z = pieces[i].z;
      }
      if (sweepLightRef.current) sweepLightRef.current.intensity = 0;
      return;
    }

    // Clamp delta so resuming after hidden tab / off-screen never jumps
    const dt = Math.min(rawDelta, 0.05);
    timeRef.current += dt;
    const t = timeRef.current;
    const damp = 1 - Math.exp(-8 * dt);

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

    // 4. Slow idle float (~6px max)
    g.position.y = Math.sin(t * 0.9) * FLOAT_AMP;
    g.rotation.x = currentTiltRef.current.x;
    g.rotation.y = DEFAULT_Y_ROT + currentTiltRef.current.y + scrollRotRef.current + spinOffsetY;

    // 5. Soft light sweep across the K every 8 seconds
    const sweepLight = sweepLightRef.current;
    if (sweepLight) {
      const cycle = (t % SWEEP_CYCLE_SEC) / SWEEP_CYCLE_SEC;
      // Active sweep window across the first ~35% of the 8s cycle
      if (cycle < 0.35) {
        const u = cycle / 0.35; // 0 -> 1
        sweepLight.position.x = THREE.MathUtils.lerp(-5.5, 5.5, u);
        sweepLight.intensity = Math.sin(u * Math.PI) * 2.2;
      } else {
        sweepLight.intensity = 0;
      }
    }

    // 6. Per-piece Z positions: on-load fly-in (~1.2s once) + hover spread + scroll spread
    const allLocked = t >= LOAD_TOTAL_SEC;
    if (allLocked) loadDoneRef.current = true;

    const totalSpread =
      hoverSpreadRef.current * HOVER_Z_SPREAD +
      scrollSpreadRef.current * SCROLL_Z_SPREAD;

    for (let i = 0; i < pieces.length; i++) {
      const mesh = meshRefs.current[i];
      if (!mesh) continue;
      const p = pieces[i];

      let loadOffset = 0;
      if (!loadDoneRef.current) {
        const local = THREE.MathUtils.clamp((t - p.delay) / LOAD_PIECE_DUR, 0, 1);
        loadOffset = p.loadOffsetZ * (1 - easeOutCubic(local));
      }

      mesh.position.z = p.z + loadOffset + p.norm * totalSpread;
    }
  });

  // Normalize traced SVG pixel coordinates (~653x538) down to Three.js units (~4.2 wide)
  const scale = 4.2 / tracedData.width;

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

      <group ref={groupRef} rotation={[0, DEFAULT_Y_ROT, 0]}>
        <Center>
          <group scale={[scale, -scale, scale]}>
            {pieces.map((p, i) => (
              <mesh
                key={p.key}
                ref={(el) => {
                  meshRefs.current[i] = el;
                }}
                geometry={p.geometry}
                position={[0, 0, reducedMotion ? p.z : p.z + p.loadOffsetZ]}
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
    </>
  );
}

interface Logo3DSceneProps {
  onError: () => void;
  active: boolean;
  reducedMotion: boolean;
  hoveredRef: React.MutableRefObject<boolean>;
  scrollProgressRef: React.MutableRefObject<number>;
  spinRequestRef: React.MutableRefObject<number>;
}

export default function Logo3DScene({
  onError,
  active,
  reducedMotion,
  hoveredRef,
  scrollProgressRef,
  spinRequestRef,
}: Logo3DSceneProps) {
  const frameloop = reducedMotion ? "demand" : active ? "always" : "never";

  return (
    <Canvas
      frameloop={frameloop}
      dpr={[1, 2]}
      camera={{ position: [0, 0, 6.2], fov: 36 }}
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
        reducedMotion={reducedMotion}
      />

      <OrbitControls
        enableZoom={false}
        enablePan={false}
        enableDamping
        dampingFactor={0.08}
        autoRotate={!reducedMotion && active}
        autoRotateSpeed={1.6}
      />
    </Canvas>
  );
}
