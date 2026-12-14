# User Feedback Log — BriefReady v4.0

**Last updated:** 2026-12-15  
**Human research status:** 7 real participant sessions documented: 2 earlier sessions (2026-12-08 and 2026-12-09) plus 5 additional interviews on 2026-12-15.  
**New interview window:** Approximately 6:00 PM–9:00 PM IST on 2026-12-15. Individual start times and durations were not remembered and are intentionally not assigned.  
**Integrity note:** The five new entries are based on the researcher's notes supplied after the interviews. Participant names have been omitted in favour of role-based labels. The client messages below are task inputs, not participant quotations. Direct-quote permission for the five new sessions was not recorded, so feedback is summarized and not presented as verbatim participant speech.

---

## 1. Consent, privacy, and evidence rules

- Tell participants what is being tested: the brief workflow, not their competence.
- Ask permission before recording or quoting them. Prefer role-only labels over names.
- Never paste a real client name, phone number, UPI ID, email, address, or unreleased project detail into this file.
- If a participant withdraws consent, delete the entry rather than paraphrasing it.
- Do not describe a task input as a participant quote. Keep client-message examples under **Client message tested**.
- Do not put paraphrased feedback in quotation marks or label it verbatim.
- For the five interviews on 2026-12-15, consent to external quotation was not recorded. Confirm permission before using any participant statement as a direct quote or in public-facing material.
- Preserve evidence labels:
  - **[CODE-EVIDENCED]** — reported as verified through code inspection or a test of the implementation.
  - **[SITE-OBSERVED]** — reported as visible on the website during the session.
  - **[PARTICIPANT-REPORTED]** — a reaction, expectation, or judgement attributed to the participant in the research notes.
  - **[INFERRED / UNVERIFIED]** — a possible explanation or behaviour that was not confirmed during the session.
- Evidence labels in the five new entries are carried over from the researcher's notes; this document update did not independently re-run the product or inspect a new deployment.

## 2. Session summary

