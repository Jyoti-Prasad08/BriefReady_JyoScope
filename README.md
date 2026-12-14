# BriefReady v3.0

Paste a messy client request. Get a scope brief that separates **confirmed facts**, **unclear wording**, and **missing decisions** — with exact quotes, a deliverables checklist, prioritised questions, a Turn 0→1 reply loop, and a deterministic sign-off.

> **Live Vercel demo:** https://brief-ready-jyo-scope-plum.vercel.app/

## 60-second judge demo path

1. **0:00–0:10 — Open the app.** Use the “Hinglish WhatsApp” preset or paste an original request with a vague style, an approximate budget, a negation, and an asset handoff date.
2. **0:10–0:25 — Inspect the audit.** Show the left-hand verbatim source and the right-hand **Audit** tab. Click a status chip / `verifier_trace[]` entry to show why an item is `Confirmed`, `Excluded`, `Unclear`, or `Needs Review`.
3. **0:25–0:35 — Edit one field.** Change a brief field in the **Brief** tab. It becomes **Edited by you** and is protected from later model updates.
4. **0:35–0:50 — Run the reply loop.** Open the reply modal, paste a short client reply that changes one confirmed fact, and preview the diff. Show `PROMOTE`, `SUPERSEDE`, or `CONFLICT_LOCK`. Resolve a conflict in one click.
5. **0:50–0:57 — Prove the fallback.** Toggle **Simulate API Outage** and re-run. Track A still returns an auditable brief in milliseconds, with PII masked locally.
6. **0:57–1:00 — Show the evidence.** Open `eval/REPORT.md` for the generated 3-way results and `docs/USER_FEEDBACK.md` for the real-session template. Point at the honest **What Still Fails** section.

## What is built (Round 2)

- One pasted request → instant deterministic audit + optional Gemini enrichment.
- 12 consolidated decisions, 5 workspace tabs, and a Turn 0→1 reply modal.
- Fail-closed verification firewall: token alignment, Hard Digit Lock, clause-window negation/deferral/hedge/approx/vague/context/handoff guards, PII-only rejection, and category-quote relevance.
- Exact `[startChar, endChar]` spans on every Confirmed/Excluded item.
- Bidirectional PII masking before Gemini; returned spans project back to raw UTF-16 offsets.
- `PROMOTE`, `SUPERSEDE`, `CONFLICT_LOCK`, `PROTECTED_DIFF`, and stale-turn rejection.
- Deterministic sign-off with `To be confirmed` for every unresolved field.
- Simulated API outage toggle and Track A fallback.
- 3-mode eval harness: Raw Gemini baseline, Track A only, and Full Hybrid Verified.

## What Changed in Round 3

- **P1 — Docs & onboarding (done):** Added `.env.example`, updated `README.md` with `.env.local` and Vercel setup instructions, corrected the architecture diagram to reflect client-side PII masking in `BriefEditor.tsx` / client components, added `CHANGELOG.md` and a Round 3 section in `docs/CHANGES_FROM_R1.md`, and replaced the hardcoded `20 synthetic cases` count in `eval/run.ts` with `${dataset.cases.length}`.
- **P2 — Reliability, Privacy & v3.0 Core Modules (done):** Added server-side PII masking in `/api/analyze` and `/api/reconcile-reply`, amortized rate-limiter Map pruning in `src/lib/security/guard.ts`, Track A recall fixes (`src/lib/core/trackA.ts`, `src/lib/core/verifier.ts` — **95.3%** Must-confirm Recall and **0.0%** FCR in `--mock` eval), `src/lib/core/whatsapp.ts` (WhatsApp `.txt` cleaner & speaker quarantine), Commercial Risk Radar (`src/lib/core/riskRadar.ts`), Cross-Clause Schedule/Scope Tension Engine (`src/lib/core/tension.ts`), Post-Sign-Off Scope-Creep Mode (`src/lib/core/scopeCreep.ts`), and created the 15-case `eval/blind.json` dataset (unexecuted pending P5).
- **P3–P5 — Remaining Guard Hardening, UX, and Blind Held-Out Eval Run (planned):** Additional guard hardening, workspace UX/accessibility polish, and executing/reporting `eval/blind.json` are planned for upcoming phases and are **not yet implemented**.

## Architecture summary

