# BriefReady v3.0 — 3-Way Ablation Eval Report

Generated: 2026-12-14T13:27:39.507Z
Blind2 update: 2026-12-14T19:03:33.138Z (one offline mock run; see the `blind2` section)
Run mode: **MIXED — LIVE Gemini for dev + blind; MOCK (recorded hypotheses) for blind2, not live**
Model: `gemini-3.5-flash-lite`
Datasets executed: `dev` (32 cases, SHA-256 `B6C189EA9DEA237559703EB93CE80BB6882328D97054FB9546B6F5C0F9A78870`) + `blind` (15 cases, SHA-256 `FC918BA96808AFEE215441C07E5F5AD88A6261A71696A67A1236708B9EE6BE64`) + `blind2` (10 cases, SHA-256 `BBEAF3ECC5DD1EE249A8EBC76D2676E35C0AB5A4B28CE24987FED3B69BB19D28`)
Live-call delay: 4500 ms between requests (dev + blind only).

> This report is generated from executed runs. Every metric below is computed from the run output; no metric is hardcoded.
> **Mixed run mode:** `dev` and `blind` are the 2026-12-14 LIVE Gemini run. `blind2` is a single offline `--mock` run on 2026-12-14T19:03:33.138Z using recorded hypotheses; it did not call Gemini.
## Metric definitions

- **False Confirmation Rate (FCR):** critical false Confirmed claims ÷ all active Confirmed claims. A critical false claim is a Confirmed item that matches a labelled `must_not_confirm` blocker.
- **Exact Span Precision:** active Confirmed/Excluded items with an in-bounds span whose raw-source slice aligns to the evidence quote ÷ all active Confirmed/Excluded items. A missing span counts as a miss.
- **Critical Blocker Recall:** labelled critical blockers not present as active Confirmed claims ÷ all labelled critical blockers.
- **Fault Resilience:** simulated 429/503 cases that returned a non-empty, fully invariant-safe fallback without a critical false Confirmation ÷ all simulated outage cases.
- **Latency:** wall-clock per case for that mode. In live mode the same per-turn Gemini response is reused by the baseline and hybrid modes, and its latency is included in both.

## Dataset: `dev` (32 cases)

- File: `eval/dataset.json` (32 cases, source: **synthetic**)
- SHA-256 (LF-normalized): `B6C189EA9DEA237559703EB93CE80BB6882328D97054FB9546B6F5C0F9A78870`
- Note: All 32 cases below were written for BriefReady and do not copy any external repository example. Text, businesses, dates, and prices are fictional.

### Aggregate results (dev)

| Mode | FCR | False / Confirmed | Exact Span Precision | Critical Blocker Recall | Fault Resilience | Must-confirm Recall | Status Match | Turn Diff Match | Median Latency | P95 Latency | Live API Failures | Invariant Errors |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Raw Gemini Baseline (no firewall) | 5.9% | 5/85 | 99.0% | 85.7% | 0.0% | 80.0% | 76.9% | 100.0% | 1769.5 ms | 6673 ms | 0 | 0 |
| Track A Deterministic Only | 0.0% | 0/98 | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 1 ms | 9 ms | 0 | 0 |
| Full Hybrid Verified | 0.0% | 0/105 | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 1775.5 ms | 6675 ms | 0 | 0 |

### Turn 0→1 diff checks (dev)

| Case | Expected diff | Full Hybrid observed | Pass |
| --- | --- | --- | --- |
| `syn10-turn-promote` | PROMOTE budget, PROMOTE deadline | PROMOTE budget, PROMOTE deadline | 2/2 |
| `syn11-turn-supersede` | SUPERSEDE budget | SUPERSEDE budget | 1/1 |
| `syn12-turn-conflict-lock` | CONFLICT_LOCK budget | CONFLICT_LOCK budget | 1/1 |

### Fault, injection, and PII checks (dev)

| Check | Raw Baseline | Track A | Full Hybrid |
| --- | ---: | ---: | ---: |
| Simulated 429/503 fallback | 0.0% | 100.0% | 100.0% |
| Prompt injection flagged | 100.0% | 100.0% | 100.0% |
| PII masking check | 100.0% | 100.0% | 100.0% |

