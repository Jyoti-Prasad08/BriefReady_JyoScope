# Changelog

All notable changes to BriefReady ("JyoScope") are documented in this file.

## [3.0.0] — Round 3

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

### P4 — Usability, Client Links & Accessibility Polish (Partial)
- **Implemented**: dark mode toggle (`ThemeToggle.tsx`, `src/lib/theme.ts`), `AutoSizeTextarea.tsx`, plain-language `src/lib/displayLabels.ts`, zero-DB `/r#` client answer links (`src/lib/core/clientLink.ts`, `src/app/r/page.tsx`, `tests/p4-client-links.test.ts`), `QuestionsPanel.tsx` cleanup, `AuditTabs.tsx` declutter banners (`AuditBannerCard.tsx`, `src/lib/auditPanels.ts`, `tests/p4-audit-panels.test.ts`), Playwright + `@axe-core/playwright` smoke suite (`e2e/smoke.spec.ts`, 4 tests, `.github/workflows/ci.yml`), and unmocked deterministic real-API E2E suite (`e2e/real-api.spec.ts`, 52 tests across 4 projects: server-side PII re-masking, 400/413/429 error paths, WhatsApp `.txt` upload/quarantine, `QuoteAuditModal` focus trap, `ConflictCard` Keep A/B, Scope-Creep Mode, `/r#` round-trip, blocked clipboard `ManualCopyModal`, reload persistence, Audit declutter, and axe across all workspace tabs/modals; Gemini timeout and malformed JSON/Zod retries are covered at unit level in `tests/phase2.test.ts`, `tests/r2p3a-deadline.test.ts`, and `tests/r2p3c1-retry.test.ts`).
- **Pending**: real peer usability sessions 3–5 (`docs/USER_FEEDBACK.md`).

### P5 — Blind Held-Out Eval & Release Verification (Implemented)
- Multi-dataset eval runner (`--dataset dev|blind|all|<path>`) with LF-normalized SHA-256 lock verification on `eval/blind.json`, incremental `.jsonl` progress logs (`eval/logs/`), and `Live API Failures` tracking (`eval/run.ts`).
- Expanded dev set to 32 cases (`eval/dataset.json`) alongside the 15-case locked blind set (`eval/blind.json`), executed live Gemini eval across all 47 cases with 0 live API failures (`eval/REPORT.md`, `eval/logs/eval-all-live.log`).

## [2.0.0] — Round 2

- **Deterministic Zero-IO Core**: `src/lib/core/trackA.ts`, `src/lib/core/verifier.ts`, `src/lib/core/invariants.ts`, `src/lib/core/privacy.ts`, `src/lib/core/ledger.ts`, `src/lib/core/brief.ts`, `src/lib/core/signoff.ts`.
- **5-Tab Workspace + Reply Loop Modal**: `src/components/Workspace.tsx`, `src/components/BriefEditor.tsx`, `src/components/InputComposer.tsx`, `src/components/ReplyLoopModal.tsx`, `src/components/SignOffPanel.tsx`.
- **API Routes**: `src/app/api/analyze/route.ts`, `src/app/api/reconcile-reply/route.ts`.
- **3-Way Ablation Eval Harness**: `eval/run.ts`, `eval/dataset.json`, `eval/REPORT.md`.
