# Architecture Decisions — BriefReady v2.0 (Round 2)

These are the four trade-offs that shape Round 2. They are deliberately short: what we chose, what we rejected, and why.

## 1. Hybrid Serverless vs Pure Rules / On-Device ML

**Chosen:** A hybrid serverless pipeline.

- **Track A** is a pure, zero-IO TypeScript extractor. It runs in milliseconds, needs no network, and always produces a usable fallback.
- **Track B** uses Gemini only for language coverage, and every returned claim passes the same deterministic firewall before it can become Confirmed.
- The merge is monotonic: Track B may enrich Missing slots, but it can never upgrade a Track A `Excluded`, `Unclear`, or `Needs Review` guard.

**Rejected:** Pure regex/rules only (fast but brittle on paraphrase and Hinglish) and on-device ONNX/Transformers models (large bundle, slower cold start, still probabilistic, and unnecessary for this scope). The hybrid keeps the fast path deterministic and the probabilistic path fenced.

## 2. Paste-Reply vs External Client Form Links

**Chosen:** A paste-reply modal inside the workspace.

- The freelancer pastes the client's WhatsApp/email reply, previews `PROMOTE`, `SUPERSEDE`, and `CONFLICT_LOCK` actions, resolves conflicts in one click, and keeps edited fields protected.
- It works with the channels clients already use and needs no client account.

**Rejected (in Round 2):** A two-way client form portal (`#/a/ -> #/r/`) with links. That would require accounts, a database, link expiry, client consent, and a second UI, all outside the Round 2 cut list. It also creates a new privacy surface without improving the core proof.

> **Round 3 update:** Round 3 added stateless, zero-DB `/r#` client answer links (`src/lib/core/clientLink.ts`, `src/app/r/page.tsx`) that store open questions solely in the URL hash fragment (never sent to the server) and output a reply code pasted back into the Reply Loop modal — keeping zero database, zero accounts, and no `/share` route.

## 3. 12 Consolidated Decisions Mapping All 20 R1 Categories

**Chosen:** Collapse the 20 Round 1 requirement categories into 12 stable decision keys. Each category has exactly one home, so nothing is lost, but the user sees a shorter brief.

| # | Round 1 category | Round 2 decision |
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

**Rejected:** A 20-field brief. It duplicates questions, increases question fatigue, and makes the sign-off harder to audit. The 12 keys are the smallest set that still covers the full R1 checklist.

## 4. Zero-LLM-Trust Deterministic Sign-Off

**Chosen:** `composeSignOff()` is 100% deterministic.

- It reads only active `Confirmed` and `Excluded` requirements.
- Every unresolved decision renders as `To be confirmed`.
- The optional revisions line appears only when the user explicitly opts in.
- No LLM writes, rewrites, or fills the final sign-off.

**Rejected:** Letting the LLM "polish" the sign-off. Fluent prose is not worth an ungrounded number, an invented revision round, or a silently accepted assumption. The trade-off is a plainer document; the benefit is an auditable one.
