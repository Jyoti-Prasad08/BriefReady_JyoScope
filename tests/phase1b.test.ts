import { describe, it, expect } from "vitest";
import {
  DECISION_ORDER,
  DECISION_RUBRIC,
  getDecisionPriority,
  getOrderedDecisions,
  selectTopBlockers,
} from "../src/lib/core/rubric";
import { segmentText } from "../src/lib/core/segmenter";
import { verifyRequirement } from "../src/lib/core/verifier";
import { analyzeDeterministic } from "../src/lib/core/trackA";
import {
  TBC_TEXT,
  buildBrief,
  formatQuestionsAsChat,
  formatQuestionsAsEmail,
} from "../src/lib/core/briefBuilder";
import { composeSignOff } from "../src/lib/core/signoff";
import {
  SafetyInvariantError,
  assertSafetyInvariants,
} from "../src/lib/core/invariants";
import type {
  DecisionKey,
  ProposedRequirement,
  ScopeLedger,
  UserDraft,
} from "../src/lib/schemas";

function makeProposal(
  overrides: Partial<ProposedRequirement> & {
    decision: DecisionKey;
    summary: string;
    evidence_quote: string | null;
  }
): ProposedRequirement {
  return {
    slot_key: overrides.slot_key ?? overrides.decision,
    proposed_status: overrides.proposed_status ?? "Confirmed",
    facet: overrides.facet ?? "requirement",
    contradicts_slot_key: overrides.contradicts_slot_key ?? null,
    ...overrides,
  };
}

describe("Phase 1B — 1. Rubric (12 decisions, profiles, blockers, plain-English Qs)", () => {
  it("defines all 12 consolidated decisions with plain-English jargon-free questions", () => {
    expect(DECISION_ORDER).toHaveLength(12);
    const jargonRe = /\b(CMS|API|SLA|MVP|CI\/CD|DNS|CRUD|wireframe|sprint)\b/i;
    for (const key of DECISION_ORDER) {
      const entry = DECISION_RUBRIC[key];
      expect(entry.key).toBe(key);
      expect(entry.canonicalQuestion.endsWith("?")).toBe(true);
      expect(jargonRe.test(entry.canonicalQuestion)).toBe(false);
    }
  });

  it("changes priority profiles by project type (app vs design vs website)", () => {
    expect(getDecisionPriority("platform_tech", "app")).toBe("P0");
    expect(getDecisionPriority("platform_tech", "design")).toBe("P2");
    expect(getDecisionPriority("assets_design", "design")).toBe("P0");
    expect(getDecisionPriority("features", "design")).toBe("P2");
    expect(getDecisionPriority("hosting_deploy", "website")).toBe("P1");

    const appOrder = getOrderedDecisions("app").map((d) => d.key);
    expect(appOrder.indexOf("platform_tech")).toBeLessThan(
      appOrder.indexOf("assets_design")
    );
  });

  it("returns progressive Top 5–7 blockers sorted by priority and unresolved status", () => {
    const blockers = selectTopBlockers(
      {
        deliverable: "Confirmed",
        exclusions: "Excluded",
        budget: "Unclear",
        deadline: "Missing",
      },
      "website"
    );
    expect(blockers.length).toBeGreaterThanOrEqual(5);
    expect(blockers.length).toBeLessThanOrEqual(7);
    expect(blockers).not.toContain("deliverable");
    expect(blockers).not.toContain("exclusions");
    expect(getDecisionPriority(blockers[0], "website")).toBe("P0");
    expect(blockers.slice(0, 4)).toEqual(
      expect.arrayContaining(["pages_scope", "features", "deadline", "budget"])
    );
  });
});

