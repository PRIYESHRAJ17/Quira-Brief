# Quira Brief — Zero-Invention Project Brief Compiler

> **Turn vague client requests into quote-verified briefs — without guessing a single deadline, budget, or requirement.**

Built by **Team Knight Rebels** (*Priyesh Raj & Shyam Swaroop N · DSATM*) for **CodePulse 48 — Round 2 (The Build)** · Problem Statement: **BriefReady**.

- **Live Demo:** [https://quira-brief.vercel.app](https://quira-brief.vercel.app)
- **GitHub Repository:** [https://github.com/PRIYESHRAJ17/Quira-Brief](https://github.com/PRIYESHRAJ17/Quira-Brief)
- **2-Min Walkthrough Video:** [Download Video (1-click · 7.4 MB)](https://github.com/PRIYESHRAJ17/Quira-Brief/releases/download/v2.0-demo/quira-brief-demo.mp4)
- **No login required** · **Local-first IndexedDB storage** · **Client-side PII Shield** · **Works offline via deterministic TS engine (`<15 ms`)**

---

## 2-Minute Product Walkthrough

[![Quira Brief — 2-Minute Launch Video](https://github.com/PRIYESHRAJ17/Quira-Brief/releases/download/v2.0-demo/quira-brief-demo.jpg)](https://github.com/PRIYESHRAJ17/Quira-Brief/releases/download/v2.0-demo/quira-brief-demo.mp4)

> **[⬇ Download 1080p Demo Video (1-click · `quira-brief-demo.mp4`, 7.4 MB)](https://github.com/PRIYESHRAJ17/Quira-Brief/releases/download/v2.0-demo/quira-brief-demo.mp4)**

---

## Why Quira Brief Exists

When you paste *"Build a modern website quickly"* into a generic LLM, it silently invents 5 pages, a CMS, a 2-week timeline, and a budget. Quira Brief refuses to guess:

- Every **confirmed** requirement must carry a verbatim `[start:end]` character offset sliced from the client's exact message.
- Unstated dimensions lock explicitly as **`To be confirmed`** (`0` pts invented).
- Vague descriptors (118 EN + Hinglish terms) are automatically downgraded (`0.35×`) and turned into concrete client questions.
- Contradictions across emails or multi-turn WhatsApp chats (e.g., *Feb 14 launch vs Feb 25 photo arrival*, *Razorpay → Stripe override*) incur a **`−15 pt` blocker penalty**.
- Hidden dependency traps (payments, auth/RBAC, HIPAA/BAA, SAML/OIDC SSO, split payments) cap Readiness until resolved.

---

## Core Architecture

```mermaid
flowchart LR
    A["Raw Request (Email / WhatsApp / Slack)"] --> B["Stage 1 · Pre-Scan & Local PII Shield"]
    B --> C["Stage 2A · Fact Miner (Quoted-Only)"]
    C --> D["Stage 2B · Scope Skeptic (Conflicts & Traps)"]
    D --> E["Stage 3 · Deterministic TS Quote Firewall"]
    E --> F["Workbench Tabs 01–05 + Exact Readiness Math"]
```

### 7-Tier Zero-Login AI Failover Chain
All cloud tiers pass strict Zod validation + the **Stage 3 Quote Firewall** before anything reaches the UI:

| Tier | Provider / Model | Key Required | Notes |
|---|---|---|---|
| **T1** | `gemini-3.5-flash-lite` | `GEMINI_API_KEY` | Primary low-latency structured extraction |
| **T2** | `gemini-flash-latest` | `GEMINI_API_KEY` | Automatic Gemini fallback |
| **T3** | `groq:openai/gpt-oss-120b` | `GROQ_API_KEY` | Fast open-weight failover |
| **T4** | `openrouter:nemotron-3.5-lightning:free` | `OPENROUTER_API_KEY` | Free-tier OpenRouter backup |
| **T5–T6** | `pollinations:openai` / `pollinations:llama` | None | Runs only when `PII Shield` is ON |
| **T7** | `local:deterministic-ts` | None | Unlimited offline fallback (`<15 ms`) |

---

## Workbench Highlights (`01` → `05`)

1. **`01 Triage`** — Side-by-side **Generic AI vs Quira Firewall** proof, conflict resolver, hidden dependency traps, and clickable `[start:end]` source citation jumps with `PII: Masked / Restored` views.
2. **`02 Brief`** — Editable **Strict Brief** with live silent-assumption linting, dimension-aware **Auto-Tighten Vague Words**, **`CLIENT-SAFE`** export toggle, and inline **Print / Save PDF** sign-off view.
3. **`03 Checklist`** — Separated **Safe to Scope Now** vs **Blocked Pending Client Answer** deliverables checklist with Markdown copy.
4. **`04 Questions`** — Prioritised client questions with linter-clean `(a)/(b)/(c)` quick replies, live `+X pts` readiness lift preview, and **WhatsApp / Email / Markdown** composers that convert into a **Kickoff Confirmation Summary** once all questions are answered.
5. **`05 Prompts (Prompt Lab)`** — Multi-target execution prompt compiler for **Universal XML**, **Perplexity Research**, **Antigravity**, **Claude Code (`CLAUDE.md`)**, **Cursor (`.mdc` with `globs`)**, and **`AGENTS.md`**, complete with:
   - Adaptive 10-question **`/grill-me`** interview wizard (auto-synced to `TARGET_AUDIENCE` & grounded dates)
   - Verified **`Optimize w/ 7-Tier AI`** + `Optimize Local` (`STUDIO === DIFF` parity + session caching)
   - Blind **`Arena`** A/B comparison, **`Diff`**, **`Vars & Wizard`**, **`Eval & Red-Team`** (`10/10` assertions · `7/7` attack vectors), and immutable **`History`** snapshots with non-destructive rollback.

---

## Quick Demo Guide (for Judges)

1. Open [https://quira-brief.vercel.app](https://quira-brief.vercel.app) — scroll or click **`Compiler`** (or any orange section circle) to jump to the live **Verify every brief.** section, then click **`Try compiler →`**.
2. Try any of the **5 built-in stress-test presets**:
   - **01 Exact PS Example** (`"Build a modern website quickly"` → `21/100`)
   - **02 Contradictory Email** (Friday launch vs copy next week + PII + traps → `20/100`)
   - **03 Hinglish WhatsApp** (4-turn export + Hinglish vagueness → `28/100`)
   - **04 Prompt Injection** (adversarial override attempt neutralized)
   - **05 Clear Spec Control** (fully grounded brief → `100/100`)
3. Toggle **`Local (0 Quota)`** for instant deterministic verification (`<15 ms`) or **`Gemini Auto`** to run the live 7-tier chain.

---

## Local Development

```bash
npm install
cp .env.example .env.local   # Optional: add free Gemini / Groq / OpenRouter keys
npm run dev
```

Run checks locally:

```bash
npm run typecheck   # TypeScript strict check
npm test            # Vitest suite (18 files, 182 tests)
npm run build       # Production Next.js build
```

---

## Privacy, Security & Verification

- **Client-side PII Shield:** Emails, phone numbers, URLs, and API secrets are masked locally (`[EMAIL_1]`, `[PHONE_1]`, `[SECRET_1]`) **before** any cloud request; inspect the exact outbound JSON via **`[ PAYLOAD ]`**.
- **Prompt Injection Defense:** Client text is XML-fenced and treated strictly as passive data; injection overrides are logged in the **Firewall Intercept Log**.
- **Local-first Storage:** Brief history lives in your browser's **IndexedDB** with a confirmed **`[ WIPE ]`** control.
- **No Secrets Committed:** `.env.local` is strictly ignored; production keys live as encrypted Vercel Secret env vars.

---


## Team Knight Rebels (DSATM)

- **Priyesh Raj**
- **Shyam Swaroop N**
