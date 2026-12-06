
<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Rules for this repo (read before every task)

- Source of truth: docs/SPEC.md (Rule-9-safe v2 blueprint) and docs/PS.md.
  Build ONLY the Round 2 scope. Everything marked Round 3 is out of scope.
- Pure zero-IO core: src/lib/core/ must be pure TypeScript — zero React, Next.js,
  DOM, window, localStorage, fetch, @google/genai, or node:* imports.
- Untrusted LLM invariant: Nothing enters Confirmed without passing verifyRequirement()
  and assertSafetyInvariants(). Target False Confirmation Rate: 0.0%.
- Exact span invariant: Every Confirmed/Excluded item must have [startChar, endChar]
  where rawSource.slice(startChar, endChar) matches the verified quote.
- PII offset invariant: Track B only receives PII-masked text from privacy.ts; all
  returned spans MUST project back to rawSource UTF-16 offsets via projectMaskedSpanToRaw().
- Zod v4 + Gemini rules: Use Zod v4 native z.toJSONSchema() (NEVER zod-to-json-schema).
  Use @google/genai with process.env.GEMINI_MODEL (default "gemini-3.5-flash-lite"),
  temperature: 0, minimal thinking, 7s AbortController, max 1 Zod retry, 0 retries on 429/503.
- Unresolved or conflict-locked brief fields ALWAYS render as "To be confirmed".
- Zero-LLM-trust Sign-Off: composeSignOff() is 100% deterministic with zero unconfirmed defaults.
- Originality rule: Author 100% original examples, regexes, presets, and eval cases.
- After every phase run: `npm run typecheck && npm run check:core && npm test`.
  Never move on while any check is red.
- Do NOT add: databases, user auth, Question Critic lint, /share# viewer, animation libs,
  dangerouslySetInnerHTML, or extra dependencies without asking me.
- After each task, report:
  (1) files changed,
  (2) exact test output,
  (3) what you did NOT build.