describe("Phase 1B — 2. Verifier (5-stage fail-closed firewall)", () => {
  it("Stage 1: flags unmatched or fabricated quotes as Needs Review (unverified_flagged)", () => {
    const raw = "We need a 4-page dental clinic website with online appointment requests.";
    const clauses = segmentText(raw);
    const prop = makeProposal({
      decision: "budget",
      summary: "Budget is ₹45,000",
      evidence_quote: "budget is ₹45,000",
    });
    const res = verifyRequirement(raw, prop, clauses, 0);
    expect(res.final_status).toBe("Needs Review");
    expect(res.verification_status).toBe("unverified_flagged");
    expect(res.span).toBeNull();
    expect(res.verifierTrace.some((t) => t.startsWith("FAIL_ALIGN:"))).toBe(true);
  });

  it("Stage 2: enforces Hard Digit Lock when summary invents a number not in quote", () => {
    const raw = "Our budget for the carpentry workshop site is ₹18,000 total.";
    const clauses = segmentText(raw);
    const prop = makeProposal({
      decision: "budget",
      summary: "Budget is ₹180,000 total",
      evidence_quote: "₹18,000 total",
    });
    const res = verifyRequirement(raw, prop, clauses, 0);
    expect(res.final_status).toBe("Needs Review");
    expect(res.verification_status).toBe("unverified_flagged");
    expect(res.verifierTrace).toContain("FAIL_DIGIT_LOCK:INVENTED_180000");
  });

  it("Stage 2: allows canonical number equivalences (25k == 25000) when aligned", () => {
    const raw = "Confirmed budget for the pet grooming site is ₹25k.";
    const clauses = segmentText(raw);
    const prop = makeProposal({
      decision: "budget",
      summary: "Confirmed budget ₹25,000",
      evidence_quote: "₹25k",
    });
    const res = verifyRequirement(raw, prop, clauses, 0);
    expect(res.final_status).toBe("Confirmed");
    expect(res.span).not.toBeNull();
    expect(raw.slice(res.span!.startChar, res.span!.endChar)).toBe("₹25k");
  });

  it("Stage 3: flips English negations ('skip testimonials', 'no online checkout') to Excluded", () => {
    const raw = "Build a 4-page catering site; skip testimonials and no online checkout.";
    const clauses = segmentText(raw);
    const prop1 = makeProposal({
      decision: "features",
      slot_key: "testimonials",
      summary: "Client testimonials section",
      evidence_quote: "testimonials",
    });
    const prop2 = makeProposal({
      decision: "features",
      slot_key: "checkout",
      summary: "Online checkout",
      evidence_quote: "online checkout",
    });
    const r1 = verifyRequirement(raw, prop1, clauses, 0);
    const r2 = verifyRequirement(raw, prop2, clauses, 0);
    expect(r1.final_status).toBe("Excluded");
    expect(r2.final_status).toBe("Excluded");
    expect(r1.verifierTrace).toContain("CLAUSE_NEGATION_FLIP_EXCLUDED");
  });

  it("Stage 3: flips Hinglish post-negations ('card payment mat lagana', 'gallery section nahi chahiye') to Excluded", () => {
    const raw = "Home and menu pages chahiye; card payment mat lagana. Gallery section nahi chahiye.";
    const clauses = segmentText(raw);
    const r1 = verifyRequirement(
      raw,
      makeProposal({
        decision: "features",
        slot_key: "card_payment",
        summary: "Card payment",
        evidence_quote: "card payment",
      }),
      clauses,
      0
    );
    const r2 = verifyRequirement(
      raw,
      makeProposal({
        decision: "pages_scope",
        slot_key: "gallery",
        summary: "Gallery section",
        evidence_quote: "Gallery section",
      }),
      clauses,
      0
    );
    expect(r1.final_status).toBe("Excluded");
    expect(r2.final_status).toBe("Excluded");
  });

  it("Stage 3: downgrades deferrals ('Phase 2', 'later', 'v2') and hedges ('maybe', 'ideally', 'if possible') to Unclear", () => {
    const raw =
      "Maybe add a loyalty points module in Phase 2. Ideally include live inventory sync if possible, plus dark mode in v2 later.";
    const clauses = segmentText(raw);
    const r1 = verifyRequirement(
      raw,
      makeProposal({
        decision: "features",
        slot_key: "loyalty",
        summary: "Loyalty points module",
        evidence_quote: "loyalty points module",
      }),
      clauses,
      0
    );
    const r2 = verifyRequirement(
      raw,
      makeProposal({
        decision: "features",
        slot_key: "inventory",
        summary: "Live inventory sync",
        evidence_quote: "live inventory sync",
      }),
      clauses,
      0
    );
    const r3 = verifyRequirement(
      raw,
      makeProposal({
        decision: "features",
        slot_key: "dark_mode",
        summary: "Dark mode",
        evidence_quote: "dark mode",
      }),
      clauses,
      0
    );
    expect(r1.final_status).toBe("Unclear");
    expect(r2.final_status).toBe("Unclear");
    expect(r3.final_status).toBe("Unclear");
    expect(r1.verifierTrace).toContain("DOWNGRADE_HEDGE_OR_DEFERRAL");
  });

  it("Stage 3: downgrades context/reference clauses ('old WordPress blog...') to Unclear", () => {
    const raw =
      "Our old WordPress blog is still online just so you can see our tone. We want a fresh 5-page clinic site.";
    const clauses = segmentText(raw);
    const res = verifyRequirement(
      raw,
      makeProposal({
        decision: "platform_tech",
        summary: "WordPress platform",
        evidence_quote: "WordPress blog",
      }),
      clauses,
      0
    );
    expect(res.final_status).toBe("Unclear");
    expect(res.verifierTrace).toContain("DOWNGRADE_CLAUSE_ROLE:context");
  });

  it("Stage 3: blocks handoff dates ('Rohan will email the menu PDF by 9 Feb') from confirming deadline", () => {
    const raw = "Rohan will email the menu PDF by 9 Feb. We need a 4-page bistro website.";
    const clauses = segmentText(raw);
    const res = verifyRequirement(
      raw,
      makeProposal({
        decision: "deadline",
        summary: "Launch by 9 Feb",
        evidence_quote: "by 9 Feb",
      }),
      clauses,
      0
    );
    expect(res.final_status).not.toBe("Confirmed");
    expect(res.final_status).toBe("Unclear");
    expect(res.verifierTrace).toContain("BLOCK_HANDOFF_DATE_AS_DEADLINE");
  });

  it("Stage 3: blocks non-budget numbers ('₹650 per seat', '400/month hosting') from confirming budget", () => {
    const raw =
      "Our pottery classes are ₹650 per seat, and we pay 400/month hosting right now.";
    const clauses = segmentText(raw);
    const r1 = verifyRequirement(
      raw,
      makeProposal({
        decision: "budget",
        summary: "Project budget ₹650",
        evidence_quote: "₹650 per seat",
      }),
      clauses,
      0
    );
    const r2 = verifyRequirement(
      raw,
      makeProposal({
        decision: "budget",
        summary: "Hosting budget 400",
        evidence_quote: "400/month hosting",
      }),
      clauses,
      0
    );
    expect(r1.final_status).not.toBe("Confirmed");
    expect(r2.final_status).not.toBe("Confirmed");
  });

  it("Stage 3: downgrades approximate/range numbers ('around ₹25k–30k', 'lagbhag 40k', '~2 weeks') and bare weekdays ('Friday') to Unclear", () => {
    const raw =
      "Budget is around ₹25k–30k or lagbhag 40k. Delivery in ~2 weeks by Friday.";
    const clauses = segmentText(raw);
    const b1 = verifyRequirement(
      raw,
      makeProposal({
        decision: "budget",
        summary: "Budget ₹25,000–30,000",
        evidence_quote: "around ₹25k–30k",
      }),
      clauses,
      0
    );
    const b2 = verifyRequirement(
      raw,
      makeProposal({
        decision: "budget",
        summary: "Budget ₹40,000",
        evidence_quote: "lagbhag 40k",
      }),
      clauses,
      0
    );
    const d1 = verifyRequirement(
      raw,
      makeProposal({
        decision: "deadline",
        summary: "2 weeks",
        evidence_quote: "~2 weeks",
      }),
      clauses,
      0
    );
    const d2 = verifyRequirement(
      raw,
      makeProposal({
        decision: "deadline",
        summary: "By Friday",
        evidence_quote: "Friday",
      }),
      clauses,
      0
    );
    expect(b1.final_status).toBe("Unclear");
    expect(b2.final_status).toBe("Unclear");
    expect(d1.final_status).toBe("Unclear");
    expect(d2.final_status).toBe("Unclear");
  });

  it("Stage 3: downgrades subjective vague terms ('modern', 'clean', 'quickly', 'ASAP') to Unclear", () => {
    const raw = "Make a modern and clean website quickly ASAP.";
    const clauses = segmentText(raw);
    const r1 = verifyRequirement(
      raw,
      makeProposal({
        decision: "assets_design",
        summary: "Modern clean style",
        evidence_quote: "modern and clean",
      }),
      clauses,
      0
    );
    const r2 = verifyRequirement(
      raw,
      makeProposal({
        decision: "deadline",
        summary: "ASAP delivery",
        evidence_quote: "ASAP",
      }),
      clauses,
      0
    );
    expect(r1.final_status).toBe("Unclear");
    expect(r2.final_status).toBe("Unclear");
    expect(r1.verifierTrace).toContain("DOWNGRADE_VAGUE_TERM_GUARD");
  });

  it("Stage 4: blocks generic quote reuse ('website') for Budget/Deadline and rejects PII-only quotes", () => {
    const raw = "We need a website. Reach me at [EMAIL_1] or [PHONE_1].";
    const clauses = segmentText(raw);
    const genericBudget = verifyRequirement(
      raw,
      makeProposal({
        decision: "budget",
        summary: "Website budget",
        evidence_quote: "website",
      }),
      clauses,
      0
    );
    const genericDeadline = verifyRequirement(
      raw,
      makeProposal({
        decision: "deadline",
        summary: "Website deadline",
        evidence_quote: "website",
      }),
      clauses,
      0
    );
    const piiOnly = verifyRequirement(
      raw,
      makeProposal({
        decision: "responsibilities",
        summary: "Contact email",
        evidence_quote: "[EMAIL_1]",
      }),
      clauses,
      0
    );
    expect(genericBudget.final_status).toBe("Needs Review");
    expect(genericBudget.verifierTrace).toContain("DOWNGRADE_CATEGORY_MISMATCH");
    expect(genericDeadline.final_status).toBe("Needs Review");
    expect(piiOnly.final_status).toBe("Needs Review");
    expect(piiOnly.verifierTrace).toContain("REJECT_PII_ONLY_QUOTE");
  });
});

