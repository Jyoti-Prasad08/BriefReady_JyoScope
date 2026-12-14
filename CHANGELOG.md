# Changelog

All notable changes to BriefReady ("JyoScope") are documented in this file.

## [Unreleased] — Round 4

- **Groq text failover model update**: replaced retired `llama-3.3-70b-versatile` default with `openai/gpt-oss-120b` in `src/lib/llm/resilient.ts` and `.env.example`; documented `GROQ_AUDIO_MODEL` / `GROQ_VISION_MODEL`.
- **Media intake failover**: `/api/intake-audio` (Groq Whisper `whisper-large-v3-turbo`, `verbose_json` segments, `.opus` → `.ogg` filename normalization) and `/api/intake-image` (Groq vision `qwen/qwen3.8-27b`, JSON mode) fail over only on Gemini `429`/`503`/`timeout` when `GROQ_API_KEY` is set and `simulateOutage` is false; both return `provider: "gemini" | "groq"`.
- **Consent copy**: `MediaConsentModal.tsx` / `InputComposer.tsx` now disclose unmasked Gemini transfer and Groq failover (when configured), asking users to crop/redact phone numbers, emails, and UPI IDs first.
- **E2E isolation**: `playwright.config.ts` and `e2e/win-webserver.ts` force `GROQ_API_KEY: ""` alongside `GEMINI_API_KEY: ""`.
- **Tests**: added `tests/r4-groq-failover.test.ts` (mocked fetch, zero live calls in Vitest) for text/audio/image failover and clean fallback.
- **Docs**: `README.md` synced with 7 logged sessions in `docs/USER_FEEDBACK.md`, environment variables, architecture, and Rule 7 disclosures (Groq API, Upstash Redis REST).

## [3.0.0] - Round 3

### P1 — Docs & Onboarding (Implemented)
- **Root environment template**: `.env.example` (`GEMINI_API_KEY`, `GEMINI_MODEL`, `NEXT_PUBLIC_GEMINI_TIER`).
- **Project README**: `README.md` — updated title to `BriefReady v3.0`, added **What Changed in Round 3**, fixed client-side masking location (`BriefEditor.tsx` / client components before `/api/analyze`), added `.env.local` + Vercel setup steps, added measured eval summary from `eval/REPORT.md`, and added post-Round-3 roadmap.
- **Changelog & R1→R3 migration notes**: `CHANGELOG.md`, `docs/CHANGES_FROM_R1.md`.
- **Dynamic eval case count in report**: `eval/run.ts` (`${dataset.cases.length}` instead of hardcoded `20 synthetic cases`).

### P2 — Server-Side Privacy & Security Hardening (Implemented)
- Server-side PII masking in `/api/analyze` and `/api/reconcile-reply` (`src/app/api/analyze/route.ts`, `src/app/api/reconcile-reply/route.ts`, `src/lib/core/privacy.ts`) — re-masks untrusted client payloads before Track B.
- Amortized rate-limiter map pruning in `src/lib/security/guard.ts` and updated architecture diagram in `README.md`.

### P3 — Core Reliability, Recall & v3.0 Modules (Implemented)
- General Track A recall & guard hardening (`src/lib/core/trackA.ts`, `src/lib/core/aligner.ts`, `src/lib/core/verifier.ts`, `src/lib/core/segmenter.ts`) for three general rules: generic business-noun deliverables, explicit revision-cap patterns with digit lock & approx guard, and ordinal-date canonicalization & hedged-ordinal guard.
- Added v3.0 core modules (`src/lib/core/whatsapp.ts`, `src/lib/core/riskRadar.ts`, `src/lib/core/tension.ts`, `src/lib/core/scopeCreep.ts`) and regression suites (`tests/p2-tracka-recall.test.ts`, `tests/p2-v3-modules.test.ts`, `tests/recall-rules.test.ts`).

### P4 — Usability, Client Links & Accessibility Polish (Shipped — Sessions 3–5 Pending)
- **Implemented**:
  - Dark mode toggle (`ThemeToggle.tsx`, `src/lib/theme.ts`), `AutoSizeTextarea.tsx`, plain-language `src/lib/displayLabels.ts`, `QuestionsPanel.tsx` cleanup, `AuditTabs.tsx` declutter banners (`AuditBannerCard.tsx`, `src/lib/auditPanels.ts`, `tests/p4-audit-panels.test.ts`).
  - Zero-DB `/r#` client answer links with 1-click **Return Answers to Workspace** (`#reply=`) auto-opening `ReplyLoopModal` (`src/lib/core/clientLink.ts`, `src/app/r/page.tsx`, `src/components/Workspace.tsx`, `tests/p4-client-links.test.ts`).
  - Multi-Brief localStorage drawer with create/switch/rename/delete and JSON export/import (`src/lib/storage/drafts.ts`, `src/components/Workspace.tsx`).
  - Deterministic Milestones / Invoice draft split preview in `SignOffPanel`.
  - Voice dictation in `InputComposer` (Web Speech API) and Screenshot OCR intake (`src/app/api/intake-image/route.ts`, `tests/r3-t2-intake-i18n.test.ts`).
  - EN / Hinglish (`hi`) locale support (`src/lib/core/i18n.ts`) wired across `Workspace.tsx`, `InputComposer.tsx`, `AuditTabs.tsx`, and `/r#`, defaulting to `"en"`.
  - E2E suites: Playwright + `@axe-core/playwright` smoke suite (`e2e/smoke.spec.ts`), unmocked real-API suite (`e2e/real-api.spec.ts`), and server-fault (`ALLOW_E2E_FAULT_INJECTION=1` + `x-e2e-gemini-fault`) + `ErrorBoundary` crash-recovery + Round-3 browser flow suite (`e2e/faults-and-r3.spec.ts`).
- **Pending**: none for Round 3 scope; 7 real human sessions are now logged in `docs/USER_FEEDBACK.md` (replacing the earlier "Sessions 3–5 pending" status).

### P5 — Blind Held-Out Eval & Release Verification (Implemented)
- Multi-dataset eval runner (`--dataset dev|blind|all|<path>`) with LF-normalized SHA-256 lock verification on `eval/blind.json`, incremental `.jsonl` progress logs (`eval/logs/`), and `Live API Failures` tracking (`eval/run.ts`).
- Expanded dev set to 32 cases (`eval/dataset.json`) alongside the 15-case locked blind set (`eval/blind.json`), executed live Gemini eval across all 47 cases with 0 live API failures (`eval/REPORT.md`, `eval/logs/eval-all-live.log`).

## [2.0.0] — Round 2

- **Deterministic Zero-IO Core**: `src/lib/core/trackA.ts`, `src/lib/core/verifier.ts`, `src/lib/core/invariants.ts`, `src/lib/core/privacy.ts`, `src/lib/core/ledger.ts`, `src/lib/core/brief.ts`, `src/lib/core/signoff.ts`.
- **5-Tab Workspace + Reply Loop Modal**: `src/components/Workspace.tsx`, `src/components/BriefEditor.tsx`, `src/components/InputComposer.tsx`, `src/components/ReplyLoopModal.tsx`, `src/components/SignOffPanel.tsx`.
- **API Routes**: `src/app/api/analyze/route.ts`, `src/app/api/reconcile-reply/route.ts`.
- **3-Way Ablation Eval Harness**: `eval/run.ts`, `eval/dataset.json`, `eval/REPORT.md`.
