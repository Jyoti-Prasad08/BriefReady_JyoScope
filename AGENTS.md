<!-- 
<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# BriefReady v3.0 — Agent Rules
- Current shipped v3.0 scope: pure zero-IO v3.0 modules (`whatsapp.ts`, `riskRadar.ts`, `tension.ts`, `scopeCreep.ts`, `clientLink.ts`, `i18n.ts`), zero-DB `/r#` 1-click client answer links (`#reply=` auto-open), Multi-Brief drawer + JSON export/import, deterministic Milestones/Invoice draft, Voice dictation, `/api/intake-image` OCR, EN/Hinglish locale (default `"en"`), sequential Turn 0→N reply loop, dark mode, and Playwright E2E suites (`e2e/smoke.spec.ts`, `e2e/real-api.spec.ts`, `e2e/faults-and-r3.spec.ts`).
- Zero over-engineering: no DB, no auth, no extra npm packages, no animation libs, no public `/share#` brief viewer, no Question Critic.
- Pure zero-IO core: `src/lib/core/` must NEVER import react, next, DOM/window/localStorage, fetch, `node:*`, or `@google/genai`.
- Untrusted LLM invariant: nothing becomes "Confirmed" without `verifyRequirement()` + `assertSafetyInvariants()`. Target FCR: 0.0%.
- Exact span invariant: every Confirmed/Excluded item has `[startChar, endChar]` matching `rawSource.slice(startChar, endChar)`.
- PII offset invariant: Track B receives maskedText only (re-masked client-side and server-side via `maskWithOffsetMap()`); project all returned spans back to rawSource via `projectMaskedSpanToRaw()`.
- Zod v4 + Gemini contract: use native `z.toJSONSchema()` passed to `config.responseJsonSchema` (NEVER `zod-to-json-schema`, NEVER `z.union`/`anyOf`). Model: `process.env.GEMINI_MODEL` (default `"gemini-3.5-flash-lite"`), minimal thinking, 7s timeout, max 1 Zod retry, 0 same-model retries on 429/503.
- Unresolved or Conflict Locked brief fields ALWAYS render as `"To be confirmed"`. Sign-Off (`composeSignOff()`) is 100% deterministic with zero unconfirmed defaults.
- Token discipline: read ONLY files named in the prompt; do NOT explore unrelated files, re-read unchanged files, or explain code you are about to write. Write minimal, clean code directly.
- Originality (Rule 9): use 100% original examples and test cases only.
- Gate after every phase: run `npm run typecheck && npm run check:core && npm test`. Stop if anything fails.
- Final reply format (max 8 lines): changed files, exact command output, and what was NOT built.

## Core invariants
- The brief shows only (a) the client's exact quoted words or (b) text labelled "Added by you", else "To be confirmed". Never model summaries.
- Never present an assumption as fact. If unsure: Needs Review, never Confirmed or Excluded.
- No new dependencies. `src/lib/core` stays zero-IO (`npm run check:core`).
- Write the failing test first, then the fix. Run single test files while working; `npm run verify` once at the end.
- `src/docs/SPEC.md` is the historical pre-build blueprint and may be stale. Trust code and tests.
- Never call live Gemini unless explicitly asked. Run eval offline as `npm run eval -- --mock`, then `git checkout -- eval/REPORT.md`.
- `eval/blind.json` must remain byte-for-byte unchanged (SHA-256 locked in `eval/run.ts`).
