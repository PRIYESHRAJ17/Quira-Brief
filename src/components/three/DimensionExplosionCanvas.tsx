"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

export interface DimensionClusterSpec {
  id: string;
  label: string;
  weight: string;
  desc: string;
}

interface DimensionExplosionCanvasProps {
  explosionProgress: number; // 0 (tight) -> 1 (fully exploded into 6 clusters)
  activeDimId: string | null;
}

const CLUSTER_DIRS: Array<[number, number, number]> = [
  [-2.7, 1.35, 0.3],   // Deliverables
  [2.7, 1.35, 0.1],    // Features
  [-2.8, -0.1, 0.6],   // Timeline
  [2.8, -0.1, 0.5],    // Ownership
  [-2.3, -1.55, -0.2], // Constraints
  [2.3, -1.55, -0.3],  // Def. of Done
];

/**
 * Real Three.js 3D scene mirroring sumslab.com #cash:
 * Central polycube explodes radially on scroll into 6 glowing vermilion-connected
 * brief-dimension clusters. Hovering any dimension highlights its cluster cleanly.
 */
export function DimensionExplosionCanvas({
  explosionProgress,
  activeDimId,
}: DimensionExplosionCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const progressRef = useRef(explosionProgress);
  const activeDimRef = useRef(activeDimId);
  const [fallback, setFallback] = useState(false);

  progressRef.current = explosionProgress;
  activeDimRef.current = activeDimId;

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
      setFallback(true);
      return;
    }

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 420;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100);
    camera.position.set(0, 0.5, 9.2);
    camera.lookAt(0, 0, 0);

    const hemi = new THREE.HemisphereLight(0xfffdf9, 0x99958d, 1.5);
    scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 1.1);
    dir.position.set(5, 8, 6);
    scene.add(dir);

    const dimIds = [
      "deliverables",
      "features",
      "timeline",
      "ownership",
      "constraints",
      "definition_of_done",
    ];

    const centerGeo = new THREE.BoxGeometry(0.75, 0.75, 0.75);
    const centerEdge = new THREE.EdgesGeometry(centerGeo);
    const centerMat = new THREE.MeshStandardMaterial({
      color: 0xff3d00,
      roughness: 0.42,
      metalness: 0.08,
    });
    const edgeMatDark = new THREE.LineBasicMaterial({
      color: 0x272625,
      transparent: true,
      opacity: 0.28,
    });
    const centerCube = new THREE.Mesh(centerGeo, centerMat);
    centerCube.add(new THREE.LineSegments(centerEdge, edgeMatDark));
    scene.add(centerCube);

    const nodeGeo = new THREE.BoxGeometry(0.54, 0.54, 0.54);
    const nodeEdge = new THREE.EdgesGeometry(nodeGeo);
    const beadGeo = new THREE.SphereGeometry(0.065, 12, 12);
    const beadMat = new THREE.MeshBasicMaterial({ color: 0xff3d00 });

    const clusters = CLUSTER_DIRS.map((d, i) => {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xefeeea,
        roughness: 0.72,
        metalness: 0.04,
      });
      const group = new THREE.Group();
      const mainMesh = new THREE.Mesh(nodeGeo, mat);
      mainMesh.add(new THREE.LineSegments(nodeEdge, edgeMatDark));
      group.add(mainMesh);

      // Orbiting satellite sub-cube
      const sat = new THREE.Mesh(nodeGeo, mat);
      sat.scale.setScalar(0.45);
      sat.position.set(0.46, 0.28, 0.22);
      sat.add(new THREE.LineSegments(nodeEdge, edgeMatDark));
      group.add(sat);

      scene.add(group);

      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(d[0], d[1], d[2]),
      ]);
      const lineMat = new THREE.LineBasicMaterial({
        color: 0xff3d00,
        transparent: true,
        opacity: 0.48,
      });
      const line = new THREE.Line(lineGeo, lineMat);
      scene.add(line);

      const bead = new THREE.Mesh(beadGeo, beadMat);
      scene.add(bead);

      return {
        dimId: dimIds[i]!,
        dir: new THREE.Vector3(d[0], d[1], d[2]),
        group,
        mat,
        lineGeo,
        lineMat,
        bead,
        phase: i * 0.9,
      };
    });

    const onResize = () => {
      if (!renderer || !container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    const clock = new THREE.Clock();
    const stoneColor = new THREE.Color(0xefeeea);
    const dimColor = new THREE.Color(0xc9c6be);
    const accColor = new THREE.Color(0xff3d00);

    let rafId = 0;
    const animate = () => {
      const t = clock.getElapsedTime();
      const exp = Math.max(0.22, Math.min(1, progressRef.current));
      const focused = activeDimRef.current;

      centerCube.rotation.y = t * 0.35;
      centerCube.rotation.x = Math.sin(t * 0.25) * 0.25;

      for (const c of clusters) {
        const curPos = c.dir.clone().multiplyScalar(exp);
        curPos.y += Math.sin(t * 0.9 + c.phase) * 0.08;
        c.group.position.copy(curPos);
        c.group.rotation.y = t * 0.3 + c.phase;
        c.group.rotation.x = Math.sin(t * 0.4 + c.phase) * 0.18;

        const posArr = c.lineGeo.attributes.position as THREE.BufferAttribute;
        posArr.setXYZ(1, curPos.x, curPos.y, curPos.z);
        posArr.needsUpdate = true;

        const beadT = (t * 0.38 + c.phase * 0.2) % 1;
        c.bead.position.copy(curPos).multiplyScalar(beadT);

        const isActive = focused === c.dimId;
        const targetCol = focused ? (isActive ? accColor : dimColor) : stoneColor;
        c.mat.color.lerp(targetCol, 0.14);
        c.lineMat.opacity = focused ? (isActive ? 0.95 : 0.16) : 0.5;
      }

      renderer!.render(scene, camera);
      rafId = window.requestAnimationFrame(animate);
    };
    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      centerGeo.dispose();
      centerEdge.dispose();
      centerMat.dispose();
      edgeMatDark.dispose();
      nodeGeo.dispose();
      nodeEdge.dispose();
      beadGeo.dispose();
      beadMat.dispose();
      for (const c of clusters) {
        c.mat.dispose();
        c.lineGeo.dispose();
        c.lineMat.dispose();
      }
      if (renderer) {
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      }
    };
  }, []);

  if (fallback) {
    return (
      <div className="flex h-full items-center justify-center">
        <svg width="240" height="240" viewBox="0 0 160 160" fill="none" aria-hidden="true">
          <circle cx="80" cy="80" r="52" stroke="#FF3D00" strokeDasharray="4 4" />
          <polygon points="80,46 110,63 80,80 50,63" fill="#EFEEEA" stroke="#272625" />
          <polygon points="50,63 80,80 80,114 50,97" fill="#FF3D00" stroke="#272625" />
          <polygon points="110,63 80,80 80,114 110,97" fill="#6A6966" stroke="#272625" />
        </svg>
      </div>
    );
  }

  return <div ref={containerRef} className="h-full w-full" />;
}
