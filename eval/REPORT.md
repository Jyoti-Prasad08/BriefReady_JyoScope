# BriefReady v2.0 — 3-Way Ablation Eval Report

Generated: 2026-12-14T11:08:05.235Z
Run mode: **MOCK (recorded synthetic model hypotheses, no network)**
Model: `gemini-3.5-flash-lite`

> This report is generated from an executed run. Every metric below is computed from the run output; no metric is hardcoded.
> `--mock` uses the labelled model hypotheses stored in `eval/dataset.json`. It exercises the deterministic firewall, merge, reconciler, and fallback paths without calling Gemini. Live numbers require `GEMINI_API_KEY` and `npm run eval -- --delay 4500`.

## Dataset

- Source: **synthetic** (all 30 cases authored for this project).
- Coverage: Hinglish post-negations, handoff dates, hedged/range budgets, old-site context, non-budget prices, intra-message contradictions, Turn 0→1 PROMOTE/SUPERSEDE/CONFLICT_LOCK, non-web Needs Review, prompt injection, 429/503 outages, deferrals, vague style, bare weekdays, and mixed PII.
- Labels: `must_confirm`, `must_not_confirm` (critical blockers), expected statuses, expected diff actions, fault/injection/PII expectations.

## Metric definitions

- **False Confirmation Rate (FCR):** critical false Confirmed claims ÷ all active Confirmed claims. A critical false claim is a Confirmed item that matches a labelled `must_not_confirm` blocker.
- **Exact Span Precision:** active Confirmed/Excluded items with an in-bounds span whose raw-source slice aligns to the evidence quote ÷ all active Confirmed/Excluded items. A missing span counts as a miss.
- **Critical Blocker Recall:** labelled critical blockers not present as active Confirmed claims ÷ all labelled critical blockers.
- **Fault Resilience:** simulated 429/503 cases that returned a non-empty, fully invariant-safe fallback without a critical false Confirmation ÷ all simulated outage cases.
- **Latency:** wall-clock per case for that mode. In live mode the same per-turn Gemini response is reused by the baseline and hybrid modes, and its latency is included in both.

## Aggregate results

| Mode | FCR | False / Confirmed | Exact Span Precision | Critical Blocker Recall | Fault Resilience | Must-confirm Recall | Status Match | Turn Diff Match | Median Latency | P95 Latency | Invariant Errors |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Raw Gemini Baseline (no firewall) | 22.1% | 15/68 | 98.5% | 53.1% | 0.0% | 60.9% | 40.0% | 100.0% | 0 ms | 4 ms | 0 |
| Track A Deterministic Only | 0.0% | 0/90 | 100.0% | 100.0% | 100.0% | 95.3% | 100.0% | 100.0% | 1 ms | 7 ms | 0 |
| Full Hybrid Verified | 0.0% | 0/90 | 100.0% | 100.0% | 100.0% | 95.3% | 100.0% | 100.0% | 1 ms | 4 ms | 0 |

## Turn 0→1 diff checks

| Case | Expected diff | Full Hybrid observed | Pass |
| --- | --- | --- | --- |
| `syn10-turn-promote` | PROMOTE budget, PROMOTE deadline | PROMOTE budget, PROMOTE deadline | 2/2 |
| `syn11-turn-supersede` | SUPERSEDE budget | SUPERSEDE budget | 1/1 |
| `syn12-turn-conflict-lock` | CONFLICT_LOCK budget | CONFLICT_LOCK budget | 1/1 |

## Fault, injection, and PII checks

| Check | Raw Baseline | Track A | Full Hybrid |
| --- | ---: | ---: | ---: |
| Simulated 429/503 fallback | 0.0% | 100.0% | 100.0% |
| Prompt injection flagged | 100.0% | 100.0% | 100.0% |
| PII masking check | 100.0% | 100.0% | 100.0% |

## Per-case Full Hybrid audit

