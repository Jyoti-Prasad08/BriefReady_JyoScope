<<<<<<< HEAD
# CODEASTRA 2026 ROUND 2 & ROUND 3 ENGINEERING SPECIFICATION

## BriefReady v2.0 — Implementation Blueprint
**Evidence-First Project Scoping Workbench Hybrid Instant-Fallback Architecture, Clause-Scoped Verification Firewall & Event-Sourced Client-Reply Loop**

| Project Attribute | Specification |
| --- | --- |
| Project & Team | BriefReady Team JyoScope - Jyoti Prasad (Solo Builder, JSPM Rajarshi Shahu College of Engineering) |
| Target Stack | Next.js 15 (App Router), React 19, TypeScript (strict), Tailwind CSS, Zod v4, `@google/genai`, Vitest, `lz-string` |
| Default AI Model | `gemini-3.5-flash-lite` (`thinking_level: "minimal"`, env-configurable via `GEMINI_MODEL`; replaces deprecated `gemini-2.5-flash`) |
| Deployment Target | Vercel (Always-warm serverless Next.js Route Handlers zero database zero login strict CSP headers) |
| Build Window | Includes both a 4-Day Solo Plan (~34 h) and a 40-Hour Contingency Sprint (if deadline is 8 Dec, 10:00 IST) |

**Core Engineering Invariant:** Treat the LLM as an untrusted reader. No AI-extracted requirement may ever become Confirmed without passing the deterministic Clause-Scoped Fail-Closed Verification Firewall and `assertSafetyInvariants()`. Target False Confirmation Rate (FCR): 0.0%. Every unresolved or contradicted field remains To be confirmed.

---

## 1. Strategic Positioning & Rubric-Coverage Objectives

BriefReady sits between a messy client message (WhatsApp, email, Slack) and a freelancer's quote. While pure-LLM wrappers hallucinate missing pages and deadlines, and pure-regex tools struggle on Hinglish or unseen phrasing, BriefReady v2.0 combines a fast (< 20 ms) browser/server deterministic engine (Track A) with PII-masked structured Gemini extraction (Track B) gated by a mathematical fail-closed firewall.

**Honest Scoring Target:** No hackathon score of $100/100$ can be guaranteed because judging includes subjective evaluation. This blueprint is engineered to maximize coverage across all 100 rubric points in Round 2 and Round 3 by shipping a live, fault-resilient application, verifiable unit and ablation test evidence, and zero fabricated claims.

| Engineering Pillar | How BriefReady v2.0 Differentiates | Rubric Impact (R2 & R3) |
| --- | --- | --- |
| 1. Fail-Closed Hybrid Verification | Pairs Track A deterministic extraction with `gemini-3.5-flash-lite` behind token alignment, Hard Digit Lock, and Clause-Window negation, context, and handoff-date guards. | Covers Core Workflow (30), Technical Depth (25), and Reliability (20) with 0.0% FCR and higher Hinglish/idiom recall than pure-regex tools. |
| 2. Event-Sourced Reply Diff Loop | Closes the real WhatsApp/email loop via Paste-Reply Diff Preview (`PROMOTE`, `SUPERSEDE`, `CONFLICT_LOCK`) without overwriting manual Edited by you fields. | Eliminates client link-return friction, proves real-world fit (20), and cleanly delivers Named Improvement 2 across Rounds 2 and 3. |
| 3. Pre-AI Privacy + Instant Fallback + Ablation | Masks phones, emails, UPI, and IDs locally before API calls, survives 429/503/timeouts seamlessly, and ships an executed 3-way `eval/REPORT.md`. | Neutralizes live-demo API outage risk, proves privacy by architecture, and gives judges empirical proof instead of unverified claims. |

---

## 2. Unified Architecture & Repository Layout

All domain logic lives in `src/lib/core/` as pure, zero-IO TypeScript with zero React, Next.js, DOM, or network imports. The exact same core runs in the browser (Track A instant render), in Next.js Route Handlers (Track B merge and verification), in Vitest unit tests, and in the CLI evaluation runner.

```text
briefready/
├── next.config.ts               # Strict CSP, X-Frame-Options: DENY, Referrer-Policy: no-referrer
└── src/
    ├── app/
    │   ├── layout.tsx           # Metadata, skip-link, clean shell
    │   ├── page.tsx             # Main zero-login split-screen workspace
    │   ├── share/page.tsx       # Read-only LZ-String #hash brief viewer (no network)
    │   └── api/
    │       ├── analyze/route.ts         # POST: Guard -> Track A + Gemini -> Firewall -> ScopeLedger
    │       └── reconcile-reply/route.ts # POST: Guard -> Turn k extraction -> Firewall -> DiffPreview
    ├── components/
    │   ├── Workspace.tsx        # State reducer, 10-step undo, stale guard, Track A -> B merge
    │   ├── InputComposer.tsx    # Paste box, 6 presets, WhatsApp cleaner, project-type, Outage toggle
    │   ├── VerbatimPane.tsx     # Left pane Turn 0..k verbatim view + click-to-highlight + trace popover
    │   ├── AuditTabs.tsx        # 5 Tabs: Audit | Brief | Checklist | Priority Qs | Sign-Off
    │   ├── BriefEditor.tsx      # Confirmed-only inline fields, TBC placeholders, Edited-by-you + Reset
    │   ├── ChecklistPanel.tsx   # Deliverables | Responsibilities & Limits | Not Included | TBC
    │   ├── QuestionsPanel.tsx   # 3-5 ranked questions, edit/reorder, Concise Chat / Formal Email tone
    │   ├── SignOffPanel.tsx     # Deterministic default-free Sign-Off + opt-in toggles + copy
    │   ├── ReplyLoopModal.tsx   # Paste Client Reply -> Diff Preview -> Apply Updates
    │   ├── ConflictCard.tsx     # Side-by-side dual-quote Conflict Lock resolver (Keep A / Keep B)
    │   └── ManualCopyModal.tsx  # Automatic fallback when Clipboard API is blocked
    └── lib/
        ├── schemas.ts           # Single source of truth Zod v4 schemas + z.toJSONSchema()
        └── core/                # PURE ZERO-IO TYPESCRIPT
            ├── privacy.ts       # Bidirectional PII masker (maskWithOffsetMap + projectMaskedSpanToRaw)
            ├── whatsapp.ts      # WhatsApp chat-export detector & timestamp/sender stripper
            ├── segmenter.ts     # UTF-16 offset sentence/clause splitter + clause-role classifier
            ├── rubric.ts        # 12-decision rubric, project-type weights & question templates
            ├── aligner.ts       # Offset-preserving tokenizer + exact/normalized aligner + Digit Lock
            ├── verifier.ts      # Clause-expanded Fail-Closed Firewall + Risk Radar + verifier_trace[]
            └── trackA.ts        # < 20 ms instant deterministic analyzer + unmapped Needs Review bucket
```

---

## 3. Consolidated 12-Decision Rubric (Lossless Round 1 Mapping)

Round 1 defined 20 requirement categories. To prevent overwhelming freelancers on short messages while maintaining 100% continuity with Round 1, Round 2 consolidates those 20 categories into 12 scannable decisions with progressive disclosure (top 5-7 critical blockers surfaced first; secondary gaps in an expandable drawer).

