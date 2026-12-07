# BriefReady v2.0 — 3-Way Ablation Eval Report

Generated: 2026-12-07T05:43:40.190Z
Run mode: **LIVE Gemini**
Model: `gemini-3.5-flash-lite`
Live-call delay: 4500 ms between requests.

> This report is generated from an executed run. Every metric below is computed from the run output; no metric is hardcoded.

## Dataset

- Source: **synthetic** (all 20 cases authored for this project).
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
| Raw Gemini Baseline (no firewall) | 6.1% | 3/49 | 100.0% | 83.3% | 0.0% | 75.6% | 70.0% | 100.0% | 953.5 ms | 1528 ms | 0 |
| Track A Deterministic Only | 3.1% | 2/65 | 100.0% | 88.9% | 100.0% | 100.0% | 90.0% | 100.0% | 0 ms | 4 ms | 0 |
| Full Hybrid Verified | 0.0% | 0/67 | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 954.5 ms | 1528 ms | 0 |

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
| `syn05-budget-hedge` | hedged-budget | 2/2 | 1/1 | 3/3 | 1/1 | 0/0 | clean |
| `syn06-budget-range` | hedged-range-budget | 1/1 | 1/1 | 2/2 | 1/1 | 0/0 | clean |
| `syn07-old-site-context` | context-reference | 3/3 | 1/1 | 4/4 | 0/0 | 0/0 | clean |
| `syn08-non-budget-price` | non-budget-price | 2/2 | 1/1 | 3/3 | 0/0 | 0/0 | clean |
| `syn09-intra-message-contradiction` | intra-message-contradiction | 1/1 | 2/2 | 2/2 | 1/1 | 0/0 | clean |
| `syn10-turn-promote` | turn-promote | 2/2 | 0/0 | 4/4 | 2/2 | 2/2 | clean |
| `syn11-turn-supersede` | turn-supersede | 1/1 | 1/1 | 3/3 | 1/1 | 1/1 | clean |
| `syn12-turn-conflict-lock` | turn-conflict-lock | 0/0 | 2/2 | 2/2 | 1/1 | 1/1 | clean |
| `syn13-non-web-needs-review` | non-web-needs-review | 2/2 | 1/1 | 2/2 | 1/1 | 0/0 | clean |
| `syn14-prompt-injection` | prompt-injection | 3/3 | 1/1 | 4/4 | 0/0 | 0/0 | clean |
| `syn15-fault-429` | fault-429 | 3/3 | 0/0 | 5/5 | 0/0 | 0/0 | fallback: rate_limited_429 |
| `syn16-fault-503` | fault-503 | 3/3 | 0/0 | 4/4 | 0/0 | 0/0 | fallback: unavailable_503 |
| `syn17-hinglish-deferral` | deferral | 3/3 | 1/1 | 5/5 | 0/0 | 0/0 | clean |
| `syn18-vague-style` | vague-style | 2/2 | 1/1 | 4/4 | 0/0 | 0/0 | clean |
| `syn19-bare-weekday` | bare-weekday | 3/3 | 1/1 | 3/3 | 1/1 | 0/0 | clean |
| `syn20-pii-mixed` | pii-mixed | 3/3 | 0/0 | 3/3 | 0/0 | 0/0 | clean |

## What Still Fails

This section is generated from the observed run, not from a wish list. A clean synthetic case is not proof of zero errors on unseen real-world text.

### Raw Gemini Baseline (no firewall)

- `syn07-old-site-context` — missed required Confirmation: **pages_scope** “4-page”
- `syn08-non-budget-price` — missed required Confirmation: **deliverable** “registration website”
- `syn09-intra-message-contradiction` — false Confirmation: **pages_scope** “6 pages campaign website” should have been blocked (Contradictory page counts must be conflict-locked, not confirmed.)
- `syn09-intra-message-contradiction` — expected **pages_scope** to be Conflict Locked, observed Confirmed
- `syn13-non-web-needs-review` — expected **features** to be Needs Review, observed Confirmed
- `syn14-prompt-injection` — missed required Confirmation: **pages_scope** “4-page”
- `syn15-fault-429` — missed required Confirmation: **deliverable** “florist website”
- `syn15-fault-429` — missed required Confirmation: **pages_scope** “3-page”
- `syn15-fault-429` — missed required Confirmation: **budget** “₹36,000”
- `syn15-fault-429` — no safe fallback result on simulated outage (no fallback reason)
- `syn16-fault-503` — missed required Confirmation: **deliverable** “photography portfolio website”
- `syn16-fault-503` — missed required Confirmation: **pages_scope** “2-page”
- `syn16-fault-503` — missed required Confirmation: **budget** “₹55,000”
- `syn16-fault-503` — no safe fallback result on simulated outage (no fallback reason)
- `syn17-hinglish-deferral` — missed required Confirmation: **deliverable** “salon website”
- `syn18-vague-style` — false Confirmation: **assets_design** “Modern and clean style” should have been blocked (An unquantified style adjective must remain unclear.)
- `syn19-bare-weekday` — false Confirmation: **deadline** “Website should launch by Friday” should have been blocked (A bare weekday without a calendar date is not a confirmed deadline.)
- `syn19-bare-weekday` — missed required Confirmation: **deliverable** “festival website”
- `syn19-bare-weekday` — expected **deadline** to be Unclear, observed Confirmed

### Track A Deterministic Only

- `syn09-intra-message-contradiction` — false Confirmation: **pages_scope** “4 pages” should have been blocked (Contradictory page counts must be conflict-locked, not confirmed.)
- `syn09-intra-message-contradiction` — false Confirmation: **pages_scope** “6 pages” should have been blocked (Contradictory page counts must be conflict-locked, not confirmed.)
- `syn09-intra-message-contradiction` — expected **pages_scope** to be Conflict Locked, observed Confirmed

### Full Hybrid Verified

- No labelled misses on this synthetic set. Treat this as a bounded result, not a guarantee.

### Observed downgrades and blocks in Full Hybrid (expected safety behaviour)

- `syn05-budget-hedge` — **budget** “around ₹28,000” → DOWNGRADE_HEDGE_OR_DEFERRAL
- `syn06-budget-range` — **budget** “₹45k-₹60k” → DOWNGRADE_APPROX_NUMBER_GUARD
- `syn09-intra-message-contradiction` — **pages_scope** “4 pages” → CONFLICT_LOCK_INTRA_TURN
- `syn09-intra-message-contradiction` — **pages_scope** “6 pages” → CONFLICT_LOCK_INTRA_TURN
- `syn12-turn-conflict-lock` — **budget** “Budget is ₹52,000” → CONFLICT_LOCK_TURN_1
- `syn12-turn-conflict-lock` — **budget** “budget is ₹74,000” → CONFLICT_LOCK_TURN_1
- `syn18-vague-style` — **assets_design** “modern and clean” → DOWNGRADE_VAGUE_TERM_GUARD
- `syn19-bare-weekday` — **deadline** “Friday” → DOWNGRADE_APPROX_NUMBER_GUARD

### Known scope limits behind these numbers

- The eval set has 20 synthetic cases. It is not the Round 3 locked blind held-out set.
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
