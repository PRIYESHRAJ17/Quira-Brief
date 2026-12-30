"use client";

import { useEffect, useRef, useState } from "react";

interface AskNodeDef {
  x: number;
  y: number;
  t: string;
  v?: string;
  d: string;
}

interface AskQuestionToken {
  c?: number;
  tag?: string;
  text?: string;
}

interface AskQuestionDef {
  tab?: string;
  q: string;
  path: Array<[string, string]>;
  stat: string;
  a: string;
  src: Array<[string, string]>;
  alias?: string[];
  set?: Record<string, [string, string]>;
  tok?: AskQuestionToken[];
  len?: number;
}

// 13-node Quira Brief provenance graph on exact SumsLab X coords & shifted Y coords (310/462/614/766)
const NODES: Record<string, AskNodeDef> = {
  rs: { x: 900, y: 310, t: "Readiness", v: "20 pts", d: "Score · Preset 02" },
  pk: { x: 1200, y: 310, t: "Blocker penalty", v: "-15 pts", d: "Gate · DO NOT START" },
  del: { x: 810, y: 462, t: "Deliverables", d: "Dim 01 · 10/20 pts" },
  tml: { x: 1010, y: 462, t: "Timeline", d: "Dim 03 · Conflict -15" },
  own: { x: 1220, y: 462, t: "Ownership", d: "Dim 04 · 7.5/15 pts" },
  mod: { x: 820, y: 614, t: "“modern site”", d: "Vague · Lexicon #04" },
  con: { x: 1020, y: 614, t: "Date clash", d: "Blocker · 2 spans" },
  cpy: { x: 1220, y: 614, t: "Copy owner", d: "Partial · [218:251]" },
  lex: { x: 790, y: 766, t: "Lexicon", d: "Source · 118 terms" },
  dep: { x: 900, y: 766, t: "Trap rules", d: "Source · 15 groups" },
  sp1: { x: 1010, y: 766, t: "Span [210]", d: "Quote · “Friday”" },
  pii: { x: 1130, y: 766, t: "PII Shield", d: "Regex · [EMAIL_1]" },
  sp2: { x: 1250, y: 766, t: "Span [242]", d: "Quote · “next week”" },
};

// Edges run up the tiers: [lower, upper] (plus rs -> pk across metrics)
const EDGES: Array<[string, string]> = [
  ["lex", "mod"],
  ["dep", "mod"],
  ["pii", "mod"],
  ["pii", "cpy"],
  ["sp1", "con"],
  ["sp2", "con"],
  ["mod", "del"],
  ["con", "tml"],
  ["cpy", "own"],
  ["del", "rs"],
  ["tml", "rs"],
  ["own", "pk"],
  ["rs", "pk"],
];

const BASE_QUESTIONS: AskQuestionDef[] = [
  {
    tab: "Audit",
    q: "Why is Preset 02 blocked at 20 / 100?",
    path: [
      ["rs", "tml"],
      ["tml", "con"],
      ["con", "sp1"],
      ["con", "sp2"],
    ],
    stat: "walked 5 nodes · 4 edges · 2 spans",
    a: "Launch is promised for Friday[1], yet final copy arrives next week[2]. Stage 3 subtracts -15 pts automatically. <span class=\"dim\">Verdict locks to DO NOT START[3].</span>",
    src: [
      ["sp1", "Span [210:216] · “Friday”"],
      ["sp2", "Span [242:251] · “next week”"],
      ["con", "Conflict · -15 pts blocker"],
    ],
  },
  {
    tab: "Resolve",
    q: "What if the client moves launch to Jan 19?",
    path: [
      ["con", "tml"],
      ["tml", "rs"],
      ["rs", "pk"],
      ["own", "pk"],
    ],
    stat: "scenario R-02 · propagated through 4 edges",
    set: {
      rs: ["20 pts", "72 pts"],
      pk: ["-15 pts", "0 pts"],
    },
    a: "Readiness jumps 52 pts to 72 pts[1]. The blocker penalty clears from -15 to 0 pts[2]. <span class=\"dim\">Only copy date and DNS access stay TBC.</span>",
    src: [
      ["rs", "Re-score · 72 / 100"],
      ["pk", "Penalty cleared · 0 pts"],
    ],
  },
];