| R2 Decision Key | Tier | Absorbed Round 1 Categories (All 20) | Progressive Disclosure Rule |
| --- | --- | --- | --- |
| `deliverable` | P0 | Project Context, Objectives, Deliverables | Always surfaced |
| `pages_scope` | P0 | Deliverables (page/screen count & list) | Always surfaced |
| `features` | P0 | Functional Requirements, Target Users | Always surfaced |
| `exclusions` | P1 | Constraints (explicit negative scope boundaries) | Shown when stated / Sign-Off |
| `deadline` | P0 | Timeline and Milestones (launch date only) | Always surfaced |
| `budget` | P0 | Budget and Payment (figure / cap) | Always surfaced |
| `content` | P1 | Content and Assets (written copy / data owner) | Top blocker if photos named alone |
| `assets_design` | P1 | Content and Assets (photos/logo), Design Requirements | Surfaced when vague or missing |
| `responsibilities` | P1 | Responsibilities, Role Requirements, Dependencies | Grouped in Checklist & Audit |
| `platform_tech` | P1 | Technical, Non-Functional, Security & Privacy | Secondary drawer unless stated |
| `hosting_deploy` | P2 | Testing and Deployment (domain, hosting, release) | Secondary drawer (skip non-web) |
| `terms_acceptance` | P0/P1 | Revisions, Acceptance Criteria, DoD, Payment Terms | Always surfaced |

---

## 4. Single Source of Truth Data Contracts (Zod v4)

Always use Zod v4 native `z.toJSONSchema()` when passing extraction schemas to Gemini. Never use legacy `zod-to-json-schema`. Keep the LLM proposal schema flat so structured output stays fast and reliable, and maintain a strict separation between the immutable `ScopeLedger` and the mutable `UserDraft`.

```ts
// src/lib/schemas.ts
import { z } from "zod";

export const DecisionKeySchema = z.enum([
  "deliverable", "pages_scope", "features", "exclusions",
  "deadline", "budget", "content", "assets_design",
  "responsibilities", "platform_tech", "hosting_deploy", "terms_acceptance"
]);

export const RequirementStatusSchema = z.enum([
  "Confirmed", "Excluded", "Unclear", "Needs Review", "Conflict Locked", "Missing"
]);

export const ProposedRequirementSchema = z.object({
  decision: DecisionKeySchema,
  slot_key: z.string(), // e.g., "budget_total", "page_list", "online_checkout"
  proposed_status: z.enum(["Confirmed", "Excluded", "Unclear", "Missing"]),
  facet: z.enum(["requirement", "responsibility", "acceptance", "constraint"]).default("requirement"),
  summary: z.string(),
  evidence_quote: z.string().nullable(),
  contradicts_slot_key: z.string().nullable().default(null),
});

export const GeminiExtractionSchema = z.object({
  project_type: z.enum(["website", "app", "design", "general"]),
  requirements: z.array(ProposedRequirementSchema).max(30),
});

export const VerifiedRequirementSchema = ProposedRequirementSchema.extend({
  id: z.string(),
  origin_turn_id: z.number().int(),
  superseded_by_turn: z.number().int().nullable().default(null),
  final_status: RequirementStatusSchema,
  source: z.enum(["trackA", "hybrid_verified", "client_reply", "user"]),
  verification_status: z.enum(["verified_exact", "verified_normalized", "unverified_flagged", "not_applicable"]),
  span: z.object({ startChar: z.number().int(), endChar: z.number().int() }).nullable(),
  verifier_trace: z.array(z.string()),
});
```

---

## 5. Core Algorithms & Ten Documented Failure-Mode Guards

Every known scoping failure mode—including PII offset drift, handoff dates mistaken for launch deadlines, old-site references leaking into scope, Hinglish post-negations, and approximate budget traps—is neutralized deterministically inside `src/lib/core/`.

| Failure Mode | Example Trap | Deterministic Guard in `src/lib/core/` |
| --- | --- | --- |
| 1. PII Offset Shift | Masking `98765 43210` -> `[PHONE_1]` shifts later offsets by -2. | `maskWithOffsetMap()` builds interval map; `projectMaskedSpanToRaw()` maps Gemini quotes back to exact raw UTF-16 spans. |
| 2. Handoff Date as Launch | "Rohan will email the menu PDF and store photos by 9 Feb." | Tag supply clauses as `facet: "responsibility"`; hard-block deadline confirmation inside handoff clauses. |
| 3. Reference / Old-State Leak | "Our old WordPress blog is still online just so you can see our tone." | `segmenter.ts` classifies `clause.role = "context"` before extraction; all context items downgrade out of Confirmed. |
| 4. Exclusion Rationale Noise | "Skip testimonials for now-we don't have client quotes ready." | Attach trailing rationale clauses as notes on the prior exclusion instead of creating a new finding or question. |
| 5. Number / Word-Boundary Bugs | `$25,000` vs `$250,000`; `5-page` missed; `studio.in` split into two sentences. | Hard Digit Lock (0 edit distance on canonical numbers), strict `\b` word boundaries, hyphenated count regex, domain-dot sentence protection. |
| 6. Non-Budget Currency | "Our yoga workshops are priced at 650 per seat" / "free delivery above 1,200." | `NON_BUDGET_CONTEXT_RE` blocks per-seat pricing, delivery thresholds, turnover, and monthly hosting fees from confirming project budget. |
| 3. Reference / Old-State Leak | "Our current site is on Wix, just for reference." | `segmenter.ts` classifies `clause.role = "context"` before extraction; all context items downgrade out of Confirmed. |
| 4. Exclusion Rationale Noise | "No blog, I won't keep it updated." | Attach trailing rationale clauses as notes on the prior exclusion instead of creating a new finding or question. |
| 5. Number / Word-Boundary Bugs | `$25,000` vs `$250,000`; around as a round; `5-page` missed. | Hard Digit Lock (0 edit distance on canonical numbers), strict `\b` word boundaries, hyphenated count regex, domain-dot sentence protection. |
| 6. Non-Budget Currency | "Tickets cost 500 each" / "free shipping over 999". | `NON_BUDGET_CONTEXT_RE` blocks ticket, shipping, turnover, and monthly hosting fees from confirming project budget. |
| 7. Hedged Ranges & Weekdays | "around 25k-30k"; "Deadline is Friday". | `APPROX_NUM_CUES`, numeric ranges, and bare weekdays without calendar dates are forced to Unclear. |
| 8. Duplicate Questions | "modern website quickly ASAP" -> 3 deadline Qs. | `briefBuilder.ts` enforces max 1 canonical question per decision key, quoting the client's vague term. |
| 9. Hinglish Post-Negation | "card payment mat lagana"; "gallery section nahi chahiye." | Clause-Window scans both left and right contexts (`NEGATION_PRE_RE` + `NEGATION_POST_RE`). |
| 10. Silent Edit Overwrite | Client reply or reclassification wipes manual edits. | `rebaseDraft()` preserves every `edited: true` field; Diff Modal protects manual edits unless explicitly replaced. |

### 5.1 Fail-Closed Verification Firewall Pseudocode (`src/lib/core/verifier.ts`)

