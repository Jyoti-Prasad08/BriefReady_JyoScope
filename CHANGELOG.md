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
- General Track A recall & guard hardening (`src/lib/core/trackA.ts`, `src/lib/core/aligner.ts`, `src/lib/core/verifier.ts`, `src/lib/core/segmenter.ts`) for business-noun deliverables, explicit revision caps, and ordinal-date canonicalization/guards.
- Added v3.0 core modules (`src/lib/core/whatsapp.ts`, `src/lib/core/riskRadar.ts`, `src/lib/core/tension.ts`, `src/lib/core/scopeCreep.ts`) and regression suites (`tests/p2-tracka-recall.test.ts`, `tests/p2-v3-modules.test.ts`, `tests/recall-rules.test.ts`).

### P4 — Usability, Client Links & Accessibility Polish (Implemented)
- Workspace UX & accessibility polish: dark mode toggle (`ThemeToggle.tsx`, `src/lib/theme.ts`), `AutoSizeTextarea.tsx`, plain-language `displayLabels.ts`, `QuestionsPanel.tsx` cleanup, and `AuditTabs.tsx` collapsible Risk Radar / Tension drawers.
- Zero-DB client answer links (`src/lib/core/clientLink.ts`, `src/app/r/page.tsx`) and Playwright + `@axe-core/playwright` suites (`e2e/smoke.spec.ts`, `e2e/real-api.spec.ts`).

### P5 — Blind Held-Out Eval & Release Verification (Implemented)
- Multi-dataset eval runner (`--dataset dev|blind|all`) with LF-normalized SHA-256 verification on `eval/blind.json` (`eval/run.ts`), raw run logs in `eval/logs/`, and updated `eval/REPORT.md` + `README.md`.

## [2.0.0] — Round 2

- **Deterministic Zero-IO Core**: `src/lib/core/trackA.ts`, `src/lib/core/verifier.ts`, `src/lib/core/invariants.ts`, `src/lib/core/privacy.ts`, `src/lib/core/ledger.ts`, `src/lib/core/brief.ts`, `src/lib/core/signoff.ts`.
- **5-Tab Workspace + Reply Loop Modal**: `src/components/Workspace.tsx`, `src/components/BriefEditor.tsx`, `src/components/InputComposer.tsx`, `src/components/ReplyLoopModal.tsx`, `src/components/SignOffPanel.tsx`.
- **API Routes**: `src/app/api/analyze/route.ts`, `src/app/api/reconcile-reply/route.ts`.
- **3-Way Ablation Eval Harness**: `eval/run.ts`, `eval/dataset.json`, `eval/REPORT.md`.