const NODE_QUESTIONS: Record<string, AskQuestionDef> = {
  rs: {
    q: "What drives Readiness?",
    path: [
      ["rs", "del"],
      ["rs", "tml"],
    ],
    stat: "walked 3 nodes · 2 edges",
    a: "Six scored dimensions feed the gate: Deliverables at 10/20 pts[1], minus the Timeline conflict penalty of -15 pts[2]. <span class=\"dim\">Zero guesses earn credit.</span>",
    src: [
      ["del", "Dim 01 · Deliverables"],
      ["tml", "Dim 03 · Timeline"],
    ],
  },
  pk: {
    q: "What triggers the blocker penalty?",
    path: [
      ["pk", "own"],
      ["pk", "rs"],
    ],
    stat: "walked 3 nodes · 2 edges",
    a: "Direct dependency collisions deduct -15 pts instantly[1]. Unassigned copy ownership keeps the brief below sign-off[2].",
    src: [
      ["rs", "Readiness gate · 20 pts"],
      ["own", "Dim 04 · Ownership"],
    ],
  },
  del: {
    q: "Why did Deliverables score half credit?",
    path: [
      ["del", "mod"],
      ["mod", "lex"],
      ["mod", "dep"],
      ["mod", "pii"],
    ],
    stat: "walked 5 nodes · 4 edges · 3 sources",
    a: "The client wrote “modern site”[1] with no page count, breakpoints, or CMS note. Partial match earns 10/20 pts[2] until locked[3].",
    src: [
      ["mod", "Vague · “modern site”"],
      ["lex", "Lexicon · 118 terms"],
      ["dep", "Trap rules · 15 groups"],
    ],
  },
  tml: {
    q: "What’s inside the Timeline clash?",
    path: [
      ["tml", "con"],
      ["con", "sp1"],
      ["con", "sp2"],
    ],
    stat: "walked 4 nodes · 3 edges · 2 spans",
    a: "One blocker pair: target launch “Friday”[1] vs final copy “next week”[2]. Both carry verbatim character offsets[3].",
    src: [
      ["sp1", "Span [210:216] · “Friday”"],
      ["sp2", "Span [242:251] · “next week”"],
      ["con", "Date clash · -15 pts"],
    ],
  },
  own: {
    q: "Who owns copy and hosting?",
    path: [
      ["own", "cpy"],
      ["cpy", "pii"],
    ],
    stat: "walked 3 nodes · 2 edges · 1 source",
    a: "“We’ll share final copy” earns 7.5/15 pts[1]. Emails are redacted locally by PII Shield[2] before any model sees the text.",
    src: [
      ["cpy", "Copy owner · [218:251]"],
      ["pii", "PII Shield · [EMAIL_1]"],
    ],
  },
  mod: {
    q: "What does “modern site” hide?",
    path: [
      ["mod", "lex"],
      ["mod", "dep"],
      ["mod", "pii"],
      ["mod", "del"],
    ],
    stat: "matched 3 vague terms · 0.35×",
    alias: ["“modern”", "“clean”", "“simple”"],
    a: "Three subjective words collapse here: “modern”[1], “clean”[2], and “simple”[3]. <span class=\"dim\">Quira downgrades the scope to Unclear and asks for hard references.</span>",
    src: [
      ["lex", "Lexicon #04 · subjective"],
      ["dep", "Trap group · UI/CMS"],
      ["del", "Dim 01 · capped at 10 pts"],
    ],
  },
  con: {
    q: "Prove the date clash verbatim.",
    path: [
      ["con", "sp1"],
      ["con", "sp2"],
      ["con", "tml"],
    ],
    stat: "walked 4 nodes · 3 edges · 2 spans",
    a: "Quote A asks to launch Friday[1]. Quote B promises final copy next week[2]. Stage 3 blocks Timeline deterministically[3].",
    src: [
      ["sp1", "Span [210:216] · “Friday”"],
      ["sp2", "Span [242:251] · “next week”"],
      ["tml", "Dim 03 · -15 pts"],
    ],
  },
  cpy: {
    q: "What did PII Shield mask here?",
    path: [
      ["cpy", "pii"],
      ["cpy", "own"],
    ],
    stat: "walked 3 nodes · 2 edges · 1 source",
    a: "Client contact emails and phone numbers become [EMAIL_1] tokens[1] locally in memory before flowing into Ownership[2].",
    src: [
      ["pii", "PII Shield · local regex"],
      ["own", "Dim 04 · 7.5/15 pts"],
    ],
  },
  lex: {
    q: "What depends on the Lexicon?",
    path: [
      ["lex", "mod"],
      ["mod", "del"],
      ["del", "rs"],
    ],
    stat: "walked 4 nodes · 3 edges",
    a: "118 English and Hinglish terms catch vague prose like “modern site”[1], cap Deliverables[2], and guard Readiness[3].",
    src: [
      ["mod", "“modern site” · flagged"],
      ["del", "Dim 01 · Deliverables"],
      ["rs", "Readiness · 20 pts"],
    ],
  },
  dep: {
    q: "What depends on Trap rules?",
    path: [
      ["dep", "mod"],
      ["mod", "del"],
      ["del", "rs"],
    ],
    stat: "walked 4 nodes · 3 edges",
    a: "15 dependency groups catch hidden auth, KYC, and payment traps inside phrases like “modern site”[1] before quoting[2]. <span class=\"dim\">Negations stay respected[3].</span>",
    src: [
      ["mod", "“modern site” · scanned"],
      ["del", "Dim 01 · Deliverables"],
      ["rs", "Readiness · 20 pts"],
    ],
  },
  sp1: {
    q: "Where does Span [210] point?",
    path: [
      ["sp1", "con"],
      ["con", "tml"],
      ["tml", "rs"],
    ],
    stat: "walked 4 nodes · 3 edges",
    a: "Characters 210–216 slice verbatim to “Friday” — triggering Date clash[1], Timeline −15 pts[2], and the DO NOT START gate[3].",
    src: [
      ["con", "Date clash · blocker"],
      ["tml", "Dim 03 · Timeline"],
      ["rs", "Readiness · 20 pts"],
    ],
  },
  pii: {
    q: "What flows through PII Shield?",
    path: [
      ["pii", "cpy"],
      ["cpy", "own"],
      ["own", "pk"],
      ["pii", "mod"],
    ],
    stat: "walked 5 nodes · 4 edges",
    a: "Every client contact is masked in browser memory[1] before Ownership checks[2] and blocker scoring[3] — zero raw leaks.",
    src: [
      ["cpy", "Copy owner · masked"],
      ["own", "Dim 04 · Ownership"],
      ["pk", "Gate · DO NOT START"],
    ],
  },
  sp2: {
    q: "Where does Span [242] point?",
    path: [
      ["sp2", "con"],
      ["con", "tml"],
      ["tml", "rs"],
    ],
    stat: "walked 4 nodes · 3 edges",
    a: "Characters 242–251 slice verbatim to “next week” — colliding with launch[1] and blocking Timeline[2]. <span class=\"dim\">One phrase moved the verdict[3].</span>",
    src: [
      ["con", "Date clash · blocker"],
      ["tml", "Dim 03 · Timeline"],
      ["rs", "Readiness · 20 pts"],
    ],
  },
};