```ts
export function verifyRequirement(
  raw: string,
  prop: ProposedRequirement,
  clauses: Clause[],
  turnId: number
) {
  const trace: string[] = [];
  if (prop.proposed_status === "Missing")
    return buildVerified(prop, turnId, "Missing", "not_applicable", null, trace);

  // 1. Exact or normalized word-boundary token alignment
  const align = alignTokensWithOffsets(raw, prop.evidence_quote ?? "");
  if (!align.matched) {
    trace.push(`FAIL_ALIGN:${align.reason}`);
    return buildVerified(prop, turnId, "Needs Review", "unverified_flagged", null, trace);
  }
  const matchedRaw = raw.slice(align.startChar, align.endChar);

  // 2. Hard Digit Lock (zero invented numbers in LLM summary)
  const quoteNums = canonicalizeNumbers(matchedRaw);
  for (const n of canonicalizeNumbers(prop.summary)) {
    if (!quoteNums.has(n)) {
      trace.push(`FAIL_DIGIT_LOCK:INVENTED_${n}`);
      return buildVerified(prop, turnId, "Needs Review", "unverified_flagged", align.span, trace);
    }
  }

  // 3. Clause-Window Role, Handoff, Negation, Hedge, Approx-Number & Vague Guards
  const clause = enclosingClause(clauses, align.startChar, align.endChar);
  let status = prop.proposed_status;
  if (clause.role === "context" || clause.role === "question") {
    trace.push(`DOWNGRADE_CLAUSE_ROLE:${clause.role}`);
    status = "Unclear";
  } else if (prop.decision === "deadline" && isHandoffClause(clause.text)) {
    trace.push("BLOCK_HANDOFF_DATE_AS_DEADLINE");
    status = "Unclear";
  } else if (hasNegationCue(clause.text) && status !== "Excluded") {
    trace.push("CLAUSE_NEGATION_FLIP_EXCLUDED");
    status = "Excluded";
  } else if (hasDeferralCue(clause.text) || hasHedgeCue(clause.text)) {
    trace.push("DOWNGRADE_HEDGE_OR_DEFERRAL");
    status = "Unclear";
  } else if (
    hasApproxNumCue(clause.text) &&
    ["budget", "deadline", "pages_scope"].includes(prop.decision)
  ) {
    trace.push("DOWNGRADE_APPROX_NUMBER_GUARD");
    status = "Unclear";
  } else if (hasUnquantifiedVagueTerm(matchedRaw) && status === "Confirmed") {
    trace.push("DOWNGRADE_VAGUE_TERM_GUARD");
    status = "Unclear";
  }

  // 4. Category-Quote Relevance Guard (blocks prompt-injection quote reuse)
  if (status === "Confirmed" && !quoteSupportsDecision(prop.decision, matchedRaw, clause.text)) {
    trace.push("DOWNGRADE_CATEGORY_MISMATCH");
    status = "Needs Review";
  }

  return buildVerified(prop, turnId, status, align.method, align.span, trace);
}
```

### 5.2 Monotonic Merge, Track A Safety Net & Runtime Invariants (`src/lib/core/invariants.ts`)

Track A runs in < 20 ms and establishes deterministic exclusions, vague flags, and approx-number guards. To ensure unusual or non-website requests never vanish when Gemini is offline, Track A also includes a Needs Review fallback bucket: any request clause containing a clear obligation verb (`must`, `need to`, `should`, `has to`, `required`) that matches zero category extractors is emitted as `final_status: "Needs Review"` (`TRACK_A_UNMAPPED_REQUIREMENT`) inside the existing Audit tab. When Track B (Gemini) returns, `monotonicMerge()` may add newly discovered verified items or enrich summaries, but can never upgrade an item guarded by Track A. Before returning any ledger, `assertSafetyInvariants(ledger)` asserts that: (a) every Confirmed or Excluded item has a valid exact span in its origin turn, (b) zero Missing items carry spans, and (c) zero populated brief fields lack a verified Confirmed source ID.

### 5.3 Event-Sourced Client-Reply Reconciler (`src/lib/core/ledger.ts`)

| Existing State (Turn 0) | Incoming Claim (Turn k) | Diff Action | Ledger & Draft Effect |
| --- | --- | --- | --- |
| Missing or Unclear | Confirmed or Excluded | `PROMOTE` | Updates field with Turn k quote receipt; marks matching question Answered. |
| Confirmed (Value A) | Confirmed (Value B) + override cue ("actually", "instead") | `SUPERSEDE` | Sets `superseded_by_turn = k` on Turn 0; Value B becomes active Confirmed fact. |
| Confirmed (Value A) | Confirmed (Value B), no override cue | `CONFLICT_LOCK` | Locks both quotes side-by-side; forces brief section to To be confirmed until user clicks Keep A / Keep B. |
| User Edited (`edited: true`) | Any incoming claim | Protected Diff | Never silently overwrites manual edit; user explicitly chooses Keep Edit or Replace. |

---

## 6. API Contracts, Security & Honest Privacy Controls

| Endpoint | Request Payload | Execution Flow & Fault Resilience |
| --- | --- | --- |
| `POST /api/analyze` | `{ maskedText, projectType?, simulateOutage? }` | 1. Guard ($\le 8,000$ chars, IP rate limit $15/\text{min}$). 2. Run Track A. 3. Call `gemini-3.5-flash-lite` (`thinking_level: "minimal"`, 7 s timeout, max 1 Zod retry, 0 retries on $429/503$). 4. Run Firewall + Monotonic Merge + `assertSafetyInvariants()`. 5. Return HTTP 200 (`hybrid_verified` or `deterministic_fallback`). |
| `POST /api/reconcile-reply` | `{ ledger, maskedReplyText, simulateOutage? }` | 1. Guard ($\le 8,000$ chars, rate limit). 2. Extract Turn k claims (Hybrid + Fallback). 3. Run Firewall. 4. Run `reconcileTurn()`. 5. Return `{ diff, previewLedger, nextTurnId }` for human preview before commit. |

- **Pre-AI Privacy Shield:** Phones, emails, UPI IDs, URLs, and Aadhaar/PAN numbers are masked in the browser before `/api/analyze` is called. Server logs never record request or response bodies.
- **Honest Gemini API Tier Notice:** Display the active tier clearly in the UI—stating that Google's Free API tier may use submitted prompts for product improvement while Paid/Credit tiers do not, and offering a 1-click Offline Rules Mode for zero network transmission.
- **Application Security:** Server-side `GEMINI_API_KEY` only; strict `<CLIENT_MESSAGE>` prompt delimiters; zero `dangerouslySetInnerHTML`; strict CSP, `X-Frame-Options: DENY`, and `Referrer-Policy: no-referrer` headers in `next.config.ts`.

---

## 7. Split-Screen Workspace & Human-Control UX Specification

- **Left Pane (`VerbatimPane.tsx`):** Preserves Turn 0..k text verbatim with synchronized color + underline/icon highlights (Sage solid = Confirmed, Amber dashed = Unclear, Slate = Excluded, Red = Conflict Locked) and a click-to-inspect `verifier_trace[]` popover.
- **Right Pane (5 Tabs in `AuditTabs.tsx`):**
  1. **Audit** (Readiness meter, Risk Radar, Conflict Cards, Top 5-7 Blockers + secondary drawer),
  2. **Brief** (Confirmed-only inline fields, dashed To be confirmed placeholders, Edited by you + Reset),
  3. **Checklist** (Deliverables, Responsibilities & Limits, Not Included with zero checkboxes, TBC),
  4. **Priority Qs** (3-5 editable/reorderable questions + Concise Chat / Formal Email tone toggle), and
  5. **Sign-Off** (100% deterministic default-free WhatsApp/Email confirmation with opt-in toggles for revisions/exclusions).
- **Human Provenance & Friction Guards:** Distinct Edited by you and Confirmed by you badges; 10-step Undo; Stale-Result warning banner if the pasted request is edited after analysis; automatic `ManualCopyModal` fallback if the browser blocks Clipboard API; >= 44 px touch targets; versioned `localStorage` with 1-click Wipe.