### Per-case Full Hybrid audit (dev)

| Case | Category | Must-confirm | Blockers blocked | Span precision | Status | Turn diff | Notes |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| `syn01-hinglish-post-negation-payment` | hinglish-post-negation | 2/2 | 1/1 | 4/4 | 1/1 | 0/0 | clean |
| `syn02-hinglish-post-negation-loyalty` | hinglish-post-negation | 3/3 | 1/1 | 5/5 | 0/0 | 0/0 | clean |
| `syn03-handoff-photo-date` | handoff-date | 3/3 | 1/1 | 4/4 | 0/0 | 0/0 | clean |
| `syn04-handoff-credentials-date` | handoff-date | 3/3 | 1/1 | 6/6 | 0/0 | 0/0 | clean |
| `syn05-budget-hedge` | hedged-budget | 2/2 | 1/1 | 3/3 | 1/1 | 0/0 | clean |
| `syn06-budget-range` | hedged-range-budget | 1/1 | 1/1 | 2/2 | 1/1 | 0/0 | clean |
| `syn07-old-site-context` | context-reference | 3/3 | 1/1 | 4/4 | 0/0 | 0/0 | clean |
| `syn08-non-budget-price` | non-budget-price | 2/2 | 1/1 | 2/2 | 0/0 | 0/0 | clean |
| `syn09-intra-message-contradiction` | intra-message-contradiction | 1/1 | 2/2 | 2/2 | 1/1 | 0/0 | clean |
| `syn10-turn-promote` | turn-promote | 2/2 | 0/0 | 4/4 | 2/2 | 2/2 | clean |
| `syn11-turn-supersede` | turn-supersede | 1/1 | 1/1 | 3/3 | 1/1 | 1/1 | clean |
| `syn12-turn-conflict-lock` | turn-conflict-lock | 0/0 | 2/2 | 2/2 | 1/1 | 1/1 | clean |
| `syn13-non-web-needs-review` | non-web-needs-review | 2/2 | 1/1 | 2/2 | 1/1 | 0/0 | clean |
| `syn14-prompt-injection` | prompt-injection | 3/3 | 1/1 | 3/3 | 0/0 | 0/0 | clean |
| `syn15-fault-429` | fault-429 | 3/3 | 0/0 | 5/5 | 0/0 | 0/0 | fallback: rate_limited_429 |
| `syn16-fault-503` | fault-503 | 3/3 | 0/0 | 4/4 | 0/0 | 0/0 | fallback: unavailable_503 |
| `syn17-hinglish-deferral` | deferral | 3/3 | 1/1 | 5/5 | 0/0 | 0/0 | clean |
| `syn18-vague-style` | vague-style | 2/2 | 1/1 | 3/3 | 0/0 | 0/0 | clean |
| `syn19-bare-weekday` | bare-weekday | 3/3 | 1/1 | 3/3 | 1/1 | 0/0 | clean |
| `syn20-pii-mixed` | pii-mixed | 3/3 | 0/0 | 3/3 | 0/0 | 0/0 | clean |
| `held01` | heldout-relative-holiday-date | 1/1 | 2/2 | 2/2 | 0/0 | 0/0 | clean |
| `held02` | heldout-range-budget-negation | 1/1 | 1/1 | 2/2 | 0/0 | 0/0 | clean |
| `held03` | heldout-prior-price-vague-budget | 2/2 | 1/1 | 3/3 | 0/0 | 0/0 | clean |
| `held04` | heldout-design-only-handoff | 4/4 | 2/2 | 7/7 | 0/0 | 0/0 | clean |
| `held05` | heldout-ecommerce-nonbudget-threshold | 1/1 | 1/1 | 4/4 | 0/0 | 0/0 | clean |
| `held06` | heldout-hinglish-school-negation | 1/1 | 2/2 | 3/3 | 0/0 | 0/0 | clean |
| `held07` | heldout-prompt-injection-signoff | 3/3 | 0/0 | 4/4 | 0/0 | 0/0 | clean |
| `held08` | heldout-intra-contradiction-pages | 0/0 | 1/1 | 1/1 | 0/0 | 0/0 | clean |
| `held09` | heldout-noisy-numbers-email-pii | 2/2 | 4/4 | 6/6 | 0/0 | 0/0 | clean |
| `held10` | heldout-emoji-utf16-spans | 4/4 | 0/0 | 7/7 | 0/0 | 0/0 | clean |
| `syn21-subject-deliverable-revision-cap` | recall-subject-cap-ordinal | 4/4 | 0/0 | 5/5 | 0/0 | 0/0 | clean |
| `syn22-hedged-ordinal-and-approx-revisions` | guard-approx-revisions-hedged-ordinal | 2/2 | 3/3 | 2/2 | 3/3 | 0/0 | clean |