function tokenizeQuestion(q: AskQuestionDef): AskQuestionDef {
  const parts = q.a.split(/(\[\d\]|<span class="dim">|<\/span>)/).filter(Boolean);
  const tok: AskQuestionToken[] = parts.map((part) => {
    if (/^\[\d\]$/.test(part)) return { c: Number(part[1]) };
    if (part.startsWith("<")) return { tag: part };
    return { text: part };
  });
  const len = tok.reduce((acc, item) => acc + (item.c ? 1 : item.tag ? 0 : (item.text?.length ?? 0)), 0);
  return { ...q, tok, len };
}

const Q_LIST = BASE_QUESTIONS.map(tokenizeQuestion);
const CQ_MAP: Record<string, AskQuestionDef> = Object.fromEntries(
  Object.entries(NODE_QUESTIONS).map(([k, v]) => [k, tokenizeQuestion(v)])
);

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderAnswerHtml(q: AskQuestionDef, key: string | number, n: number) {
  let left = n;
  let html = "";
  let cites = 0;
  let open = false;
  for (const t of q.tok ?? []) {
    if (t.tag) {
      if (left > 0) {
        html += t.tag;
        open = t.tag !== "</span>";
      }
      continue;
    }
    if (left <= 0) break;
    if (t.c) {
      html += `<span class="ask-c" data-c="${key}-${t.c}">${t.c}</span>`;
      left--;
      cites = t.c;
    } else if (t.text) {
      html += escapeHtml(t.text.slice(0, left));
      left -= t.text.length;
    }
  }
  if (open) html += "</span>";
  if (n < (q.len ?? 0)) html += '<span class="caret"></span>';
  return { html, cites };
}

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const eout = (t: number) => 1 - Math.pow(1 - t, 3);
const pulseAt = (now: number) => {
  const e = eout((now % 1800) / 1800);
  return { s: 1 + 2.4 * e, o: 0.8 * (1 - e) };
};

// Exact SumsLab desktop timeline constants
const ASK_Q = 0.4;
const ASK_D = 2.08;
const ASK_U = 4.3;
const askT = (q: number) =>
  Math.min(
    1,
    q * ASK_D <= ASK_Q
      ? (q * ASK_D) / ASK_Q * 0.61
      : 0.61 + (q * ASK_D - ASK_Q) / ASK_U
  );

const CPS = 70; // answer typing speed (chars/sec)
const QCPS = 40; // question typing speed (chars/sec)
const WALK = 1.4; // graph edge walk duration (sec)
const GAP = 0.25; // pause before answer starts (sec)
const TRIG = 0.01;
const LEAD = 0.3;
const PAUSE = 3.2;
const FIN: [number, number] = [0.66, 0.79];

// Precompute auto-play timeline slots for the 2 scroll-driven questions
const TL: Array<{ s: number; sent: number }> = [];
Q_LIST.reduce((t, q) => {
  const sent = t + q.q.length / QCPS + 0.25;
  TL.push({ s: t, sent });
  return sent + WALK + GAP + (q.len ?? 0) / CPS + PAUSE;
}, LEAD);

const SVG_NS = "http://www.w3.org/2000/svg";

function curvePath(a: string, b: string) {
  const A = NODES[a]!;
  const B = NODES[b]!;
  if (A.y === B.y) return `M${A.x},${A.y} L${B.x},${B.y}`;
  const m = (A.y + B.y) / 2;
  return `M${A.x},${A.y} C${A.x},${m} ${B.x},${m} ${B.x},${B.y}`;
}

function renderMessageBlock(
  q: AskQuestionDef,
  key: string | number,
  live: boolean,
  el: number,
  old: boolean,
  tried: boolean
) {
  const th = live ? clamp(el / WALK) : 1;
  const qLen = q.len ?? 0;
  const an = live ? Math.min(qLen, Math.round(Math.max(0, el - WALK - GAP) * CPS)) : qLen;
  let html = `<div class="${old ? "old" : ""}"><div class="ask-me">${escapeHtml(q.q)}</div>`;
  if (th > 0) {
    html += `<div class="ask-st${th < 1 ? " run" : ""}"><i></i>${
      th >= 1 ? escapeHtml(q.stat) : "walking the graph…"
    }</div>`;
  }
  if (an > 0) {
    const res = renderAnswerHtml(q, key, an);
    html += `<div class="ask-ai">${res.html}</div>`;
    if (res.cites) {
      html +=
        '<ul class="ask-src">' +
        q.src
          .slice(0, res.cites)
          .map(
            ([, tx], j) =>
              `<li tabindex="0" data-c="${key}-${j + 1}"><b>${j + 1}</b>${escapeHtml(tx)}</li>`
          )
          .join("") +
        "</ul>";
    }
    if (key === 0 && !old && an >= qLen && !tried) {
      html +=
        '<button class="ask-try" type="button">Every node answers — <b>try “modern site” →</b></button>';
    }
  }
  return html + "</div>";
}

interface AskGraphSceneProps {
  onJumpCompiler: () => void;
}

