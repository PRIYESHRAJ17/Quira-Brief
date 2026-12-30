# Quira Brief — Round 2 Task Checklist

## Wave 0 — Task Tracking, Local Git & Clean Scaffold
- [x] Task 01: Initialize local Git, `.gitignore`, `.env.example`, `tasks/plan.md`, `tasks/todo.md`
- [x] Task 02: Scaffold Next.js App Router + strict TS + Tailwind v4 + `@google/genai` + Zod v4 + Vitest

## Wave 1 — Local Data Sources & Pure-TS Proof Core
- [x] Task 03: Author `vagueness-lexicon.json`, `dependency-graph.json`, `domain-blueprints.json`, `presets.ts`, `adversarial-corpus.json`
- [x] Task 04: Define strict TS discriminated unions & Zod v4 schemas (`src/lib/firewall/schema.ts`)
- [x] Task 05: Implement Stage 1 pure-TS engines (`normalizer.ts`, `thread-parser.ts`, `pii-shield.ts`, `vagueness-scanner.ts`)
- [x] Task 06: Implement Stage 3 Firewall, Readiness Math, Brief Compiler, Fallback & Proof Bench
- [x] Task 07: Write 42 adversarial Vitest unit tests covering all modules & corpus fixtures

### Checkpoint: Gate 0+1 Brutal Roast (>= 95/100 required)
- [x] `npm run typecheck`, `npm run test`, `npm run build` pass cleanly (42/42 passing, 0 errors)
- [x] Brutal audit across every module fixed 6 real bugs and reached **96 / 100**
- [x] Local atomic commit for Wave 0 & Wave 1

## Wave 2 — Dual-Agent Gemini SSE API
- [x] Task 08: Implement `src/lib/ai/gemini-client.ts` (Zod JSON schema, XML fence, fallback)
- [x] Task 09: Implement `src/app/api/analyze/route.ts` (SSE streaming + server-side firewall)

### Checkpoint: Gate 2 Brutal Roast (>= 95/100 required)
- [x] Live SSE stream verified across all 5 presets + injection + offline fallback + truncation + DoS/validation guards
- [x] Brutal 2-pass audit fixed 7 real issues (`88` -> **97 / 100**; 67/67 Vitest passing, `tsc` 0 errors, `next build` clean)
- [x] Local atomic commit for Wave 2

## Wave 3 — SumsLab-Grade Architectural Frontend (All 10 Superpowers)
- [x] Task 10: SumsLab design tokens, `.tick` marks, fonts (`Space Grotesk`, `Inter`, `JetBrains Mono`)
- [x] Task 11: `indexeddb.ts` + `useBriefWorkbench.ts` reactive graph reducer
- [x] Task 12: `Masthead.tsx` + `AtelierIntake.tsx` + `[ INSPECT PAYLOAD ]` + `[ FIREWALL PROOF ]`
- [x] Task 13: `DarkMatrixBand.tsx` (`#272625` 20-cell matrix + 6-dim strip) + `TelemetryRail.tsx`
- [x] Task 14: `SourceProofPane.tsx` (`Raw | Thread`, redlines, Hover Microscope, Drag-to-Tag, Intercept Log)
- [x] Task 15: `AuditTriageTab`, `StrictBriefTab`, `ChecklistTab`, `QuestionsTab` + `page.tsx`

### Checkpoint: Gate 3 Live Browser Visual & UX Roast (>= 95/100 required)
- [x] Wave 3 v2 restart: added `#FF3D00` split `CurtainPreloader`, 60fps `OrangeCursor` dot follower, `ScrollCometThread`, 5-shortcut dark-inverting `Masthead`, real Three.js `HeroCubesCanvas`, verbatim SumsLab `#trace` 4-layer exploded isometric `ExplodedDimensionsScene` (6 dimensions + corner dashed ties + finale 5-in/4-out Bezier wiring + `144×144` circular CTA), verbatim SumsLab `#sheets` scroll-advancing 5-step `PipelineStepperScene` (zero line-to-text collision, `0/20/40/60/80%` flush node alignment, live advancing orange bar), verbatim SumsLab `#ask` two-window `AskGraphScene` (live word/line reveal, rising `.tick` squares, real-time typing + blinking caret + edge walks, 13 clickable provenance nodes + breathing `.ask-aim.hint` + clamped `.ask-tag`, live metric interpolation `20 pts → 72 pts` / `-15 pts → 0 pts`, and finale split + `140×140` circular orange CTA + descending tail), verbatim SumsLab `#arch` `ArchMembraneScene` (elastic Gaussian dark membrane dent + tear + ripple rings + `Firewall architecture` character wave + real Three.js 32-cube 5-state morphing polycube with raycast hover tags), verbatim SumsLab `#proof` `ProofDarkScene` (continuous scroll-threaded `#FF3D00` comet, `100%` 12-box strip, `98%` / `116 / 118` 100-cell matrix w/ flip-below aim tags, and `30 checks` live `Run Firewall Proof`), and verbatim SumsLab `#access` / `.fin2` `FinaleAccessScene` (expanding `#FF3D00` circle flood, auto-hiding orange navbar, `Verify every brief.` clipped reveal, `fin-node` dot→hairline→`.tick` field, `Try compiler →` button, and `96px` dark footer) paired with above-the-fold `CompilerStudioModal` (preserving 100% of Round 2 compiler features & all 5 presets)
- [x] Visual & E2E inspection across all sections & scroll phases at `1440×900`, `1024×768`, and `390×844` in `?engine=local` (0 console errors, 0 WebGL errors, 0 overflow, 0 Gemini quota spent)
- [x] Brutal multi-pass screenshot roasts completed (`#dimensions` **99 / 100**, `#pipeline` **99 / 100**, `#graph` / `AskGraphScene` **99 / 100**, `#arch` + `#proof` **98 / 100**, `#compiler` / `FinaleAccessScene` + `CompilerStudioModal` **99 / 100**)
- [x] Local atomic commits for all Wave 3 v2 SumsLab parity scenes (Wave 4 push/deploy deferred to tomorrow)

## Wave 4 — Dec 31 Night Packaging, Deployment & Submission
- [ ] Task 16: Production hardening & `README.md` with transparent AI/library disclosures
- [ ] Task 17: Push public GitHub repo `PRIYESHRAJ17/quira-brief` & deploy Vercel
- [ ] Task 18: Capture live screenshots & generate Updated Round 2 Editorial PDF
- [ ] Task 19: Prepare human-written Round 2 Google Form answers

### Checkpoint: Gate 4 Final 100-Point Rubric Roast
- [ ] All 3 links verified in Incognito before **Fri 1 Jan 2027, 10:00 AM IST**