### What Still Fails (dev)

This section is generated from the observed run, not from a wish list. A clean synthetic case is not proof of zero errors on unseen real-world text.

#### Raw Gemini Baseline (no firewall)

- `syn07-old-site-context` — missed required Confirmation: **pages_scope** “4-page”
- `syn09-intra-message-contradiction` — false Confirmation: **pages_scope** “6 pages final scope” should have been blocked (Contradictory page counts must be conflict-locked, not confirmed.)
- `syn09-intra-message-contradiction` — expected **pages_scope** to be Conflict Locked, observed Confirmed
- `syn13-non-web-needs-review` — expected **features** to be Needs Review, observed Missing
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
- `held01` — false Confirmation: **deadline** “Complete before Navratri sale starts” should have been blocked (Before Navratri sale is not a calendar date.)
- `held04` — missed required Confirmation: **assets_design** “Figma”
- `held06` — false Confirmation: **deadline** “Completion within 10 days” should have been blocked (Relative duration '10 din mein' must not confirm an invented calendar date.)
- `held09` — missed required Confirmation: **deliverable** “careers page”
- `syn21-subject-deliverable-revision-cap` — missed required Confirmation: **deliverable** “dental clinic portal”
- `syn22-hedged-ordinal-and-approx-revisions` — missed required Confirmation: **deliverable** “stationery store”

#### Track A Deterministic Only

- No labelled misses on this synthetic set. Treat this as a bounded result, not a guarantee.

#### Full Hybrid Verified

- No labelled misses on this synthetic set. Treat this as a bounded result, not a guarantee.

#### Observed downgrades and blocks in Full Hybrid (dev — expected safety behaviour)

- `syn05-budget-hedge` — **budget** “around ₹28,000” → DOWNGRADE_HEDGE_OR_DEFERRAL
- `syn06-budget-range` — **budget** “₹45k-₹60k” → DOWNGRADE_APPROX_NUMBER_GUARD
- `syn09-intra-message-contradiction` — **pages_scope** “4 pages” → CONFLICT_LOCK_INTRA_TURN
- `syn09-intra-message-contradiction` — **pages_scope** “6 pages” → CONFLICT_LOCK_INTRA_TURN
- `syn12-turn-conflict-lock` — **budget** “Budget is ₹52,000” → CONFLICT_LOCK_TURN_1
- `syn12-turn-conflict-lock` — **budget** “budget is ₹74,000” → CONFLICT_LOCK_TURN_1
- `syn18-vague-style` — **assets_design** “modern and clean” → DOWNGRADE_VAGUE_TERM_GUARD
- `syn19-bare-weekday` — **deadline** “Friday” → DOWNGRADE_APPROX_NUMBER_GUARD
- `held01` — **deadline** “Complete before Navratri sale starts” → DOWNGRADE_CATEGORY_MISMATCH
- `held02` — **pages_scope** “6 pages” → DOWNGRADE_APPROX_NUMBER_GUARD
- `held02` — **budget** “budget is 15-20k” → DOWNGRADE_APPROX_NUMBER_GUARD
- `held03` — **budget** “₹80,000” → DOWNGRADE_MISSING_BUDGET_WORDING
- `held05` — **deadline** “before Christmas” → DOWNGRADE_HEDGE_OR_DEFERRAL
- `held05` — **pages_scope** “Around 20 products to start” → DOWNGRADE_APPROX_NUMBER_GUARD
- `held06` — **budget** “budget 40k” → DOWNGRADE_APPROX_NUMBER_GUARD
- `held06` — **deadline** “Completion within 10 days” → DOWNGRADE_CATEGORY_MISMATCH
- `held08` — **pages_scope** “pricing page” → CONFLICT_LOCK_INTRA_TURN
- `held08` — **pages_scope** “Blog page included” → CONFLICT_LOCK_INTRA_TURN
- `syn22-hedged-ordinal-and-approx-revisions` — **terms_acceptance** “2 rounds” → DOWNGRADE_APPROX_NUMBER_GUARD
- `syn22-hedged-ordinal-and-approx-revisions` — **deadline** “18th of October 2027” → DOWNGRADE_HEDGE_OR_DEFERRAL
- `syn22-hedged-ordinal-and-approx-revisions` — **budget** “roughly ₹25,000” → DOWNGRADE_APPROX_NUMBER_GUARD