---

## 8. The Exact Three Named Improvements (Consistent Across R2 & R3)

| Named Improvement | Round 2 Deliverable (MVP Proof) | Round 3 Completion Criteria (Finish Proof) |
| --- | --- | --- |
| 1. Clause-Scoped Fail-Closed Verification Firewall | 5-stage deterministic gate (token align, Digit Lock, clause-window negation/deferral/hedge/approx/vague/context/handoff guards) + Track A unmapped Needs Review safety net + `verifier_trace[]` popover + `assertSafetyInvariants()`. | Add deterministic Risk Radar (unlimited revisions, pay after launch), Scope/Schedule Tension checks, and 0.0% FCR on a fresh 15-case locked blind held-out set. |
| 2. Event-Sourced Client-Reply Diff Loop | Turn 0 -> Turn 1 Paste-Reply Modal with Diff Preview (`PROMOTE`, `SUPERSEDE`, `CONFLICT_LOCK`), 1-click Conflict Cards, and protection of Edited by you fields. | Multi-turn (Turn 0..3+) thread view, Check Follow-Up Against Locked Scope mode (reusing `reconcile-reply` to flag post-sign-off scope creep), partial-answer question chips, Turn-attributed exports, and reply-level Undo. |
| 3. Instant-Fallback, Pre-AI Privacy Shield & 3-Way Eval Harness | < 20 ms Track A fallback + bidirectional PII masking before Gemini + live Demo Outage Toggle + executed 20-30 case 3-way `eval/REPORT.md` with an honest What Still Fails autopsy + `docs/DECISIONS.md`. | Expand to $30\text{ dev} + 15$ locked blind held-out cases with full failure autopsy, enforce PII redaction across all exports and `/share#` links, log P50/P95 latency & fault recovery, and log 5-10 real builder usability sessions. |

---

## 9. Execution Schedules & Strict Cut List

### 9.1 Option A 40-Hour Contingency Sprint (If Round 2 Deadline Is 8 Dec, 10:00 IST)

| Time Block | Core Implementation Tasks | Exit Gate |
| --- | --- | --- |
| Block 1 (6 h) Sun Evening | Scaffold Next.js + Tailwind + Zod v4; build entire pure `src/lib/core/` (privacy, segmenter, rubric, aligner, verifier, trackA, briefBuilder, signoff, invariants). | 35+ Vitest unit tests green; 0 unsupported Confirmed items. |
| Block 2 (7 h) Mon Morning | Build `llm/gemini.ts` (`gemini-3.5-flash-lite`), `security/guard.ts`, `/api/analyze`, `core/ledger.ts`, and `/api/reconcile-reply`. | 60+ Vitest tests green; simulated 429/503 returns HTTP 200 fallback. |
| Block 3 (7.5 h) Mon Afternoon/Eve | Build split-screen UI, 5 tabs, `VerbatimPane` + trace popover, `ReplyLoopModal`, `ConflictCard`, Edited by you + Undo, Chat/Email tone, Clipboard fallback, Outage Toggle. | Full end-to-end flow works locally on desktop & mobile with 0 console errors. |
| Block 4 (3.5 h) Tue Morning | Author 100% original 20-case `eval/dataset.json`, run `npm run eval` -> `eval/REPORT.md` (incl. What Still Fails autopsy), write concise `docs/DECISIONS.md`, deploy Vercel, run incognito QA + 2-3 peer checks, finalize README & PDF. | Live HTTPS URL verified; real `eval/REPORT.md` & `docs/DECISIONS.md` committed. |

### 9.2 Option B Full 4-Day Solo Plan (~34 Focused Hours)

- **Day 1 (~8.5 h):** Pure zero-IO `src/lib/core/` (including Track A unmapped Needs Review bucket) + Zod v4 schemas + 35+ Vitest unit tests.
- **Day 2 (~8.5 h):** Gemini 3.5 Flash-Lite API integration + Turn Ledger Reconciler + Security Guards + 60+ Vitest tests.
- **Day 3 (~8.5 h):** Complete 5-tab split-screen UI + Reply Diff Modal + WhatsApp cleaner + optional LZ-String `/share#` viewer + mobile QA.
- **Day 4 (~8.5 h):** Original 30-case 3-way ablation `eval/REPORT.md` (with What Still Fails autopsy) + `docs/DECISIONS.md` + Vercel deployment + 3-5 real freelancer usability sessions + 3-minute live demo rehearsal.

**Strict Cut List (Do Not Build in Round 2/3):** No user accounts, databases, or cloud sync; no on-device ONNX/Transformers.js models; no two-way client form portal (`#/a/ -> #/r/`); no separate Question Critic linter UI (keep default question templates plain and jargon-free by construction); no Notion/Jira/Slack/Gmail OAuth; no AI pricing, voice transcription, or screenshot OCR.

---

## 10. Testing, 3-Way Ablation Eval & 3-Minute Live Demo

Ship two verifiable test layers: (1) 60-90+ offline Vitest assertions covering unit, contract, security, and regression tests; and (2) `npm run eval` executing three modes—Raw Gemini Baseline, Track A Deterministic Fallback, and BriefReady v2.0 Full Hybrid—to generate an empirical Markdown table in `eval/REPORT.md` measuring False Confirmation Rate (target 0.0%), Span Precision, Critical Blocker Recall, Fault Resilience (target 100%), and P50/P95 Latency, followed by an honest What Still Fails autopsy section. Pair this with `docs/DECISIONS.md` recording 4 concise architecture trade-offs (Hybrid vs. Pure-Rules/On-Device ML, Paste-Reply vs. Client Form Links, 12-Decision Consolidation, and Deterministic Sign-Off).

1. **0:00-0:45 (Adversarial Brief & Firewall):** Paste an original bakery request with "modern", "around 25k", "No online payments", "maybe a blog in Phase 2", and "Rohan will email store photos by 9 Feb". Show instant Track A -> Track B merge and click chips to inspect `verifier_trace[]` rules.
2. **0:45-1:45 (Human Edits & Reply Diff Loop):** Edit one field (Edited by you), paste a messy client reply answering 3 questions + "actually make it 5 pages" + a budget conflict, preview Diff (`PROMOTE`, `SUPERSEDE`, `CONFLICT_LOCK`), resolve conflict in 1 click, and copy the default-free Sign-Off.
3. **1:45-2:30 (Chaos & Privacy Proof):** Flip Simulate API Outage, paste a Hinglish WhatsApp chat with a phone number and UPI ID—proving < 20 ms offline auditing and local PII masking.
4. **2:30-3:00 (Empirical Proof):** Display executed `eval/REPORT.md` and genuine `docs/USER_FEEDBACK.md` notes.

---

## 11. Submission-Integrity & Development-Ready Checklist

- [ ] **100% Independent Implementation:** Write all code, regexes, prompts, UI styles, and eval fixtures independently inside the official build window—zero copied files or fixtures from other teams.
- [ ] **Rule 7 Disclosure:** Honestly disclose all libraries, Vercel hosting, Gemini model/tier, and AI coding assistants used in `README.md` and the submission PDF.
- [ ] **Zero Fabricated Evidence:** Replace every placeholder with real executed test counts, real `eval/REPORT.md` numbers (labeling synthetic vs. real cases), and genuine peer/freelancer feedback.
=======
# CODEASTRA 2026 ROUND 2 & ROUND 3 ENGINEERING SPECIFICATION