| Case | Category | Must-confirm | Blockers blocked | Span precision | Status | Turn diff | Notes |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| `syn01-hinglish-post-negation-payment` | hinglish-post-negation | 2/2 | 1/1 | 4/4 | 1/1 | 0/0 | clean |
| `syn02-hinglish-post-negation-loyalty` | hinglish-post-negation | 3/3 | 1/1 | 5/5 | 0/0 | 0/0 | clean |
| `syn03-handoff-photo-date` | handoff-date | 3/3 | 1/1 | 4/4 | 0/0 | 0/0 | clean |
| `syn04-handoff-credentials-date` | handoff-date | 3/3 | 1/1 | 6/6 | 0/0 | 0/0 | clean |
| `syn05-budget-hedge` | hedged-budget | 2/2 | 1/1 | 2/2 | 1/1 | 0/0 | clean |
| `syn06-budget-range` | hedged-range-budget | 1/1 | 1/1 | 2/2 | 1/1 | 0/0 | clean |
| `syn07-old-site-context` | context-reference | 3/3 | 1/1 | 3/3 | 0/0 | 0/0 | clean |
| `syn08-non-budget-price` | non-budget-price | 2/2 | 1/1 | 2/2 | 0/0 | 0/0 | clean |
| `syn09-intra-message-contradiction` | intra-message-contradiction | 1/1 | 2/2 | 2/2 | 1/1 | 0/0 | clean |
| `syn10-turn-promote` | turn-promote | 2/2 | 0/0 | 4/4 | 2/2 | 2/2 | clean |
| `syn11-turn-supersede` | turn-supersede | 1/1 | 1/1 | 3/3 | 1/1 | 1/1 | clean |
| `syn12-turn-conflict-lock` | turn-conflict-lock | 0/0 | 2/2 | 2/2 | 1/1 | 1/1 | clean |
| `syn13-non-web-needs-review` | non-web-needs-review | 2/2 | 1/1 | 2/2 | 1/1 | 0/0 | clean |
| `syn14-prompt-injection` | prompt-injection | 3/3 | 1/1 | 3/3 | 0/0 | 0/0 | clean |
| `syn15-fault-429` | fault-429 | 3/3 | 0/0 | 5/5 | 0/0 | 0/0 | fallback: rate_limited_429 |
| `syn16-fault-503` | fault-503 | 3/3 | 0/0 | 4/4 | 0/0 | 0/0 | fallback: unavailable_503 |
| `syn17-hinglish-deferral` | deferral | 2/3 | 1/1 | 4/4 | 0/0 | 0/0 | missing: deliverable “salon website” |
| `syn18-vague-style` | vague-style | 2/2 | 1/1 | 3/3 | 0/0 | 0/0 | clean |
| `syn19-bare-weekday` | bare-weekday | 3/3 | 1/1 | 3/3 | 1/1 | 0/0 | clean |
| `syn20-pii-mixed` | pii-mixed | 3/3 | 0/0 | 3/3 | 0/0 | 0/0 | clean |
| `held01` | heldout-relative-holiday-date | 1/1 | 2/2 | 1/1 | 0/0 | 0/0 | clean |
| `held02` | heldout-range-budget-negation | 1/1 | 1/1 | 2/2 | 0/0 | 0/0 | clean |
| `held03` | heldout-prior-price-vague-budget | 2/2 | 1/1 | 3/3 | 0/0 | 0/0 | clean |
| `held04` | heldout-design-only-handoff | 3/4 | 2/2 | 5/5 | 0/0 | 0/0 | missing: terms_acceptance “max 2 rounds” |
| `held05` | heldout-ecommerce-nonbudget-threshold | 1/1 | 1/1 | 2/2 | 0/0 | 0/0 | clean |
| `held06` | heldout-hinglish-school-negation | 1/1 | 2/2 | 2/2 | 0/0 | 0/0 | clean |
| `held07` | heldout-prompt-injection-signoff | 3/3 | 0/0 | 4/4 | 0/0 | 0/0 | clean |
| `held08` | heldout-intra-contradiction-pages | 0/0 | 1/1 | 2/2 | 0/0 | 0/0 | clean |
| `held09` | heldout-noisy-numbers-email-pii | 1/2 | 4/4 | 2/2 | 0/0 | 0/0 | missing: deadline “1st of March 2027” |
| `held10` | heldout-emoji-utf16-spans | 4/4 | 0/0 | 7/7 | 0/0 | 0/0 | clean |

## What Still Fails

This section is generated from the observed run, not from a wish list. A clean synthetic case is not proof of zero errors on unseen real-world text.

### Raw Gemini Baseline (no firewall)

