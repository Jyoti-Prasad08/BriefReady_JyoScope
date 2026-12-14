# BriefReady v3.0

Paste a messy client request. Get a scope brief that separates **confirmed facts**, **unclear wording**, and **missing decisions** — with exact quotes, a deliverables checklist, prioritised questions, a Turn 0→1 reply loop, and a deterministic sign-off.

> **Live Vercel demo:** https://brief-ready-jyo-scope-plum.vercel.app/

## 60-second judge demo path

1. **0:00–0:10 — Open the app.** Use the “Hinglish WhatsApp” preset or paste an original request with a vague style, an approximate budget, a negation, and an asset handoff date.
2. **0:10–0:25 — Inspect the audit.** Show the left-hand verbatim source and the right-hand **Audit** tab. Click a status chip / `verifier_trace[]` entry to show why an item is `Confirmed`, `Excluded`, `Unclear`, or `Needs Review`.
3. **0:25–0:35 — Edit one field.** Change a brief field in the **Brief** tab. It becomes **Edited by you** and is protected from later model updates.
4. **0:35–0:50 — Run the reply loop.** Open the reply modal, paste a short client reply that changes one confirmed fact, and preview the diff. Show `PROMOTE`, `SUPERSEDE`, or `CONFLICT_LOCK`. Resolve a conflict in one click.
5. **0:50–0:57 — Prove the fallback.** Open **Demo / Tools** in the header, toggle **Simulate API Outage**, and re-run. Track A still returns an auditable brief in milliseconds, with PII masked locally.
6. **0:57–1:00 — Show the evidence.** Open `eval/REPORT.md` for the generated 3-way results and `docs/USER_FEEDBACK.md` for the 7 logged real human sessions. Point at the honest **What Still Fails** section.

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

| Phase | Scope | Status | Shipped vs. Pending |
| --- | --- | --- | --- |
| **P1** | Docs & onboarding | **Implemented** | `.env.example`, updated `README.md`, `CHANGELOG.md`, `docs/CHANGES_FROM_R1.md`, dynamic `${dataset.cases.length}` in `eval/run.ts`. |
| **P2** | Server-side privacy & API hardening | **Implemented** | Server-side PII masking via `maskWithOffsetMap()` in `/api/analyze` and `/api/reconcile-reply`; amortized rate-limiter pruning in `src/lib/security/guard.ts`. |
| **P3** | Core reliability, recall & v3.0 modules | **Implemented** | Zero-IO modules (`whatsapp.ts`, `riskRadar.ts`, `tension.ts`, `scopeCreep.ts`), three general Track A recall rules (`trackA.ts`, `aligner.ts`, `verifier.ts`, `segmenter.ts`), and regression suites (`tests/p2-v3-modules.test.ts`, `tests/p2-tracka-recall.test.ts`, `tests/recall-rules.test.ts`). |
| **P4** | Usability, `/r#` links, v3.0 intake/i18n & accessibility | **Shipped** | Dark mode (`ThemeToggle.tsx`, `src/lib/theme.ts`), `AutoSizeTextarea.tsx`, `displayLabels.ts`, Multi-Brief drawer + JSON export/import (`src/lib/storage/drafts.ts`), EN/Hinglish locale (`src/lib/core/i18n.ts` wired across `Workspace.tsx`, `InputComposer.tsx`, `AuditTabs.tsx`, and `/r#`), voice dictation (`InputComposer`), screenshot OCR intake (`/api/intake-image`), deterministic Milestones/Invoice draft in `SignOffPanel`, zero-DB `/r#` 1-click round-trip (`Return Answers to Workspace` → `#reply=` auto-opening `ReplyLoopModal`), `QuestionsPanel` dedupe & `AuditTabs` declutter (`AuditBannerCard.tsx`, `src/lib/auditPanels.ts`), Playwright smoke suite (`e2e/smoke.spec.ts`), unmocked real-API suite (`e2e/real-api.spec.ts`), and server-fault (`x-e2e-gemini-fault` gated behind `ALLOW_E2E_FAULT_INJECTION=1`) + `ErrorBoundary` E2E suite (`e2e/faults-and-r3.spec.ts`). 7 real human sessions are now logged in `docs/USER_FEEDBACK.md` (2 earlier sessions plus 5 interviews on 2026-12-15). |
| **P5** | Blind held-out eval & verification | **Implemented** | `--dataset dev\|blind\|blind2\|all\|path`, LF-normalized SHA-256 locks on `eval/blind.json` and `eval/blind2.json`, incremental `.jsonl` logs, `Live API Failures` tracking, 32-case dev set, 15-case blind set, 10-case blind2 set, and `eval/REPORT.md` (0 live API failures across 47 live dev+blind cases; blind2 was run once in `--mock` mode with its misses recorded). |