## BriefReady v2.0 — Implementation Blueprint
**Evidence-First Project Scoping Workbench Hybrid Instant-Fallback Architecture, Clause-Scoped Verification Firewall & Event-Sourced Client-Reply Loop**

| Project Attribute | Specification |
| --- | --- |
| Project & Team | BriefReady Team JyoScope - Jyoti Prasad (Solo Builder, JSPM Rajarshi Shahu College of Engineering) |
| Target Stack | Next.js 15 (App Router), React 19, TypeScript (strict), Tailwind CSS, Zod v4, `@google/genai`, Vitest, `lz-string` |
| Default AI Model | `gemini-3.5-flash-lite` (`thinking_level: "minimal"`, env-configurable via `GEMINI_MODEL`; replaces deprecated `gemini-2.5-flash`) |
| Deployment Target | Vercel (Always-warm serverless Next.js Route Handlers zero database zero login strict CSP headers) |
| Build Window | Includes both a 4-Day Solo Plan (~34 h) and a 40-Hour Contingency Sprint (if deadline is 8 Dec, 10:00 IST) |

**Core Engineering Invariant:** Treat the LLM as an untrusted reader. No AI-extracted requirement may ever become Confirmed without passing the deterministic Clause-Scoped Fail-Closed Verification Firewall and `assertSafetyInvariants()`. Target False Confirmation Rate (FCR): 0.0%. Every unresolved or contradicted field remains To be confirmed.

---

## 1. Strategic Positioning & Rubric-Coverage Objectives

BriefReady sits between a messy client message (WhatsApp, email, Slack) and a freelancer's quote. While pure-LLM wrappers hallucinate missing pages and deadlines, and pure-regex tools struggle on Hinglish or unseen phrasing, BriefReady v2.0 combines a fast (< 20 ms) browser/server deterministic engine (Track A) with PII-masked structured Gemini extraction (Track B) gated by a mathematical fail-closed firewall.

**Honest Scoring Target:** No hackathon score of $100/100$ can be guaranteed because judging includes subjective evaluation. This blueprint is engineered to maximize coverage across all 100 rubric points in Round 2 and Round 3 by shipping a live, fault-resilient application, verifiable unit and ablation test evidence, and zero fabricated claims.

| Engineering Pillar | How BriefReady v2.0 Differentiates | Rubric Impact (R2 & R3) |
| --- | --- | --- |
| 1. Fail-Closed Hybrid Verification | Pairs Track A deterministic extraction with `gemini-3.5-flash-lite` behind token alignment, Hard Digit Lock, and Clause-Window negation, context, and handoff-date guards. | Covers Core Workflow (30), Technical Depth (25), and Reliability (20) with 0.0% FCR and higher Hinglish/idiom recall than pure-regex tools. |
| 2. Event-Sourced Reply Diff Loop | Closes the real WhatsApp/email loop via Paste-Reply Diff Preview (`PROMOTE`, `SUPERSEDE`, `CONFLICT_LOCK`) without overwriting manual Edited by you fields. | Eliminates client link-return friction, proves real-world fit (20), and cleanly delivers Named Improvement 2 across Rounds 2 and 3. |
| 3. Pre-AI Privacy + Instant Fallback + Ablation | Masks phones, emails, UPI, and IDs locally before API calls, survives 429/503/timeouts seamlessly, and ships an executed 3-way `eval/REPORT.md`. | Neutralizes live-demo API outage risk, proves privacy by architecture, and gives judges empirical proof instead of unverified claims. |

---

## 2. Unified Architecture & Repository Layout

All domain logic lives in `src/lib/core/` as pure, zero-IO TypeScript with zero React, Next.js, DOM, or network imports. The exact same core runs in the browser (Track A instant render), in Next.js Route Handlers (Track B merge and verification), in Vitest unit tests, and in the CLI evaluation runner.

```text
briefready/
├── next.config.ts               # Strict CSP, X-Frame-Options: DENY, Referrer-Policy: no-referrer
└── src/
    ├── app/
    │   ├── layout.tsx           # Metadata, skip-link, clean shell
    │   ├── page.tsx             # Main zero-login split-screen workspace
    │   ├── share/page.tsx       # Read-only LZ-String #hash brief viewer (no network)
    │   └── api/
    │       ├── analyze/route.ts         # POST: Guard -> Track A + Gemini -> Firewall -> ScopeLedger
    │       └── reconcile-reply/route.ts # POST: Guard -> Turn k extraction -> Firewall -> DiffPreview
    ├── components/
    │   ├── Workspace.tsx        # State reducer, 10-step undo, stale guard, Track A -> B merge
    │   ├── InputComposer.tsx    # Paste box, 6 presets, WhatsApp cleaner, project-type, Outage toggle
    │   ├── VerbatimPane.tsx     # Left pane Turn 0..k verbatim view + click-to-highlight + trace popover
    │   ├── AuditTabs.tsx        # 5 Tabs: Audit | Brief | Checklist | Priority Qs | Sign-Off
    │   ├── BriefEditor.tsx      # Confirmed-only inline fields, TBC placeholders, Edited-by-you + Reset
    │   ├── ChecklistPanel.tsx   # Deliverables | Responsibilities & Limits | Not Included | TBC
    │   ├── QuestionsPanel.tsx   # 3-5 ranked questions, edit/reorder, Concise Chat / Formal Email tone
    │   ├── SignOffPanel.tsx     # Deterministic default-free Sign-Off + opt-in toggles + copy
    │   ├── ReplyLoopModal.tsx   # Paste Client Reply -> Diff Preview -> Apply Updates
    │   ├── ConflictCard.tsx     # Side-by-side dual-quote Conflict Lock resolver (Keep A / Keep B)
    │   └── ManualCopyModal.tsx  # Automatic fallback when Clipboard API is blocked
    └── lib/
        ├── schemas.ts           # Single source of truth Zod v4 schemas + z.toJSONSchema()
        └── core/                # PURE ZERO-IO TYPESCRIPT
            ├── privacy.ts       # Bidirectional PII masker (maskWithOffsetMap + projectMaskedSpanToRaw)
            ├── whatsapp.ts      # WhatsApp chat-export detector & timestamp/sender stripper
            ├── segmenter.ts     # UTF-16 offset sentence/clause splitter + clause-role classifier
            ├── rubric.ts        # 12-decision rubric, project-type weights & question templates
            ├── aligner.ts       # Offset-preserving tokenizer + exact/normalized aligner + Digit Lock
            ├── verifier.ts      # Clause-expanded Fail-Closed Firewall + Risk Radar + verifier_trace[]
            └── trackA.ts        # < 20 ms instant deterministic analyzer + unmapped Needs Review bucket
```

---

## 3. Consolidated 12-Decision Rubric (Lossless Round 1 Mapping)

Round 1 defined 20 requirement categories. To prevent overwhelming freelancers on short messages while maintaining 100% continuity with Round 1, Round 2 consolidates those 20 categories into 12 scannable decisions with progressive disclosure (top 5-7 critical blockers surfaced first; secondary gaps in an expandable drawer).

