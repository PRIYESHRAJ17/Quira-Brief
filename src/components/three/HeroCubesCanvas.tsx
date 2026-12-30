"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

const CUBE_LABELS = [
  "VERIFIED QUOTE [15:22]",
  "CONFLICT −15 PTS",
  "VAGUE TERM FLAGGED",
  "PII SCRUBBED LOCAL",
  "ZERO-INVENTION LOCK",
  "RAW EMAIL FRAGMENT",
  "WHATSAPP TURN #03",
  "DELIVERABLES · 20%",
  "TIMELINE · 15%",
];

interface HeroCubesCanvasProps {
  scrollProgress: number; // 0..1 as hero scrolls away
}

/**
 * Real Three.js WebGL hero scene mirroring sumslab.com:
 * Scattered raw-request stone micro-cubes on the left dynamically converge
 * along subtle vermilion arcs into a crisp 3x3x3 verified-brief polycube on the right.
 * Includes interactive raycasting + gliding .aim3d orange reticle tooltip + 2D fallback.
 */
export function HeroCubesCanvas({ scrollProgress }: HeroCubesCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const progressRef = useRef<number>(scrollProgress);
  const [hoverInfo, setHoverInfo] = useState<{
    x: number;
    y: number;
    label: string;
    isAccent: boolean;
  } | null>(null);
  const [fallbackActive, setFallbackActive] = useState(false);

  progressRef.current = scrollProgress;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      setFallbackActive(true);
      return;
    }

    const width = container.clientWidth || 1200;
    const height = container.clientHeight || 720;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100);
    camera.position.set(0, 1.35, 11.2);
    camera.lookAt(0, 0, 0);

    // Matte architectural studio lighting matching #E6E4DF
    const hemi = new THREE.HemisphereLight(0xfffdf9, 0x9b9790, 1.55);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffffff, 1.15);
    key.position.set(6, 9, 8);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xffece6, 0.55);
    rim.position.set(-7, -3, 4);
    scene.add(rim);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // Shared geometry & edge geometry (disposed cleanly on unmount)
    const boxGeo = new THREE.BoxGeometry(0.62, 0.62, 0.62);
    const edgeGeo = new THREE.EdgesGeometry(boxGeo);
    const smallGeo = new THREE.BoxGeometry(0.36, 0.36, 0.36);
    const smallEdgeGeo = new THREE.EdgesGeometry(smallGeo);

    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0xdcd9d2,
      roughness: 0.82,
      metalness: 0.02,
    });
    const paperMat = new THREE.MeshStandardMaterial({
      color: 0xefeeea,
      roughness: 0.78,
      metalness: 0.02,
    });
    const charcoalMat = new THREE.MeshStandardMaterial({
      color: 0xbcb8b0,
      roughness: 0.8,
      metalness: 0.04,
    });
    const accMat = new THREE.MeshStandardMaterial({
      color: 0xff3d00,
      roughness: 0.42,
      metalness: 0.06,
      emissive: 0x451000,
      emissiveIntensity: 0.22,
    });

    const lineMatDark = new THREE.LineBasicMaterial({
      color: 0x272625,
      transparent: true,
      opacity: 0.16,
    });
    const lineMatAcc = new THREE.LineBasicMaterial({
      color: 0xff3d00,
      transparent: true,
      opacity: 0.45,
    });

    // Right 3x3x3 Verified Polycube Cluster (positioned clearly right & below lead copy)
    const clusterGroup = new THREE.Group();
    const isNarrow = width < 1180;
    clusterGroup.position.set(isNarrow ? 2.75 : 3.05, isNarrow ? -0.78 : -0.45, -0.35);
    clusterGroup.scale.setScalar(isNarrow ? 0.78 : 0.92);
    rootGroup.add(clusterGroup);

    const interactiveMeshes: THREE.Mesh[] = [];
    const accentIndices = new Set([4, 12, 13, 18, 22, 25]);
    const charcoalIndices = new Set([2, 8, 17, 20]);

    let idx = 0;
    const spacing = 0.74;
    for (let x = -1; x <= 1; x++) {
      for (let y = -1; y <= 1; y++) {
        for (let z = -1; z <= 1; z++) {
          const isAcc = accentIndices.has(idx);
          const isDark = charcoalIndices.has(idx);
          const mesh = new THREE.Mesh(
            boxGeo,
            isAcc ? accMat : isDark ? charcoalMat : idx % 2 === 0 ? paperMat : stoneMat
          );
          const basePos = new THREE.Vector3(x * spacing, y * spacing, z * spacing);
          mesh.position.copy(basePos);
          mesh.userData = {
            basePos,
            explodeDir: basePos.clone().normalize().multiplyScalar(0.55),
            label: CUBE_LABELS[idx % CUBE_LABELS.length]!,
            isAccent: isAcc,
            phase: idx * 0.43,
          };
          mesh.add(new THREE.LineSegments(edgeGeo, isAcc ? lineMatAcc : lineMatDark));
          clusterGroup.add(mesh);
          interactiveMeshes.push(mesh);
          idx++;
        }
      }
    }

    // Left Scattered Raw-Request Micro-Cubes (converge inward on scroll)
    const scatteredGroup = new THREE.Group();
    rootGroup.add(scatteredGroup);

    const scatteredMeta: Array<{
      mesh: THREE.Mesh;
      origin: THREE.Vector3;
      target: THREE.Vector3;
      speed: number;
      phase: number;
    }> = [];

    // Subtle ambient stone micro-cubes drifting softly without obstructing headline text
    for (let i = 0; i < 16; i++) {
      const isAcc = i % 6 === 0;
      const mesh = new THREE.Mesh(
        smallGeo,
        isAcc ? accMat : i % 2 === 0 ? paperMat : stoneMat
      );
      const ox = -5.6 + (i % 4) * 1.15 + Math.sin(i * 2.1) * 0.45;
      const oy = -2.3 + Math.floor(i / 4) * 1.35 + Math.cos(i * 1.7) * 0.4;
      const oz = -2.8 + (i % 3) * 0.65;
      const origin = new THREE.Vector3(ox, oy, oz);
      const target = new THREE.Vector3(
        1.6 + Math.sin(i * 1.3) * 0.9,
        -0.5 + Math.cos(i * 0.9) * 0.9,
        Math.sin(i) * 0.6
      );
      mesh.position.copy(origin);
      mesh.rotation.set(i * 0.5, i * 0.8, i * 0.3);
      mesh.userData = {
        label: CUBE_LABELS[i % CUBE_LABELS.length]!,
        isAccent: isAcc,
      };
      mesh.add(new THREE.LineSegments(smallEdgeGeo, isAcc ? lineMatAcc : lineMatDark));
      scatteredGroup.add(mesh);
      interactiveMeshes.push(mesh);
      scatteredMeta.push({
        mesh,
        origin,
        target,
        speed: 0.45 + (i % 4) * 0.14,
        phase: i * 0.72,
      });
    }

    // Subtle #FF3D00 trajectory Bezier curves connecting scattered -> assembled cluster
    const arcGeometries: THREE.BufferGeometry[] = [];
    const arcMat = new THREE.LineBasicMaterial({
      color: 0xff3d00,
      transparent: true,
      opacity: 0.32,
    });
    for (let i = 0; i < 5; i++) {
      const start = scatteredMeta[i * 3]!.origin.clone();
      const end = new THREE.Vector3(1.8, -0.6 + i * 0.28, (i - 2.5) * 0.32);
      const ctrl = new THREE.Vector3(-0.3, start.y * 0.4 + 0.95, (start.z + end.z) * 0.5);
      const curve = new THREE.QuadraticBezierCurve3(start, ctrl, end);
      const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(28));
      arcGeometries.push(geo);
      rootGroup.add(new THREE.Line(geo, arcMat));
    }

    // Mouse parallax & raycaster hover reticle
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2(-10, -10);
    let targetRotX = 0.22;
    let targetRotY = -0.34;
    let pointerScreenX = 0;
    let pointerScreenY = 0;
    let pointerInside = false;

    const onPointerMove = (e: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      pointerInside = true;
      pointerScreenX = e.clientX - rect.left;
      pointerScreenY = e.clientY - rect.top;
      const nx = (pointerScreenX / rect.width) * 2 - 1;
      const ny = -(pointerScreenY / rect.height) * 2 + 1;
      pointerNdc.set(nx, ny);
      targetRotY = -0.34 + nx * 0.28;
      targetRotX = 0.22 - ny * 0.16;
    };

    const onPointerLeave = () => {
      pointerInside = false;
      pointerNdc.set(-10, -10);
      setHoverInfo(null);
    };

    const onResize = () => {
      if (!renderer || !container) return;
      const w = container.clientWidth || 1200;
      const h = container.clientHeight || 720;
      const narrow = w < 1180;
      clusterGroup.position.set(narrow ? 2.75 : 3.05, narrow ? -0.78 : -0.45, -0.35);
      clusterGroup.scale.setScalar(narrow ? 0.78 : 0.92);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    container.addEventListener("mousemove", onPointerMove, { passive: true });
    container.addEventListener("mouseleave", onPointerLeave);
    window.addEventListener("resize", onResize);

    const clock = new THREE.Clock();
    let rafId = 0;
    let lastLabel = "";

    const animate = () => {
      const t = clock.getElapsedTime();
      const sp = Math.max(0, Math.min(1, progressRef.current));

      // Gentle breathing + mouse parallax on assembled 3x3x3 polycube
      clusterGroup.rotation.y += (targetRotY + Math.sin(t * 0.28) * 0.22 + sp * 1.15 - clusterGroup.rotation.y) * 0.06;
      clusterGroup.rotation.x += (targetRotX + Math.cos(t * 0.22) * 0.08 - clusterGroup.rotation.x) * 0.06;
      const baseClusterY = container.clientWidth < 1180 ? -0.78 : -0.45;
      clusterGroup.position.y = baseClusterY + Math.sin(t * 0.7) * 0.08;

      // Subtle breathing expansion on assembled cube faces
      for (const m of clusterGroup.children) {
        const mesh = m as THREE.Mesh;
        const { basePos, explodeDir, phase } = mesh.userData as {
          basePos: THREE.Vector3;
          explodeDir: THREE.Vector3;
          phase: number;
        };
        const breathe = (Math.sin(t * 1.1 + phase) * 0.5 + 0.5) * 0.08 + sp * 0.28;
        mesh.position.copy(basePos).addScaledVector(explodeDir, breathe);
      }

      // Scattered raw cubes float & pull toward verified cluster as user scrolls
      for (const s of scatteredMeta) {
        const pull = sp * 0.68;
        s.mesh.position.lerpVectors(s.origin, s.target, pull);
        s.mesh.position.y += Math.sin(t * s.speed + s.phase) * 0.16;
        s.mesh.rotation.x = t * s.speed * 0.4 + s.phase;
        s.mesh.rotation.y = t * s.speed * 0.52 + s.phase;
      }

      // Live raycasting reticle when hovering cubes
      if (pointerInside) {
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(interactiveMeshes, false);
        if (hits.length > 0) {
          const hitObj = hits[0]!.object as THREE.Mesh;
          const lbl = String(hitObj.userData.label ?? "VERIFIED NODE");
          const isAcc = Boolean(hitObj.userData.isAccent);
          if (lbl !== lastLabel || true) {
            lastLabel = lbl;
            setHoverInfo({
              x: pointerScreenX,
              y: pointerScreenY,
              label: lbl,
              isAccent: isAcc,
            });
          }
        } else if (lastLabel !== "") {
          lastLabel = "";
          setHoverInfo(null);
        }
      }

      renderer!.render(scene, camera);
      rafId = window.requestAnimationFrame(animate);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      container.removeEventListener("mousemove", onPointerMove);
      container.removeEventListener("mouseleave", onPointerLeave);
      window.removeEventListener("resize", onResize);

      boxGeo.dispose();
      edgeGeo.dispose();
      smallGeo.dispose();
      smallEdgeGeo.dispose();
      arcGeometries.forEach((g) => g.dispose());
      stoneMat.dispose();
      paperMat.dispose();
      charcoalMat.dispose();
      accMat.dispose();
      lineMatDark.dispose();
      lineMatAcc.dispose();
      arcMat.dispose();

      if (renderer) {
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      }
    };
  }, []);

  if (fallbackActive) {
    // Graceful architectural SVG isometric fallback if WebGL is unavailable
    return (
      <div className="pointer-events-none flex h-full w-full items-center justify-end pr-8 opacity-75">
        <svg width="340" height="340" viewBox="0 0 200 200" fill="none" aria-hidden="true">
          <polygon points="100,22 172,62 100,102 28,62" fill="#EFEEEA" stroke="#272625" strokeWidth="1" />
          <polygon points="28,62 100,102 100,178 28,138" fill="#FF3D00" stroke="#272625" strokeWidth="1" />
          <polygon points="172,62 100,102 100,178 172,138" fill="#6A6966" stroke="#272625" strokeWidth="1" />
        </svg>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      data-reticle-zone={hoverInfo ? "true" : undefined}
      className="relative h-full w-full select-none"
    >
      {/* Gliding SumsLab .aim3d Orange Bracket Reticle Tooltip */}
      {hoverInfo && (
        <div
          className="pointer-events-none absolute inset-0 z-20 hidden overflow-hidden md:block"
          aria-hidden="true"
        >
          <div
            className="aim3d"
            style={{ left: hoverInfo.x, top: hoverInfo.y }}
          />
          <div
            className="absolute whitespace-nowrap border border-[var(--acc)] bg-[var(--dark)] px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--dark-ink)]"
            style={{
              left: Math.min(hoverInfo.x + 36, 980),
              top: Math.max(8, hoverInfo.y - 26),
            }}
          >
            <span className="mr-1.5 inline-block h-1.5 w-1.5 bg-[var(--acc)] align-middle" />
            {hoverInfo.label}
          </div>
        </div>
      )}
    </div>
  );
}