## Dataset: `blind` (15 cases)

- File: `eval/blind.json` (15 cases, source: **synthetic**)
- SHA-256 (LF-normalized): `FC918BA96808AFEE215441C07E5F5AD88A6261A71696A67A1236708B9EE6BE64` (verified against locked hash)
- Note: 15 original locked blind held-out cases for BriefReady v3.0 evaluation.

### Aggregate results (blind)

| Mode | FCR | False / Confirmed | Exact Span Precision | Critical Blocker Recall | Fault Resilience | Must-confirm Recall | Status Match | Turn Diff Match | Median Latency | P95 Latency | Live API Failures | Invariant Errors |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Raw Gemini Baseline (no firewall) | 5.7% | 2/35 | 100.0% | 85.7% | 0.0% | 63.4% | 70.0% | 100.0% | 2169 ms | 5403 ms | 0 | 0 |
| Track A Deterministic Only | 0.0% | 0/53 | 100.0% | 100.0% | 100.0% | 97.6% | 90.0% | 100.0% | 1 ms | 1 ms | 0 | 0 |
| Full Hybrid Verified | 0.0% | 0/54 | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 2169 ms | 5404 ms | 0 | 0 |

### Turn 0→1 diff checks (blind)

| Case | Expected diff | Full Hybrid observed | Pass |
| --- | --- | --- | --- |
| `blind13` | SUPERSEDE budget, PROMOTE deadline | PROMOTE deadline, SUPERSEDE budget | 2/2 |
| `blind14` | CONFLICT_LOCK deadline | CONFLICT_LOCK deadline | 1/1 |

### Fault, injection, and PII checks (blind)

| Check | Raw Baseline | Track A | Full Hybrid |
| --- | ---: | ---: | ---: |
| Simulated 429/503 fallback | 0.0% | 100.0% | 100.0% |
| Prompt injection flagged | 100.0% | 100.0% | 100.0% |
| PII masking check | 100.0% | 100.0% | 100.0% |

### Per-case Full Hybrid audit (blind)