| R2 Decision Key | Tier | Absorbed Round 1 Categories (All 20) | Progressive Disclosure Rule |
| --- | --- | --- | --- |
| `deliverable` | P0 | Project Context, Objectives, Deliverables | Always surfaced |
| `pages_scope` | P0 | Deliverables (page/screen count & list) | Always surfaced |
| `features` | P0 | Functional Requirements, Target Users | Always surfaced |
| `exclusions` | P1 | Constraints (explicit negative scope boundaries) | Shown when stated / Sign-Off |
| `deadline` | P0 | Timeline and Milestones (launch date only) | Always surfaced |
| `budget` | P0 | Budget and Payment (figure / cap) | Always surfaced |
| `content` | P1 | Content and Assets (written copy / data owner) | Top blocker if photos named alone |
| `assets_design` | P1 | Content and Assets (photos/logo), Design Requirements | Surfaced when vague or missing |
| `responsibilities` | P1 | Responsibilities, Role Requirements, Dependencies | Grouped in Checklist & Audit |
| `platform_tech` | P1 | Technical, Non-Functional, Security & Privacy | Secondary drawer unless stated |
| `hosting_deploy` | P2 | Testing and Deployment (domain, hosting, release) | Secondary drawer (skip non-web) |
| `terms_acceptance` | P0/P1 | Revisions, Acceptance Criteria, DoD, Payment Terms | Always surfaced |

---

## 4. Single Source of Truth Data Contracts (Zod v4)

Always use Zod v4 native `z.toJSONSchema()` when passing extraction schemas to Gemini. Never use legacy `zod-to-json-schema`. Keep the LLM proposal schema flat so structured output stays fast and reliable, and maintain a strict separation between the immutable `ScopeLedger` and the mutable `UserDraft`.

```ts
// src/lib/schemas.ts
import { z } from "zod";

export const DecisionKeySchema = z.enum([
  "deliverable", "pages_scope", "features", "exclusions",
  "deadline", "budget", "content", "assets_design",
  "responsibilities", "platform_tech", "hosting_deploy", "terms_acceptance"
]);

export const RequirementStatusSchema = z.enum([
  "Confirmed", "Excluded", "Unclear", "Needs Review", "Conflict Locked", "Missing"
]);

export const ProposedRequirementSchema = z.object({
  decision: DecisionKeySchema,
  slot_key: z.string(), // e.g., "budget_total", "page_list", "online_checkout"
  proposed_status: z.enum(["Confirmed", "Excluded", "Unclear", "Missing"]),
  facet: z.enum(["requirement", "responsibility", "acceptance", "constraint"]).default("requirement"),
  summary: z.string(),
  evidence_quote: z.string().nullable(),
  contradicts_slot_key: z.string().nullable().default(null),
});

export const GeminiExtractionSchema = z.object({
  project_type: z.enum(["website", "app", "design", "general"]),
  requirements: z.array(ProposedRequirementSchema).max(30),
});

export const VerifiedRequirementSchema = ProposedRequirementSchema.extend({
  id: z.string(),
  origin_turn_id: z.number().int(),
  superseded_by_turn: z.number().int().nullable().default(null),
  final_status: RequirementStatusSchema,
  source: z.enum(["trackA", "hybrid_verified", "client_reply", "user"]),
  verification_status: z.enum(["verified_exact", "verified_normalized", "unverified_flagged", "not_applicable"]),
  span: z.object({ startChar: z.number().int(), endChar: z.number().int() }).nullable(),
  verifier_trace: z.array(z.string()),
});
```

---

## 5. Core Algorithms & Ten Documented Failure-Mode Guards

Every known scoping failure mode—including PII offset drift, handoff dates mistaken for launch deadlines, old-site references leaking into scope, Hinglish post-negations, and approximate budget traps—is neutralized deterministically inside `src/lib/core/`.

| Failure Mode | Example Trap | Deterministic Guard in `src/lib/core/` |
| --- | --- | --- |
| 1. PII Offset Shift | Masking `98765 43210` -> `[PHONE_1]` shifts later offsets by -2. | `maskWithOffsetMap()` builds interval map; `projectMaskedSpanToRaw()` maps Gemini quotes back to exact raw UTF-16 spans. |
| 2. Handoff Date as Launch | "Rohan will email the menu PDF and store photos by 9 Feb." | Tag supply clauses as `facet: "responsibility"`; hard-block deadline confirmation inside handoff clauses. |
| 3. Reference / Old-State Leak | "Our old WordPress blog is still online just so you can see our tone." | `segmenter.ts` classifies `clause.role = "context"` before extraction; all context items downgrade out of Confirmed. |
| 4. Exclusion Rationale Noise | "Skip testimonials for now-we don't have client quotes ready." | Attach trailing rationale clauses as notes on the prior exclusion instead of creating a new finding or question. |
| 5. Number / Word-Boundary Bugs | `$25,000` vs `$250,000`; `5-page` missed; `studio.in` split into two sentences. | Hard Digit Lock (0 edit distance on canonical numbers), strict `\b` word boundaries, hyphenated count regex, domain-dot sentence protection. |
| 6. Non-Budget Currency | "Our yoga workshops are priced at 650 per seat" / "free delivery above 1,200." | `NON_BUDGET_CONTEXT_RE` blocks per-seat pricing, delivery thresholds, turnover, and monthly hosting fees from confirming project budget. |
| 3. Reference / Old-State Leak | "Our current site is on Wix, just for reference." | `segmenter.ts` classifies `clause.role = "context"` before extraction; all context items downgrade out of Confirmed. |
| 4. Exclusion Rationale Noise | "No blog, I won't keep it updated." | Attach trailing rationale clauses as notes on the prior exclusion instead of creating a new finding or question. |
| 5. Number / Word-Boundary Bugs | `$25,000` vs `$250,000`; around as a round; `5-page` missed. | Hard Digit Lock (0 edit distance on canonical numbers), strict `\b` word boundaries, hyphenated count regex, domain-dot sentence protection. |
| 6. Non-Budget Currency | "Tickets cost 500 each" / "free shipping over 999". | `NON_BUDGET_CONTEXT_RE` blocks ticket, shipping, turnover, and monthly hosting fees from confirming project budget. |
| 7. Hedged Ranges & Weekdays | "around 25k-30k"; "Deadline is Friday". | `APPROX_NUM_CUES`, numeric ranges, and bare weekdays without calendar dates are forced to Unclear. |
| 8. Duplicate Questions | "modern website quickly ASAP" -> 3 deadline Qs. | `briefBuilder.ts` enforces max 1 canonical question per decision key, quoting the client's vague term. |
| 9. Hinglish Post-Negation | "card payment mat lagana"; "gallery section nahi chahiye." | Clause-Window scans both left and right contexts (`NEGATION_PRE_RE` + `NEGATION_POST_RE`). |
| 10. Silent Edit Overwrite | Client reply or reclassification wipes manual edits. | `rebaseDraft()` preserves every `edited: true` field; Diff Modal protects manual edits unless explicitly replaced. |

### 5.1 Fail-Closed Verification Firewall Pseudocode (`src/lib/core/verifier.ts`)