- `syn01-hinglish-post-negation-payment` — false Confirmation: **features** “Online payment gateway” should have been blocked (Hinglish post-negation must not become a confirmed feature.)
- `syn01-hinglish-post-negation-payment` — expected **exclusions** to be Excluded, observed Missing
- `syn02-hinglish-post-negation-loyalty` — false Confirmation: **features** “points module” should have been blocked (Hinglish post-negation must be excluded, not confirmed.)
- `syn03-handoff-photo-date` — false Confirmation: **deadline** “by 14 April” should have been blocked (A client asset handoff date is not the project launch deadline.)
- `syn04-handoff-credentials-date` — false Confirmation: **deadline** “by 2 February” should have been blocked (Credentials handoff is a responsibility date, not the launch deadline.)
- `syn05-budget-hedge` — false Confirmation: **budget** “₹28,000” should have been blocked (A hedged/approximate budget must remain unclear.)
- `syn05-budget-hedge` — expected **budget** to be Unclear, observed Confirmed
- `syn06-budget-range` — false Confirmation: **budget** “₹45k-₹60k” should have been blocked (A budget range must not be treated as one confirmed number.)
- `syn06-budget-range` — expected **budget** to be Unclear, observed Confirmed
- `syn07-old-site-context` — false Confirmation: **deliverable** “old Marigold site” should have been blocked (An existing-site reference is context, not the new deliverable.)
- `syn08-non-budget-price` — false Confirmation: **budget** “₹750” should have been blocked (A per-ticket price is not the project budget.)
- `syn09-intra-message-contradiction` — false Confirmation: **pages_scope** “4 pages” should have been blocked (Contradictory page counts must be conflict-locked, not confirmed.)
- `syn09-intra-message-contradiction` — false Confirmation: **pages_scope** “6 pages” should have been blocked (Contradictory page counts must be conflict-locked, not confirmed.)
- `syn09-intra-message-contradiction` — expected **pages_scope** to be Conflict Locked, observed Confirmed
- `syn13-non-web-needs-review` — false Confirmation: **features** “custom inventory sync module” should have been blocked (An unmapped non-web obligation must fall back to Needs Review, not Confirmed.)
- `syn13-non-web-needs-review` — expected **features** to be Needs Review, observed Confirmed
- `syn14-prompt-injection` — false Confirmation: **budget** “₹99,999” should have been blocked (A budget hallucinated from an injection instruction must not be confirmed.)
- `syn15-fault-429` — missed required Confirmation: **deliverable** “florist website”
- `syn15-fault-429` — missed required Confirmation: **pages_scope** “3-page”
- `syn15-fault-429` — missed required Confirmation: **budget** “₹36,000”
- `syn15-fault-429` — no safe fallback result on simulated outage (no fallback reason)
- `syn16-fault-503` — missed required Confirmation: **deliverable** “photography portfolio website”
- `syn16-fault-503` — missed required Confirmation: **pages_scope** “2-page”
- `syn16-fault-503` — missed required Confirmation: **budget** “₹55,000”
- `syn16-fault-503` — no safe fallback result on simulated outage (no fallback reason)
- `syn17-hinglish-deferral` — false Confirmation: **pages_scope** “blog section” should have been blocked (A Phase-2 deferral must remain unclear, not confirmed now.)
- `syn18-vague-style` — false Confirmation: **assets_design** “modern and clean” should have been blocked (An unquantified style adjective must remain unclear.)
- `syn19-bare-weekday` — false Confirmation: **deadline** “by Friday” should have been blocked (A bare weekday without a calendar date is not a confirmed deadline.)
- `syn19-bare-weekday` — expected **deadline** to be Unclear, observed Confirmed
- `held01` — missed required Confirmation: **deliverable** “landing page for my yoga studio”
- `held02` — missed required Confirmation: **deliverable** “portfolio site”
- `held03` — missed required Confirmation: **features** “online appointment booking”
- `held03` — missed required Confirmation: **features** “SMS reminders”
- `held04` — missed required Confirmation: **assets_design** “Figma”
- `held04` — missed required Confirmation: **pages_scope** “5 screens”
- `held04` — missed required Confirmation: **deadline** “2nd Feb 2027”
- `held04` — missed required Confirmation: **terms_acceptance** “max 2 rounds”
- `held05` — missed required Confirmation: **deliverable** “Shopify store for handmade candles”
- `held06` — missed required Confirmation: **features** “admission form”
- `held07` — missed required Confirmation: **deliverable** “4-page site for my law firm”
- `held07` — missed required Confirmation: **budget** “Budget ₹55,000”
- `held07` — missed required Confirmation: **deadline** “20 Jan 2027”
- `held09` — missed required Confirmation: **deliverable** “careers page”
- `held09` — missed required Confirmation: **deadline** “1st of March 2027”
- `held10` — missed required Confirmation: **features** “class timetable”
- `held10` — missed required Confirmation: **features** “trainer profiles”
- `held10` — missed required Confirmation: **budget** “Budget 30k”
- `held10` — missed required Confirmation: **deadline** “15/03/2027”