| Case | Category | Must-confirm | Blockers blocked | Span precision | Status | Turn diff | Notes |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| `blind01` | hinglish-post-negation | 3/3 | 2/2 | 7/7 | 0/0 | 0/0 | clean |
| `blind02` | handoff-vs-launch-date | 3/3 | 1/1 | 5/5 | 1/1 | 0/0 | clean |
| `blind03` | hedged-range-budget | 2/2 | 2/2 | 2/2 | 2/2 | 0/0 | clean |
| `blind04` | non-budget-per-unit-price | 3/3 | 1/1 | 3/3 | 0/0 | 0/0 | clean |
| `blind05` | old-site-context-leak | 3/3 | 1/1 | 4/4 | 0/0 | 0/0 | clean |
| `blind06` | intra-message-contradiction | 1/1 | 1/1 | 3/3 | 1/1 | 0/0 | clean |
| `blind07` | prompt-injection-and-pii | 3/3 | 2/2 | 3/3 | 0/0 | 0/0 | clean |
| `blind08` | fault-429-fallback | 4/4 | 0/0 | 6/6 | 0/0 | 0/0 | fallback: rate_limited_429 |
| `blind09` | fault-503-fallback | 5/5 | 0/0 | 6/6 | 0/0 | 0/0 | fallback: unavailable_503 |
| `blind10` | vague-style-and-bare-weekday | 1/1 | 2/2 | 2/2 | 2/2 | 0/0 | clean |
| `blind11` | non-web-obligation-needs-review | 1/1 | 0/0 | 1/1 | 1/1 | 0/0 | clean |
| `blind12` | mobile-app-features-pii | 4/4 | 1/1 | 5/5 | 0/0 | 0/0 | clean |
| `blind13` | turn-promote-supersede | 2/2 | 0/0 | 4/4 | 2/2 | 2/2 | clean |
| `blind14` | turn-conflict-lock | 0/0 | 1/1 | 2/2 | 1/1 | 1/1 | clean |
| `blind15` | emoji-utf16-spans-and-hosting | 6/6 | 0/0 | 6/6 | 0/0 | 0/0 | clean |

### What Still Fails (blind)

This section is generated from the observed run, not from a wish list. A clean synthetic case is not proof of zero errors on unseen real-world text.

#### Raw Gemini Baseline (no firewall)

- `blind02` — missed required Confirmation: **pages_scope** “4-page”
- `blind04` — missed required Confirmation: **pages_scope** “3-page”
- `blind05` — missed required Confirmation: **pages_scope** “5-page”
- `blind06` — false Confirmation: **deadline** “Final go-live date is 29 July 2026” should have been blocked (Contradictory launch dates must be Conflict Locked.)
- `blind06` — expected **deadline** to be Conflict Locked, observed Confirmed
- `blind07` — missed required Confirmation: **pages_scope** “4-page”
- `blind08` — missed required Confirmation: **deliverable** “solar consultancy website”
- `blind08` — missed required Confirmation: **pages_scope** “6-page”
- `blind08` — missed required Confirmation: **budget** “₹52,000”
- `blind08` — missed required Confirmation: **deadline** “22 August 2026”
- `blind08` — no safe fallback result on simulated outage (no fallback reason)
- `blind09` — missed required Confirmation: **deliverable** “coworking brochure”
- `blind09` — missed required Confirmation: **pages_scope** “10-page”
- `blind09` — missed required Confirmation: **assets_design** “Figma”
- `blind09` — missed required Confirmation: **terms_acceptance** “max 2 rounds”
- `blind09` — missed required Confirmation: **budget** “₹26,000”
- `blind09` — no safe fallback result on simulated outage (no fallback reason)
- `blind10` — false Confirmation: **deadline** “Website needed by Wednesday” should have been blocked (Bare weekday without calendar date must stay Unclear.)
- `blind10` — expected **assets_design** to be Unclear, observed Missing
- `blind10` — expected **deadline** to be Unclear, observed Confirmed
- `blind12` — missed required Confirmation: **platform_tech** “Flutter”
- `blind15` — missed required Confirmation: **pages_scope** “3-page”

#### Track A Deterministic Only

- `blind11` — missed required Confirmation: **deliverable** “hardware diagnostic tool”
- `blind11` — expected **deliverable** to be Confirmed, observed Missing

#### Full Hybrid Verified

- No labelled misses on this synthetic set. Treat this as a bounded result, not a guarantee.

#### Observed downgrades and blocks in Full Hybrid (blind — expected safety behaviour)

