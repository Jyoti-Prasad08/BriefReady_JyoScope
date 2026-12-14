# Changelog

All notable changes to BriefReady ("JyoScope") are documented in this file.
Round 3 items not yet implemented in this workspace are explicitly marked **`planned`**.

## [3.0.0-dev] — Round 3 (In Progress)

### P1 — Docs & Onboarding (Implemented)
- **Root environment template**: `.env.example` (`GEMINI_API_KEY`, `GEMINI_MODEL`, `NEXT_PUBLIC_GEMINI_TIER`).
- **Project README**: `README.md` — updated title to `BriefReady v3.0`, added **What Changed in Round 3**, fixed client-side masking location (`BriefEditor.tsx` / client components before `/api/analyze`), added `.env.local` + Vercel setup steps, added measured eval summary from `eval/REPORT.md`, and added dated post-Round-3 roadmap.
- **Changelog & R1→R3 migration notes**: `CHANGELOG.md`, `docs/CHANGES_FROM_R1.md`.
- **Dynamic eval case count in report**: `eval/run.ts` (`${dataset.cases.length}` instead of hardcoded `20 synthetic cases`).

### P2 — Server-Side Privacy & Security Hardening (`planned`)
- Server-side PII masking in `/api/analyze` and `/api/reconcile-reply` (`src/app/api/analyze/route.ts`, `src/app/api/reconcile-reply/route.ts`, `src/lib/core/privacy.ts`) — `planned`.
- Architecture diagram update in `README.md` once server-side masking lands — `planned`.

### P3 — Core Reliability & Guard Expansion (`planned`)
- Expanded deterministic guards, Edge-case regression tests, and invariant hardening (`src/lib/core/trackA.ts`, `src/lib/core/verifier.ts`, `src/lib/core/invariants.ts`, `tests/`) — `planned`.

### P4 — Usability & Accessibility Polish (`planned`)
- Workspace UX refinements, keyboard/ARIA accessibility, and export/copy ergonomics (`src/components/`) — `planned`.

### P5 — Blind Held-Out Eval & Release Verification (`planned`)
- Locked blind held-out eval dataset (`eval/blind.json`) and final v3.0 verification report (`eval/run.ts`, `eval/REPORT.md`) — `planned`.

## [2.0.0] — Round 2

- **Deterministic Zero-IO Core**: `src/lib/core/trackA.ts`, `src/lib/core/verifier.ts`, `src/lib/core/invariants.ts`, `src/lib/core/privacy.ts`, `src/lib/core/ledger.ts`, `src/lib/core/brief.ts`, `src/lib/core/signoff.ts`.
- **5-Tab Workspace + Reply Loop Modal**: `src/components/Workspace.tsx`, `src/components/BriefEditor.tsx`, `src/components/InputComposer.tsx`, `src/components/ReplyLoopModal.tsx`, `src/components/SignOffPanel.tsx`.
- **API Routes**: `src/app/api/analyze/route.ts`, `src/app/api/reconcile-reply/route.ts`.
- **3-Way Ablation Eval Harness**: `eval/run.ts`, `eval/dataset.json`, `eval/REPORT.md`.