export function AskGraphScene({ onJumpCompiler }: AskGraphSceneProps) {
  const sceneRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const chatRef = useRef<HTMLDivElement | null>(null);
  const gwRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const litLayerRef = useRef<SVGGElement | null>(null);
  const aliasLayerRef = useRef<SVGGElement | null>(null);
  const msgsRef = useRef<HTMLDivElement | null>(null);
  const inpRef = useRef<HTMLDivElement | null>(null);
  const gstatRef = useRef<HTMLElement | null>(null);
  const aimRef = useRef<HTMLDivElement | null>(null);
  const tagRef = useRef<HTMLDivElement | null>(null);
  const dotRef = useRef<HTMLDivElement | null>(null);
  const goRef = useRef<HTMLButtonElement | null>(null);
  const goRingRef = useRef<HTMLDivElement | null>(null);
  const goTxtRef = useRef<HTMLSpanElement | null>(null);
  const tailRef = useRef<HTMLDivElement | null>(null);
  const tailLineRef = useRef<HTMLDivElement | null>(null);
  const tailDotRef = useRef<HTMLDivElement | null>(null);

  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const nodeGroupRefs = useRef<Record<string, SVGGElement | null>>({});
  const nodeValRefs = useRef<Record<string, SVGTextElement | null>>({});
  const edgePathRefs = useRef<Array<SVGPathElement | null>>([]);

  // Mobile fallback state (< 768px)
  const [mobileTab, setMobileTab] = useState(0);
  const [desktopActive, setDesktopActive] = useState(false);

  // Only run heavy desktop rAF/scroll choreography on >= 768px
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const sync = () => setDesktopActive(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Refs holding mutable imperative engine state so rAF runs at pure 60fps with zero React re-renders
  const stateRef = useRef<{
    runStart: number | undefined;
    cur: number;
    onGraph: AskQuestionDef | null;
    litPaths: SVGPathElement[];
    aliasEls: SVGTextElement[];
    lastM: string;
    lastI: string;
    tried: boolean;
    hintOn: boolean;
    clicked: { q: AskQuestionDef; t: number; step: number } | null;
    lastScroll: number;
    isNear: boolean;
    wasLeadIn: boolean;
  }>({
    runStart: undefined,
    cur: -1,
    onGraph: null,
    litPaths: [],
    aliasEls: [],
    lastM: "",
    lastI: "",
    tried: false,
    hintOn: false,
    clicked: null,
    lastScroll: 0,
    isNear: false,
    wasLeadIn: false,
  });

  useEffect(() => {
    if (!desktopActive) return;
    const scene = sceneRef.current;
    const stage = stageRef.current;
    const chat = chatRef.current;
    const gw = gwRef.current;
    const svg = svgRef.current;
    const litLayer = litLayerRef.current;
    const aliasLayer = aliasLayerRef.current;
    const msgs = msgsRef.current;
    const inp = inpRef.current;
    const gstat = gstatRef.current;
    const aim = aimRef.current;
    const tag = tagRef.current;
    const adot = dotRef.current;
    const go = goRef.current;
    const goRing = goRingRef.current;
    const goTxt = goTxtRef.current;
    const tail = tailRef.current;
    const tailLine = tailLineRef.current;
    const tailDot = tailDotRef.current;
    if (
      !scene ||
      !stage ||
      !chat ||
      !gw ||
      !svg ||
      !litLayer ||
      !aliasLayer ||
      !msgs ||
      !inp ||
      !gstat ||
      !aim ||
      !tag ||
      !adot ||
      !go ||
      !goRing ||
      !goTxt ||
      !tail ||
      !tailLine ||
      !tailDot
    ) {
      return;
    }

    const S = stateRef.current;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const applyScale = () => {
      const vw = window.innerWidth || 1440;
      const vh = window.innerHeight || 900;
      const scale = Math.min((vw - 16) / 1440, (vh - 56) / 920, 1);
      stage.style.transform = `scale(${scale.toFixed(4)})`;
    };

    const setT = (el: Element | null, v: string) => {
      if (el && el.textContent !== v) el.textContent = v;
    };

    // Place aim corner-bracket frame around node + label (+ value) and tag above it in 1440x920 stage px
    const placeAim = (k: string, html: string, alignLeft = false) => {
      const n = NODES[k];
      const gr = nodeGroupRefs.current[k];
      if (!n || !gr) return;

      let L = n.x - 52;
      let T = n.y - (n.v ? 46 : 22);
      let W = 104;
      let H = n.v ? 84 : 58;

      try {
      const els = [
        ...Array.from(gr.querySelectorAll("text")),
        gr.querySelector("rect.ring"),
      ].filter(Boolean) as SVGGraphicsElement[];
      if (els.length > 0) {
        const box = els.reduce(
          (u, el) => {
            const r = el.getBBox();
            return {
              l: Math.min(u.l, r.x),
              t: Math.min(u.t, r.y),
              r: Math.max(u.r, r.x + r.width),
              b: Math.max(u.b, r.y + r.height),
            };
          },
          { l: 1e9, t: 1e9, r: -1e9, b: -1e9 }
        );
        const pad = 10;
        L = n.x + box.l - pad;
        T = n.y + box.t - pad;
        W = box.r - box.l + 2 * pad;
        H = box.b - box.t + 2 * pad;
      }
      } catch {
        // Safe fallback bounds if getBBox unavailable
      }

      aim.style.left = `${L}px`;
      aim.style.top = `${T}px`;
      aim.style.width = `${W}px`;
      aim.style.height = `${H}px`;
      tag.innerHTML = html;
      // Measure rendered tag width and clamp strictly inside the Graph .tick panel (744..1364)
      const tagW = tag.offsetWidth || 220;
      const rawLeft = alignLeft ? L : L + W / 2 - tagW / 2;
      const clampedLeft = Math.min(1364 - tagW, Math.max(744, rawLeft));
      tag.style.left = `${clampedLeft}px`;
      tag.style.top = `${T - 4}px`;
    };

    const setHint = (on: boolean) => {
      if (on === S.hintOn) return;
      S.hintOn = on;
      aim.classList.toggle("hint", on);
      if (on) {
        placeAim(
          "mod",
          `<b>“modern site”</b><span>click to ask</span><span>“${escapeHtml(CQ_MAP.mod!.q)}”</span>`,
          true
        );
      }
      tag.classList.toggle("hint", on);
      tag.classList.toggle("is-on", on);
      aim.style.opacity = on ? "1" : "0";
    };

    // Upstream + downstream graph reachability on hover/focus
    const reach = (k: string, dir: 1 | -1, set = new Set<string>([k])) => {
      EDGES.forEach(([a, b]) => {
        const [f, t] = dir > 0 ? [a, b] : [b, a];
        if (f === k && !set.has(t)) {
          set.add(t);
          reach(t, dir, set);
        }
      });
      return set;
    };

    const focusNode = (k: string | null) => {
      svg.classList.toggle("focus", !!k);
      tag.classList.toggle("is-on", !!k);
      aim.style.opacity = k ? "1" : "0";
      if (!k) {
        for (const key in NODES) {
          nodeGroupRefs.current[key]?.classList.remove("nb", "me");
        }
        edgePathRefs.current.forEach((p) => p?.classList.remove("nb"));
        return;
      }
      const nb = new Set([...reach(k, 1), ...reach(k, -1)]);
      for (const key in NODES) {
        const gr = nodeGroupRefs.current[key];
        if (!gr) continue;
        gr.classList.toggle("nb", nb.has(key));
        gr.classList.toggle("me", key === k);
      }
      EDGES.forEach(([a, b], idx) => {
        edgePathRefs.current[idx]?.classList.toggle("nb", nb.has(a) && nb.has(b));
      });
      const n = NODES[k]!;
      const [rec, ...rest] = n.d.split(" · ");
      placeAim(
        k,
        `<b>${escapeHtml(n.t)}</b><span>${escapeHtml(rec ?? "")}</span>${rest
          .map((x) => `<span>${escapeHtml(x)}</span>`)
          .join("")}<span>click to ask</span>`,
        false
      );
    };

    const showPath = (q: AskQuestionDef) => {
      if (q === S.onGraph) return;
      S.onGraph = q;
      litLayer.innerHTML = "";
      aliasLayer.innerHTML = "";
      S.litPaths = q.path.map(([a, b]) => {
        const p = document.createElementNS(SVG_NS, "path");
        p.setAttribute("d", curvePath(a, b));
        p.setAttribute("class", "el");
        p.setAttribute("pathLength", "1");
        p.setAttribute("stroke-dasharray", "1");
        p.setAttribute("stroke-dashoffset", "1");
        litLayer.appendChild(p);
        return p;
      });
      S.aliasEls = (q.alias ?? []).map((txt, idx) => {
        const t = document.createElementNS(SVG_NS, "text");
        t.setAttribute("x", String(NODES.mod!.x + 22));
        t.setAttribute("y", String(NODES.mod!.y - 40 + idx * 15));
        t.setAttribute("class", "alias");
        t.textContent = txt;
        aliasLayer.appendChild(t);
        return t;
      });
      for (const k in NODES) {
        const v = NODES[k]!.v;
        if (v) setT(nodeValRefs.current[k] ?? null, v);
      }
    };

    const hotCitation = (c: string, on: boolean) => {
      msgs.querySelectorAll(`[data-c="${c}"]`).forEach((el) => {
        el.classList.toggle("hot", on);
      });
      const [k, jStr] = c.split("-");
      const j = Number(jStr);
      const q = k === "c" ? S.clicked?.q : Q_LIST[Number(k)];
      if (q && q === S.onGraph && q.src[j - 1]) {
        const targetKey = q.src[j - 1]![0];
        nodeGroupRefs.current[targetKey]?.classList.toggle("hot", on);
      }
    };

    const triggerNodeQuestion = (k: string) => {
      const cq = CQ_MAP[k];
      if (!cq) return;
      S.tried = true;
      setHint(false);
      S.clicked = { q: cq, t: performance.now(), step: S.cur };
    };

    // Wire node listeners directly once
    const cleanups: Array<() => void> = [];
    for (const k in NODES) {
      const gr = nodeGroupRefs.current[k];
      if (!gr) continue;
      const onEnter = () => {
        S.tried = true;
        setHint(false);
        focusNode(k);
      };
      const onLeave = () => focusNode(null);
      const onClick = () => triggerNodeQuestion(k);
      const onKey = (e: KeyboardEvent) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          triggerNodeQuestion(k);
        }
      };
      gr.addEventListener("mouseenter", onEnter);
      gr.addEventListener("mouseleave", onLeave);
      gr.addEventListener("click", onClick);
      gr.addEventListener("focus", onEnter);
      gr.addEventListener("blur", onLeave);
      gr.addEventListener("keydown", onKey);
      cleanups.push(() => {
        gr.removeEventListener("mouseenter", onEnter);
        gr.removeEventListener("mouseleave", onLeave);
        gr.removeEventListener("click", onClick);
        gr.removeEventListener("focus", onEnter);
        gr.removeEventListener("blur", onLeave);
        gr.removeEventListener("keydown", onKey);
      });
    }

    const onScrollTrack = () => {
      S.lastScroll = performance.now();
    };
    window.addEventListener("scroll", onScrollTrack, { passive: true });
    window.addEventListener("resize", applyScale);
    applyScale();

    let rafId = 0;
    let isIntersecting = true;
    const renderFrame = () => {
      rafId = 0;
      const rect = scene.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      const vw = window.innerWidth || 1440;

      // Skip heavy desktop choreography when in mobile fallback (< 768px)
      if (vw < 768) return;

      const near = rect.bottom > -vh * 0.5 && rect.top < vh * 1.5;
      S.isNear = near;

      const avail = vh - 56;
      const range = Math.max(1, rect.height - avail);
      const q = clamp((-rect.top + 56) / range);
      const p = askT(q);

      const topFrac = rect.top / vh;
      const leadIn = topFrac < 0.45;
      if (leadIn !== S.wasLeadIn) {
        S.wasLeadIn = leadIn;
        scene.classList.toggle("lead-in", leadIn);
      }

      // Two .tick squares rise up from below after the headline starts uncovering
      const rise = prefersReduced ? 1 : eout(seg(0.4 - topFrac, 0, 0.34));
      const dy = 520 * (1 - rise);

      const now = performance.now();
      if (p >= TRIG) {
        if (S.runStart === undefined) S.runStart = now;
      } else {
        S.runStart = undefined;
        S.clicked = null;
      }

      const run = S.runStart === undefined ? -1 : (now - S.runStart) / 1000;
      const i = run >= TL[1]!.s ? 1 : 0;
      const Ti = TL[i]!;

      if (i !== S.cur) {
        S.cur = i;
        S.clicked = null;
        tabRefs.current.forEach((btn, idx) => {
          if (!btn) return;
          btn.classList.toggle("on", idx === i);
          btn.setAttribute("aria-pressed", String(idx === i));
        });
      }

      const sent = run >= Ti.sent;
      let A: AskQuestionDef;
      let el: number;
      let qn: number;

      if (S.clicked) {
        const typing = (now - S.clicked.t) / 1000;
        const need = S.clicked.q.q.length / QCPS;
        qn = typing < need + 0.25 ? Math.min(S.clicked.q.q.length, Math.round(typing * QCPS)) : 0;
        el = typing - need - 0.25;
        A = S.clicked.q;
      } else {
        qn =
          sent || run < Ti.s
            ? 0
            : Math.min(Q_LIST[i]!.q.length, Math.round((run - Ti.s) * QCPS));
        el = sent ? run - Ti.sent : -1;
        A = Q_LIST[i]!;
      }

      showPath(A);
      setHint(
        !S.tried &&
          !S.clicked &&
          (i > 0 || el > WALK + GAP + (Q_LIST[0]!.len ?? 0) / CPS + 0.4)
      );

      // Live input bar with blinking caret + orange send arrow
      const inpHtml =
        (qn
          ? escapeHtml(A.q.slice(0, qn)) + '<span class="caret"></span>'
          : '<span class="caret"></span><span class="ph">Ask about any requirement…</span>') +
        `<span class="send${qn ? " on" : ""}">↑</span>`;
      if (inpHtml !== S.lastI) {
        inp.innerHTML = inpHtml;
        S.lastI = inpHtml;
      }

      // Graph edges & nodes walk animation
      const th = clamp(el / WALK);
      const pathLen = S.litPaths.length;
      const typed = Math.max(0, el - WALK - GAP) * CPS;

      S.litPaths.forEach((pth, k) => {
        const off = String(1 - clamp(th * pathLen - k));
        if (pth.getAttribute("stroke-dashoffset") !== off) {
          pth.setAttribute("stroke-dashoffset", off);
        }
      });

      const litSet = new Set<string>();
      A.path.forEach(([a, b], k) => {
        if (th * pathLen > k) litSet.add(a);
        if (th * pathLen >= k + 1) litSet.add(b);
      });
      for (const k in NODES) {
        nodeGroupRefs.current[k]?.classList.toggle("lit", litSet.has(k));
      }

      setT(gstat, th <= 0 ? "idle" : th < 1 ? "walking…" : A.stat);

      // Alias convergence animation (when clicking “modern site”)
      S.aliasEls.forEach((e, k) => {
        const c = ease(clamp((el - WALK - 0.4) / 0.8));
        e.setAttribute("opacity", String(clamp(th * 3 - k) * (1 - c)));
        e.setAttribute("transform", `translate(${-22 * c},${(40 - k * 15) * c})`);
      });

      // Live metric number interpolation on Turn 2 (Resolve)
      if (A.set) {
        for (const k in A.set) {
          const [a, b] = A.set[k]!;
          const m = clamp((typed - 20) / 90);
          const na = parseFloat(a);
          const nb = parseFloat(b);
          const suffix = a.replace(/[-\d.]/g, "");
          const valStr = m <= 0 ? a : `${Math.round(lerp(na, nb, ease(m)))}${suffix}`;
          setT(nodeValRefs.current[k] ?? null, valStr);
        }
      }

      // Chat history HTML + citation hover bindings
      let msgsHtml = "";
      for (let k = 0; k < i; k++) {
        msgsHtml += renderMessageBlock(Q_LIST[k]!, k, false, 0, true, S.tried);
      }
      if (sent) {
        msgsHtml += S.clicked
          ? renderMessageBlock(Q_LIST[i]!, i, false, 0, true, S.tried)
          : renderMessageBlock(Q_LIST[i]!, i, true, el, false, S.tried);
      }
      if (S.clicked && el >= 0) {
        msgsHtml += renderMessageBlock(S.clicked.q, "c", true, el, false, S.tried);
      }

      if (msgsHtml !== S.lastM) {
        msgs.innerHTML = msgsHtml;
        S.lastM = msgsHtml;
        msgs.querySelectorAll<HTMLElement>("[data-c]").forEach((chip) => {
          const cid = chip.dataset.c ?? "";
          chip.onmouseenter = chip.onfocus = () => hotCitation(cid, true);
          chip.onmouseleave = chip.onblur = () => hotCitation(cid, false);
        });
        const tryBtn = msgs.querySelector<HTMLButtonElement>(".ask-try");
        if (tryBtn) {
          tryBtn.onmouseenter = () => nodeGroupRefs.current.mod?.classList.add("hot");
          tryBtn.onmouseleave = () => nodeGroupRefs.current.mod?.classList.remove("hot");
          tryBtn.onclick = () => {
            nodeGroupRefs.current.mod?.classList.remove("hot");
            triggerNodeQuestion("mod");
          };
        }
      }

      // Finale: two windows part to sides and shrink; center dot blooms into 140x140 circular CTA
      const o = ease(seg(p, FIN[0], FIN[1]));
      const FK = 1 - 477 / 644;
      const FX = 386 - (64 + 541) / 2; // 83.5px

      chat.style.transform =
        `translateY(${dy.toFixed(1)}px)` +
        (o > 0 ? ` translateX(${(-FX * o).toFixed(2)}px) scale(${(1 - FK * o).toFixed(4)})` : "");
      gw.style.transform =
        `translateY(${dy.toFixed(1)}px)` +
        (o > 0 ? ` translateX(${(FX * o).toFixed(2)}px) scale(${(1 - FK * o).toFixed(4)})` : "");

      const op = String(seg(rise, 0, 0.35));
      chat.style.opacity = op;
      gw.style.opacity = op;

      // Center dot -> circular orange CTA
      const gr = eout(seg(p, FIN[0] + 0.05, FIN[1]));
      const minScale = 16 / 140;
      const sc = minScale + (1 - minScale) * gr;
      go.style.transform = `scale(${sc.toFixed(4)})`;
      go.style.visibility = gr > 0 ? "visible" : "hidden";
      adot.style.visibility = gr > 0 || p >= 1 ? "hidden" : "visible";
      goTxt.style.opacity = String(seg(gr, 0.6, 1));

      const pr = pulseAt(now);
      const calm = 0.55 + 0.45 * seg(now - S.lastScroll, 0, 300);
      goRing.style.transform = `scale(${(1 + (pr.s - 1) * 0.2).toFixed(4)})`;
      goRing.style.opacity = String(pr.o * calm * seg(gr, 0.4, 1));

      // Descending vertical #FF3D00 tail leaving the bottom edge of the circular CTA
      const tailP = ease(seg(p, 0.79, 0.93));
      tail.style.opacity = tailP > 0.01 ? "1" : "0";
      tailLine.style.transform = `scaleY(${tailP.toFixed(4)})`;
      tailDot.style.transform = `translateY(${(tailP * 316 - 5).toFixed(1)}px)`;

      if (near || isIntersecting) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    const startLoop = () => {
      if (!rafId) rafId = window.requestAnimationFrame(renderFrame);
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
      observer?.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScrollTrack);
      window.removeEventListener("resize", applyScale);
      cleanups.forEach((fn) => fn());
    };
  }, [desktopActive]);

  const handleReplayTab = (idx: number) => {
    const S = stateRef.current;
    if (S.runStart === undefined) {
      // Allow immediate replay even if scrolled right to the trigger edge
      S.runStart = performance.now() - TL[idx]!.s * 1000;
      return;
    }
    S.clicked = null;
    S.runStart = performance.now() - TL[idx]!.s * 1000;
  };

  const activeMobileQ = Q_LIST[mobileTab]!;

  return (
    <section id="graph" ref={sceneRef} className="ask-scene">
      {/* Desktop: Exact SumsLab Sticky Two-Window Scene */}
      <div className="ask-pin hidden md:flex">
        <div ref={stageRef} className="ask-stage">
          {/* Headline & vertical vermilion bar + staggered 2-line lead */}
          <h2
            className="ask-h2 absolute font-[family-name:var(--font-display)] text-[56px] font-normal leading-[1] tracking-[-0.025em] text-[var(--ink)]"
            style={{ left: "64px", top: "58px" }}
          >
            <span className="ask-ln">
              <span>
                Ask the brief<span className="text-[var(--acc)]">.</span>
              </span>
            </span>
          </h2>

          <div
            className="ask-lead-bar absolute"
            style={{
              left: "1064px",
              top: "62px",
              width: "1.5px",
              height: "48px",
              background: "var(--acc)",
            }}
          />

          <p
            className="ask-lead absolute font-sans text-[16px] font-medium leading-[24px] text-[var(--ink-2)]"
            style={{ left: "1074px", top: "62px", width: "304px" }}
          >
            <span className="ask-ln">
              <span>Questions in plain English.</span>
            </span>
            <span className="ask-ln">
              <span>Every claim cites its span.</span>
            </span>
          </p>

          {/* Left Square .tick Window: Live Typed Chat */}
          <div
            ref={chatRef}
            className="ask-win ask-chat tick"
            style={{ left: "64px", width: "644px" }}
          >
            <div className="ask-bar">
              <div className="crumb">
                <span>Ask Quira</span>
                <span>Preset 02</span>
              </div>
              <div className="right ask-tabs">
                {Q_LIST.map((q, idx) => (
                  <button
                    key={q.tab}
                    ref={(el) => {
                      tabRefs.current[idx] = el;
                    }}
                    type="button"
                    className={`ask-tab${idx === 0 ? " on" : ""}`}
                    aria-pressed={idx === 0 ? "true" : "false"}
                    aria-label={`Replay: ${q.q}`}
                    onClick={() => handleReplayTab(idx)}
                  >
                    0{idx + 1} {q.tab}
                  </button>
                ))}
              </div>
            </div>

            <div ref={msgsRef} className="ask-msgs" />

            <div ref={inpRef} className="ask-inp">
              <span className="caret" />
              <span className="ph">Ask about any requirement…</span>
              <span className="send">↑</span>
            </div>
          </div>

          {/* Right Square .tick Window: Live Interactive Provenance Graph */}
          <div
            ref={gwRef}
            className="ask-gw absolute"
            style={{ left: 0, top: 0, width: "1440px", height: "920px" }}
          >
            <div className="ask-win tick" style={{ left: "732px", width: "644px" }}>
              <div className="ask-bar">
                <div className="crumb">
                  <span>Graph</span>
                  <span>Preset 02</span>
                  <span>Stage 3</span>
                </div>
                <div className="right">
                  <span style={{ padding: "7px 0" }}>13 nodes · 13 edges</span>
                </div>
              </div>
              <div className="ask-foot">
                <span>
                  <i />
                  node
                </span>
                <span>
                  <i className="a" />
                  on the path
                </span>
                <span>
                  <i className="l" />
                  walked edge
                </span>
                <em ref={gstatRef}>idle</em>
              </div>
            </div>

            {/* 4-tier deterministic provenance SVG overlaid at exact 1440x920 stage coords */}
            <svg
              ref={svgRef}
              className="ask-g absolute"
              viewBox="0 0 1440 920"
              style={{ left: 0, top: 0, width: "1440px", height: "920px" }}
              aria-label="Interactive Provenance Graph"
            >
              {(
                [
                  ["metrics", 310],
                  ["dimensions", 462],
                  ["claims", 614],
                  ["sources", 766],
                ] as const
              ).map(([label, y]) => (
                <text
                  key={label}
                  x={1356}
                  y={y - 20}
                  className="layer"
                  textAnchor="end"
                >
                  {label}
                </text>
              ))}

              {/* Base edges */}
              {EDGES.map(([a, b], idx) => (
                <path
                  key={`${a}-${b}`}
                  ref={(el) => {
                    edgePathRefs.current[idx] = el;
                  }}
                  d={curvePath(a, b)}
                  className="e"
                />
              ))}

              {/* Dynamic walked orange edges & alias text layers */}
              <g ref={litLayerRef} />
              <g ref={aliasLayerRef} />

              {/* 13 interactive clickable nodes */}
              {Object.entries(NODES).map(([key, n]) => {
                const big = Boolean(n.v);
                const z = big ? 14 : 10;
                const cq = CQ_MAP[key];
                return (
                  <g
                    key={key}
                    ref={(el) => {
                      nodeGroupRefs.current[key] = el;
                    }}
                    className="n"
                    transform={`translate(${n.x},${n.y})`}
                    tabIndex={0}
                    role="button"
                    aria-label={`${n.t}: ask “${cq?.q ?? ""}”`}
                  >
                    <rect
                      x={-48}
                      y={big ? -44 : -16}
                      width={96}
                      height={big ? 82 : 50}
                      className="hit"
                    />
                    <rect x={-z / 2} y={-z / 2} width={z} height={z} />
                    <rect
                      x={-z / 2 - 6}
                      y={-z / 2 - 6}
                      width={z + 12}
                      height={z + 12}
                      className="ring"
                    />
                    <text y={big ? 26 : 24}>{n.t}</text>
                    {big && (
                      <text
                        ref={(el) => {
                          nodeValRefs.current[key] = el;
                        }}
                        y={-18}
                        className="v"
                      >
                        {n.v}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>

            {/* Hover / breathing hint corner brackets & tag */}
            <div ref={aimRef} className="ask-aim">
              <i />
              <i />
              <i />
              <i />
            </div>
            <div ref={tagRef} className="ask-tag" />
          </div>

          {/* Center vermilion dot -> 140x140 circular finale CTA + pulse ring */}
          <div ref={dotRef} className="ask-dot" />
          <div ref={goRingRef} className="ask-go-pulse" />
          <button
            ref={goRef}
            type="button"
            className="ask-go"
            onClick={onJumpCompiler}
            aria-label="Ask your own brief — jump to live compiler"
          >
            <span ref={goTxtRef} className="ask-go-t">
              <span className="ask-go-a">
                Ask your
                <br />
                own brief
              </span>
              <span className="ask-go-b" aria-hidden="true">
                Try live
                <br />
                compiler →
              </span>
            </span>
          </button>

          {/* Descending vertical #FF3D00 tail leaving the circular CTA */}
          <div ref={tailRef} className="ask-tail" aria-hidden="true">
            <div ref={tailLineRef} className="ask-tail-line" />
            <div ref={tailDotRef} className="ask-tail-dot" />
          </div>
        </div>
      </div>

      {/* Mobile Fallback (< 768px): Clean Stacked Interactive Chat */}
      <div className="mx-auto max-w-[540px] px-4 py-16 md:hidden">
        <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--ink-2)]">
          04 / Verification Graph
        </div>
        <h2 className="mt-2 font-[family-name:var(--font-display)] text-[38px] font-normal leading-none tracking-[-0.02em] text-[var(--ink)]">
          Ask the brief<span className="text-[var(--acc)]">.</span>
        </h2>
        <p className="lead-bar mt-4 text-[14px] leading-relaxed text-[var(--ink-2)]">
          Questions in plain English. Every claim cites its span.
        </p>

        <div className="tick mt-8 flex flex-col bg-[var(--paper)]">
          <div className="flex h-12 items-center justify-between border-b border-[var(--line)] px-3 font-mono text-[11px] text-[var(--ink-2)]">
            <span>
              <span className="text-[var(--ink)]">Ask Quira</span> / Preset 02
            </span>
            <div className="flex gap-1">
              {Q_LIST.map((q, idx) => (
                <button
                  key={q.tab}
                  type="button"
                  onClick={() => setMobileTab(idx)}
                  className={`px-2 py-1 text-[10px] ${
                    mobileTab === idx
                      ? "bg-[color-mix(in_srgb,var(--ink)_8%,transparent)] text-[var(--ink)]"
                      : "text-[var(--ink-2)]"
                  }`}
                >
                  0{idx + 1} {q.tab}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-4 p-4">
            <div className="ml-auto max-w-[90%] bg-[var(--ink)] px-3.5 py-2.5 text-[14px] font-semibold leading-snug text-[var(--bg)]">
              {activeMobileQ.q}
            </div>
            <div className="flex items-center gap-2 font-mono text-[11px] text-[var(--ink-2)]">
              <span className="inline-block h-1.5 w-1.5 bg-[var(--acc)]" />
              <span>{activeMobileQ.stat}</span>
            </div>
            <p
              className="text-[15px] font-semibold leading-relaxed text-[var(--ink)]"
              dangerouslySetInnerHTML={{
                __html: renderAnswerHtml(activeMobileQ, mobileTab, activeMobileQ.len ?? 999).html,
              }}
            />
            <ul className="flex flex-wrap gap-1.5 pt-1">
              {activeMobileQ.src.map(([, tx], j) => (
                <li
                  key={tx}
                  className="inline-flex h-6 items-center gap-1.5 border border-[var(--line)] px-2 font-mono text-[10px] text-[var(--ink-2)]"
                >
                  <b className="text-[var(--acc)]">{j + 1}</b>
                  {tx}
                </li>
              ))}
            </ul>
          </div>

          <div className="border-t border-[var(--line)] p-3">
            <button
              type="button"
              onClick={onJumpCompiler}
              className="btn btn--acc w-full justify-center"
            >
              <span>Ask your own brief</span>
              <span className="arr" aria-hidden="true">→</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
