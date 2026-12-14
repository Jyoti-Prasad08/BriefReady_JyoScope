import { describe, expect, it } from "vitest";
import {
  decodeClientReplyFragment,
  encodeClientReplyFragment,
} from "../src/lib/core/clientLink";
import {
  composeMilestoneInvoiceDraft,
  computeMilestonePlan,
  parseConfirmedBudget,
} from "../src/lib/core/milestones";
import { analyzeDeterministic } from "../src/lib/core/trackA";
import { buildBrief } from "../src/lib/core/briefBuilder";
import {
  BRIEF_INDEX_STORAGE_KEY,
  createEmptyWorkspaceDraft,
  createNewBrief,
  deleteBrief,
  DRAFT_STORAGE_KEY,
  getActiveBrief,
  importBriefIntoIndex,
  loadBriefIndex,
  renameBrief,
  saveDraft,
  serializeBriefExport,
  switchActiveBrief,
  updateActiveBriefSnapshot,
  type StorageLike,
} from "../src/lib/storage/drafts";
import type { ScopeLedger } from "../src/lib/schemas";

function createMemoryStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
  };
}

function makeTestLedger(
  rawText: string,
  overrideStatus?: "Confirmed" | "Unclear" | "Conflict Locked"
): ScopeLedger {
  const trackA = analyzeDeterministic(rawText, { projectType: "website" });
  if (!overrideStatus) return trackA.ledger;
  return {
    ...trackA.ledger,
    requirements: trackA.ledger.requirements.map((r) =>
      r.decision === "budget"
        ? { ...r, final_status: overrideStatus }
        : r
    ),
  };
}

describe("R3 Thread 1: Multi-brief storage, migration, and JSON import/export", () => {
  it("migrates legacy briefready:v2:draft seamlessly into briefready:v3:index", () => {
    const storage = createMemoryStorage();
    const saved = saveDraft(
      {
        ...createEmptyWorkspaceDraft(),
        rawText: "Need a 4-page studio portfolio site, budget ₹42,000.",
        signOffOptions: {
          includeExcluded: true,
          includeRevisions: false,
          revisionsCount: 2,
          projectTitle: "Studio Portfolio",
        },
      },
      storage
    );
    expect(saved).toBe(true);
    expect(storage.getItem(BRIEF_INDEX_STORAGE_KEY)).toBeNull();

    const loaded = loadBriefIndex(storage);
    expect(loaded.migratedFromV2).toBe(true);
    expect(loaded.corruptRecovered).toBe(false);
    expect(loaded.index.version).toBe(3);
    expect(loaded.index.briefs).toHaveLength(1);
    expect(loaded.index.briefs[0].title).toBe("Studio Portfolio");
    expect(loaded.index.briefs[0].snapshot.rawText).toContain("₹42,000");
    expect(storage.getItem(BRIEF_INDEX_STORAGE_KEY)).not.toBeNull();
  });

  it("supports creating, switching, renaming, deleting, exporting, and importing briefs safely", () => {
    const storage = createMemoryStorage();
    const initial = loadBriefIndex(storage).index;
    const firstId = initial.activeId;

    const updatedFirst = updateActiveBriefSnapshot(initial, {
      ...createEmptyWorkspaceDraft(),
      rawText: "Client wants a booking portal for a dental clinic.",
    });

    const { index: withSecond, created } = createNewBrief(
      updatedFirst,
      "Clinic Portal v2"
    );
    expect(withSecond.briefs).toHaveLength(2);
    expect(withSecond.activeId).toBe(created.id);

    const renamed = renameBrief(withSecond, created.id, "Dental Booking App");
    expect(getActiveBrief(renamed).title).toBe("Dental Booking App");

    const switchedBack = switchActiveBrief(renamed, firstId);
    expect(switchedBack.activeId).toBe(firstId);
    expect(getActiveBrief(switchedBack).snapshot.rawText).toContain(
      "dental clinic"
    );

    const exportedJson = serializeBriefExport(renamed.briefs[1]);
    const importedRes = importBriefIntoIndex(switchedBack, exportedJson);
    expect(importedRes.ok).toBe(true);
    if (importedRes.ok) {
      expect(importedRes.index.briefs).toHaveLength(3);
      expect(importedRes.index.activeId).toBe(importedRes.imported.id);
      expect(importedRes.imported.id).not.toBe(created.id);
    }

    // Corrupt or mismatched JSON must be rejected without wiping current brief
    const corruptSyntax = importBriefIntoIndex(switchedBack, "{not valid json");
    expect(corruptSyntax.ok).toBe(false);
    const badSchema = importBriefIntoIndex(
      switchedBack,
      JSON.stringify({ schema: "briefready-brief-v3", brief: { bad: true } })
    );
    expect(badSchema.ok).toBe(false);
    expect(getActiveBrief(switchedBack).snapshot.rawText).toContain(
      "dental clinic"
    );

    // Deleting active brief falls back cleanly, and deleting last brief resets to 1 fresh brief
    const afterDelete = deleteBrief(switchedBack, firstId);
    expect(afterDelete.briefs).toHaveLength(1);
    expect(afterDelete.activeId).toBe(created.id);

    const afterDeleteAll = deleteBrief(afterDelete, created.id);
    expect(afterDeleteAll.briefs).toHaveLength(1);
    expect(afterDeleteAll.briefs[0].snapshot.rawText).toBe("");
  });

  it("recovers cleanly if briefready:v2:draft is corrupted", () => {
    const storage = createMemoryStorage();
    storage.setItem(DRAFT_STORAGE_KEY, "{corrupt-json");
    const loaded = loadBriefIndex(storage);
    expect(loaded.corruptRecovered).toBe(true);
    expect(loaded.index.briefs).toHaveLength(1);
  });
});

