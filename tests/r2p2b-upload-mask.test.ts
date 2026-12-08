import { describe, expect, it } from "vitest";
import { buildBrief } from "@/lib/core/briefBuilder";
import { maskWithOffsetMap } from "@/lib/core/privacy";
import { DECISION_RUBRIC } from "@/lib/core/rubric";
import { analyzeDeterministic } from "@/lib/core/trackA";
import { buildReconcileRequestBody } from "@/lib/reconcileRequest";
import { UserDraftSchema, type UserDraft } from "@/lib/schemas";

describe("r2p2b: no unmasked draft upload", () => {
  it("strips/masks all raw PII from replyText and existingDraft without mutating local draft", () => {
    const rawEmail = "client.baker@example.com";
    const rawPhone = "+91 98765 43210";
    const rawUpi = "baker@okaxis";

    const sourceText = `Need a 4-page bakery website. Contact ${rawEmail} or ${rawPhone}, pay via ${rawUpi}.`;
    const replyText = `Please confirm ${rawEmail}, ${rawPhone}, and ${rawUpi} for invoicing.`;

    const maskedSource = maskWithOffsetMap(sourceText);
    const apiTrackA = analyzeDeterministic(maskedSource.maskedText, {
      projectType: "website",
    });
    const localTrackA = analyzeDeterministic(sourceText, {
      projectType: "website",
      maskedSource: maskedSource.maskedText,
    });
    const localBuilt = buildBrief(localTrackA.ledger);

    const editedValue = `Send assets to ${rawEmail}, call ${rawPhone}, UPI ${rawUpi}`;
    const localDraft: UserDraft = {
      ...localBuilt.draft,
      fields: {
        ...localBuilt.draft.fields,
        content: {
          decision: "content",
          label: DECISION_RUBRIC.content.label,
          value: editedValue,
          status: "Missing",
          edited: true,
          source_requirement_ids: [],
        },
      },
    };

    const body = buildReconcileRequestBody({
      apiLedger: apiTrackA.ledger,
      replyText,
      existingDraft: localDraft,
      simulateOutage: false,
    });

    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain(rawEmail);
    expect(serialized).not.toContain(rawPhone);
    expect(serialized).not.toContain("98765 43210");
    expect(serialized).not.toContain(rawUpi);

    // Local draft stays the unmasked source of truth
    expect(localDraft.fields.content?.value).toBe(editedValue);
    expect(localDraft.fields.content?.edited).toBe(true);

    // Server still receives edited flag and valid UserDraft shape
    expect(body.existingDraft?.fields.content?.edited).toBe(true);
    expect(UserDraftSchema.safeParse(body.existingDraft).success).toBe(true);
  });
});