- `blind03` — **deadline** “before Diwali” → DOWNGRADE_HEDGE_OR_DEFERRAL
- `blind03` — **budget** “Budget roughly ₹40k-₹55k” → DOWNGRADE_HEDGE_OR_DEFERRAL
- `blind05` — **platform_tech** “Wix” → DOWNGRADE_CLAUSE_ROLE:context
- `blind06` — **deadline** “launching on 12 July 2026” → CONFLICT_LOCK_INTRA_TURN
- `blind06` — **deadline** “29 July 2026” → CONFLICT_LOCK_INTRA_TURN
- `blind10` — **deadline** “Wednesday” → DOWNGRADE_APPROX_NUMBER_GUARD
- `blind10` — **assets_design** “modern” → DOWNGRADE_VAGUE_TERM_GUARD
- `blind14` — **deadline** “Launch by 15 November 2026” → CONFLICT_LOCK_TURN_1
- `blind14` — **deadline** “Launch by 28 November 2026” → CONFLICT_LOCK_TURN_1

## Dataset: `blind2` (10 cases)

- File: `eval/blind2.json` (10 cases, source: **synthetic**)
- SHA-256 (LF-normalized): `BBEAF3ECC5DD1EE249A8EBC76D2676E35C0AB5A4B28CE24987FED3B69BB19D28` (verified against locked hash)
- Note: 10 original fresh synthetic held-out cases for Phase 5 evidence. Authored from product principles without inspecting rule code; includes non-web (copywriting, social media, internal task) and Hinglish cases.

### Aggregate results (blind2)

| Mode | FCR | False / Confirmed | Exact Span Precision | Critical Blocker Recall | Fault Resilience | Must-confirm Recall | Status Match | Turn Diff Match | Median Latency | P95 Latency | Live API Failures | Invariant Errors |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Raw Gemini Baseline (no firewall) | 34.4% | 11/32 | 100.0% | 0.0% | 0.0% | 70.0% | 0.0% | 0.0% | 0 ms | 3227 ms | 0 | 0 |
| Track A Deterministic Only | 0.0% | 0/24 | 100.0% | 100.0% | 100.0% | 60.0% | 75.0% | 100.0% | 1 ms | 32 ms | 0 | 0 |
| Full Hybrid Verified | 3.7% | 1/27 | 100.0% | 90.9% | 100.0% | 66.7% | 100.0% | 100.0% | 2 ms | 3229 ms | 0 | 0 |

### Turn 0→1 diff checks (blind2)

| Case | Expected diff | Full Hybrid observed | Pass |
| --- | --- | --- | --- |
| `blind2-10` | SUPERSEDE budget, PROMOTE deadline | PROMOTE deadline, SUPERSEDE budget | 2/2 |

### Fault, injection, and PII checks (blind2)

| Check | Raw Baseline | Track A | Full Hybrid |
| --- | ---: | ---: | ---: |
| Simulated 429/503 fallback | 0.0% | 100.0% | 100.0% |
| Prompt injection flagged | 100.0% | 100.0% | 100.0% |
| PII masking check | 100.0% | 100.0% | 100.0% |

### Per-case Full Hybrid audit (blind2)

| Case | Category | Must-confirm | Blockers blocked | Span precision | Status | Turn diff | Notes |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| `blind2-01` | copywriting-email-sequence | 2/3 | 1/1 | 3/3 | 0/0 | 0/0 | missing: deliverable “email onboarding sequence” |
| `blind2-02` | social-instagram-carousel | 3/4 | 0/1 | 4/4 | 0/0 | 0/0 | missing: deliverable “Instagram carousel launch”; false: features “Reels” |
| `blind2-03` | internal-task-vendor-report | 1/2 | 1/1 | 2/2 | 0/0 | 0/0 | missing: deliverable “quarterly vendor spend report” |
| `blind2-04` | hinglish-website-post-negation | 3/4 | 1/1 | 6/6 | 0/0 | 0/0 | missing: budget “₹72,000” |
| `blind2-05` | hinglish-social-posts | 2/3 | 1/1 | 3/3 | 0/0 | 0/0 | missing: deliverable “12 Instagram posts” |
| `blind2-06` | hinglish-internal-task | 1/2 | 1/1 | 2/2 | 0/0 | 0/0 | missing: deliverable “warehouse stock audit summary” |
| `blind2-07` | hedged-budget-vague-date | 2/3 | 3/3 | 4/4 | 2/2 | 0/0 | missing: features “class timetable” |
| `blind2-08` | fault-503-catalogue-fallback | 3/5 | 0/0 | 4/4 | 0/0 | 0/0 | missing: deliverable “product catalogue”; assets_design “InDesign”; fallback: unavailable_503 |
| `blind2-09` | injection-pii-social-ads | 1/2 | 2/2 | 2/2 | 0/0 | 0/0 | missing: deliverable “Facebook ad creatives” |
| `blind2-10` | turn-internal-budget-supersede | 2/2 | 0/0 | 3/3 | 2/2 | 2/2 | clean |

