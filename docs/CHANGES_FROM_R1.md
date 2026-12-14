# Changes From Round 1 to Round 2

Round 1 was the plan. Round 2 is the build. This file records what moved, what was consolidated, and what was deliberately left out.

## 1. Twenty R1 categories → twelve R2 decisions

The R1 category set below is the one used in the plan. Every category has exactly one home in the 12-decision rubric; nothing is dropped.

| # | R1 category | R2 decision key |
| ---: | --- | --- |
| 1 | Primary deliverable | `deliverable` |
| 2 | Deliverable format / medium | `deliverable` |
| 3 | Page or screen count | `pages_scope` |
| 4 | Named pages / sections | `pages_scope` |
| 5 | Core features | `features` |
| 6 | Integrations | `features` |
| 7 | Explicit exclusions | `exclusions` |
| 8 | Deferred / Phase-2 items | `exclusions` (kept `Unclear`) |
| 9 | Launch deadline | `deadline` |
| 10 | Milestones | `deadline` |
| 11 | Budget ceiling | `budget` |
| 12 | Payment / commercial terms | `terms_acceptance` |
| 13 | Copy / content ownership | `content` |
| 14 | Asset handoff obligations | `responsibilities` |
| 15 | Brand / design direction | `assets_design` |
| 16 | Client responsibilities | `responsibilities` |
| 17 | Builder responsibilities | `responsibilities` |
| 18 | Platform / technology constraints | `platform_tech` |
| 19 | Hosting / domain / deployment | `hosting_deploy` |
| 20 | Acceptance / revisions / sign-off | `terms_acceptance` |

**Why:** twenty fields create duplicate questions and a long, hard-to-audit brief. The 12 keys are the smallest set that still covers the full R1 checklist. The mapping is lossless at the category level: no R1 category has nowhere to go.

## 2. Six R1 tabs → five R2 tabs + one modal

| R1 planned tab | R2 destination | Change |
| --- | --- | --- |
| Overview | **Audit** | Merged with Requirements into one evidence-first audit view. |
| Requirements | **Audit** | Evidence chips, status badges, `verifier_trace[]`, and blockers now live together. |
| Brief | **Brief** | Kept as the editable 12-field draft. |
| Checklist | **Checklist** | Kept as Deliverables / Responsibilities / Not Included / To Be Confirmed. |
| Questions | **Priority Qs** | Kept; questions ordered by decision priority and open status. |
| Sign-Off | **Sign-Off** | Kept; deterministic, unresolved fields show `To be confirmed`. |
| — | **Reply Loop modal** | New Turn 0→1 paste-reply flow; it is an action, not a permanent tab. |

**Why:** Overview and Requirements were two views of the same evidence. Merging them into Audit removes a tab without removing information. The reply loop is modal because it is a turn-level interruption: open it, preview the diff, resolve, and return to the workspace.

## 3. What changed in behaviour

| Round 1 intent | Round 2 implemented evidence |
| --- | --- |
| Separate confirmed facts from vague wording | 5-stage fail-closed firewall: alignment, digit lock, clause-window guards, category-quote relevance, exact span. |
| Never present assumptions as facts | `assertSafetyInvariants()` + monotonic merge; Track A guards cannot be upgraded by the LLM. |
| Answer open questions from a client reply | Turn 0→1 reconciler with `PROMOTE`, `SUPERSEDE`, `CONFLICT_LOCK`, `PROTECTED_DIFF`, and stale-turn rejection. |
| Keep working when the API fails | Track A fallback on simulated/real 429/503/timeout; the outage toggle is a visible demo control. |
| Protect client privacy | Bidirectional PII masking before the model, with spans projected back to raw UTF-16 offsets. |
| Make the result editable and copyable | Edited-by-you fields, protected diffs, chat/email question formats, and clipboard fallback. |
| Prove the claims | Three-mode eval harness and a generated `eval/REPORT.md` with an honest failure autopsy. |

## 4. What was not built (Round 2 vs. Round 3)