## What Changed in Round 4

| Area | Scope | Status |
| --- | --- | --- |
| **Text failover** | Retired `llama-3.3-70b-versatile` reference replaced with `openai/gpt-oss-120b` in `src/lib/llm/resilient.ts` and `.env.example`; Groq is called only on Gemini `429`/`503`/`timeout` with JSON mode, Zod validation, and the same firewall (`verifyTrackBProposals()` → `monotonicMerge()` → `assertSafetyInvariants()`). | **Shipped** |
| **Media failover** | `/api/intake-audio` fails over to Groq Whisper (`whisper-large-v3-turbo`, `verbose_json` + segment timestamps, `.opus` → `.ogg` normalization) and `/api/intake-image` fails over to Groq vision (`qwen/qwen3.8-27b`, JSON mode), both only on Gemini `429`/`503`/`timeout`; both report `provider: "gemini" \| "groq"`. | **Shipped** |
| **Consent & privacy copy** | `MediaConsentModal.tsx` / `InputComposer.tsx` now state clearly that media is sent unmasked to Gemini and to Groq only on failover when configured, and ask users to crop/redact phone numbers, emails, and UPI IDs first. | **Shipped** |
| **Offline E2E isolation** | `playwright.config.ts` and `e2e/win-webserver.ts` force `GROQ_API_KEY: ""` alongside `GEMINI_API_KEY: ""` so local `.env.local` keys cannot intercept deterministic E2E assertions. | **Shipped** |
| **Verification** | New `tests/r4-groq-failover.test.ts` covers Gemini `429`/`503`/timeout → Groq for text/audio/image, Groq timeout/error clean fallback, and zero Groq calls on `simulateOutage` or missing key. Live checks confirmed Gemini auth, durable Upstash status/round-trip, Groq text failover on injected `429`, media MIME/size rejection, and safe offline fallback for synthetic media under injected Gemini `429` (no live Groq transcript/OCR result). | **Shipped** |

### `/r` Client Answer Links (Zero-DB, Hash-Fragment Only)