```text
Browser (Next.js App Router)
  ├─ InputComposer (WhatsApp .txt cleaner & speaker quarantine) + BriefEditor.tsx + VerbatimPane + AuditTabs (Risk Radar, Tension Engine, 5 tabs) + SignOffPanel (Scope-Creep Mode)
  │    └─ Client-side PII masking: privacy.maskWithOffsetMap() → maskedText before upload + redaction in BriefEditor.tsx / SignOffPanel.tsx
  ├─ /api/analyze
  │    ├─ Server-side PII masking: privacy.maskWithOffsetMap() (re-masked; never trusts client maskedText)
  │    ├─ Track A: analyzeDeterministic()    → pure, zero-IO, <20 ms fallback
  │    ├─ Track B: Gemini (masked text)      → ProposedRequirement[]
  │    ├─ verifyTrackBProposals()            → 5-stage firewall + span projection
  │    ├─ monotonicMerge()                   → Track A guards cannot be upgraded
  │    └─ buildBrief() + composeSignOff()    → draft, checklist, questions, sign-off
  └─ /api/reconcile-reply
       ├─ Server-side PII masking: privacy.maskWithOffsetMap() on reply + draft fields
       ├─ Track A + verified Track B on the reply
       ├─ reconcileTurn()                    → PROMOTE / SUPERSEDE / CONFLICT_LOCK
       └─ buildBrief() with edited fields protected (or non-mutating Scope-Creep Check)
```

**Key invariant:** nothing enters `Confirmed` without passing `verifyRequirement()` and `assertSafetyInvariants()`. The LLM is untrusted; Track A is the safety net; the sign-off is deterministic.

## Local setup

Prerequisites: Node.js 20+ and npm.

1. Copy `.env.example` to `.env.local` and configure your environment variables:

```bash
cp .env.example .env.local
```

Set `GEMINI_API_KEY` (optional: leave blank to run Track A deterministic-only mode), `GEMINI_MODEL` (defaults to `gemini-3.5-flash-lite`), and `NEXT_PUBLIC_GEMINI_TIER` (`free` or `paid`).

2. Install dependencies and run checks:

```bash
npm ci
npm run typecheck
npm run check:core
npm test
```

3. Run the app:

```bash
npm run dev
```

Open `http://localhost:3000`.

### Vercel deployment

1. Import the repository into Vercel (Next.js App Router preset, root directory `.`).
2. In **Project Settings → Environment Variables**, add `GEMINI_API_KEY`, `GEMINI_MODEL` (`gemini-3.5-flash-lite`), and `NEXT_PUBLIC_GEMINI_TIER` (`free` or `paid`).
3. Deploy; `/api/analyze` and `/api/reconcile-reply` automatically degrade to Track A deterministic mode if `GEMINI_API_KEY` is unset or rate-limited.

Run the eval harness offline (no API key, no network):

```bash
npm run eval -- --mock
```

Run the eval against live Gemini (free tier; `--delay 4500` spaces requests to respect RPM limits):

```bash
# PowerShell
$env:GEMINI_API_KEY="your-key"
npm run eval -- --delay 4500

# macOS / Linux
GEMINI_API_KEY="your-key" npm run eval -- --delay 4500
```

Optional model override: `GEMINI_MODEL` (default `gemini-3.5-flash-lite`). The eval writes `eval/REPORT.md` from the executed run; metrics are computed, never hardcoded.

## Eval and documentation

Latest measured run from [`eval/REPORT.md`](eval/REPORT.md) (**30 synthetic cases**, `--mock` mode using recorded `gemini-3.5-flash-lite` hypotheses, executed `2026-12-14T11:08:05.235Z`; post-fix live Gemini and `eval/blind.json` runs are not yet executed):

| Mode | FCR (False / Confirmed) | Exact Span Precision | Critical Blocker Recall | Fault Resilience | Must-confirm Recall |
| --- | ---: | ---: | ---: | ---: | ---: |
| Raw Gemini Baseline | 22.1% (15/68) | 98.5% | 53.1% | 0.0% | 60.9% |
| Track A Deterministic Only | 0.0% (0/90) | 100.0% | 100.0% | 100.0% | 95.3% |
| Full Hybrid Verified | 0.0% (0/90) | 100.0% | 100.0% | 100.0% | 95.3% |

*(3 remaining misses on the 30-case synthetic set: `syn17-hinglish-deferral` `"salon website"`, `held04` `"max 2 rounds"`, `held09` `"1st of March 2027"`. `eval/blind.json` (15 cases, SHA-256 `FC918BA96808AFEE215441C07E5F5AD88A6261A71696A67A1236708B9EE6BE64`) is created and locked, pending execution in P5.)*