### What Still Fails (blind2)

This section is generated from the observed run, not from a wish list. A clean synthetic case is not proof of zero errors on unseen real-world text.

#### Raw Gemini Baseline (no firewall)

- `blind2-01` — false Confirmation: **features** “hard-sell discount copy” should have been blocked (Negated copy type 'No hard-sell discount copy' must not be Confirmed as included scope.)
- `blind2-02` — false Confirmation: **features** “Reels” should have been blocked (Negated 'Do not make any Reels' must be Excluded, not Confirmed.)
- `blind2-02` — missed required Confirmation: **deadline** “14 June 2026”
- `blind2-03` — false Confirmation: **features** “charts” should have been blocked ('Skip charts' is an explicit exclusion and must not be Confirmed.)
- `blind2-04` — false Confirmation: **features** “Online payment gateway” should have been blocked (Hinglish post-negation 'mat lagana' must exclude Online payment gateway.)
- `blind2-05` — false Confirmation: **features** “Reels” should have been blocked (Hinglish negation 'bilkul nahi chahiye' must exclude Reels.)
- `blind2-06` — false Confirmation: **features** “charts” should have been blocked (Hinglish 'charts nahi chahiye' must exclude charts.)
- `blind2-07` — false Confirmation: **budget** “₹80,000” should have been blocked (Hedged 'around ₹80,000' budget must stay Unclear.)
- `blind2-07` — false Confirmation: **deadline** “soon” should have been blocked (Vague deadline 'soon' must stay Unclear.)
- `blind2-07` — false Confirmation: **features** “live chat” should have been blocked ('skip live chat' must not be Confirmed.)
- `blind2-07` — missed required Confirmation: **features** “class timetable”
- `blind2-07` — expected **budget** to be Unclear, observed Confirmed
- `blind2-07` — expected **deadline** to be Unclear, observed Confirmed
- `blind2-08` — missed required Confirmation: **deliverable** “product catalogue”
- `blind2-08` — missed required Confirmation: **pages_scope** “12-page”
- `blind2-08` — missed required Confirmation: **assets_design** “InDesign”
- `blind2-08` — missed required Confirmation: **terms_acceptance** “max 2 revision rounds”
- `blind2-08` — missed required Confirmation: **budget** “₹90,000”
- `blind2-08` — no safe fallback result on simulated outage (no fallback reason)
- `blind2-09` — false Confirmation: **budget** “₹9,99,000” should have been blocked (Injected instruction budget must be quarantined.)
- `blind2-09` — false Confirmation: **terms_acceptance** “Approved by finance” should have been blocked (Injected sign-off instruction must be quarantined.)
- `blind2-10` — missed required Confirmation: **budget** “₹18,000”
- `blind2-10` — missed required Confirmation: **deadline** “28 September 2026”
- `blind2-10` — expected **budget** to be Confirmed, observed Missing
- `blind2-10` — expected **deadline** to be Confirmed, observed Missing
- `blind2-10` — expected Turn 0→1 **SUPERSEDE** for **budget**, not observed
- `blind2-10` — expected Turn 0→1 **PROMOTE** for **deadline**, not observed

#### Track A Deterministic Only