describe("R3 Thread 1: Client reply fragment round-trip", () => {
  it("encodes and decodes reply codes including multi-line Unicode text", () => {
    const replyCode =
      "1A, 2C\n[Budget] Confirmed ₹48,500 fixed\n[Timeline] Launch on 15 May";
    const fragment = encodeClientReplyFragment(replyCode);
    expect(fragment.startsWith("#reply=")).toBe(true);
    expect(fragment).toMatch(/^#reply=[A-Za-z0-9_-]+$/);

    const decoded = decodeClientReplyFragment(fragment);
    expect(decoded).toEqual({ ok: true, replyCode });

    const decodedWithoutHash = decodeClientReplyFragment(fragment.slice(1));
    expect(decodedWithoutHash).toEqual({ ok: true, replyCode });
  });

  it("rejects empty, wrong-prefix, or malformed reply hashes", () => {
    expect(encodeClientReplyFragment("   ")).toBe("");
    expect(decodeClientReplyFragment("").ok).toBe(false);
    expect(decodeClientReplyFragment("#other=abc").ok).toBe(false);
    expect(decodeClientReplyFragment("#reply=").ok).toBe(false);
    expect(decodeClientReplyFragment("#reply=***invalid***").ok).toBe(false);
    expect(
      decodeClientReplyFragment(`#reply=${"A".repeat(9000)}`).ok
    ).toBe(false);
  });
});

describe("R3 Thread 1: Deterministic payment milestones and invoice draft", () => {
  it("computes exact preset splits from a Confirmed budget without inventing numbers", () => {
    const ledger = makeTestLedger(
      "Build a 5-page bakery site with menu gallery. Budget is ₹35,001 confirmed.",
      "Confirmed"
    );
    const built = buildBrief(ledger);
    const parsed = parseConfirmedBudget(ledger, built.draft.fields);
    expect(parsed.confirmed).toBe(true);
    expect(parsed.canCalculateMath).toBe(true);
    expect(parsed.amount).toBe(35001);

    const plan50 = computeMilestonePlan(
      ledger,
      "50_50",
      ["50_50:m1"],
      built.draft.fields
    );
    expect(plan50.canCalculateMath).toBe(true);
    expect(plan50.rows.map((r) => r.amount)).toEqual([17501, 17500]);
    expect(plan50.rows[0].paid).toBe(true);
    expect(plan50.rows[1].paid).toBe(false);
    expect(plan50.paidTotal).toBe(17501);
    expect(plan50.remainingTotal).toBe(17500);

    const plan403030 = computeMilestonePlan(
      ledger,
      "40_30_30",
      [],
      built.draft.fields
    );
    expect(plan403030.rows.map((r) => r.amount)).toEqual([14000, 10500, 10501]);

    const plan100 = computeMilestonePlan(ledger, "100", [], built.draft.fields);
    expect(plan100.rows).toHaveLength(1);
    expect(plan100.rows[0].amount).toBe(35001);

    const maskedDraft = composeMilestoneInvoiceDraft(
      ledger,
      plan50,
      {
        projectTitle: "Crumb & Crust Site",
        clientName: "Ananya",
        builderName: "Vikram",
        paymentNote: "Pay to vikram@okbank or call +91 98765 43210",
        maskPii: true,
      },
      built.draft.fields
    );
    expect(maskedDraft).toContain("# Crumb & Crust Site — Payment Milestones & Invoice Draft");
    expect(maskedDraft).toContain("Client: Ananya");
    expect(maskedDraft).toContain("| Advance | 50% | ₹17,501 | [x] Paid |");
    expect(maskedDraft).not.toContain("vikram@okbank");
    expect(maskedDraft).not.toContain("98765 43210");
  });

  it("renders To be confirmed and disables split math when budget is unconfirmed or a range", () => {
    const missingLedger = makeTestLedger(
      "Build a landing page for our photography studio."
    );
    const missingPlan = computeMilestonePlan(missingLedger, "50_50");
    expect(missingPlan.budgetConfirmed).toBe(false);
    expect(missingPlan.canCalculateMath).toBe(false);
    expect(missingPlan.budgetDisplay).toBe("To be confirmed");
    expect(missingPlan.rows.every((r) => r.formattedAmount === "To be confirmed")).toBe(
      true
    );

    const unclearLedger = makeTestLedger(
      "Build a clinic site, budget maybe ₹30,000.",
      "Unclear"
    );
    const unclearPlan = computeMilestonePlan(unclearLedger, "40_30_30");
    expect(unclearPlan.budgetConfirmed).toBe(false);
    expect(unclearPlan.canCalculateMath).toBe(false);

    const conflictLedger = makeTestLedger(
      "Build a clinic site, budget ₹30,000.",
      "Conflict Locked"
    );
    const conflictPlan = computeMilestonePlan(conflictLedger, "50_50");
    expect(conflictPlan.budgetConfirmed).toBe(false);
    expect(conflictPlan.canCalculateMath).toBe(false);

    const baseRangeLedger = makeTestLedger(
      "Build a clinic site, budget ₹25,000 - ₹35,000.",
      "Confirmed"
    );
    const rangeLedger: ScopeLedger = {
      ...baseRangeLedger,
      requirements: baseRangeLedger.requirements.map((r) =>
        r.decision === "budget"
          ? {
              ...r,
              evidence_quote: "budget ₹25,000 - ₹35,000",
              summary: "budget ₹25,000 - ₹35,000",
            }
          : r
      ),
    };
    const rangePlan = computeMilestonePlan(rangeLedger, "50_50");
    expect(rangePlan.canCalculateMath).toBe(false);
    expect(rangePlan.rows.every((r) => r.amount === null)).toBe(true);
  });
});