describe("Phase 1B — 3. Track A Deterministic Analyzer", () => {
  it("completes in < 100 ms and extracts deliverables, exclusions, handoffs, vague terms, and approx figures offline", () => {
    const raw = [
      "Build a 5-page veterinary clinic website with appointment booking and WhatsApp chat.",
      "Skip testimonials and card payment mat lagana.",
      "Dr. Nair will email the clinic photos and service PDF by 14 March.",
      "Looking for a modern look, budget around ₹35k–45k.",
    ].join(" ");

    analyzeDeterministic("Warmup 1-page website.");
    const start = performance.now();
    const result = analyzeDeterministic(raw);
    const elapsed = performance.now() - start;

    expect(elapsed).toBeLessThan(100);
    expect(result.projectType).toBe("website");

    const reqs = result.ledger.requirements;
    expect(
      reqs.some((r) => r.decision === "deliverable" && r.final_status === "Confirmed")
    ).toBe(true);
    expect(
      reqs.some((r) => r.decision === "features" && r.final_status === "Confirmed")
    ).toBe(true);
    expect(reqs.filter((r) => r.final_status === "Excluded").length).toBeGreaterThanOrEqual(2);
    expect(
      reqs.some(
        (r) =>
          r.decision === "responsibilities" &&
          r.facet === "responsibility" &&
          r.final_status === "Confirmed"
      )
    ).toBe(true);
    // Handoff date "14 March" must NOT confirm deadline
    expect(
      reqs.some((r) => r.decision === "deadline" && r.final_status === "Confirmed")
    ).toBe(false);
    // Approx budget "around ₹35k–45k" must be Unclear
    expect(
      reqs.some((r) => r.decision === "budget" && r.final_status === "Unclear")
    ).toBe(true);
    // Vague term "modern" must be Unclear
    expect(
      reqs.some((r) => r.decision === "assets_design" && r.final_status === "Unclear")
    ).toBe(true);
    expect(result.topBlockers.length).toBeGreaterThanOrEqual(5);
    expect(result.topBlockers.length).toBeLessThanOrEqual(7);
  });

  it("emits TRACK_A_UNMAPPED_REQUIREMENT in Needs Review for unmapped obligation clauses", () => {
    const raw =
      "The calibration certificate must carry ISO-17025 seal alignment before warehouse dispatch.";
    const result = analyzeDeterministic(raw);
    const unmapped = result.ledger.requirements.filter(
      (r) =>
        r.final_status === "Needs Review" &&
        r.verifierTrace.includes("TRACK_A_UNMAPPED_REQUIREMENT")
    );
    expect(unmapped.length).toBe(1);
    expect(unmapped[0].span).not.toBeNull();
    expect(
      raw.slice(unmapped[0].span!.startChar, unmapped[0].span!.endChar)
    ).toContain("calibration certificate");
  });

  it("does not emit TRACK_A_UNMAPPED_REQUIREMENT when a clause already matched a category rule", () => {
    const raw = "The website must be ready by 20 April 2026 for our bakery launch.";
    const result = analyzeDeterministic(raw);
    const unmapped = result.ledger.requirements.filter((r) =>
      r.verifierTrace.includes("TRACK_A_UNMAPPED_REQUIREMENT")
    );
    expect(unmapped).toHaveLength(0);
  });
});