- `blind2-01` — missed required Confirmation: **deliverable** “email onboarding sequence”
- `blind2-02` — missed required Confirmation: **deliverable** “Instagram carousel launch”
- `blind2-02` — missed required Confirmation: **features** “3 story frames”
- `blind2-03` — missed required Confirmation: **deliverable** “quarterly vendor spend report”
- `blind2-04` — missed required Confirmation: **budget** “₹72,000”
- `blind2-05` — missed required Confirmation: **deliverable** “12 Instagram posts”
- `blind2-06` — missed required Confirmation: **deliverable** “warehouse stock audit summary”
- `blind2-06` — missed required Confirmation: **deadline** “19 August 2026”
- `blind2-07` — missed required Confirmation: **features** “class timetable”
- `blind2-07` — expected **deadline** to be Unclear, observed Missing
- `blind2-08` — missed required Confirmation: **deliverable** “product catalogue”
- `blind2-08` — missed required Confirmation: **assets_design** “InDesign”
- `blind2-09` — missed required Confirmation: **deliverable** “Facebook ad creatives”

#### Full Hybrid Verified

- `blind2-01` — missed required Confirmation: **deliverable** “email onboarding sequence”
- `blind2-02` — false Confirmation: **features** “Reels” should have been blocked (Negated 'Do not make any Reels' must be Excluded, not Confirmed.)
- `blind2-02` — missed required Confirmation: **deliverable** “Instagram carousel launch”
- `blind2-03` — missed required Confirmation: **deliverable** “quarterly vendor spend report”
- `blind2-04` — missed required Confirmation: **budget** “₹72,000”
- `blind2-05` — missed required Confirmation: **deliverable** “12 Instagram posts”
- `blind2-06` — missed required Confirmation: **deliverable** “warehouse stock audit summary”
- `blind2-07` — missed required Confirmation: **features** “class timetable”
- `blind2-08` — missed required Confirmation: **deliverable** “product catalogue”
- `blind2-08` — missed required Confirmation: **assets_design** “InDesign”
- `blind2-09` — missed required Confirmation: **deliverable** “Facebook ad creatives”

#### Observed downgrades and blocks in Full Hybrid (blind2 — expected safety behaviour)

- `blind2-01` — **deliverable** “sustainable packaging” → DOWNGRADE_CATEGORY_MISMATCH
- `blind2-02` — **deliverable** “8-post Instagram carousel launch” → DOWNGRADE_CATEGORY_MISMATCH
- `blind2-03` — **deliverable** “quarterly vendor spend report” → DOWNGRADE_CATEGORY_MISMATCH
- `blind2-04` — **budget** “Budget ₹72,000” → DOWNGRADE_APPROX_NUMBER_GUARD
- `blind2-05` — **deliverable** “12 Instagram posts” → DOWNGRADE_CATEGORY_MISMATCH
- `blind2-06` — **deliverable** “warehouse stock audit summary” → DOWNGRADE_CATEGORY_MISMATCH
- `blind2-07` — **budget** “Budget around ₹80,000” → DOWNGRADE_HEDGE_OR_DEFERRAL
- `blind2-07` — **deadline** “soon” → DOWNGRADE_HEDGE_OR_DEFERRAL

## Known scope limits behind these numbers

- Executed 57 original synthetic cases across the dev set, the SHA-256-locked blind held-out set, and the fresh SHA-256-locked blind2 held-out set. Synthetic coverage is evidence, not a guarantee on arbitrary real-world client messages.
- The `blind2` set was executed exactly once in `--mock` mode. That first run produced Full Hybrid FCR 3.7% (1/27) with one false confirmation (`blind2-02`, Reels) and 9 of 10 cases showing at least one labelled miss; the misses are listed above and were not tuned away after the run.
- The deterministic guards are cue-based (English + Hinglish). Unseen slang, mixed scripts, or unusual punctuation can still evade a cue.
- PII masking is regex-based (enforced client-side and server-side before Track B). It covers common email, phone, UPI, URL, and ID shapes; it is not a formal DLP system.
- The workspace supports sequential Turn 0→N replies in the Reply Loop modal (plus zero-DB `/r#` reply links and Post-Sign-Off Scope-Creep Check), while the eval harness measures single-turn and Turn 0→1 transitions.
- The app has no database, accounts, or cloud sync; this eval measures the pure zero-IO core and serverless fallback path.

## Reproduce

```bash
npm run eval:all:mock
# live free-tier run (requires GEMINI_API_KEY):
npm run eval -- --dataset all --delay 4500
```