- [`eval/REPORT.md`](eval/REPORT.md) — generated 3-mode results, exact measured FCR, span precision, blocker recall, fault resilience, latency, and the honest **What Still Fails** autopsy.
- [`CHANGELOG.md`](CHANGELOG.md) — Round 2 and Round 3 (implemented vs planned) change log.
- [`docs/DECISIONS.md`](docs/DECISIONS.md) — four architecture trade-offs.
- [`docs/CHANGES_FROM_R1.md`](docs/CHANGES_FROM_R1.md) — Round 1 → Round 2 → Round 3 mapping and scope status.
- [`docs/USER_FEEDBACK.md`](docs/USER_FEEDBACK.md) — empty, structured template for 3–5 real peer/freelancer sessions. No fabricated feedback.
- [`src/docs/SPEC.md`](src/docs/SPEC.md) — the implementation blueprint.
- [`src/docs/PS.md`](src/docs/PS.md) — the problem statement.

## Post-Round-3 Roadmap

| Target Date | Milestone | Measurable Target |
| --- | --- | --- |
| Implemented (P2) | Server-side PII masking & API hardening | 100% of `/api/analyze` and `/api/reconcile-reply` requests re-masked server-side before Track B, 0 unmasked PII leaks in route tests |
| 2027-02-01 (30-case target met; blind pending P5) | Deterministic guard & recall expansion | ≥93% Must-confirm Recall on 30-case synthetic set (95.3% achieved in `--mock`) + blind held-out run pending P5 while maintaining 0.0% FCR and 100.0% Exact Span Precision |
| 2027-02-15 | Usability & accessibility pass | 0 critical/serious axe accessibility violations across all 5 workspace tabs and Reply Loop modal |
| 2027-03-01 | Locked blind held-out evaluation | 100% invariant pass rate and 0.0% FCR on `eval/blind.json` with reproducible `eval/REPORT.md` |

## Honest limitations

- The executed eval set is **30 original synthetic cases (20 core + 10 post-review)** under `--mock`. `eval/blind.json` (15 unseen cases) exists and is SHA-256 locked, but has not yet been executed in `eval/REPORT.md`. A clean synthetic run is evidence, not a guarantee.
- `--mock` uses recorded model hypotheses stored in `eval/dataset.json`. It tests the firewall, merge, reconciler, and fallback deterministically; it does not represent live Gemini variance.
- The deterministic guards are cue-based (English + Hinglish). Unseen slang, mixed scripts, unusual punctuation, or comma-formatted numeric ranges can still evade a cue.
- PII masking is regex-based. It covers common email, phone, UPI, URL, and ID shapes; it is not a formal DLP or compliance system.
- Supports sequential Turn 0→N client replies in the Reply Loop modal (plus Post-Sign-Off Scope-Creep Check).
- No database, accounts, cloud sync, public `/share#` viewer, client form portal, Question Critic, OAuth integrations, AI pricing, voice transcription, or screenshot OCR.
- Gemini is a probabilistic dependency. The app is designed to degrade to Track A on 429/503/timeout, but Track A’s recall is lower on paraphrase-heavy text.
- The UI is a responsive web app, not a native mobile app.
- The sign-off is a scope aid, not legal advice. Users should review it before sending.

## Round 2 cut list (not built)

No user accounts, databases, or cloud sync. No on-device ONNX/Transformers models. No two-way client form portal (`#/a/ -> #/r/`) or `/share#` viewer. No separate Question Critic UI. No Notion/Jira/Slack/Gmail OAuth. No AI pricing, voice transcription, or screenshot OCR. No animation library and no extra runtime dependency.

## Rule 7 disclosure — tools, models, and services

| Tool / service | Version / plan | Role in this submission |
| --- | --- | --- |
| **Next.js** | 16.5.0 (App Router) | Application framework, server routes, and build. |
| **React** | 19.3.1 | Workspace UI and client state. |
| **Tailwind CSS** | 4.3.3 | Styling and responsive layout. |
| **Zod** | 4.6.7 | Runtime contracts and native `z.toJSONSchema()` for Gemini. |
| **@google/genai** | 3.7.0 | Gemini SDK used by Track B. |
| **Vitest** | 3.2.7 | Unit, contract, security, and regression tests. |
| **tsx** | 4.23.15 | Runs `eval/run.ts` under TypeScript. |
| **Vercel** | Deployment target | Hosts the Next.js app (https://brief-ready-jyo-scope-plum.vercel.app/). |
| **Gemini API** | `gemini-3.5-flash-lite` default; free tier | Track B extraction only. Prompts are PII-masked; the model is treated as untrusted and all output passes the deterministic firewall. No fine-tuning. |

**Originality:** the 30 eval cases, demo texts, regexes, presets, and test expectations were authored for this project. No external repository example, dataset, or template was copied.

## License

See [`LICENSE`](LICENSE).
