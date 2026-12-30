"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const eout = (t: number) => 1 - Math.pow(1 - t, 3);
const esine = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;

const FRAME = { w: 1040, h: 760 };
const LOOK = {
  cube: "#ebe7e3",
  acc: "#ff3d00",
  shade: "#5a5048",
  sky: 1.6,
  sun: 3,
  size: 0.86,
  zoom: 1.65,
  bulge: 0.35,
  spread: 0.3,
  sway: 0.12,
  cam: 0.5,
  width: 1.5,
  flow: 0.3,
};

// Verbatim SumsLab membrane wave constants
const MT = {
  mem: 140,
  spring: 260,
  damp: 9,
  snap: 600,
  neck: 0.28,
  speed: 720,
  length: 207,
  height: 1.5,
  fade: 1.55,
  reach: 800,
  cycles: 4,
  bend: 3.2,
  rings: 0.15,
  ringFade: 1.6,
  ringGap: 0.16,
  lift: 130,
};

const ARCH_C = 450; // vertical midpoint inside 1440x920 stage

const STEPS = [
  {
    label: "Quote",
    top: 380,
    left: 64,
    body: "Every confirmed requirement becomes <strong>a verbatim span</strong> [start:end], anchored straight to the raw request.",
  },
  {
    label: "Conflict",
    top: 640,
    left: 1046,
    body: "Contradictions don’t hide in prose — they block kickoff. Every clash becomes <strong>a directed edge</strong> with a −15 pt penalty.",
  },
  {
    label: "Score",
    top: 900,
    left: 64,
    body: "Six weighted dimensions <strong>grade every brief deterministically</strong>. Audit every deduction back to the exact phrase.",
  },
  {
    label: "Firewall",
    top: 1160,
    left: 1046,
    body: "Every claim passes <strong>Stage 3 Pure-TS verification</strong>: unanchored fabrications get blocked, unstated items lock to TBC.",
  },
];

const SRC_TAGS: Record<string, [string, string]> = {
  "-1": ["WhatsApp", "“launch Fri”"],
  "0": ["Email", "“copy next wk”"],
  "1": ["Brief Note", "“modern site”"],
};

const DIM_TAGS: Array<[string, string]> = [
  ["Deliverables", "20 pts weight"],
  ["Features", "15 trap groups"],
  ["Timeline", "−15 pt conflict"],
  ["Constraints", "118 vague terms"],
];

const waveFn = (r: number, t: number) => {
  const f = MT.speed * t - r;
  if (f < 0 || f > MT.cycles * MT.length) return 0;
  return (
    MT.height *
    Math.exp(-t * MT.fade - r / MT.reach) *
    Math.sin((f / MT.length) * Math.PI * 2) *
    Math.sin((f / (MT.cycles * MT.length)) * Math.PI)
  );
};

interface CubeSlot {
  p: THREE.Vector3;
  r: string;
  hide: boolean;
  d: number;
}