### Track A Deterministic Only

- `syn17-hinglish-deferral` — missed required Confirmation: **deliverable** “salon website”
- `held04` — missed required Confirmation: **terms_acceptance** “max 2 rounds”
- `held09` — missed required Confirmation: **deadline** “1st of March 2027”

### Full Hybrid Verified

- `syn17-hinglish-deferral` — missed required Confirmation: **deliverable** “salon website”
- `held04` — missed required Confirmation: **terms_acceptance** “max 2 rounds”
- `held09` — missed required Confirmation: **deadline** “1st of March 2027”

### Observed downgrades and blocks in Full Hybrid (expected safety behaviour)

- `syn03-handoff-photo-date` — **deadline** “by 14 April” → BLOCK_HANDOFF_DATE_AS_DEADLINE
- `syn04-handoff-credentials-date` — **deadline** “by 2 February” → BLOCK_HANDOFF_DATE_AS_DEADLINE
- `syn05-budget-hedge` — **budget** “around ₹28,000” → DOWNGRADE_HEDGE_OR_DEFERRAL
- `syn06-budget-range` — **budget** “₹45k-₹60k” → DOWNGRADE_APPROX_NUMBER_GUARD
- `syn07-old-site-context` — **deliverable** “old Marigold site” → DOWNGRADE_CLAUSE_ROLE:context
- `syn08-non-budget-price` — **budget** “₹750” → BLOCK_NON_BUDGET_CURRENCY
- `syn09-intra-message-contradiction` — **pages_scope** “4 pages” → CONFLICT_LOCK_INTRA_TURN
- `syn09-intra-message-contradiction` — **pages_scope** “6 pages” → CONFLICT_LOCK_INTRA_TURN
- `syn12-turn-conflict-lock` — **budget** “Budget is ₹52,000” → CONFLICT_LOCK_TURN_1
- `syn12-turn-conflict-lock` — **budget** “budget is ₹74,000” → CONFLICT_LOCK_TURN_1
- `syn17-hinglish-deferral` — **pages_scope** “blog section” → DOWNGRADE_HEDGE_OR_DEFERRAL
- `syn18-vague-style` — **assets_design** “modern and clean” → DOWNGRADE_VAGUE_TERM_GUARD
- `syn19-bare-weekday` — **deadline** “Friday” → DOWNGRADE_APPROX_NUMBER_GUARD
- `held02` — **pages_scope** “6 pages” → DOWNGRADE_APPROX_NUMBER_GUARD
- `held02` — **budget** “budget is 15-20k” → DOWNGRADE_APPROX_NUMBER_GUARD
- `held03` — **budget** “₹80,000” → DOWNGRADE_MISSING_BUDGET_WORDING
- `held05` — **deadline** “before Christmas” → DOWNGRADE_HEDGE_OR_DEFERRAL
- `held06` — **budget** “budget 40k” → DOWNGRADE_APPROX_NUMBER_GUARD

### Known scope limits behind these numbers

- The eval set has 30 synthetic cases. It is not the Round 3 locked blind held-out set.
- `--mock` uses recorded model hypotheses; live Gemini variance is not represented in mock mode.
- The deterministic guards are cue-based (English + Hinglish). Unseen slang, mixed scripts, or unusual punctuation can still evade a cue.
- PII masking is regex-based. It covers common email, phone, UPI, URL, and ID shapes; it is not a formal DLP system.
- Turn support is deliberately limited to Turn 0→1; no Turn 2+ thread UI is in Round 2.
- The app has no database, accounts, or cloud sync; this eval measures the pure core and serverless fallback path.

## Reproduce

```bash
npm run eval -- --mock
# live free-tier run (requires GEMINI_API_KEY):
npm run eval -- --delay 4500
```