```ts
export function verifyRequirement(
  raw: string,
  prop: ProposedRequirement,
  clauses: Clause[],
  turnId: number
) {
  const trace: string[] = [];
  if (prop.proposed_status === "Missing")
    return buildVerified(prop, turnId, "Missing", "not_applicable", null, trace);

  // 1. Exact or normalized word-boundary token alignment
  const align = alignTokensWithOffsets(raw, prop.evidence_quote ?? "");
  if (!align.matched) {
    trace.push(`FAIL_ALIGN:${align.reason}`);
    return buildVerified(prop, turnId, "Needs Review", "unverified_flagged", null, trace);
  }
  const matchedRaw = raw.slice(align.startChar, align.endChar);

  // 2. Hard Digit Lock (zero invented numbers in LLM summary)
  const quoteNums = canonicalizeNumbers(matchedRaw);
  for (const n of canonicalizeNumbers(prop.summary)) {
    if (!quoteNums.has(n)) {
      trace.push(`FAIL_DIGIT_LOCK:INVENTED_${n}`);
      return buildVerified(prop, turnId, "Needs Review", "unverified_flagged", align.span, trace);
    }
  }

  // 3. Clause-Window Role, Handoff, Negation, Hedge, Approx-Number & Vague Guards
  const clause = enclosingClause(clauses, align.startChar, align.endChar);
  let status = prop.proposed_status;
  if (clause.role === "context" || clause.role === "question") {
    trace.push(`DOWNGRADE_CLAUSE_ROLE:${clause.role}`);
    status = "Unclear";
  } else if (prop.decision === "deadline" && isHandoffClause(clause.text)) {
    trace.push("BLOCK_HANDOFF_DATE_AS_DEADLINE");
    status = "Unclear";
  } else if (hasNegationCue(clause.text) && status !== "Excluded") {
    trace.push("CLAUSE_NEGATION_FLIP_EXCLUDED");
    status = "Excluded";
  } else if (hasDeferralCue(clause.text) || hasHedgeCue(clause.text)) {
    trace.push("DOWNGRADE_HEDGE_OR_DEFERRAL");
    status = "Unclear";
  } else if (
    hasApproxNumCue(clause.text) &&
    ["budget", "deadline", "pages_scope"].includes(prop.decision)
  ) {
    trace.push("DOWNGRADE_APPROX_NUMBER_GUARD");
    status = "Unclear";
  } else if (hasUnquantifiedVagueTerm(matchedRaw) && status === "Confirmed") {
    trace.push("DOWNGRADE_VAGUE_TERM_GUARD");
    status = "Unclear";
  }

  // 4. Category-Quote Relevance Guard (blocks prompt-injection quote reuse)
  if (status === "Confirmed" && !quoteSupportsDecision(prop.decision, matchedRaw, clause.text)) {
    trace.push("DOWNGRADE_CATEGORY_MISMATCH");
    status = "Needs Review";
  }

  return buildVerified(prop, turnId, status, align.method, align.span, trace);
}
```

### 5.2 Monotonic Merge, Track A Safety Net & Runtime Invariants (`src/lib/core/invariants.ts`)

Track A runs in < 20 ms and establishes deterministic exclusions, vague flags, and approx-number guards. To ensure unusual or non-website requests never vanish when Gemini is offline, Track A also includes a Needs Review fallback bucket: any request clause containing a clear obligation verb (`must`, `need to`, `should`, `has to`, `required`) that matches zero category extractors is emitted as `final_status: "Needs Review"` (`TRACK_A_UNMAPPED_REQUIREMENT`) inside the existing Audit tab. When Track B (Gemini) returns, `monotonicMerge()` may add newly discovered verified items or enrich summaries, but can never upgrade an item guarded by Track A. Before returning any ledger, `assertSafetyInvariants(ledger)` asserts that: (a) every Confirmed or Excluded item has a valid exact span in its origin turn, (b) zero Missing items carry spans, and (c) zero populated brief fields lack a verified Confirmed source ID.

### 5.3 Event-Sourced Client-Reply Reconciler (`src/lib/core/ledger.ts`)

| Existing State (Turn 0) | Incoming Claim (Turn k) | Diff Action | Ledger & Draft Effect |
| --- | --- | --- | --- |
| Missing or Unclear | Confirmed or Excluded | `PROMOTE` | Updates field with Turn k quote receipt; marks matching question Answered. |
| Confirmed (Value A) | Confirmed (Value B) + override cue ("actually", "instead") | `SUPERSEDE` | Sets `superseded_by_turn = k` on Turn 0; Value B becomes active Confirmed fact. |
| Confirmed (Value A) | Confirmed (Value B), no override cue | `CONFLICT_LOCK` | Locks both quotes side-by-side; forces brief section to To be confirmed until user clicks Keep A / Keep B. |
| User Edited (`edited: true`) | Any incoming claim | Protected Diff | Never silently overwrites manual edit; user explicitly chooses Keep Edit or Replace. |

---

## 6. API Contracts, Security & Honest Privacy Controls

| Endpoint | Request Payload | Execution Flow & Fault Resilience |
| --- | --- | --- |
| `POST /api/analyze` | `{ maskedText, projectType?, simulateOutage? }` | 1. Guard ($\le 8,000$ chars, IP rate limit $15/\text{min}$). 2. Run Track A. 3. Call `gemini-3.5-flash-lite` (`thinking_level: "minimal"`, 7 s timeout, max 1 Zod retry, 0 retries on $429/503$). 4. Run Firewall + Monotonic Merge + `assertSafetyInvariants()`. 5. Return HTTP 200 (`hybrid_verified` or `deterministic_fallback`). |
| `POST /api/reconcile-reply` | `{ ledger, maskedReplyText, simulateOutage? }` | 1. Guard ($\le 8,000$ chars, rate limit). 2. Extract Turn k claims (Hybrid + Fallback). 3. Run Firewall. 4. Run `reconcileTurn()`. 5. Return `{ diff, previewLedger, nextTurnId }` for human preview before commit. |

- **Pre-AI Privacy Shield:** Phones, emails, UPI IDs, URLs, and Aadhaar/PAN numbers are masked in the browser before `/api/analyze` is called. Server logs never record request or response bodies.
- **Honest Gemini API Tier Notice:** Display the active tier clearly in the UI—stating that Google's Free API tier may use submitted prompts for product improvement while Paid/Credit tiers do not, and offering a 1-click Offline Rules Mode for zero network transmission.
- **Application Security:** Server-side `GEMINI_API_KEY` only; strict `<CLIENT_MESSAGE>` prompt delimiters; zero `dangerouslySetInnerHTML`; strict CSP, `X-Frame-Options: DENY`, and `Referrer-Policy: no-referrer` headers in `next.config.ts`.

---

## 7. Split-Screen Workspace & Human-Control UX Specification

- **Left Pane (`VerbatimPane.tsx`):** Preserves Turn 0..k text verbatim with synchronized color + underline/icon highlights (Sage solid = Confirmed, Amber dashed = Unclear, Slate = Excluded, Red = Conflict Locked) and a click-to-inspect `verifier_trace[]` popover.
- **Right Pane (5 Tabs in `AuditTabs.tsx`):**
  1. **Audit** (Readiness meter, Risk Radar, Conflict Cards, Top 5-7 Blockers + secondary drawer),
  2. **Brief** (Confirmed-only inline fields, dashed To be confirmed placeholders, Edited by you + Reset),
  3. **Checklist** (Deliverables, Responsibilities & Limits, Not Included with zero checkboxes, TBC),
  4. **Priority Qs** (3-5 editable/reorderable questions + Concise Chat / Formal Email tone toggle), and
  5. **Sign-Off** (100% deterministic default-free WhatsApp/Email confirmation with opt-in toggles for revisions/exclusions).
- **Human Provenance & Friction Guards:** Distinct Edited by you and Confirmed by you badges; 10-step Undo; Stale-Result warning banner if the pasted request is edited after analysis; automatic `ManualCopyModal` fallback if the browser blocks Clipboard API; >= 44 px touch targets; versioned `localStorage` with 1-click Wipe.

---