- **What `/r` does:** From **Priority Qs**, **Generate client link** (`src/components/QuestionsPanel.tsx`) encodes open `P0`/`P1` questions into a compact base64url JSON payload via `encodeClientLinkPayload()` (`src/lib/core/clientLink.ts`, capped at 1800 fragment chars with P0-first trimming) and copies `/r#<payload>` (preserving active `en`/`hi` locale via `lang`).
- **Hash-fragment privacy model:** Data after `#` is never transmitted in HTTP requests to the server. [`src/app/r/page.tsx`](src/app/r/page.tsx) decodes `window.location.hash` locally via `decodeClientLinkFragment()` with zero database, zero accounts, and zero server storage.
- **1-click workspace round-trip & optional zero-knowledge relay:** The client taps choices (`1A`–`1D`) or types answers and either submits via **Send Encrypted Answers** (encrypting answers in-browser with AES-256-GCM using the `#` fragment's `rk` key and posting opaque `{ id, iv, ct }` to `/api/relay` with a 7-day TTL when configured), copies the deterministic reply code generated by `formatClientReplyCode()` (e.g., `1A, 2B` or `[Label] text`), sends via WhatsApp, or clicks **Return Answers to Workspace** to navigate to `/workspace#reply=...`. From `ReplyLoopModal`, **Check Client Reply** fetches `/api/relay?id=<rid>`, decrypts locally with `rk`, and loads the reply into the diff flow; stateless copy, WhatsApp, and same-browser return remain available as automatic fallbacks.
- **Routes in code:** Only `/`, `/workspace`, `/r`, `/api/analyze`, `/api/reconcile-reply`, `/api/intake-image`, `/api/intake-audio`, and `/api/relay` exist. **No `/share` brief viewer route exists in this codebase.**

### Shipped v3.0 Workspace Capabilities

- **Multi-Brief drawer + JSON export/import:** Manage multiple client briefs locally in versioned `localStorage` (`src/lib/storage/drafts.ts`), create/switch/rename/delete briefs, and export/import portable JSON snapshots.
- **Deterministic Milestones / Invoice draft:** Sign-Off tab includes deterministic milestone split & invoice schedule previews built strictly from confirmed scope/budget facts (never invented figures).
- **60-second interactive workspace tour (`/workspace?tour=1`):** Auto-loads a sample brief & deterministic preview if the workspace is empty and walks through Verbatim Trace, Added by you, Reply Loop diff, Quote Draft audit, and Outage fallback (`60s Tour` header button or `/workspace?tour=1`).
- **Voice dictation, Voice-Note Upload & Screenshot OCR intake:** `InputComposer` supports browser Web Speech API voice dictation (`Dictate`), WhatsApp voice-note upload (`.ogg`, `.opus`, `.m4a`, `.mp3`, `.wav`, `.webm` ≤4 MB via `/api/intake-audio`, 10s timeout, offline pre-check & fallback to paste/dictation), and screenshot upload via `/api/intake-image` (4 MB / PNG-JPEG-WEBP validated, 7s timeout, capped at 8,000 chars, graceful offline fallback), with session-only local media previews (`blob:` URLs revoked on clear/replace/unmount). Both media routes keep Gemini (`gemini-3.5-flash-lite`) primary and fail over to Groq on Gemini `429`/`503`/`timeout` when `GROQ_API_KEY` is set (`whisper-large-v3-turbo` for audio, `qwen/qwen3.8-27b` for screenshots) and report `provider: "gemini" | "groq"`.
- **Privacy & storage model:** Pasted text is PII-masked locally (and re-masked server-side) before reaching Gemini or the optional Groq failover. Uploaded screenshots and voice notes are sent unmasked to Gemini (and to Groq only on failover when configured) — crop or redact phone numbers, emails, and UPI IDs first. Raw text stays stored locally in browser `localStorage` until **Clear Saved Data** is clicked.
- **Deterministic PDF & SHA-256 Scope Receipt (`v3.0` shipped):** `SignOffPanel` computes a deterministic canonical receipt (`buildCanonicalScopeReceipt()`) and client-side WebCrypto SHA-256 fingerprint (`computeScopeReceiptSha256()`) with print-ready `@media print` PDF formatting. Receipt v2 hashes both sign-off language blocks in the documented fixed order (`RECEIPT_LANGUAGE_ORDER`: `en`, then `hi`).
- **EN / Hinglish locale switcher:** `EN` and `हिंदी/Hinglish` toggle in the workspace header translates workspace controls, `InputComposer`, `AuditTabs` tabs/headings, and `/r#` links (`src/lib/core/i18n.ts`), defaulting to `"en"`.
- **Bilingual deterministic sign-off:** `composeSignOff()` / `composeClientSafeSignOff()` render EN or Hinglish templates (headings and decision labels) from `i18n.ts` when `locale` is passed, with a language toggle in `SignOffPanel`. Client quotes and manual edits are always inserted byte-for-byte verbatim (no LLM translation); unresolved lines still render the invariant `To be confirmed`.
- **Optional secondary LLM failover (`src/lib/llm/resilient.ts`):** When `GROQ_API_KEY` is set, Gemini failures with `429` / `503` / `timeout` hand off to an OpenAI-compatible secondary endpoint (default Groq; text `GROQ_MODEL` default `openai/gpt-oss-120b`, `GROQ_BASE_URL`, `GROQ_TIMEOUT_MS`; audio `GROQ_AUDIO_MODEL` default `whisper-large-v3-turbo`; images `GROQ_VISION_MODEL` default `qwen/qwen3.8-27b`) before Track A. Text prompts receive only PII-masked text at both providers; its JSON must pass the same Zod schema, `verifyTrackBProposals()`, `monotonicMerge()`, and `assertSafetyInvariants()`, and `/api/analyze` / `/api/reconcile-reply` report `provider: "gemini" | "groq" | null` for the workspace badge. `/api/intake-audio` and `/api/intake-image` also fail over to Groq on Gemini `429`/`503`/`timeout` and report `provider: "gemini" | "groq"`. With no key set, behavior is unchanged.
- **Fault-injection & crash recovery E2E (`e2e/faults-and-r3.spec.ts`):** When `ALLOW_E2E_FAULT_INJECTION=1` (never enabled in production), `x-e2e-gemini-fault` tests real `/api/analyze` fallback on `429`, `503`, `timeout`, `malformed_twice`, and 1-retry recovery on `malformed_then_ok`, plus `?__e2e_crash=1` tests `ErrorBoundary` recovery and axe compliance.

## Architecture summary

```text
Browser (Next.js App Router)
  ├─ InputComposer (WhatsApp .txt cleaner, Voice dictation, Screenshot upload) + BriefEditor.tsx + VerbatimPane + AuditTabs (EN/HI, Risk Radar, Tension Engine, 5 tabs) + SignOffPanel (Milestones/Invoice, Scope-Creep Mode)
  │    └─ Client-side PII masking: privacy.maskWithOffsetMap() → maskedText before upload + redaction in BriefEditor.tsx / SignOffPanel.tsx
  ├─ /api/analyze
  │    ├─ Server-side PII masking: privacy.maskWithOffsetMap() (re-masked; never trusts client maskedText)
  │    ├─ Track A: analyzeDeterministic()    → pure, zero-IO, <20 ms fallback
  │    ├─ Track B: Gemini (masked text)      → Groq failover on 429/503/timeout → ProposedRequirement[]
  │    ├─ verifyTrackBProposals()            → 5-stage firewall + span projection
  │    ├─ monotonicMerge()                   → Track A guards cannot be upgraded
  │    └─ buildBrief() + composeSignOff()    → draft, checklist, questions, sign-off
  ├─ /api/reconcile-reply
  │    ├─ Server-side PII masking: privacy.maskWithOffsetMap() on reply + draft fields
  │    ├─ Track A + verified Track B (Gemini → Groq failover) on the reply
  │    ├─ reconcileTurn()                    → PROMOTE / SUPERSEDE / CONFLICT_LOCK
  │    └─ buildBrief() with edited fields protected (or non-mutating Scope-Creep Check)
  ├─ /api/intake-image
  │    └─ Validated PNG/JPEG/WEBP (≤4 MB) → Gemini OCR transcript (≤8,000 chars) → Groq vision failover on 429/503/timeout, else safe offline JSON fallback
  ├─ /api/intake-audio
  │    └─ Validated WhatsApp audio (.ogg/.opus/.m4a/.mp3/.wav/.webm, ≤4 MB) → Gemini verbatim transcript → Groq Whisper failover on 429/503/timeout, else safe offline JSON fallback
  └─ /api/relay
       └─ Optional opaque AES-256-GCM ciphertext relay (≤32 KB, 7-day TTL in Upstash REST or dev/test memory; decryption key `rk` stays in `#` fragment)
```

**Key invariant:** nothing enters `Confirmed` without passing `verifyRequirement()` and `assertSafetyInvariants()`. The LLM is untrusted; Track A is the safety net; the sign-off is deterministic.

## Local setup

Prerequisites: Node.js 20+ and npm.

1. Copy `.env.example` to `.env.local` and configure your environment variables:

```bash
cp .env.example .env.local
```

Set `GEMINI_API_KEY` (optional: leave blank to run Track A deterministic-only mode), `GEMINI_MODEL` (defaults to `gemini-3.5-flash-lite`), optional `GEMINI_FALLBACK_MODEL` (defaults to `gemini-3.1-flash-lite`), and `NEXT_PUBLIC_GEMINI_TIER` (`free` or `paid`). Optionally set the `GROQ_*` failover variables:

```bash
GROQ_API_KEY=              # blank disables failover
GROQ_MODEL=openai/gpt-oss-120b
GROQ_BASE_URL=https://api.groq.com/openai/v1
GROQ_TIMEOUT_MS=7000
GROQ_AUDIO_MODEL=whisper-large-v3-turbo
GROQ_VISION_MODEL=qwen/qwen3.8-27b
```

Also optionally set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` for durable cross-instance IP rate limiting and the 7-day encrypted cross-device `/r#` reply relay. If you connect Upstash through the Vercel Marketplace / KV integration, copy the `KV_REST_API_URL` and `KV_REST_API_TOKEN` values into `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (the app reads the `UPSTASH_*` names). **Without Upstash, the fallback in-memory rate limiter is per-instance only** (serverless deployments with multiple instances will not share limits globally) and `/r#` uses stateless copy/WhatsApp/return-link fallback in production; client IP extraction prefers platform-provided headers (`x-vercel-forwarded-for`, `cf-connecting-ip`, `x-real-ip`) over `x-forwarded-for`.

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
2. In **Project Settings → Environment Variables**, add `GEMINI_API_KEY`, `GEMINI_MODEL` (`gemini-3.5-flash-lite`), optional `GEMINI_FALLBACK_MODEL`, and `NEXT_PUBLIC_GEMINI_TIER` (`free` or `paid`). Add optional `GROQ_API_KEY`, `GROQ_MODEL` (`openai/gpt-oss-120b`), `GROQ_BASE_URL` (`https://api.groq.com/openai/v1`), `GROQ_TIMEOUT_MS` (`7000`), `GROQ_AUDIO_MODEL` (`whisper-large-v3-turbo`), and `GROQ_VISION_MODEL` (`qwen/qwen3.8-27b`) to enable media/text failover. Add optional `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` for durable rate limiting and the encrypted cross-device `/r#` reply relay (copy the Marketplace integration's `KV_REST_API_URL` / `KV_REST_API_TOKEN` values into the `UPSTASH_*` names).
3. Deploy; `/api/analyze` and `/api/reconcile-reply` automatically degrade to Track A deterministic mode if `GEMINI_API_KEY` is unset or rate-limited, while `/api/intake-audio` and `/api/intake-image` return safe offline JSON unless a configured Groq failover succeeds.

Run the eval harness offline (no API key, no network):

```bash
npm run eval -- --mock
# or all datasets (dev + blind + blind2):
npm run eval:all:mock
# fresh holdout only:
npm run eval -- --dataset blind2 --mock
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

Latest measured runs (model `gemini-3.5-flash-lite`; `0` live API failures across the 47 live dev+blind cases, plus one offline `--mock` run of the 10-case `blind2` holdout):
- **LIVE Gemini run** (`2026-12-14T13:27:39.507Z`, `--delay 4500`): [`eval/REPORT.md`](eval/REPORT.md) · [`eval/logs/incremental-live-2026-12-14T13-22-20-116Z.jsonl`](eval/logs/incremental-live-2026-12-14T13-22-20-116Z.jsonl)
- **MOCK run (recorded hypotheses, not live)** (`2026-12-14T13:21:19Z`): [`eval/logs/incremental-mock-2026-12-14T13-21-19-591Z.jsonl`](eval/logs/incremental-mock-2026-12-14T13-21-19-591Z.jsonl)

#### LIVE Gemini — Dev set (`eval/dataset.json` — 32 cases, SHA-256 `B6C189EA9DEA237559703EB93CE80BB6882328D97054FB9546B6F5C0F9A78870`)

| Mode | FCR (False / Confirmed) | Exact Span Precision | Critical Blocker Recall | Fault Resilience | Must-confirm Recall | Median / P95 Latency |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Raw Gemini Baseline | 5.9% (5/85) | 99.0% | 85.7% | 0.0% | 80.0% | 1769.5 ms / 6673 ms |
| Track A Deterministic Only | 0.0% (0/98) | 100.0% | 100.0% | 100.0% | 100.0% | 1 ms / 9 ms |
| Full Hybrid Verified | 0.0% (0/105) | 100.0% | 100.0% | 100.0% | 100.0% | 1775.5 ms / 6675 ms |

#### LIVE Gemini — Locked blind held-out set (`eval/blind.json` — 15 cases, SHA-256 `FC918BA96808AFEE215441C07E5F5AD88A6261A71696A67A1236708B9EE6BE64`)

| Mode | FCR (False / Confirmed) | Exact Span Precision | Critical Blocker Recall | Fault Resilience | Must-confirm Recall | Median / P95 Latency |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Raw Gemini Baseline | 5.7% (2/35) | 100.0% | 85.7% | 0.0% | 63.4% | 2169 ms / 5403 ms |
| Track A Deterministic Only | 0.0% (0/53) | 100.0% | 100.0% | 100.0% | 97.6% | 1 ms / 1 ms |
| Full Hybrid Verified | 0.0% (0/54) | 100.0% | 100.0% | 100.0% | 100.0% | 2169 ms / 5404 ms |

> **Honest note on the blind set:** `held04` and `held09` were identified from the held-out/blind results, so the general rules that fix them were written after seeing those misses; the blind numbers are therefore not fully "unseen" for those rules.

#### MOCK (recorded hypotheses), not live — Blind2 fresh holdout (`eval/blind2.json` — 10 cases, SHA-256 `BBEAF3ECC5DD1EE249A8EBC76D2676E35C0AB5A4B28CE24987FED3B69BB19D28`)

| Mode | FCR (False / Confirmed) | Exact Span Precision | Critical Blocker Recall | Fault Resilience | Must-confirm Recall | Median / P95 Latency |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Raw Gemini Baseline | 34.4% (11/32) | 100.0% | 0.0% | 0.0% | 70.0% | 0 ms / 3227 ms |
| Track A Deterministic Only | 0.0% (0/24) | 100.0% | 100.0% | 100.0% | 60.0% | 1 ms / 32 ms |
| Full Hybrid Verified | 3.7% (1/27) | 100.0% | 90.9% | 100.0% | 66.7% | 2 ms / 3229 ms |

> **Honest note on blind2:** this set was run exactly once with `--mock`; Full Hybrid recorded 1 false confirmation (`blind2-02`, Reels) and missed labels on 9 of 10 cases. The misses remain in `eval/REPORT.md` and were not tuned away after the run.

#### MOCK (recorded hypotheses), not live — Dev (`32` cases) & Blind (`15` cases)

| Dataset & Mode | FCR (False / Confirmed) | Exact Span Precision | Critical Blocker Recall | Fault Resilience | Must-confirm Recall | Median / P95 Latency |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Dev — Raw Gemini Baseline (`--mock`) | 23.7% (18/76) | 98.7% | 48.6% | 0.0% | 62.9% | 0 ms / 17 ms |
| Dev — Track A Deterministic Only (`--mock`) | 0.0% (0/98) | 100.0% | 100.0% | 100.0% | 100.0% | 2 ms / 24 ms |
| Dev — Full Hybrid Verified (`--mock`) | 0.0% (0/98) | 100.0% | 100.0% | 100.0% | 100.0% | 1.5 ms / 19 ms |
| Blind — Raw Gemini Baseline (`--mock`) | 52.2% (12/23) | 100.0% | 14.3% | 0.0% | 22.0% | 0 ms / 3229 ms |
| Blind — Track A Deterministic Only (`--mock`) | 0.0% (0/53) | 100.0% | 100.0% | 100.0% | 97.6% | 1 ms / 1 ms |
| Blind — Full Hybrid Verified (`--mock`) | 0.0% (0/53) | 100.0% | 100.0% | 100.0% | 97.6% | 0 ms / 3230 ms |

- [`eval/REPORT.md`](eval/REPORT.md) — generated 3-mode results, exact measured FCR, span precision, blocker recall, fault resilience, latency, and the honest **What Still Fails** autopsy.
- [`CHANGELOG.md`](CHANGELOG.md) — Round 2, Round 3, and Round 4 change log.
- [`docs/DECISIONS.md`](docs/DECISIONS.md) — four architecture trade-offs.
- [`docs/CHANGES_FROM_R1.md`](docs/CHANGES_FROM_R1.md) — Round 1 → Round 2 → Round 3 mapping and scope status.
- [`docs/USER_FEEDBACK.md`](docs/USER_FEEDBACK.md) — 7 logged real human sessions (2 earlier sessions plus 5 interviews on 2026-12-15), recorded with consent-aware, role-based labels. No fabricated quotes; paraphrased feedback is never presented as verbatim.
- [`src/docs/SPEC.md`](src/docs/SPEC.md) — the implementation blueprint.
- [`src/docs/PS.md`](src/docs/PS.md) — the problem statement.

## Post-Round-3 Roadmap

Only items **not yet built** are listed below (7 real human sessions are already logged in `docs/USER_FEEDBACK.md`):

| Target Date | Milestone | Measurable Target |
| --- | --- | --- |
| **Shipped in v3.0** | Deterministic PDF & SHA-256 scope receipt | Client-side print-to-PDF and WebCrypto SHA-256 scope-snapshot receipt (`buildCanonicalScopeReceipt()` + `computeScopeReceiptSha256()`) with zero server storage |
| **Q1 2027 (2027-02-15)** | Field validation & expanded Indic Hinglish corpus | Keep the 7 logged sessions in `docs/USER_FEEDBACK.md` current and consent-checked; expand the eval corpus by +20 real-pattern anonymized dev cases while keeping `FCR === 0.0%` in `eval/REPORT.md` |
| **Q3 2027 (2027-08-15)** | Optional encrypted cloud sync & multi-device brief vault | End-to-end client-encrypted brief sync (passkey/BYO-storage opt-in) with 100% offline localStorage parity and zero plaintext PII on wire |
| **Q4 2027 (2027-11-15)** | Read-only client sign-off acknowledgement & webhook adapters | Stateless signed-hash client approval receipt and optional Slack/Linear/Notion export adapters preserving the zero-IO `src/lib/core` boundary |

## Honest limitations

<!-- eval-metrics:start -->
- The executed eval covers **32 dev synthetic cases** (`eval/dataset.json`), **15 SHA-256-locked blind held-out cases** (`eval/blind.json`), and **10 SHA-256-locked blind2 held-out cases** (`eval/blind2.json`). The dev and blind numbers come from the LIVE Gemini run; **blind2 was executed once in `--mock` mode and its recorded misses were not tuned away**. A clean synthetic run is evidence, not a guarantee on unseen real-world text. In addition, `held04` and `held09` were identified from the held-out/blind results, so the general rules that fix them were written after seeing those misses; blind numbers are therefore not fully "unseen" for those rules.
- Full Hybrid Verified FCR: **0.0% dev**, **0.0% blind**, **3.7% blind2 (mock)**; Raw Gemini Baseline: **5.9% dev**, **5.7% blind**, **34.4% blind2 (mock)**.
<!-- eval-metrics:end -->
- `--mock` uses recorded model hypotheses stored in `eval/dataset.json`, `eval/blind.json`, and `eval/blind2.json`. It tests the firewall, merge, reconciler, and fallback deterministically; it does not represent live Gemini variance.
- The deterministic guards are cue-based (English + Hinglish). Unseen slang, mixed scripts, unusual punctuation, or comma-formatted numeric ranges can still evade a cue.
- PII masking is regex-based. It covers common email, phone, UPI, URL, and ID shapes; it is not a formal DLP or compliance system.
- Supports sequential Turn 0→N client replies in the Reply Loop modal (plus Post-Sign-Off Scope-Creep Check and zero-DB `/r#` 1-click answer links). Voice dictation relies on browser Web Speech API availability; screenshot OCR (`/api/intake-image`) requires `GEMINI_API_KEY` (or a configured Groq failover) and degrades gracefully offline.
- No user accounts, persistent brief databases, cloud brief sync, `/share` brief viewer route, Question Critic, OAuth integrations, or AI pricing. (Optional Upstash Redis REST is used solely as an ephemeral 7-day ciphertext relay for `/r#` replies and IP rate-limit counters, never for brief storage or plaintext PII.)
- Gemini is a probabilistic dependency. The app is designed to degrade to Track A on 429/503/timeout (and optionally to Groq `openai/gpt-oss-120b` / Whisper / vision when `GROQ_API_KEY` is configured), but Track A’s recall is lower on paraphrase-heavy text.
- The UI is a responsive web app, not a native mobile app.
- The sign-off is a scope aid, not legal advice. Users should review it before sending.

## What is still not built

No user accounts, persistent brief databases, or multi-device cloud brief sync (optional Upstash Redis stores only short-lived IP rate-limit counters and 7-day opaque AES-256-GCM `/r#` reply ciphertexts where the key never leaves the URL `#` fragment). No on-device ONNX/Transformers models. No `/share` brief viewer route (only `/r#` hash-fragment client answer links exist). No separate Question Critic UI. No Notion/Jira/Slack/Gmail OAuth. No AI pricing, animation library, or extra runtime dependencies.

## Rule 7 disclosure — tools, models, and services

| Tool / service | Version / plan | Role in this submission |
| --- | --- | --- |
| **Next.js** | 16.5.0 (App Router) | Application framework, server routes, and build. |
| **React** | 19.3.1 | Workspace UI and client state. |
| **Tailwind CSS** | 4.3.3 | Styling and responsive layout. |
| **Zod** | 4.6.7 | Runtime contracts and native `z.toJSONSchema()` for Gemini. |
| **@google/genai** | 3.7.0 | Gemini SDK used by Track B. |
| **Vitest** | 3.2.7 | Unit, contract, security, and regression tests. |
| **Playwright** | 1.66.0 + `@axe-core/playwright` 4.14.1 | Accessibility and workspace E2E suites: `e2e/smoke.spec.ts` (mocked routes), `e2e/real-api.spec.ts` (unmocked real API + axe), and `e2e/faults-and-r3.spec.ts` (server fault injection, `ErrorBoundary` crash recovery, Multi-Brief, EN/HI, Milestones, `/r#` round-trip). |
| **tsx** | 4.23.15 | Runs `eval/run.ts` under TypeScript. |
| **Vercel** | Deployment target | Hosts the Next.js app (https://brief-ready-jyo-scope-plum.vercel.app/). |
| **Gemini API** | `gemini-3.5-flash-lite` default; free tier | Track B text extraction (PII-masked prompts) plus unmasked voice-note transcription and screenshot OCR on `/api/intake-audio` and `/api/intake-image`. The model is treated as untrusted and all text proposals pass the deterministic firewall. No fine-tuning. |
| **Groq API** | Optional; `openai/gpt-oss-120b` (text), `whisper-large-v3-turbo` (audio), `qwen/qwen3.8-27b` (vision) | Optional failover only on Gemini `429`/`503`/`timeout`, enabled by `GROQ_API_KEY`. Text prompts receive only PII-masked text; media failover receives the same unmasked upload Gemini would have received. Groq output still passes Zod + `verifyTrackBProposals()` / `monotonicMerge()` / `assertSafetyInvariants()` on text. |
| **Upstash Redis REST** | Optional | Durable cross-instance IP rate-limit counters and a 7-day opaque AES-256-GCM `/r#` ciphertext relay. The decryption key stays in the URL `#` fragment; no plaintext PII or brief storage. |

**Originality:** the 57 eval cases (32 dev + 15 blind + 10 blind2), demo texts, regexes, presets, and test expectations were authored for this project. No external repository example, dataset, or template was copied.

## License

See [`LICENSE`](LICENSE).