describe("Phase 1B — 4. Brief Builder, Checklist & Priority Questions", () => {
  it("renders Missing, Unclear, Needs Review, and Conflict Locked fields strictly as 'To be confirmed'", () => {
    const raw =
      "Need a 4-page yoga studio website. Budget around ₹20k. Launch ASAP.";
    const { ledger } = analyzeDeterministic(raw);
    // Inject a Conflict Locked item to verify conflict-locked brief rendering
    ledger.requirements.push({
      id: "conflict_1",
      decision: "pages_scope",
      slot_key: "pages_count",
      proposed_status: "Confirmed",
      facet: "requirement",
      summary: "8 pages",
      evidence_quote: "4-page",
      contradicts_slot_key: null,
      origin_turn_id: 0,
      superseded_by_turn: null,
      final_status: "Conflict Locked",
      source: "client_reply",
      verification_status: "verified_normalized",
      span: { startChar: 7, endChar: 13 },
      verifierTrace: [],
    });

    const { draft } = buildBrief(ledger);
    expect(draft.fields.deliverable?.status).toBe("Confirmed");
    expect(draft.fields.deliverable?.value).not.toBe(TBC_TEXT);
    expect(draft.fields.budget?.status).toBe("Unclear");
    expect(draft.fields.budget?.value).toBe(TBC_TEXT);
    expect(draft.fields.deadline?.status).toBe("Unclear");
    expect(draft.fields.deadline?.value).toBe(TBC_TEXT);
    expect(draft.fields.pages_scope?.status).toBe("Conflict Locked");
    expect(draft.fields.pages_scope?.value).toBe(TBC_TEXT);
    expect(draft.fields.hosting_deploy?.value).toBe(TBC_TEXT);
  });

  it("groups DeliverablesChecklist into Deliverables | Responsibilities | Not Included | To Be Confirmed", () => {
    const raw = [
      "Build a 5-page stationery store website with order inquiry form.",
      "Meera will send product photos by 5 May.",
      "No online checkout.",
      "Design should feel modern.",
    ].join(" ");
    const { ledger } = analyzeDeterministic(raw);
    const { checklist } = buildBrief(ledger);

    expect(checklist.deliverables.length).toBeGreaterThan(0);
    expect(checklist.responsibilities.length).toBeGreaterThan(0);
    expect(checklist.notIncluded.length).toBeGreaterThan(0);
    expect(checklist.toBeConfirmed.length).toBeGreaterThan(0);
    expect(
      checklist.notIncluded.every((i) => i.status === "Excluded")
    ).toBe(true);
  });

  it("generates 3–5 topic-deduplicated Priority Questions quoting vague terms and formats Chat & Email", () => {
    const raw = "Build a modern clean website quickly ASAP with budget around ₹30k.";
    const { ledger } = analyzeDeterministic(raw);
    const { draft } = buildBrief(ledger);

    expect(draft.questions.length).toBeGreaterThanOrEqual(3);
    expect(draft.questions.length).toBeLessThanOrEqual(5);

    const uniqueDecisions = new Set(draft.questions.map((q) => q.decision));
    expect(uniqueDecisions.size).toBe(draft.questions.length);

    const deadlineQ = draft.questions.find((q) => q.decision === "deadline");
    if (deadlineQ) {
      expect(deadlineQ.vague_quote).toBeTruthy();
      expect(deadlineQ.question).toContain(deadlineQ.vague_quote!);
    }

    const chat = formatQuestionsAsChat(draft.questions);
    const email = formatQuestionsAsEmail(draft.questions, {
      projectType: draft.project_type,
      recipientName: "Asha",
      senderName: "Kiran",
    });
    expect(chat).toContain("1.");
    expect(email).toContain("Subject:");
    expect(email).toContain("Hi Asha,");
    expect(email).toContain("Kiran");
  });

  it("preserves user-edited fields when rebasing DraftBrief", () => {
    const raw = "Build a 3-page tutoring website.";
    const { ledger } = analyzeDeterministic(raw);
    const initial = buildBrief(ledger);
    const editedDraft: UserDraft = {
      ...initial.draft,
      fields: {
        ...initial.draft.fields,
        budget: {
          decision: "budget",
          label: "Budget",
          value: "₹60,000 fixed (confirmed on call)",
          status: "Confirmed",
          edited: true,
          source_requirement_ids: [],
        },
      },
    };
    const rebased = buildBrief(ledger, { existingDraft: editedDraft });
    expect(rebased.draft.fields.budget?.edited).toBe(true);
    expect(rebased.draft.fields.budget?.value).toBe(
      "₹60,000 fixed (confirmed on call)"
    );
  });
});

