# Implementation Plan: Quira Brief — CodePulse 48 Round 2

Source spec: `BriefReady_Problem_Statement.docx.pdf` + `Round1_Submission/Quira_Brief_Round1_Knight_Rebels.pdf`

## Overview
Build **Quira Brief**, a zero-invention project brief compiler and scope-risk workbench inspired by SumsLab's architectural design DNA (`#E6E4DF`, `#EFEEEA`, `#272625`, `#E0DED7`, `#FF3D00`, `0px` corners, `.tick` corner registration marks, signal thread & pulsing node). Everything runs locally through Waves 0–3; public GitHub push and Vercel deployment occur on **Dec 31 night** ahead of **Fri 1 Jan 2027, 10:00 AM IST**.

## Architecture Decisions
- **Zero-Invention Firewall (Pure TS):** Every `confirmed` claim must match a verbatim character span (`[start:end]`) via a 3-tier matcher (exact → normalized map-back → hard block), or carry explicit `provenance: 'human'`.
- **Dual-Agent Gemini Structured Outputs:** `@google/genai` using `responseMimeType: "application/json"` + `responseJsonSchema: z.toJSONSchema(...)` (Zod v4), strictly fenced in `<untrusted_client_request>` XML tags, with automatic fallback (`gemini-2.5-flash` → `gemini-2.0-flash` → pure-TS offline heuristic engine).
- **Exact Readiness Formula:** `R = max(0, round(Σ w_d · s_d − 15 · C_conflict))` across Deliverables (20%), Features (20%), Timeline (15%), Ownership (15%), Constraints (15%), Definition of Done (15%).
- **Local-First Privacy:** In-browser PII Shield (`[EMAIL_n]`, `[PHONE_n]`, `[URL_n]`) + lossless client re-hydration + `IndexedDB` persistence + zero mandatory login.
- **Exact Round 3 Boundary:** Keep R3 #1 (Client-Reply Reconciliation & Diff Engine), R3 #2 (Contradiction Radar + 6 Domain Blueprints & Heatmap), and R3 #3 (Full Verification Inspector w/ Naive-AI Runner, Export Pack & Playwright E2E) cleanly reserved for Round 3.

## Risks & Mitigations
| Risk | Impact | Mitigation |
|---|---|---|
| Gemini 429 / outage during judging | High | Multi-model fallback + deterministic offline heuristic engine |
| Paraphrased LLM quotes | High | 3-tier `span-matcher.ts` hard-blocks unanchored claims |
| WhatsApp parsing offset drift | Med | Per-message `contentStartOffset` / `contentEndOffset` invariant |
| Partial-word vagueness false positives | Med | Strict word-boundary regexes + Clear Spec Control test |