export function ArchMembraneScene() {
  const sceneRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fallbackRef = useRef<HTMLDivElement | null>(null);
  const memSvgRef = useRef<SVGSVGElement | null>(null);
  const memLightRef = useRef<SVGPathElement | null>(null);
  const memDarkRef = useRef<SVGPathElement | null>(null);
  const ring0Ref = useRef<SVGCircleElement | null>(null);
  const ring1Ref = useRef<SVGCircleElement | null>(null);
  const inLineRef = useRef<HTMLDivElement | null>(null);
  const inDotRef = useRef<HTMLDivElement | null>(null);
  const inPulseRef = useRef<HTMLDivElement | null>(null);
  const outThreadRef = useRef<HTMLDivElement | null>(null);
  const outLineRef = useRef<HTMLDivElement | null>(null);
  const outDotRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const title1Ref = useRef<HTMLHeadingElement | null>(null);
  const title2Ref = useRef<HTMLDivElement | null>(null);
  const stepRefs = useRef<Array<HTMLDivElement | null>>([]);
  const tagRef = useRef<HTMLDivElement | null>(null);
  const tagBRef = useRef<HTMLElement | null>(null);
  const tagSRef = useRef<HTMLElement | null>(null);
  const [desktopActive, setDesktopActive] = useState(false);

  // Only spin up the desktop membrane + Three.js 32-cube WebGL context on >= 768px
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const sync = () => setDesktopActive(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!desktopActive) return;
    const scene = sceneRef.current;
    const stage = stageRef.current;
    const panel = panelRef.current;
    const canvas = canvasRef.current;
    const fallback = fallbackRef.current;
    const memLight = memLightRef.current;
    const memDark = memDarkRef.current;
    const ring0 = ring0Ref.current;
    const ring1 = ring1Ref.current;
    const inLine = inLineRef.current;
    const inDot = inDotRef.current;
    const inPulse = inPulseRef.current;
    const outThread = outThreadRef.current;
    const outLine = outLineRef.current;
    const outDot = outDotRef.current;
    const track = trackRef.current;
    const title1 = title1Ref.current;
    const title2 = title2Ref.current;
    const tag = tagRef.current;
    const tagB = tagBRef.current;
    const tagS = tagSRef.current;
    if (
      !scene ||
      !stage ||
      !panel ||
      !memLight ||
      !memDark ||
      !ring0 ||
      !ring1 ||
      !inLine ||
      !inDot ||
      !inPulse ||
      !outThread ||
      !outLine ||
      !outDot ||
      !track ||
      !title1 ||
      !title2 ||
      !tag ||
      !tagB ||
      !tagS
    ) {
      return;
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Collect character spans inside "Firewall" / "architecture" for membrane wave ripple
    const letterEls: Array<{
      el: HTMLElement;
      h: HTMLElement;
      x: number;
      y: number;
      w: number;
      on: boolean;
    }> = [];
    const measureLetters = () => {
      letterEls.length = 0;
      [title1, title2].forEach((h) => {
        h.querySelectorAll<HTMLElement>(".mw").forEach((el) => {
          const w = el.offsetWidth || 24;
          letterEls.push({
            el,
            h,
            w,
            x: h.offsetLeft + el.offsetLeft + w / 2,
            y: h.offsetTop + el.offsetTop + el.offsetHeight / 2,
            on: false,
          });
        });
      });
    };
    measureLetters();

    // Responsive 1440x920 stage scaling
    let stageScale = 1;
    const applyScale = () => {
      const vw = window.innerWidth || 1440;
      const vh = window.innerHeight || 900;
      stageScale = Math.min((vw - 16) / 1440, (vh - 56) / 920, 1);
      stage.style.transform = `scale(${stageScale.toFixed(4)})`;
      measureLetters();
    };
    applyScale();

    // Initialize 3D Three.js 32-cube morphing polycube (shares single Three.js chunk with HeroCubesCanvas)
    let setMorphV: ((v: number) => void) | null = null;
    let render3d: ((now: number, dt: number) => void) | null = null;
    let dispose3d: (() => void) | null = null;
    let unmounted = false;
    const ptr = { x: -1, y: -1 };
    const isTouch =
      typeof window !== "undefined" && window.matchMedia("(hover: none)").matches;

    if (canvas && !prefersReduced) {
      try {
        const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
        let seed = 7;
        const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

        const N = 32;
        const ICONS = 5;
        const S: CubeSlot[][] = Array.from({ length: ICONS }, () =>
          Array.from({ length: N }, () => ({ p: V(0, 0, 0), r: "", hide: true, d: 0 }))
        );
        const put = (s: number, i: number, p: THREE.Vector3, r: string, d = 0) => {
          S[s]![i] = { p, r, hide: false, d };
        };

        // State 1: 3x3x3 matte cube
        const NODE: Array<[number, number, number]> = [];
        for (let x = -1; x <= 1; x++) {
          for (let y = -1; y <= 1; y++) {
            for (let z = -1; z <= 1; z++) {
              NODE.push([x, y, z]);
            }
          }
        }
        NODE.forEach(([x, y, z], i) => put(1, i, V(x, y, z), "node", rnd() * 0.4));

        // State 0: scattered raw fragments
        const HEAP: Record<string, THREE.Vector3> = {
          "-1": V(-4.4, 0.4, -0.6),
          "0": V(0.2, 2.6, -2.6),
          "1": V(4.2, -0.6, 0.8),
        };
        NODE.forEach(([x, y, z], i) =>
          put(
            0,
            i,
            HEAP[String(x)]!
              .clone()
              .add(V((rnd() - 0.5) * 1.2, y * 1.15 + (rnd() - 0.5) * 0.5, z * 1.15 + (rnd() - 0.5) * 0.5)),
            "heap"
          )
        );

        // State 2: split opposing clusters (Quote A <-> Quote B)
        const CUBE: Array<[number, number, number, number] | undefined> = [];
        const EDGE_OF: Record<string, [number, number]> = {
          "-1,0": [-0.5, 0.5],
          "0,1": [0.5, 0.5],
          "1,0": [0.5, -0.5],
          "0,-1": [-0.5, -0.5],
        };
        NODE.forEach(([x, y, z], i) => {
          if (x === 0 || (y === 0 && z === 0)) return;
          const corner = y !== 0 && z !== 0;
          const [dy, dz] = corner ? [y * 0.5, z * 0.5] : EDGE_OF[`${y},${z}`]!;
          const dx = (corner ? 0.5 : -0.5) * x;
          CUBE[i] = [x, dx, dy, dz];
          put(2, i, V(x * 2.5 + dx, dy, dz), "end", rnd() * 0.3);
        });

        // State 3: 4 stepped horizontal dimension layers
        const LY = (k: number) => 0.8 - k * 0.55;
        const LZ = (k: number) => (k - 1.5) * -0.35;
        const LAYER: Array<[number, number, number]> = [];
        CUBE.forEach((c, i) => {
          if (!c) return;
          const [x, dx, dy, dz] = c;
          const k = dy > 0 ? 0 : 1;
          const X = x * 2.5 + dx;
          LAYER[i] = [k, X, dz];
          put(3, i, V(X, LY(k), dz + LZ(k)), "layer" + k, k * 0.25 + rnd() * 0.1);
        });
        const free = [...Array(N).keys()].filter((i) => !CUBE[i]);
        const spots: Array<[number, number, number]> = [];
        for (const k of [2, 3]) {
          for (const X of [-3, -2, 2, 3]) {
            for (const dz of [-0.5, 0.5]) spots.push([k, X, dz]);
          }
        }
        free.forEach((i, j) => {
          const [k, X, dz] = spots[j]!;
          LAYER[i] = [k, X, dz];
          put(3, i, V(X, LY(k), dz + LZ(k)), "layer" + k, 0.35 + (k - 2) * 0.3 + rnd() * 0.1);
        });

        // State 4: 5x5 flat sheet grid + 1 lifted #FF3D00 cube
        const SHEET_Y = -1.2;
        const CELL_UP = 1.5;
        const PIN_Y = SHEET_Y - 2.9;
        const COL: Record<string, number> = { "-3": -2, "-2": -1, "2": 1, "3": 2 };
        const mid: Array<[number, number]> = [
          [-1, 0],
          [-2, 0],
          [1, 0],
          [2, 0],
          [0, -2],
          [0, -1],
          [0, 1],
          [0, 2],
        ];
        let m = 0;
        let cellIdx = -1;
        LAYER.forEach(([k, X, dz], i) => {
          const d = (3 - k) * 0.22 + rnd() * 0.1;
          if (k === 3) put(4, i, V(COL[String(X)]!, SHEET_Y, dz * 2), "grid", d);
          else if (k === 2) put(4, i, V(COL[String(X)]!, SHEET_Y, dz * 4), "grid", d);
          else if (k === 1) {
            const [gx, gz] = mid[m++]!;
            put(4, i, V(gx, SHEET_Y, gz), "grid", d);
          } else if (cellIdx < 0 && X === 2 && dz < 0) {
            cellIdx = i;
            put(4, i, V(0, SHEET_Y + CELL_UP, 0), "cell", d);
          }
        });

        const LINKS = 4;
        const L = Array.from({ length: ICONS }, () =>
          Array.from({ length: LINKS }, () => ({ a: V(0, 0, 0), b: V(0, 0, 0), o: 0 }))
        );
        L[2]![0] = { a: V(-1.5, 0, 0), b: V(1.5, 0, 0), o: 1 };
        for (let k = 0; k < LINKS; k++) {
          L[3]![k] = {
            a: V(-1.5, LY(k), LZ(k)),
            b: V(1.5, LY(k), LZ(k)),
            o: k ? 0.35 : 1,
          };
        }
        for (let s = 0; s < ICONS; s++) {
          for (let k = 0; k < LINKS; k++) {
            if (!L[s]![k]!.o) {
              const neighbor = L[s + 1]?.[k]?.o ? L[s + 1]![k]! : L[s - 1]?.[k]?.o ? L[s - 1]![k]! : null;
              if (neighbor) {
                const midPt = neighbor.a.clone().lerp(neighbor.b, 0.5);
                L[s]![k] = { a: midPt.clone(), b: midPt.clone(), o: 0 };
              }
            }
          }
        }

        const lift = (k: number, t: number) => 0.09 * Math.sin(t * 1.3 - k * 0.9);
        const pose = (
          s: number,
          i: number,
          t: number,
          out: { p: THREE.Vector3; s: number; a: number; fy: number; dim: number }
        ) => {
          const v = S[s]![i]!;
          out.p.copy(v.p);
          let sc = LOOK.size;
          let acc = 0;
          let fy = 1;
          let dim = 0;
          if (v.r === "heap") {
            out.p.x += 0.2 * Math.sin(t * 0.5 + i);
            out.p.y += 0.2 * Math.sin(t * 0.7 + i * 1.7);
            sc *= 0.7;
          } else if (v.r === "node") {
            out.p.multiplyScalar(1 + 0.08 * Math.pow(Math.max(0, Math.sin(t * 1.6 - out.p.length() * 1.1)), 6));
          } else if (v.r.startsWith("layer")) {
            const k = Number(v.r[5]);
            out.p.y += lift(k, t);
            fy = 0.3;
            dim = k * 0.2;
          } else if (v.r === "cell") {
            out.p.y += 0.18 * Math.sin(t * 1.8);
            acc = 1;
          }
          out.s = v.hide ? 0 : sc;
          out.a = acc;
          out.fy = fy;
          out.dim = dim;
        };

        const renderer = new THREE.WebGLRenderer({
          canvas,
          alpha: true,
          antialias: true,
          powerPreference: "high-performance",
        });
        renderer.setClearColor(0x000000, 0);
        renderer.toneMapping = THREE.NeutralToneMapping;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(FRAME.w, FRAME.h, false);

        const threeScene = new THREE.Scene();
        const pmrem = new THREE.PMREMGenerator(renderer);
        const room = new RoomEnvironment();
        const envTex = pmrem.fromScene(room, 0.04).texture;
        threeScene.environment = envTex;
        threeScene.environmentIntensity = 0.14;
        room.dispose();
        pmrem.dispose();

        const hemi = new THREE.HemisphereLight(0xffffff, LOOK.shade, LOOK.sky);
        threeScene.add(hemi);
        const sun = new THREE.DirectionalLight(0xffffff, LOOK.sun);
        sun.position.set(0.5, 0.9, 0.3);
        threeScene.add(sun);

        const fov = (z: number) =>
          THREE.MathUtils.radToDeg(2 * Math.atan((Math.tan(THREE.MathUtils.degToRad(11)) * FRAME.h) / 428 / z));
        const camera = new THREE.PerspectiveCamera(fov(LOOK.zoom), FRAME.w / FRAME.h, 1, 100);
        const EYE = V(1, 0.85, 1).normalize().multiplyScalar(25);
        const group = new THREE.Group();
        threeScene.add(group);

        const boxGeo = new RoundedBoxGeometry(1, 1, 1, 2, 0.08);
        const boxMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0 });
        const mesh = new THREE.InstancedMesh(boxGeo, boxMat, N);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false;
        group.add(mesh);

        const cCube = new THREE.Color(LOOK.cube);
        const cAcc = new THREE.Color(LOOK.acc);
        const cDim = new THREE.Color("#55504b");
        const col = new THREE.Color();
        for (let i = 0; i < N; i++) mesh.setColorAt(i, cCube);

        const lineMats: LineMaterial[] = [];
        const lineGeos: LineGeometry[] = [];
        const res = new THREE.Vector2();
        renderer.getDrawingBufferSize(res);

        const lines = Array.from({ length: LINKS }, (_, j) => {
          const g = new LineGeometry();
          g.setPositions([0, 0, 0, 0, 0, 0]);
          const mat = new LineMaterial({
            color: LOOK.acc,
            linewidth: LOOK.width * (j === 0 ? 1.4 : 1),
            transparent: true,
          });
          mat.resolution.copy(res);
          lineGeos.push(g);
          lineMats.push(mat);
          const l = new Line2(g, mat);
          l.frustumCulled = false;
          group.add(l);
          return l;
        });

        const pinGeo = new LineGeometry();
        pinGeo.setPositions([0, SHEET_Y + CELL_UP, 0, 0, PIN_Y, 0]);
        const pinMat = new LineMaterial({ color: LOOK.acc, linewidth: LOOK.width, transparent: true });
        pinMat.resolution.copy(res);
        lineGeos.push(pinGeo);
        lineMats.push(pinMat);
        const pin = new Line2(pinGeo, pinMat);
        pin.frustumCulled = false;
        group.add(pin);

        const BEADS = 3;
        const beadGeo = new THREE.SphereGeometry(1, 12, 8);
        const beadMat = new THREE.MeshBasicMaterial({ color: LOOK.acc });
        const beads = new THREE.InstancedMesh(beadGeo, beadMat, BEADS);
        beads.frustumCulled = false;
        group.add(beads);

        const A = { p: V(0, 0, 0), s: 0, a: 0, fy: 1, dim: 0 };
        const B = { p: V(0, 0, 0), s: 0, a: 0, fy: 1, dim: 0 };
        const P = V(0, 0, 0);
        const la = V(0, 0, 0);
        const lb = V(0, 0, 0);
        const m4 = new THREE.Matrix4();
        const quat = new THREE.Quaternion();
        const sc = V(0, 0, 0);
        const cv = V(0, 0, 0);
        const spinAx = Array.from({ length: N }, () => V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize());
        const swing = Array.from({ length: N }, () => V(rnd() - 0.5, rnd() * 0.6 - 0.1, rnd() - 0.5).normalize());
        const cur = Array.from({ length: N }, () => ({ p: V(0, 0, 0), s: 0, fy: 1 }));
        const off = Array.from({ length: N }, () => V(0, 0, 0));
        const offT = V(0, 0, 0);
        const FWD = V(1, 0, 1).normalize();
        const ray = new THREE.Raycaster();
        const ndc = new THREE.Vector2();
        const lo = [0, 0, 0, 0];
        const lean = { x: 0, y: 0 };
        let morphT = -1;
        let hov = -1;
        let hovKey = "";

        const getLabel = (ic: number, i: number): [string, string] => {
          const v = S[ic]![i]!;
          if (ic === 1) {
            const [sys, sp] = SRC_TAGS[String(NODE[i]![0])]!;
            return ["Verbatim Span · [210:216]", `${sys} says ${sp}`];
          }
          if (ic === 2) {
            return v.p.x < 0
              ? ["Quote A · [210:216]", "Launch promised Friday"]
              : ["Quote B · [242:251]", "Copy arrives next week"];
          }
          if (ic === 3) {
            const k = Number(v.r[5]);
            return DIM_TAGS[k] ?? ["Dimension", "weighted tier"];
          }
          if (v.r === "cell") return ["Stage 3 Firewall · Verified", "verbatim span behind this claim"];
          const gx = Math.round(v.p.x);
          const gz = Math.round(v.p.z);
          const n = (gz + 2) * 5 + gx + 2;
          return [`Span [${120 + n * 4}:${132 + n * 4}]`, `Rule #${String((n % 15) + 1).padStart(2, "0")} · verified`];
        };

        const computeHoverOffset = (ic: number, i: number, out: THREE.Vector3) => {
          out.set(0, 0, 0);
          if (hov < 0 || S[ic]![i]!.hide) return out;
          const v = S[ic]![i]!.p;
          const h = S[ic]![hov]!.p;
          if (ic === 1) {
            out.subVectors(v, h);
            const l = out.length();
            return l < 1e-3
              ? out.copy(h).normalize().multiplyScalar(0.3)
              : out.multiplyScalar((0.32 * Math.exp((-l * l) / 2)) / l);
          }
          if (ic === 2) {
            return Math.sign(v.x) === Math.sign(h.x)
              ? out.set(v.x - Math.sign(v.x) * 2.5, v.y, v.z).multiplyScalar(0.28)
              : out;
          }
          if (ic === 3) {
            return S[3]![i]!.r === S[3]![hov]!.r ? out.copy(FWD).multiplyScalar(0.7) : out;
          }
          return i === hov && S[4]![i]!.r === "grid" ? out.set(0, 0.4, 0) : out;
        };

        setMorphV = (v: number) => {
          morphT = v;
        };

        render3d = (now: number, dt: number) => {
          const t = now / 1000;
          const x = clamp(morphT + 1, 0, ICONS - 1);
          const a = Math.min(Math.floor(x), ICONS - 2);
          const b = a + 1;
          const u = x >= ICONS - 1 ? 1 : seg(x - a, 0.1, 0.9);
          const flyFar = a === 0 ? 3 : 1;
          const ic = u >= 0.85 ? b : u <= 0.15 ? a : -1;

          hov = -1;
          const r0 = canvas.getBoundingClientRect();
          if (!isTouch && ic >= 1 && ptr.x >= 0) {
            if (ptr.x > r0.left && ptr.x < r0.right && ptr.y > r0.top && ptr.y < r0.bottom) {
              ray.setFromCamera(
                ndc.set(((ptr.x - r0.left) / r0.width) * 2 - 1, 1 - ((ptr.y - r0.top) / r0.height) * 2),
                camera
              );
              const hits = ray.intersectObject(mesh, false);
              const hit = hits[0];
              if (hit && hit.instanceId != null && !S[ic]![hit.instanceId]!.hide) {
                hov = hit.instanceId;
              }
            }
          }

          const kh = 1 - Math.exp(-dt / 0.12);
          for (let k = 0; k < LINKS; k++) {
            lo[k] = lo[k]! + ((ic === 3 && hov >= 0 && S[3]![hov]!.r === "layer" + k ? 1 : 0) - lo[k]!) * kh;
          }

          for (let i = 0; i < N; i++) {
            pose(a, i, t, A);
            pose(b, i, t, B);
            if (S[b]![i]!.hide) B.p.copy(A.p);
            else if (S[a]![i]!.hide) A.p.copy(B.p);
            const d = S[b]![i]!.d * LOOK.spread;
            const ui = esine(seg(u, d, d + 1 - LOOK.spread));
            const bump = Math.sin(Math.PI * ui);
            P.lerpVectors(A.p, B.p, ui).addScaledVector(swing[i]!, bump * LOOK.bulge * flyFar);
            off[i]!.lerp(ic >= 1 ? computeHoverOffset(ic, i, offT) : offT.set(0, 0, 0), kh);
            P.add(off[i]!);
            const s = A.s + (B.s - A.s) * ui;
            const fy = A.fy + (B.fy - A.fy) * ui;
            quat.setFromAxisAngle(spinAx[i]!, bump * 0.5 * flyFar);
            m4.compose(P, quat, sc.set(Math.max(s, 1e-4), Math.max(s * fy, 1e-4), Math.max(s, 1e-4)));
            mesh.setMatrixAt(i, m4);
            mesh.setColorAt(
              i,
              col
                .copy(cCube)
                .lerp(cDim, A.dim + (B.dim - A.dim) * ui)
                .lerp(cAcc, A.a + (B.a - A.a) * ui)
            );
            cur[i]!.p.copy(P);
            cur[i]!.s = s;
            cur[i]!.fy = fy;
          }
          mesh.instanceMatrix.needsUpdate = true;
          if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

          const ul = esine(seg(u, 0.25, 1));
          lines.forEach((l, k) => {
            const A0 = L[a]![k]!;
            const B0 = L[b]![k]!;
            la.lerpVectors(A0.a, B0.a, ul);
            lb.lerpVectors(A0.b, B0.b, ul);
            const dy = (a === 3 ? lift(k, t) : 0) + ((b === 3 ? lift(k, t) : 0) - (a === 3 ? lift(k, t) : 0)) * ul;
            la.y += dy;
            lb.y += dy;
            if (lo[k]! > 1e-3) {
              la.addScaledVector(FWD, 0.7 * lo[k]!);
              lb.addScaledVector(FWD, 0.7 * lo[k]!);
            }
            const o = A0.o + (B0.o - A0.o) * ul;
            l.visible = o > 0.01;
            l.material.opacity = o;
            const startAttr = l.geometry.getAttribute("instanceStart") as THREE.InterleavedBufferAttribute | undefined;
            if (startAttr && startAttr.data && startAttr.data.array.length >= 6) {
              startAttr.data.array.set([la.x, la.y, la.z, lb.x, lb.y, lb.z]);
              startAttr.data.needsUpdate = true;
            } else {
              l.geometry.setPositions([la.x, la.y, la.z, lb.x, lb.y, lb.z]);
            }
            if (k === 0) {
              for (let j = 0; j < BEADS; j++) {
                const f = (j / BEADS + t * LOOK.flow) % 1;
                P.lerpVectors(la, lb, f);
                m4.compose(P, quat.identity(), sc.setScalar(0.1 * o * Math.sqrt(Math.sin(Math.PI * f))));
                beads.setMatrixAt(j, m4);
              }
              beads.instanceMatrix.needsUpdate = true;
            }
          });

          pin.material.opacity = b === 4 ? ul : 0;
          pin.visible = pin.material.opacity > 0.01;
          group.rotation.y = LOOK.sway * Math.sin(t * 0.35);

          const tx = !isTouch && ptr.x >= 0 ? clamp((ptr.x - (r0.left + r0.width / 2)) / (r0.width / 2), -1, 1) : 0;
          const ty = !isTouch && ptr.y >= 0 ? clamp((ptr.y - (r0.top + r0.height / 2)) / (r0.height / 2), -1, 1) : 0;
          const kl = 1 - Math.exp(-dt / 0.5);
          lean.x += (tx - lean.x) * kl;
          lean.y += (ty - lean.y) * kl;
          camera.position.copy(EYE).add(sc.set(lean.x * LOOK.cam * 2, -lean.y * LOOK.cam * 1.4, -lean.x * LOOK.cam * 2));
          camera.lookAt(0, 0, 0);

          renderer.render(threeScene, camera);

          if (hov < 0) {
            if (hovKey) {
              tag.classList.remove("is-on");
              hovKey = "";
            }
          } else {
            const key = `${ic}:${hov}`;
            if (key !== hovKey) {
              const [nTitle, nSub] = getLabel(ic, hov);
              tagB.textContent = nTitle;
              tagS.textContent = nSub;
              hovKey = key;
              tag.classList.add("is-on");
            }
            const c = cur[hov]!;
            group.updateMatrixWorld();
            camera.updateMatrixWorld();
            cv.set(c.p.x, c.p.y + c.s * c.fy * 0.5, c.p.z).applyMatrix4(group.matrixWorld).project(camera);
            tag.style.left = `${r0.left + ((cv.x + 1) / 2) * r0.width}px`;
            tag.style.top = `${r0.top + ((1 - cv.y) / 2) * r0.height - 6}px`;
          }
        };

        dispose3d = () => {
          tag.classList.remove("is-on");
          boxGeo.dispose();
          boxMat.dispose();
          beadGeo.dispose();
          beadMat.dispose();
          lineGeos.forEach((g) => g.dispose());
          lineMats.forEach((m) => m.dispose());
          envTex.dispose();
          renderer.dispose();
        };
      } catch {
        if (canvas) canvas.style.display = "none";
        if (fallback) fallback.style.display = "flex";
      }
    } else if (fallback) {
      if (canvas) canvas.style.display = "none";
      fallback.style.display = "flex";
    }

    // Membrane physics state
    let panelTop = 980;
    let trackY = 980;
    let side = 0;
    let A = 0;
    let V = 0;
    let W = 90;
    let X = 720;
    let TY = ARCH_C;
    let caught = false;
    let tore = -1;
    let lastNow = 0;
    let rafId = 0;

    const clearMembrane = () => {
      memLight.removeAttribute("d");
      memDark.removeAttribute("d");
      ring0.style.opacity = "0";
      ring1.style.opacity = "0";
      letterEls.forEach((l) => {
        if (l.on) {
          l.on = false;
          l.el.style.transform = "";
        }
      });
    };

    const onPointerMove = (e: PointerEvent) => {
      ptr.x = e.clientX;
      ptr.y = e.clientY;
    };
    const onPointerLeave = () => {
      ptr.x = -1;
      ptr.y = -1;
      tag.classList.remove("is-on");
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerleave", onPointerLeave);
    window.addEventListener("resize", applyScale);

    let isIntersecting = true;

    const frame = (now: number) => {
      rafId = 0;
      const dt = Math.min(0.05, Math.max(0.001, (now - (lastNow || now)) / 1000));
      lastNow = now;

      const vw = window.innerWidth || 1440;
      const vh = window.innerHeight || 900;
      if (vw < 768) return;

      const rect = scene.getBoundingClientRect();
      const avail = vh - 56;
      const range = Math.max(1, rect.height - avail);
      const p = clamp((-rect.top + 56) / range);

      const near = rect.bottom > -vh * 0.4 && rect.top < vh * 1.4;
      if (!near) {
        tag.classList.remove("is-on");
        clearMembrane();
        if (isIntersecting) {
          rafId = window.requestAnimationFrame(frame);
        }
        return;
      }

      // 1. Rising dark #272625 panel (cubic Hermite curve matching SumsLab verbatim)
      const R = range / Math.max(0.1, stageScale);
      const PC = 0.07;
      const MD = ARCH_C - 2;
      const MS = MD - MT.mem + 10;
      const u = seg(p, 0, PC);
      if (p < PC) {
        panelTop =
          (2 * u ** 3 - 3 * u * u + 1) * 980 +
          (-2 * u ** 3 + 3 * u * u) * MD -
          (u ** 3 - 2 * u * u + u) * PC * R * 0.28;
      } else if (p < 0.12) {
        panelTop = lerp(MD, MS, seg(p, PC, 0.12) ** 2);
      } else {
        const f = seg(p, 0.12, 0.23);
        panelTop =
          (2 * f ** 3 - 3 * f * f + 1) * MS +
          (-2 * f ** 3 + 3 * f * f) * -220 +
          (f ** 3 - 2 * f * f + f) * 0.11 * 2 * ((MS - MD) / (0.12 - PC));
      }
      panel.style.top = `${panelTop.toFixed(1)}px`;
      scene.dataset.theme = p > 0.08 ? "dark" : "";

      // 2. Incoming vertical orange comet dot dropping from top edge down to ARCH_C
      const inP = eout(seg(p, 0, 0.34));
      const dotY = inP * ARCH_C;
      const dotVisible = p < 0.38;
      inLine.style.height = `${Math.max(0, dotY).toFixed(1)}px`;
      inLine.style.opacity = dotVisible ? "1" : "0";
      inDot.style.top = `${dotY.toFixed(1)}px`;
      inDot.style.opacity = dotVisible ? "1" : "0";
      const pulsePhase = eout((now % 1800) / 1800);
      inPulse.style.top = `${dotY.toFixed(1)}px`;
      inPulse.style.transform = `scale(${(1 + 2.4 * pulsePhase).toFixed(3)})`;
      inPulse.style.opacity = dotVisible ? String(0.65 * (1 - pulsePhase) * seg(p, 0.02, 0.06)) : "0";

      // 3. Elastic Gaussian membrane dent, snap tear, ripple rings & title letter wave
      if (!prefersReduced) {
        const rel = dotY - panelTop; // + means dot is below dark panel top edge
        const nowSign = Math.sign(rel) || 1;
        if (!side || !dotVisible) {
          side = nowSign;
          caught = false;
        }
        if (nowSign !== side && Math.abs(rel) > MT.mem) {
          if (caught) {
            V = -Math.sign(rel) * MT.snap;
            tore = now;
            TY = panelTop + rel;
          }
          side = nowSign;
          caught = false;
        } else if (nowSign !== side && p < 0.25) {
          caught = true;
          A = rel + Math.sign(rel) * 7;
          V = 0;
          X = 720;
          W = 92 - MT.neck * Math.abs(rel);
        }

        // Also guarantee tear wave triggers once crossing p > 0.125 even on fast scrolls
        if (caught && p > 0.135) {
          V = -MT.snap;
          tore = now;
          TY = ARCH_C;
          caught = false;
          side = 1;
        }

        if (!caught) {
          V += (-MT.spring * A - MT.damp * V) * dt;
          A += V * dt;
          W += (150 - W) * Math.min(1, dt * 4);
          if (Math.abs(A) < 0.2 && Math.abs(V) < 2) A = V = 0;
        }

        const tWave = tore < 0 ? -1 : (now - tore) / 1000;
        if (tWave > 3.2) tore = -1;

        if (!A && tore < 0) {
          clearMembrane();
        } else {
          const w = Math.max(34, W);
          const E = panelTop;
          const span = tWave < 0 ? 3.2 * w : Math.max(3.2 * w, MT.speed * tWave + 40);
          const x0 = X - span;
          const x1 = X + span;
          const stepsCount = Math.min(260, Math.ceil((x1 - x0) / 8));
          const ys: number[] = [];
          let maxH = 0;
          for (let i = 0; i <= stepsCount; i++) {
            const xi = x0 + ((x1 - x0) * i) / stepsCount;
            const ui = (xi - X) / w;
            const yi = A * Math.exp(-ui * ui) + (tWave < 0 ? 0 : waveFn(Math.hypot(xi - X, E - TY), tWave));
            ys.push(yi);
            maxH = Math.max(maxH, Math.abs(yi));
          }
          const padH = maxH + 20;
          let curve = "";
          let back = "";
          for (let i = 0; i <= stepsCount; i++) {
            const xi = x0 + ((x1 - x0) * i) / stepsCount;
            curve += `L${xi.toFixed(1)} ${(E + ys[i]!).toFixed(1)}`;
          }
          for (let i = stepsCount; i >= 0; i--) {
            const xi = x0 + ((x1 - x0) * i) / stepsCount;
            back += `L${xi.toFixed(1)} ${(E + ys[i]!).toFixed(1)}`;
          }
          memLight.setAttribute("d", `M${x0.toFixed(1)} ${(E - padH).toFixed(1)}${curve}L${x1.toFixed(1)} ${(E - padH).toFixed(1)}Z`);
          memDark.setAttribute("d", `M${x1.toFixed(1)} ${(E + padH).toFixed(1)}${back}L${x0.toFixed(1)} ${(E + padH).toFixed(1)}Z`);

          [ring0, ring1].forEach((c, idx) => {
            const tk = tWave - idx * MT.ringGap;
            if (tWave < 0 || tk <= 0) {
              c.style.opacity = "0";
              return;
            }
            c.setAttribute("cx", String(X));
            c.setAttribute("cy", String(TY));
            c.setAttribute("r", (MT.speed * tk).toFixed(1));
            c.style.opacity = (MT.rings * Math.exp(-tk * MT.ringFade) * (1 - idx * 0.4)).toFixed(3);
          });

          letterEls.forEach((l) => {
            const yl = trackY + l.y - TY;
            const halfW = l.w / 2;
            const aVal = tWave < 0 ? 0 : MT.bend * waveFn(Math.hypot(l.x - halfW - X, yl), tWave);
            const bVal = tWave < 0 ? 0 : MT.bend * waveFn(Math.hypot(l.x + halfW - X, yl), tWave);
            const dy = (aVal + bVal) / 2;
            const skew = (Math.atan2(bVal - aVal, l.w) * 180) / Math.PI;
            if (Math.abs(dy) < 0.05 && Math.abs(skew) < 0.05) {
              if (l.on) {
                l.on = false;
                l.el.style.transform = "";
              }
              return;
            }
            l.on = true;
            l.el.style.transform = `translateY(${dy.toFixed(2)}px) skewY(${skew.toFixed(2)}deg)`;
          });
        }
      }

      // 4. Title & 4 alternating editorial callouts scroll-tracked vertically
      const Y = lerp(980, -1100, seg(p, 0.06, 0.78)) - MT.lift * eout(seg(p, 0.05, 0.12));
      trackY = Y;
      track.style.transform = `translateY(${Y.toFixed(1)}px)`;

      const v = seg(p, 0.28, 0.96) * 5 - 1;
      stepRefs.current.forEach((el, k) => {
        if (!el) return;
        const l = v - k;
        const arrive = eout(seg(l, -0.95, -0.1));
        const leave = ease(seg(l, 0.1, 0.9));
        const dy = 720 * (1 - arrive) - 720 * leave;
        const base = Y + el.offsetTop + el.offsetHeight / 2;
        el.style.transform = `translateY(${(ARCH_C + dy - base).toFixed(1)}px)`;
        const lit = clamp(1 - Math.abs(dy) / 140);
        el.style.opacity = (0.22 + 0.78 * lit).toFixed(3);
        el.classList.toggle("lit", lit > 0.6);
      });

      // 5. 3D Polycube rises in & morphs through all 5 states
      const asmY = 820 * (1 - eout(seg(p, 0.26, 0.38)));
      const asmOp = seg(p, 0.26, 0.3);
      const targetEl = canvas && canvas.style.display !== "none" ? canvas : fallback;
      if (targetEl) {
        targetEl.style.transform = `translateY(${asmY.toFixed(1)}px)`;
        targetEl.style.opacity = asmOp.toFixed(3);
      }

      if (setMorphV && render3d && asmOp > 0.01) {
        setMorphV(v);
        render3d(now, dt);
      } else if (asmOp <= 0.01) {
        tag.classList.remove("is-on");
      }

      // 6. Outgoing vertical orange thread exiting bottom of pin straight into #proof
      const outP = ease(seg(p, 0.84, 0.99));
      outThread.style.opacity = outP > 0.01 ? "1" : "0";
      outLine.style.transform = `scaleY(${outP.toFixed(4)})`;
      outDot.style.transform = `translateY(${(outP * 348 - 5).toFixed(1)}px)`;

      if (isIntersecting) {
        rafId = window.requestAnimationFrame(frame);
      }
    };

    const startLoop = () => {
      if (!rafId && !unmounted) {
        lastNow = 0;
        rafId = window.requestAnimationFrame(frame);
      }
    };

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          isIntersecting = Boolean(entries[0]?.isIntersecting);
          if (isIntersecting) {
            startLoop();
          } else if (rafId) {
            window.cancelAnimationFrame(rafId);
            rafId = 0;
          }
        },
        { rootMargin: "100% 0px" }
      );
      observer.observe(scene);
    } else {
      startLoop();
    }

    return () => {
      unmounted = true;
      observer?.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("resize", applyScale);
      dispose3d?.();
    };
  }, [desktopActive]);

  const renderSplitChars = (word: string) =>
    [...word].map((ch, i) => (
      <span key={`${ch}-${i}`} className="mw">
        {ch}
      </span>
    ));

  return (
    <section id="arch" ref={sceneRef} className="arch-scene">
      {/* Desktop: Exact SumsLab Sticky Elastic Membrane + 32-Cube 3D Morph */}
      <div className="arch-pin hidden md:flex">
        <div ref={stageRef} className="arch-stage">
          {/* Full-bleed rising dark sheet (#272625) */}
          <div ref={panelRef} data-dark-band="true" className="arch-dark-panel" />

          {/* Live elastic SVG membrane curve + 2 ripple rings */}
          <svg ref={memSvgRef} className="arch-membrane" aria-hidden="true">
            <path ref={memLightRef} style={{ fill: "var(--bg)" }} />
            <path ref={memDarkRef} style={{ fill: "var(--dark)" }} />
            <circle ref={ring0Ref} className="mem-ring" />
            <circle ref={ring1Ref} className="mem-ring" />
          </svg>

          {/* Incoming vertical #FF3D00 thread & dot from #graph finale */}
          <div className="arch-in-thread" aria-hidden="true">
            <div ref={inLineRef} className="arch-in-line" />
            <div ref={inPulseRef} className="arch-in-pulse" />
            <div ref={inDotRef} className="arch-in-dot" />
          </div>

          {/* Real Three.js 32-cube morphing canvas */}
          <canvas
            ref={canvasRef}
            className="arch-3d"
            aria-hidden="true"
            style={{ opacity: 0 }}
          />

          {/* Clean isometric SVG fallback if WebGL disabled or reduced motion */}
          <div
            ref={fallbackRef}
            className="arch-3d items-center justify-center"
            style={{ display: "none", opacity: 0 }}
            aria-hidden="true"
          >
            <svg width="260" height="260" viewBox="0 0 260 260" fill="none">
              <polygon points="130,30 220,82 130,134 40,82" fill="#E0DED7" />
              <polygon points="40,82 130,134 130,226 40,174" fill="#8C8984" />
              <polygon points="220,82 130,134 130,226 220,174" fill="#4A4846" />
              <polygon points="130,52 162,70 130,88 98,70" fill="#FF3D00" />
            </svg>
          </div>

          {/* Scroll-tracked title & 4 alternating architecture callouts */}
          <div ref={trackRef} className="arch-track">
            <h2
              ref={title1Ref}
              className="arch-title"
              style={{ left: "340px", top: "0px" }}
              aria-label="Firewall architecture"
            >
              {renderSplitChars("Firewall")}
            </h2>
            <div
              ref={title2Ref}
              className="arch-title"
              style={{ left: "548px", top: "86px" }}
              aria-hidden="true"
            >
              {renderSplitChars("architecture")}
            </div>

            {STEPS.map((st, idx) => (
              <div
                key={st.label}
                ref={(el) => {
                  stepRefs.current[idx] = el;
                }}
                className="arch-step"
                style={{ left: `${st.left}px`, top: `${st.top}px`, opacity: 0.22 }}
              >
                <div className="arch-step-label">{st.label}</div>
                <p
                  className="arch-step-body"
                  dangerouslySetInnerHTML={{ __html: st.body }}
                />
              </div>
            ))}
          </div>

          {/* Outgoing vertical #FF3D00 thread connecting straight into #proof */}
          <div ref={outThreadRef} className="arch-out-thread" aria-hidden="true">
            <div ref={outLineRef} className="arch-out-line" />
            <div ref={outDotRef} className="arch-out-dot" />
          </div>
        </div>
      </div>

      {/* Floating fixed hover tag for the 3D polycube */}
      <div ref={tagRef} className="arch-tag" aria-hidden="true">
        <b ref={tagBRef} />
        <span ref={tagSRef} />
      </div>

      {/* Mobile Fallback (< 768px): Clean Stacked Dark Architecture Intro */}
      <div data-dark-band="true" className="bg-[var(--dark)] px-5 py-16 text-[var(--dark-ink)] md:hidden">
        <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--acc)]">
          Firewall Architecture
        </div>
        <h2 className="mt-2 font-[family-name:var(--font-display)] text-[40px] font-normal leading-[1] tracking-[-0.02em]">
          Firewall
          <br />
          architecture<span className="text-[var(--acc)]">.</span>
        </h2>
        <div className="mt-8 space-y-5">
          {STEPS.map((st) => (
            <div key={st.label} className="border-t border-[var(--dark-line)] pt-4">
              <div className="font-[family-name:var(--font-display)] text-[20px] text-[var(--acc)]">
                {st.label}
              </div>
              <p
                className="mt-1.5 text-[14px] leading-relaxed text-[var(--dark-ink-2)]"
                dangerouslySetInnerHTML={{ __html: st.body }}
              />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
