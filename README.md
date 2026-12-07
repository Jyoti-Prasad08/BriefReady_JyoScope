# BriefReady v2.0

Paste a messy client request. Get a scope brief that separates **confirmed facts**, **unclear wording**, and **missing decisions** — with exact quotes, a deliverables checklist, prioritised questions, a Turn 0→1 reply loop, and a deterministic sign-off.

> **Live Vercel demo:** **PLACEHOLDER — add the deployed HTTPS URL here before submission.** Suggested form: `https://<your-project>.vercel.app`. Do not claim a URL is live until it has been deployed and opened in incognito.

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

## Architecture summary

```text
Browser (Next.js App Router)
  ├─ InputComposer + VerbatimPane + AuditTabs (5 tabs)
  ├─ /api/analyze
  │    ├─ privacy.maskWithOffsetMap()        → maskedText + offset segments
  │    ├─ Track A: analyzeDeterministic()    → pure, zero-IO, <20 ms fallback
  │    ├─ Track B: Gemini (masked text)      → ProposedRequirement[]
  │    ├─ verifyTrackBProposals()            → 5-stage firewall + span projection
  │    ├─ monotonicMerge()                   → Track A guards cannot be upgraded
  │    └─ buildBrief() + composeSignOff()    → draft, checklist, questions, sign-off
  └─ /api/reconcile-reply
       ├─ Track A + verified Track B on the reply
       ├─ reconcileTurn()                    → PROMOTE / SUPERSEDE / CONFLICT_LOCK
       └─ buildBrief() with edited fields protected
```

**Key invariant:** nothing enters `Confirmed` without passing `verifyRequirement()` and `assertSafetyInvariants()`. The LLM is untrusted; Track A is the safety net; the sign-off is deterministic.

## Local setup

Prerequisites: Node.js 20+ and npm.

```bash
npm ci
npm run typecheck
npm run check:core
npm test
```

Run the app:

```bash
npm run dev
```

Open `http://localhost:3000`.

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

- [`eval/REPORT.md`](eval/REPORT.md) — generated 3-mode results, exact measured FCR, span precision, blocker recall, fault resilience, latency, and the honest **What Still Fails** autopsy.
- [`docs/DECISIONS.md`](docs/DECISIONS.md) — four architecture trade-offs.
- [`docs/CHANGES_FROM_R1.md`](docs/CHANGES_FROM_R1.md) — 20 R1 categories → 12 decisions; 6 tabs → 5 tabs + modal.
- [`docs/USER_FEEDBACK.md`](docs/USER_FEEDBACK.md) — empty, structured template for 3–5 real peer/freelancer sessions. No fabricated feedback.
- [`src/docs/SPEC.md`](src/docs/SPEC.md) — the implementation blueprint.
- [`src/docs/PS.md`](src/docs/PS.md) — the problem statement.

## Honest limitations

- The eval set is **20 original synthetic cases**, not a Round 3 locked blind held-out set. A clean synthetic run is evidence, not a guarantee.
- `--mock` uses recorded model hypotheses stored in `eval/dataset.json`. It tests the firewall, merge, reconciler, and fallback deterministically; it does not represent live Gemini variance.
- The deterministic guards are cue-based (English + Hinglish). Unseen slang, mixed scripts, unusual punctuation, or comma-formatted numeric ranges can still evade a cue.
- PII masking is regex-based. It covers common email, phone, UPI, URL, and ID shapes; it is not a formal DLP or compliance system.
- Turn support is intentionally limited to **Turn 0→1**. There is no Turn 2+ thread UI in Round 2.
- No database, accounts, cloud sync, public `/share#` viewer, client form portal, Question Critic, Risk Radar, Scope Tension, OAuth integrations, AI pricing, voice transcription, or screenshot OCR.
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
| **Vercel** | Deployment target | Hosts the Next.js app (live URL placeholder above). |
| **Gemini API** | `gemini-3.5-flash-lite` default; free tier | Track B extraction only. Prompts are PII-masked; the model is treated as untrusted and all output passes the deterministic firewall. No fine-tuning. |
| **Antigravity IDE** | Development environment | Used for coding and editing during the build. |
| **OpenCode** | Agentic coding assistant | Used for implementation, review, documentation, and eval harness work. |
| **Gemini chat** | Planning assistant | Used for planning and architecture discussion. No real client PII was entered into chat. |

**Originality:** the 20 eval cases, demo texts, regexes, presets, and test expectations were authored for this project. No external repository example, dataset, or template was copied.

## License

See [`LICENSE`](LICENSE).