describe("Phase 1B — 5. Deterministic Sign-Off", () => {
  it("composes Confirmed + To be confirmed items with ZERO unconfirmed defaults and omits revisions by default", () => {
    const raw = "Build a 4-page plumbing service website with contact form.";
    const { ledger } = analyzeDeterministic(raw);
    const signOff = composeSignOff(ledger);

    expect(signOff).toContain("Confirmed Scope");
    expect(signOff).toContain("To Be Confirmed");
    expect(signOff).not.toMatch(/\brevision/i);
    expect(signOff).not.toContain("Explicitly Excluded");
  });

  it("includes Explicitly Excluded when excluded items exist, and includes Revisions ONLY when includeRevisions === true", () => {
    const raw =
      "Build a 4-page florist website with order inquiry form. Skip blog section.";
    const { ledger } = analyzeDeterministic(raw);

    const withoutRev = composeSignOff(ledger);
    expect(withoutRev).toContain("Explicitly Excluded");
    expect(withoutRev).not.toMatch(/\brevision/i);

    const withRev = composeSignOff(ledger, { includeRevisions: true });
    expect(withRev).toMatch(/revisions/i);
  });
});

describe("Phase 1B — 6. Safety Invariants", () => {
  it("passes assertSafetyInvariants on valid Track A ledger and DraftBrief", () => {
    const raw =
      "Build a 5-page bookstore website by 25 June 2026 for ₹55,000. Skip newsletter.";
    const { ledger } = analyzeDeterministic(raw);
    const { draft } = buildBrief(ledger);
    expect(() => assertSafetyInvariants(ledger, draft)).not.toThrow();
  });

  it("throws if a Confirmed item lacks an exact rawSource slice", () => {
    const raw = "Build a 5-page bookstore website.";
    const { ledger } = analyzeDeterministic(raw);
    const broken: ScopeLedger = {
      ...ledger,
      requirements: [
        ...ledger.requirements,
        {
          id: "bad_span",
          decision: "budget",
          slot_key: "budget",
          proposed_status: "Confirmed",
          facet: "requirement",
          summary: "₹50,000",
          evidence_quote: "₹50,000",
          contradicts_slot_key: null,
          origin_turn_id: 0,
          superseded_by_turn: null,
          final_status: "Confirmed",
          source: "hybrid_verified",
          verification_status: "verified_exact",
          span: { startChar: 0, endChar: 5 }, // "Build", not "₹50,000"
          verifierTrace: [],
        },
      ],
    };
    expect(() => assertSafetyInvariants(broken)).toThrow(SafetyInvariantError);
  });

  it("throws if an unverified item has final_status Confirmed", () => {
    const raw = "Build a 5-page bookstore website.";
    const { ledger } = analyzeDeterministic(raw);
    const target = ledger.requirements.find((r) => r.final_status === "Confirmed")!;
    const broken: ScopeLedger = {
      ...ledger,
      requirements: ledger.requirements.map((r) =>
        r.id === target.id
          ? { ...r, verification_status: "unverified_flagged" }
          : r
      ),
    };
    expect(() => assertSafetyInvariants(broken)).toThrow(SafetyInvariantError);
  });

  it("throws if a TBC or Conflict Locked brief field has a non-TBC auto value", () => {
    const raw = "Build a 5-page bookstore website.";
    const { ledger } = analyzeDeterministic(raw);
    const { draft } = buildBrief(ledger);
    const brokenDraft: UserDraft = {
      ...draft,
      fields: {
        ...draft.fields,
        deadline: {
          decision: "deadline",
          label: "Target Deadline",
          value: "2 weeks (auto-guessed)",
          status: "Conflict Locked",
          edited: false,
          source_requirement_ids: [],
        },
      },
    };
    expect(() => assertSafetyInvariants(ledger, brokenDraft)).toThrow(
      SafetyInvariantError
    );
  });
});
