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
- [ ] Task 10: SumsLab design tokens, `.tick` marks, fonts (`Space Grotesk`, `Inter`, `JetBrains Mono`)
- [ ] Task 11: `indexeddb.ts` + `useBriefWorkbench.ts` reactive graph reducer
- [ ] Task 12: `Masthead.tsx` + `AtelierIntake.tsx` + `[ INSPECT PAYLOAD ]` + `[ FIREWALL PROOF ]`
- [ ] Task 13: `DarkMatrixBand.tsx` (`#272625` 20-cell matrix + 6-dim strip) + `TelemetryRail.tsx`
- [ ] Task 14: `SourceProofPane.tsx` (`Raw | Thread`, redlines, Hover Microscope, Drag-to-Tag, Intercept Log)
- [ ] Task 15: `AuditTriageTab`, `StrictBriefTab`, `ChecklistTab`, `QuestionsTab` + `page.tsx`

### Checkpoint: Gate 3 Live Browser Visual & UX Roast
- [ ] Visual inspection at `1440×900` and `1024×768` scoring >= 97/100 brutally

## Wave 4 — Dec 31 Night Packaging, Deployment & Submission
- [ ] Task 16: Production hardening & `README.md` with transparent AI/library disclosures
- [ ] Task 17: Push public GitHub repo `PRIYESHRAJ17/quira-brief` & deploy Vercel
- [ ] Task 18: Capture live screenshots & generate Updated Round 2 Editorial PDF
- [ ] Task 19: Prepare human-written Round 2 Google Form answers

### Checkpoint: Gate 4 Final 100-Point Rubric Roast
- [ ] All 3 links verified in Incognito before **Fri 1 Jan 2027, 10:00 AM IST**