## 8. The Exact Three Named Improvements (Consistent Across R2 & R3)

| Named Improvement | Round 2 Deliverable (MVP Proof) | Round 3 Completion Criteria (Finish Proof) |
| --- | --- | --- |
| 1. Clause-Scoped Fail-Closed Verification Firewall | 5-stage deterministic gate (token align, Digit Lock, clause-window negation/deferral/hedge/approx/vague/context/handoff guards) + Track A unmapped Needs Review safety net + `verifier_trace[]` popover + `assertSafetyInvariants()`. | Add deterministic Risk Radar (unlimited revisions, pay after launch), Scope/Schedule Tension checks, and 0.0% FCR on a fresh 15-case locked blind held-out set. |
| 2. Event-Sourced Client-Reply Diff Loop | Turn 0 -> Turn 1 Paste-Reply Modal with Diff Preview (`PROMOTE`, `SUPERSEDE`, `CONFLICT_LOCK`), 1-click Conflict Cards, and protection of Edited by you fields. | Multi-turn (Turn 0..3+) thread view, Check Follow-Up Against Locked Scope mode (reusing `reconcile-reply` to flag post-sign-off scope creep), partial-answer question chips, Turn-attributed exports, and reply-level Undo. |
| 3. Instant-Fallback, Pre-AI Privacy Shield & 3-Way Eval Harness | < 20 ms Track A fallback + bidirectional PII masking before Gemini + live Demo Outage Toggle + executed 20-30 case 3-way `eval/REPORT.md` with an honest What Still Fails autopsy + `docs/DECISIONS.md`. | Expand to $30\text{ dev} + 15$ locked blind held-out cases with full failure autopsy, enforce PII redaction across all exports and `/share#` links, log P50/P95 latency & fault recovery, and log 5-10 real builder usability sessions. |

---

## 9. Execution Schedules & Strict Cut List

### 9.1 Option A 40-Hour Contingency Sprint (If Round 2 Deadline Is 8 Dec, 10:00 IST)

| Time Block | Core Implementation Tasks | Exit Gate |
| --- | --- | --- |
| Block 1 (6 h) Sun Evening | Scaffold Next.js + Tailwind + Zod v4; build entire pure `src/lib/core/` (privacy, segmenter, rubric, aligner, verifier, trackA, briefBuilder, signoff, invariants). | 35+ Vitest unit tests green; 0 unsupported Confirmed items. |
| Block 2 (7 h) Mon Morning | Build `llm/gemini.ts` (`gemini-3.5-flash-lite`), `security/guard.ts`, `/api/analyze`, `core/ledger.ts`, and `/api/reconcile-reply`. | 60+ Vitest tests green; simulated 429/503 returns HTTP 200 fallback. |
| Block 3 (7.5 h) Mon Afternoon/Eve | Build split-screen UI, 5 tabs, `VerbatimPane` + trace popover, `ReplyLoopModal`, `ConflictCard`, Edited by you + Undo, Chat/Email tone, Clipboard fallback, Outage Toggle. | Full end-to-end flow works locally on desktop & mobile with 0 console errors. |
| Block 4 (3.5 h) Tue Morning | Author 100% original 20-case `eval/dataset.json`, run `npm run eval` -> `eval/REPORT.md` (incl. What Still Fails autopsy), write concise `docs/DECISIONS.md`, deploy Vercel, run incognito QA + 2-3 peer checks, finalize README & PDF. | Live HTTPS URL verified; real `eval/REPORT.md` & `docs/DECISIONS.md` committed. |

### 9.2 Option B Full 4-Day Solo Plan (~34 Focused Hours)

- **Day 1 (~8.5 h):** Pure zero-IO `src/lib/core/` (including Track A unmapped Needs Review bucket) + Zod v4 schemas + 35+ Vitest unit tests.
- **Day 2 (~8.5 h):** Gemini 3.5 Flash-Lite API integration + Turn Ledger Reconciler + Security Guards + 60+ Vitest tests.
- **Day 3 (~8.5 h):** Complete 5-tab split-screen UI + Reply Diff Modal + WhatsApp cleaner + optional LZ-String `/share#` viewer + mobile QA.
- **Day 4 (~8.5 h):** Original 30-case 3-way ablation `eval/REPORT.md` (with What Still Fails autopsy) + `docs/DECISIONS.md` + Vercel deployment + 3-5 real freelancer usability sessions + 3-minute live demo rehearsal.

**Strict Cut List (Do Not Build in Round 2/3):** No user accounts, databases, or cloud sync; no on-device ONNX/Transformers.js models; no two-way client form portal (`#/a/ -> #/r/`); no separate Question Critic linter UI (keep default question templates plain and jargon-free by construction); no Notion/Jira/Slack/Gmail OAuth; no AI pricing, voice transcription, or screenshot OCR.

---

## 10. Testing, 3-Way Ablation Eval & 3-Minute Live Demo

Ship two verifiable test layers: (1) 60-90+ offline Vitest assertions covering unit, contract, security, and regression tests; and (2) `npm run eval` executing three modes—Raw Gemini Baseline, Track A Deterministic Fallback, and BriefReady v2.0 Full Hybrid—to generate an empirical Markdown table in `eval/REPORT.md` measuring False Confirmation Rate (target 0.0%), Span Precision, Critical Blocker Recall, Fault Resilience (target 100%), and P50/P95 Latency, followed by an honest What Still Fails autopsy section. Pair this with `docs/DECISIONS.md` recording 4 concise architecture trade-offs (Hybrid vs. Pure-Rules/On-Device ML, Paste-Reply vs. Client Form Links, 12-Decision Consolidation, and Deterministic Sign-Off).

1. **0:00-0:45 (Adversarial Brief & Firewall):** Paste an original bakery request with "modern", "around 25k", "No online payments", "maybe a blog in Phase 2", and "Rohan will email store photos by 9 Feb". Show instant Track A -> Track B merge and click chips to inspect `verifier_trace[]` rules.
2. **0:45-1:45 (Human Edits & Reply Diff Loop):** Edit one field (Edited by you), paste a messy client reply answering 3 questions + "actually make it 5 pages" + a budget conflict, preview Diff (`PROMOTE`, `SUPERSEDE`, `CONFLICT_LOCK`), resolve conflict in 1 click, and copy the default-free Sign-Off.
3. **1:45-2:30 (Chaos & Privacy Proof):** Flip Simulate API Outage, paste a Hinglish WhatsApp chat with a phone number and UPI ID—proving < 20 ms offline auditing and local PII masking.
4. **2:30-3:00 (Empirical Proof):** Display executed `eval/REPORT.md` and genuine `docs/USER_FEEDBACK.md` notes.

---

## 11. Submission-Integrity & Development-Ready Checklist

- [ ] **100% Independent Implementation:** Write all code, regexes, prompts, UI styles, and eval fixtures independently inside the official build window—zero copied files or fixtures from other teams.
- [ ] **Rule 7 Disclosure:** Honestly disclose all libraries, Vercel hosting, Gemini model/tier, and AI coding assistants used in `README.md` and the submission PDF.
- [ ] **Zero Fabricated Evidence:** Replace every placeholder with real executed test counts, real `eval/REPORT.md` numbers (labeling synthetic vs. real cases), and genuine peer/freelancer feedback.
>>>>>>> origin/main
- [ ] **Incognito Pre-Submission QA:** Verify the live Vercel URL, public GitHub repo, and Drive PDF link in a signed-out incognito window on both desktop and mobile before submitting.