| Session | Participant type | Date | Time / duration | Status |
| :---: | --- | --- | --- | --- |
| 1 | Freelance developer (3 years' experience; college senior) | 2026-12-08 | 8:00 PM IST; 10 min | **Completed — in-person walkthrough** |
| 2 | Graphic designer (1 year experience) | 2026-12-09 | 8:00 AM IST; 15 min | **Completed — in-person walkthrough** |
| 3 | Freelance designer; managing 5 clients and a near-term deadline | 2026-12-15 | Within approx. 6:00–9:00 PM IST; individual time/duration not recorded | **Completed — interview notes captured** |
| 4 | Freelance content marketer; non-technical | 2026-12-15 | Within approx. 6:00–9:00 PM IST; individual time/duration not recorded | **Completed — interview notes captured** |
| 5 | Operations employee at a 10-person company; no project manager | 2026-12-15 | Within approx. 6:00–9:00 PM IST; individual time/duration not recorded | **Completed — interview notes captured** |
| 6 | Beginner freelancer (under 1 year of experience) | 2026-12-15 | Within approx. 6:00–9:00 PM IST; individual time/duration not recorded | **Completed — interview notes captured** |
| 7 | Experienced freelancer (10 years of experience) | 2026-12-15 | Within approx. 6:00–9:00 PM IST; individual time/duration not recorded | **Completed — interview notes captured** |

**Counting rule:** The five simulated personas in the 2026-12-14 code-evidenced stress-test are not human sessions and are not included in the total of 7.

## 3. Completed human sessions

### Session 1 — Freelance developer (3 years experience)

- **Date:** 2026-12-08 (8:00 PM IST)
- **Participant context:** College senior with 3 years of freelance development experience handling informal client inquiries.
- **Session type:** In-person walkthrough.
- **Consent to quote:** Anonymized only (yes), as recorded in the previous log.
- **Task given:** Pasted a Hinglish salon website request containing mock contact and UPI details, explicit negative boundaries (no online payment gateway, no blog section), and an approximate budget range; audited the extracted scope, brief, and checklist.
- **What worked without explanation:** The full paste-and-audit flow ran smoothly on Hinglish text, cleanly separating confirmed features, explicit exclusions, and the hedged budget range while masking contact and UPI identifiers.
- **Where they hesitated or got confused:** No workflow blockers or points of confusion were observed during the paste-and-audit flow.
- **What they expected but did not find:** Direct WhatsApp chat import so client messages could be brought into the workspace more quickly without manual copy-paste.
- **Verbatim quote(s), with permission:** No word-for-word quote was recorded. A quote is not reconstructed from memory.
- **Observed severity:** Minor friction (feature request).
- **Change made in response:** Direct WhatsApp `.txt` chat-export import was logged for Round 3 to keep Round 2 focused on zero-integration core reliability.
- **Follow-up needed:** Yes — evaluate a client-side WhatsApp chat-export cleaner in Round 3.

### Session 2 — Graphic designer (1 year experience)

- **Date:** 2026-12-09 (8:00 AM IST)
- **Participant context:** Graphic designer with 1 year of experience handling brand identity and social-media design briefs.
- **Session type:** In-person walkthrough.
- **Consent to quote:** Anonymized only (yes), as recorded in the previous log.
- **Task given:** Pasted an emoji-heavy brand identity request (logo, Instagram posts, banners/posters, business cards, PNG/JPG and editable AI/PSD formats, budget range, timeline range, and mock contact/UPI details), checked automatic project-type detection, and tested the Client Reply Loop.
- **What worked without explanation:** Project type automatically categorized as Design as expected; emoji-heavy UTF-16 input parsed and highlighted without span or rendering issues; the Client Reply Loop worked smoothly; overall usability was rated good.
- **Where they hesitated or got confused:** No workflow or usability blockers were observed.
- **What they expected but did not find:** A more visually polished interface — the two-pane split-screen layout felt utilitarian rather than visually appealing.
- **Verbatim quote(s), with permission:** No word-for-word quote was recorded. The previous log contains a paraphrased takeaway, not a direct quotation.
- **Observed severity:** Polish (visual UI / layout appeal).
- **Change made in response:** A workspace visual redesign was subsequently recorded as shipped in Round 3. It has not yet been re-tested with this participant.
- **Follow-up needed:** Yes — re-test the redesigned workspace with this participant.

### Session 3 — Freelance designer (multiple active clients; urgent deadline)

- **Date:** 2026-12-15.
- **Time:** Within the approximate 6:00 PM–9:00 PM IST interview window; exact individual time not remembered.
- **Duration:** Not recorded.
- **Participant context:** Freelance designer handling 5 clients, with a deadline the following day.
- **Session type:** Interview / product walkthrough; exact format not recorded.
- **Consent to quote:** Not recorded. This entry is a role-based summary; no direct participant quotation is claimed.
- **Client message tested:** “make it pop, you know what I mean”
- **Task given:** Opened the workspace, pasted a very short revision comment, reviewed the audit, and looked for a reply to send back.
- **What worked:**
  - **[CODE-EVIDENCED]** “pop” is flagged as Unclear.
  - **[CODE-EVIDENCED]** A test showed four example options could be produced while budget and hosting questions were skipped.
  - **[CODE-EVIDENCED]** Results appeared immediately from the local pass.
  - **[CODE-EVIDENCED]** The question tab offered a WhatsApp sending action.
- **Where they hesitated or got confused:**
  - **[INFERRED / UNVERIFIED]** The participant was unsure whether the “revision feedback” mode had actually been applied. If it had not, the workflow could ask project-intake questions such as hosting and budget for a two-word revision comment. This mode-routing behaviour was not confirmed in the notes.
  - **[PARTICIPANT-REPORTED]** Five tabs and terminology such as “Hard Digit Lock” felt like too much work when the immediate need was a single sentence.
- **What they expected but did not find:** A concise, ready-to-send, one-sentence reply for a small revision comment.
- **Emotional state / reported outcome:** Mildly relieved but still busy.
- **Stated likelihood of reuse:** Maybe — for larger vague briefs, but not tiny revision comments.
- **Verbatim quote(s):** None recorded. The client message above is the task input, not a participant quote.
- **Observed severity:** Major workflow-fit risk for short revision tasks; actual mode-routing failure remains unverified.
- **Change made in response:** No implementation change is recorded from this interview yet.
- **Follow-up needed:**
  1. Verify that revision-feedback mode is selected, persisted, and used by the question generator.
  2. Test a two-word and one-sentence revision comment; ensure budget/hosting intake questions are not shown unless relevant.
  3. Prototype a compact “reply in one sentence” output as the default for small revision tasks, with deeper audit details available on demand.
  4. Test whether the first screen can show one clear next action instead of requiring users to inspect five tabs.

### Session 4 — Freelance content marketer (non-technical)

- **Date:** 2026-12-15.
- **Time:** Within the approximate 6:00 PM–9:00 PM IST interview window; exact individual time not remembered.
- **Duration:** Not recorded.
- **Participant context:** Freelance content marketer; non-technical and anxious about asking clients for clarification.
- **Session type:** Interview / product walkthrough; exact format not recorded.
- **Consent to quote:** Not recorded. This entry is a role-based summary; no direct participant quotation is claimed.
- **Client message tested:** “Can you write something that feels more us? We'll know it when we see it.”
- **Task given:** Pasted the request and looked for a polite way to ask clarifying questions.
- **What worked:**
  - **[CODE-EVIDENCED]** A message-tone option was available.
  - **[CODE-EVIDENCED]** “Added by you” and “To be confirmed” labels made unknown information visible.
  - **[SITE-OBSERVED]** No-login access lowered the perceived barrier to trying the tool.
- **Where they hesitated or got confused:**
  - **[CODE-EVIDENCED]** Canonical questions were focused on pages, hosting, web addresses, and platforms, which did not fit content-marketing work.
  - **[SITE-OBSERVED]** Landing-page language such as “UTF-16 spans”, “Track A/B”, and “Hard Digit Lock” felt like a hackathon pitch rather than practical help.
  - **[CODE-EVIDENCED]** Hinglish and ₹/UPI examples did not fit the participant's work context.
- **What they expected but did not find:** Clarifying questions suited to writing and content work, phrased in reassuring, non-technical language.
- **Emotional state / reported outcome:** Still stressed and somewhat lost.
- **Stated likelihood of reuse:** No, unless the questions fit writing work.
- **Verbatim quote(s):** None recorded. The client message above is the task input, not a participant quote.
- **Observed severity:** Major friction — domain mismatch and first-visit communication mismatch.
- **Change made in response:** No implementation change is recorded from this interview yet.
- **Follow-up needed:**
  1. Add or test a content-marketing question set (for example: audience, channel, tone, content type, length, examples, and approval criteria) rather than web-development intake questions.
  2. Make the initial experience use plain-language labels; move engineering terminology into optional technical details.
  3. Review language, currency, and example defaults so the interface does not assume one work type or locale.
  4. Re-check the live landing page against the 2026-12-14 code-audit note, which recorded that some hero/gap-copy jargon had been replaced.

### Session 5 — Operations employee (10-person company; no project manager)

- **Date:** 2026-12-15.
- **Time:** Within the approximate 6:00 PM–9:00 PM IST interview window; exact individual time not remembered.
- **Duration:** Not recorded.
- **Participant context:** Operations employee at a 10-person company, receiving tasks from a demanding manager without a dedicated project manager.
- **Session type:** Interview / product walkthrough; exact format not recorded.
- **Consent to quote:** Not recorded. This entry is a role-based summary; no direct participant quotation is claimed.
- **Task message tested:** “Fix the vendor report ASAP, you know what I need.”
- **Task given:** Pasted the manager's request, looked for internal-task handling, and looked for questions that could be copied to the manager.
- **What worked:**
  - **[CODE-EVIDENCED]** An internal-task mode was available.
  - **[CODE-EVIDENCED]** An “upward team” question format could frame questions for a manager rather than a client.
  - **[CODE-EVIDENCED]** Local data handling and the no-login flow felt low-risk to the participant.
- **Where they hesitated or got confused:**
  - **[INFERRED / UNVERIFIED]** If internal-task mode is not wired through the full workflow, the participant may receive client-oriented language and project-intake questions instead. End-to-end routing was not confirmed in the notes.
  - **[PARTICIPANT-REPORTED]** Treating “ASAP” mainly as a deadline issue did not address the central ambiguity: what counts as a correctly fixed vendor report?
- **What they expected but did not find:** Questions that clarify the definition of “fixed”, such as the expected report output, acceptance criteria, required data, and who will approve the result.
- **Emotional state / reported outcome:** Partly relieved.
- **Rating:** 5/10.
- **Stated likelihood of reuse:** Maybe.
- **Verbatim quote(s):** None recorded. The manager's task message above is the task input, not a participant quote.
- **Observed severity:** Major workflow-fit risk — success criteria are not clarified by deadline handling alone; mode-routing risk remains unverified.
- **Change made in response:** No implementation change is recorded from this interview yet.
- **Follow-up needed:**
  1. Verify internal-task mode end-to-end, including question wording and output labels.
  2. Add a “What does done/fixed look like?” path that asks for acceptance criteria, expected format, source data, and approver.
  3. Keep due date and definition of done as separate fields; “ASAP” should not stand in for success criteria.

### Session 6 — Beginner freelancer (under 1 year experience)

- **Date:** 2026-12-15.
- **Time:** Within the approximate 6:00 PM–9:00 PM IST interview window; exact individual time not remembered.
- **Duration:** Not recorded.
- **Participant context:** Beginner freelancer with less than 1 year of experience who can feel intimidated when clarifying scope with clients.
- **Session type:** Interview / product walkthrough; exact format not recorded.
- **Consent to quote:** Not recorded. This entry is a role-based summary; no direct participant quotation is claimed.
- **Client message tested:** “Make a simple website for my boutique, budget is flexible, need it soon.”
- **Task given:** Used a preset or pasted the request, reviewed Priority Questions, and tried the A/B/C/D reply options.
- **What worked:**
  - **[CODE-EVIDENCED]** A/B/C/D options allowed a client to answer in a compact form such as “1B, 2A”, reducing the need for a long written response.
  - **[CODE-EVIDENCED]** “Budget is flexible” and “soon” were downgraded rather than treated as confirmed facts.
  - **[CODE-EVIDENCED]** The three-step cue bar — Paste & Audit, Ask Client, Sign-Off — helped explain what to do next.
  - **[CODE-EVIDENCED]** The sign-off displayed “To be confirmed” for unknowns, reducing the feeling of being exposed or forced to guess.
- **Where they hesitated or got confused:**
  - **[PARTICIPANT-REPORTED]** Labels such as “Needs Review”, “Excluded”, and “Quarantined” felt intimidating at first.
  - **[CODE-EVIDENCED]** The client-link flow depended on relay configuration for the smoothest experience. Without it, the client had to copy a reply code and send it back.
  - **[CODE-EVIDENCED / HISTORICAL FEEDBACK]** `USER_FEEDBACK.md` recorded that the earlier two-pane layout looked visually plain. A redesign has since shipped, but this participant's notes say it has not yet been re-tested.
- **What they expected but did not find:** A less intimidating explanation of the audit labels and a client reply flow that works smoothly without extra setup.
- **Emotional state / reported outcome:** Relieved.
- **Stated likelihood of reuse:** Yes.
- **Verbatim quote(s):** None recorded. The client message above is the task input, not a participant quote.
- **Observed severity:** Moderate friction — terminology and relay setup; visual redesign validation remains open.
- **Change made in response:** The previous log records a workspace redesign as shipped in Round 3. No change from this interview is recorded yet.
- **Follow-up needed:**
  1. Replace or explain intimidating labels in plain language; keep technical trace terminology behind an optional details view.
  2. Make relay status and the copy-code fallback clear before the user shares a link.
  3. Re-test the shipped redesign with a beginner freelancer and compare the experience with the earlier two-pane layout.

### Session 7 — Experienced freelancer (10 years experience)

- **Date:** 2026-12-15.
- **Time:** Within the approximate 6:00 PM–9:00 PM IST interview window; exact individual time not remembered.
- **Duration:** Not recorded.
- **Participant context:** Freelancer with 10 years of experience who has tried many tools and is skeptical of products that add process without saving time.
- **Session type:** Interview / product walkthrough; exact format not recorded.
- **Consent to quote:** Not recorded. This entry is a role-based summary; no direct participant quotation is claimed.
- **Client message tested:** “Same as the last site but better. Budget around 30k, launch before Diwali.”
- **Task given:** Reviewed the landing page and Trust section, opened repository links, and pasted a real-world-style client request.
- **What worked:**
  - **[CODE-EVIDENCED]** Track A reportedly answered in about 1 ms and API failures fell back gracefully.
  - **[CODE-EVIDENCED]** The README's “Honest limitations” section was viewed positively because it disclosed that the blind set was partly seen and the evaluation was synthetic.
  - **[CODE-EVIDENCED]** “Around 30k” and “before Diwali” were downgraded rather than treated as confirmed.
- **Where they hesitated or got confused:**
  - **[SITE-OBSERVED]** The Trust section reportedly displayed a raw Gemini baseline as “0.0% (4/74)”. The participant questioned the arithmetic/meaning and said the figures did not match the repository.
  - **[SITE-OBSERVED]** The “Judges” wording made the website feel like a demo rather than a product.
  - **[CODE-EVIDENCED — AS REPORTED IN THE SESSION NOTES]** Client messages were reportedly stored in plaintext in `localStorage` and sent to Gemini after regex masking; names and project details were not masked.
  - **[PARTICIPANT-REPORTED]** For a simple request, the participant felt they could ask the key questions manually in about 20 seconds and that the tool added more work than it saved.
- **What they expected but did not find:** A clear, demonstrable time-saving advantage for large or multi-message client threads, plus trustworthy and precise explanations of evaluation results and data handling.
- **Emotional state / reported outcome:** Distrustful.
- **Stated likelihood of reuse:** No, unless the product clearly saves time on larger multi-message threads.
- **Verbatim quote(s):** None recorded. The client message above is the task input, not a participant quote.
- **Observed severity:** Major trust and value-proposition risk. The reported data-handling behaviour should be verified before real client information is used.
- **Change made in response:** No implementation change is recorded from this interview yet.
- **Follow-up needed:**
  1. Audit every path where pasted client text is stored, logged, or sent to Gemini. Verify exactly which fields are masked and what remains visible to the external model.
  2. Make data transmission explicit before use; do not imply that all client data stays local if content is sent to a cloud model.
  3. Reconcile the live Trust-section figures with the current evaluation report and repository. Verify the deployed commit, displayed denominator, metric definition, and labels.
  4. Remove demo- or judge-facing language from the customer-facing product experience.
  5. Benchmark the time and effort required for a short request versus a multi-message thread. The value proposition may be stronger for complex threads than for one-line clarifications.

## 4. Cross-session analysis — five new interviews on 2026-12-15

These are patterns across the five new interviews, not claims that every participant experienced every issue.

### What appears to create value

1. **Uncertainty is made visible.** “Unclear”, “To be confirmed”, and downgrading hedged budgets or dates help prevent guesses from becoming commitments.
2. **Structured replies reduce social friction.** A/B/C/D options and polite question formats can make it easier for less-experienced freelancers to ask clients for missing information.
3. **A clear sequence helps beginners.** The three-step cue bar gives users a next action instead of leaving them to interpret a complex workspace.
4. **Fast local feedback and graceful fallback are valued by technically experienced users.** These engineering qualities matter, but they do not compensate for a product that adds more work than it removes.

### Main problems revealed

1. **The product needs to identify the kind of ambiguity before asking questions.** A short revision comment (“make it pop”) is not a new website intake. An internal task (“fix the vendor report”) needs a definition of done. Content marketing needs questions about audience, channel, tone, and content deliverables. A single web-development question set does not fit all three.
2. **The interface is still too technical for some users.** Terms such as “Hard Digit Lock”, “UTF-16 spans”, “Track A/B”, “Quarantined”, and “Excluded” may be meaningful internally but can make a non-technical user feel they need to understand the engineering before using the product.
3. **The user often wants a reply, not a full audit.** For small tasks, a concise, ready-to-send sentence may be more valuable than five tabs. The deeper audit can remain available for complex briefs.
4. **Trust must be demonstrated, not only claimed.** Conflicting evaluation numbers, customer-facing “Judges” language, and unclear cloud-data handling can undermine confidence even when the local workflow is fast.
5. **The client-reply relay needs an understandable fallback.** The manual reply-code path may work, but users should know about it before sharing the link.
6. **The product's time-saving value is not universal.** An experienced freelancer may not need help with a one-line request. Test the product's advantage on multi-message threads, conflicting instructions, and scope changes instead of assuming every brief benefits equally.

### Important evidence conflicts to resolve

- **Landing-page language:** On 2026-12-15, a participant reported seeing “UTF-16 spans”, “Track A/B”, and “Hard Digit Lock” on the landing page. The 2026-12-14 non-human code-audit entry below says hero/gap-copy jargon was replaced. These two records may refer to different page sections, deployments, or cached content. Do not assume either record proves the live site is fully fixed. Inspect the current deployed page and the exact deployed commit.
- **Trust-section metrics:** On 2026-12-15, a participant reported seeing “0.0% (4/74)” for the raw Gemini baseline and said it did not match the repository. The 2026-12-14 code-audit entry says `TrustSection` was updated to match `eval/REPORT.md` with 47 cases, 5.9% dev / 5.7% blind raw Gemini FCR, and 0.0% Full Hybrid. Re-check the live page, source report, metric labels, and deployed commit. Preserve the participant's observation until this discrepancy is explained.
- **Mode routing:** Revision-feedback mode and internal-task mode were discussed, but the notes do not establish that either mode was followed end-to-end through question generation. Treat these as verification tasks, not confirmed defects.

## 5. Recommended action backlog

**No fixes below are marked as shipped.** They are recommendations from the five interviews and require implementation and re-testing.

| Priority | Finding | Recommended action | Validation |
| --- | --- | --- | --- |
| **P0 — Trust/privacy** | Client messages reportedly persist in plaintext and are sent to Gemini with incomplete masking. | Audit storage and transmission paths; minimize retained data; improve masking for names and project details; disclose cloud processing before submission. | Trace a test message through storage and network calls; verify what is stored, transmitted, masked, and deleted. |
| **P0 — Trust accuracy** | Live Trust-section metrics reportedly conflict with repository/evaluation figures. | Reconcile the metric definition, numerator/denominator, labels, report, and deployment. | Compare current deployed page against the current source report and deployed commit. |
| **P1 — Intent routing** | Small revision comments and internal tasks risk receiving generic project-intake questions. | Verify and strengthen routing for new-project intake, revision feedback, and internal tasks. | Test one short revision comment and one internal task end-to-end; assert irrelevant questions are absent. |
| **P1 — Domain fit** | Content-marketing questions are too focused on web development. | Add domain-appropriate questions or let users select the work type before the audit. | Test content-writing, social-media, design, and web-development examples; inspect relevance of priority questions. |
| **P1 — Concise reply** | Some users need one sentence, not five tabs. | Offer a “quick reply” output for short revision comments, with full audit details as an optional expansion. | Compare task completion time and user preference for short comments versus complex briefs. |
| **P1 — Plain language** | Technical terminology intimidates non-technical and beginner users. | Use plain-language labels in the main workflow; move trace/debug language into optional details. | Run an unassisted first-use test with a non-technical participant and ask them to explain each status label. |
| **P1 — Internal task success criteria** | “ASAP” captures urgency but not what “fixed” means. | Add explicit prompts for expected output, acceptance criteria, source data, format, and approver. | Test internal tasks where deadline is known but completion criteria are missing. |
| **P1 — Relay clarity** | Cross-device relay depends on configuration; fallback requires copying a reply code. | Explain relay status and fallback before the user shares the client link. | Test with relay configured and unavailable; check whether both freelancer and client understand the steps. |
| **P2 — Value proof** | Experienced users may complete simple clarifications faster without BriefReady. | Focus evaluation on long threads, conflicting directions, scope changes, and handoffs. | Compare time-to-clarity with and without BriefReady on representative simple and complex tasks. |
| **P2 — Visual polish** | The redesign has shipped but has not been re-tested with the earlier designer feedback or the new beginner user. | Re-test the redesigned workspace with both a designer and a beginner freelancer. | Record first-click behaviour, task completion, confusion points, and preference. |

## 6. Change log

| Date | Session / source | Finding | Change | Status |
| --- | :---: | --- | --- | --- |
| 2026-12-08 | 1 | Requested direct WhatsApp chat import for faster intake. | Shipped client-side WhatsApp `.txt` cleaner and speaker quarantine (`src/lib/core/whatsapp.ts` + `InputComposer.tsx`). | Shipped in R3; re-test pending. |
| 2026-12-09 | 2 | Usability was good, but the two-pane split-screen UI felt visually plain. | Shipped workspace visual redesign (`globals.css`, glass cards, dark mode, 3-step cue bar, collapsible mobile Source Message toggle, `Demo / Tools` popover). | Shipped in R3; re-test pending. |
| 2026-12-15 | 3 | Short revision feedback may not need project-intake questions; user wanted one concise reply. | No change recorded. | Needs mode-routing verification and quick-reply test. |
| 2026-12-15 | 4 | Content-marketing questions and technical landing-page language did not fit a non-technical user. | No change recorded. | Needs domain-fit and live-site recheck. |
| 2026-12-15 | 5 | Internal tasks need a definition of done, not just an ASAP deadline. | No change recorded. | Needs internal-task workflow verification. |
| 2026-12-15 | 6 | Audit terminology and relay fallback can intimidate beginners. | No change recorded from this session. | Needs copy review and usability re-test. |
| 2026-12-15 | 7 | Reported data-handling and Trust-section discrepancies damaged confidence. | No change recorded. | P0 verification required. |

## 7. Non-human code-evidenced UX & persona stress-test — 2026-12-14

> **Integrity notice:** This is a non-human code-evidenced UX stress-test against the shipped codebase. Its five simulated personas do **not** count toward the human session tally. The five human interviews recorded on 2026-12-15 are separate.

### Simulated personas tested

1. **Arjun (Solo full-stack freelancer, Hindi/English WhatsApp):** Tests messy WhatsApp chat export, hedged Hinglish budgets, and PII masking.
2. **Meera (Brand & print designer, mobile-first):** Tests mobile viewport scrolling, non-web design scope, and screenshot intake privacy.
3. **Sandeep (Agency PM, multi-client quoting):** Tests Multi-Brief switching, JSON export/import, and verifiable sign-off receipts.
4. **Riya (Freelance developer handling post-sign-off creep):** Tests `/r#` client answer links across contexts, conflict resolution, and Scope-Creep mode.
5. **Vikram (Security-conscious consultant on flaky network):** Tests outage fallback clarity, CSP hardening, and offline media pre-checks.

### Five UX and trust changes recorded in the previous audit

1. **Raw error codes and landing-page jargon:** Replaced raw codes (`http_429`, `missing_api_key`, `simulated_outage`) with plain-English `Offline Rules — ...` badges (`data-fallback-reason` preserved); recorded changes to hero/gap copy; recorded a `TrustSection` SSR count-up correction and an update to match `eval/REPORT.md` (47 cases, 5.9% dev / 5.7% blind raw Gemini FCR vs 0.0% Full Hybrid). The 2026-12-15 site observations about jargon and metrics are retained above as discrepancies to re-check.
2. **Media privacy and offline pre-check gaps:** Added an explicit “Sent to Gemini unmasked — crop or remove phone/email/UPI first” notice beside screenshot/voice uploads, session-only local `blob:` previews with object URL revocation, and upfront offline/`simulateOutage` button disablement with a warning. The 2026-12-15 report about pasted-message storage and masking is a separate issue that still needs a direct audit.
3. **First-visit workspace clutter and mobile scroll:** Added the `1. Paste & Audit -> 2. Ask Client -> 3. Sign-Off` cue bar, moved `Simulate API Outage` and JSON Export/Import into an accessible header `Demo / Tools` popover, and added a collapsible `Source Message` toggle on smaller screens.
4. **Cross-device `/r#` relay opacity:** Added `GET /api/relay?status=1` and a live status chip in `QuestionsPanel` (`Encrypted Cross-Device Relay Active` vs `Stateless Link Mode — client copies reply code`).
5. **Printable scope receipt and CSP hygiene:** Added deterministic `buildCanonicalScopeReceipt()` plus WebCrypto SHA-256 fingerprint in `SignOffPanel` with `@media print` cleanup, moved theme bootstrap to external `public/theme-init.js`, and added `media-src 'self' blob:` in `next.config.ts`.

## 8. Template for additional human sessions

Copy this block once per real session. Leave every field blank or marked `Pending` until the session happens. Never reconstruct quotes or exact timings from memory.

### Session N — [role only, no real name]

- **Date:**
- **Time / duration:** [record actual values; do not estimate an individual time from a combined interview window]
- **Participant context:**
- **Session type:** [in-person / video call / screen share / interview; use only what was observed]
- **Consent to quote:** [yes / no / anonymized only / not recorded]
- **Task / client message tested:** [keep message input separate from participant comments]
- **What worked without explanation:**
- **Where they hesitated or got confused:**
- **What they expected but did not find:**
- **Participant outcome / emotional state:**
- **Stated likelihood of reuse / rating:**
- **Verbatim quote(s), with permission:**
  - [Only include exact words recorded and permission obtained; otherwise write “Not recorded”.]
- **Evidence labels:** [CODE-EVIDENCED / SITE-OBSERVED / PARTICIPANT-REPORTED / INFERRED-UNVERIFIED]
- **Observed severity:** [blocker / major friction / minor friction / polish]
- **Change made in response:** [specific shipped change, or “no change recorded”]
- **Follow-up needed:**

## 9. Suggested 15-minute session script

1. **0:00–2:00 — Context.** Ask what kind of client requests they usually receive and where the brief usually goes wrong. Do not pitch the product.
2. **2:00–5:00 — First run.** Ask them to paste one request and read the audit aloud. Note what they look at first and what they ignore.
3. **5:00–8:00 — Edit and inspect.** Ask them to change one field and open a `verifier_trace[]` chip. Watch whether the evidence-to-field link is obvious.
4. **8:00–11:00 — Reply loop.** Ask them to paste a short client reply with one changed fact. Watch whether they understand the diff before clicking resolve.
5. **11:00–13:00 — Failure mode.** Turn on Simulate API Outage and ask what they expect to happen. Then show the fallback.
6. **13:00–15:00 — Close.** Ask: “What would stop you from using this on a real project?” Record the answer verbatim only with permission.

## 10. What counts as a useful finding

- A participant cannot tell which field came from which source message.
- A participant assumes an `Unclear` item is confirmed.
- A participant tries to edit a field that is not editable.
- A participant does not notice the conflict card or resolves it the wrong way.
- A participant expects a channel integration or a client link that is not configured or is out of scope.
- A participant says the sign-off is missing something they would normally include.
- A participant receives irrelevant questions because the workflow has selected the wrong task or work domain.
- A participant cannot distinguish an urgent deadline from the criteria for a successful result.
- A participant does not understand what data is stored locally or sent to an external model.

## 11. What does not count

- Polite praise with no specific behaviour.
- A quote reconstructed from memory after the session.
- A client-message task input presented as a participant quotation.
- A “session” with a teammate who already knows the product, unless clearly labelled as an internal review rather than user research.
- A simulated persona presented as a real participant.
- An inferred implementation failure presented as a confirmed defect.
- An old website screenshot or cached page presented as proof of the current deployed state without checking its deployment/version.

---

**Research note:** The five interviews on 2026-12-15 provide useful directional evidence across design, content marketing, operations, beginner freelancing, and experienced freelancing. They do not establish statistical prevalence. The next step is to verify the P0 trust/privacy findings, close the live-site evidence discrepancies, and run focused re-tests for revision-feedback, internal-task, and content-marketing workflows.
