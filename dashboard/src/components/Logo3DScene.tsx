"use client";

import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Center } from "@react-three/drei";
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
const MAX_TILT_RAD = THREE.MathUtils.degToRad(8);

function KestrelBirdMesh() {
  const groupRef = useRef<THREE.Group>(null);
  const targetRef = useRef({ x: 0, y: DEFAULT_Y_ROT });
  const reducedMotionRef = useRef(false);

  const pieces = useMemo(() => {
    const loader = new SVGLoader();
    const out: {
      key: string;
      geometry: THREE.ExtrudeGeometry;
      color: string;
      z: number;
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
            bevelThickness: 4,
            bevelSize: 2.2,
            bevelSegments: 4,
            curveSegments: 6,
          });
          out.push({
            key: `${idx}-${pIdx}-${sIdx}`,
            geometry: geom,
            color: piece.color,
            z: piece.z,
          });
        });
      });
    });

    return out;
  }, []);

  useEffect(() => {
    return () => {
      pieces.forEach((p) => p.geometry.dispose());
    };
  }, [pieces]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    reducedMotionRef.current = mq.matches;

    const onMove = (e: PointerEvent) => {
      if (reducedMotionRef.current) return;
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = (e.clientY / window.innerHeight) * 2 - 1;
      targetRef.current.y = DEFAULT_Y_ROT + nx * MAX_TILT_RAD;
      targetRef.current.x = ny * MAX_TILT_RAD;
    };

    const onLeave = () => {
      targetRef.current.x = 0;
      targetRef.current.y = DEFAULT_Y_ROT;
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  useFrame(() => {
    const g = groupRef.current;
    if (!g) return;
    if (reducedMotionRef.current) {
      g.rotation.x = 0;
      g.rotation.y = DEFAULT_Y_ROT;
      return;
    }
    g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, targetRef.current.x, 0.08);
    g.rotation.y = THREE.MathUtils.lerp(g.rotation.y, targetRef.current.y, 0.08);
  });

  // Normalize traced SVG pixel coordinates (~653x538) down to Three.js units (~4.2 wide)
  const scale = 4.2 / tracedData.width;

  return (
    <group ref={groupRef} rotation={[0, DEFAULT_Y_ROT, 0]}>
      <Center>
        <group scale={[scale, -scale, scale]}>
          {pieces.map((p) => (
            <mesh key={p.key} geometry={p.geometry} position={[0, 0, p.z]}>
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
  );
}

export default function Logo3DScene({ onError }: { onError: () => void }) {
  return (
    <Canvas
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

      <KestrelBirdMesh />
    </Canvas>
  );
}