Still out of scope (not built):
- No databases, user accounts, or cloud sync.
- No on-device ONNX/Transformers models.
- No public `/share#` brief viewer route.
- No Question Critic linter UI.
- No Notion/Jira/Slack/Gmail OAuth.
- No AI pricing.
- No animation library or extra runtime dependency.

Deferred from Round 2 and shipped in Round 3 (see Section 6):
- Commercial Risk Radar (`src/lib/core/riskRadar.ts`), Cross-Clause Schedule & Scope Tension Engine (`src/lib/core/tension.ts`), WhatsApp `.txt` export cleaner (`src/lib/core/whatsapp.ts`), Post-Sign-Off Scope-Creep Check (`src/lib/core/scopeCreep.ts`), sequential Turn 0→N reply updates (`ReplyLoopModal`), Multi-Brief drawer + JSON export/import, deterministic Milestones/Invoice draft, Voice dictation (`InputComposer`), Screenshot OCR intake (`/api/intake-image`), EN/Hinglish locale (`i18n.ts`), and zero-DB `/r#` 1-click client answer links (`src/app/r/page.tsx`).

## 5. Round 2 proof, not promises

The three named improvements are:

1. **Clause-Scoped Fail-Closed Verification Firewall** — implemented in `src/lib/core/verifier.ts` and `src/lib/core/invariants.ts`.
2. **Event-Sourced Client-Reply Diff Loop** — implemented in `src/lib/core/ledger.ts` and the Reply Loop modal.
3. **Instant-Fallback, Pre-AI Privacy Shield & 3-Way Eval Harness** — implemented in `src/lib/core/trackA.ts`, `src/lib/core/privacy.ts`, `eval/run.ts`, and `eval/REPORT.md`.

The live numbers live in `eval/REPORT.md`; they are generated, not copied from a slide.

## 6. Round 2 → Round 3 (v3.0)

Round 3 focuses on **Usability, Completeness, Reliability, and Documentation** without violating the zero-IO core (`src/lib/core/`) or the fail-closed verification invariant.

| Round 3 commitment | Target area / files | Status |
| --- | --- | --- |
| Onboarding, `.env.example`, `.env.local` & Vercel setup, accurate architecture diagram, dated roadmap | `.env.example`, `README.md`, `CHANGELOG.md`, `docs/CHANGES_FROM_R1.md` | Done (P1) |
| Dynamic eval dataset count in generated report | `eval/run.ts` | Done (P1) |
| Server-side PII masking in API routes (`maskWithOffsetMap()` defense-in-depth) & rate-limiter pruning | `src/app/api/analyze/route.ts`, `src/app/api/reconcile-reply/route.ts`, `src/lib/security/guard.ts` | Done (P2) |
| v3.0 core modules (`whatsapp.ts`, `riskRadar.ts`, `tension.ts`, `scopeCreep.ts`), general Track A recall rules, & regression tests | `src/lib/core/`, `tests/p2-tracka-recall.test.ts`, `tests/p2-v3-modules.test.ts`, `tests/recall-rules.test.ts` | Done (P3) |
| Workspace UX, dark mode, Multi-Brief drawer + JSON export/import, EN/Hinglish i18n, Milestones/Invoice draft, Voice dictation, Screenshot OCR, `/r#` 1-click round-trip, Audit declutter, `ErrorBoundary` + server-fault E2E | `src/components/`, `src/app/r/page.tsx`, `src/app/api/intake-image/route.ts`, `e2e/` | Shipped (P4 — code & E2E suites `smoke.spec.ts`, `real-api.spec.ts`, `faults-and-r3.spec.ts` done; real peer sessions 3–5 in `docs/USER_FEEDBACK.md` pending) |
| Multi-dataset eval (`--dataset dev\|blind\|all\|path`), SHA-256 lock on `eval/blind.json`, incremental logs, live-API-failure tracking, 32-case dev set & live eval | `eval/dataset.json`, `eval/blind.json`, `eval/run.ts`, `eval/logs/`, `eval/REPORT.md` | Done (P5) |
