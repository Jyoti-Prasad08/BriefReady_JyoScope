import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  composeClientSafeSignOff,
  composeSignOff,
  buildCanonicalScopeReceipt,
  RECEIPT_LANGUAGE_ORDER,
} from "@/lib/core/signoff";
import { DECISION_LABEL_HI, formatI18nTemplate, t } from "@/lib/core/i18n";
import { DECISION_ORDER } from "@/lib/core/rubric";
import { analyzeDeterministic } from "@/lib/core/trackA";
import type { DecisionKey, DraftField, ScopeLedger } from "@/lib/schemas";

const ROOT = path.resolve(__dirname, "..");
const SOURCE =
  "Need a 4-page bakery website. Budget is ₹30,000. No online payments.";

function readProjectFile(relativePath: string): string {
  return readFileSync(path.join(ROOT, relativePath), "utf8");
}

function makeLedger(): ScopeLedger {
  return analyzeDeterministic(SOURCE, { projectType: "website" }).ledger;
}

function editedContentField(): Partial<Record<DecisionKey, DraftField>> {
  return {
    content: {
      decision: "content",
      label: "Content & Copy",
      value: "Client provides text and photos",
      status: "Missing",
      edited: true,
      source_requirement_ids: [],
    },
  };
}

describe("Phase 4.15 - bilingual deterministic sign-off", () => {
  it("keeps the default English output byte-identical to explicit locale=en", () => {
    const ledger = makeLedger();
    const options = {
      projectTitle: "Aroma Bakery",
      includeExcluded: true,
      includeRevisions: true,
      revisionsCount: 2,
    };
    expect(composeSignOff(ledger, { ...options, locale: "en" })).toBe(
      composeSignOff(ledger, options)
    );
    expect(composeClientSafeSignOff(ledger, { ...options, locale: "en" })).toBe(
      composeClientSafeSignOff(ledger, options)
    );
  });

  it("renders Hinglish headings/labels while client quotes stay verbatim", () => {
    const ledger = makeLedger();
    const hi = composeSignOff(ledger, { locale: "hi", includeExcluded: true });
    const en = composeSignOff(ledger, { locale: "en", includeExcluded: true });

    expect(hi).toContain(t("hi", "signOffConfirmedHeading"));
    expect(hi).toContain(t("hi", "signOffTbcHeading"));
    expect(hi).toContain(t("hi", "signOffExcludedHeading"));
    expect(hi).not.toContain(t("en", "signOffConfirmedHeading"));
    expect(hi).not.toContain(t("en", "signOffTbcHeading"));

    for (const decision of DECISION_ORDER) {
      expect(hi).toContain(DECISION_LABEL_HI[decision]);
    }
    expect(en).toContain("Confirmed Scope:");
    expect(en).not.toContain(t("hi", "signOffConfirmedHeading"));

    // Every confirmed/excluded client quote appears unchanged in both languages.
    const active = ledger.requirements.filter(
      (r) => r.superseded_by_turn === null
    );
    expect(active.length).toBeGreaterThan(0);
    for (const requirement of active) {
      const quote = requirement.evidence_quote;
      if (!quote || !SOURCE.includes(quote)) continue;
      expect(en).toContain(quote);
      expect(hi).toContain(quote);
    }

    // Unresolved decisions still use the invariant TBC marker, not a translation.
    expect(hi).toContain("To be confirmed");
  });

  it("keeps Hinglish client-safe sign-off free of internal jargon and untranslated quotes", () => {
    const ledger = makeLedger();
    const hi = composeClientSafeSignOff(ledger, {
      locale: "hi",
      projectTitle: "Aroma Bakery",
      includeExcluded: true,
    });

    expect(hi).toContain(`${t("hi", "signOffTitleClientSafeSuffix")}`);
    expect(hi).toContain(t("hi", "signOffAgreedHeading"));
    expect(hi).toContain(t("hi", "signOffStillToConfirmHeading"));
    expect(hi).toContain("No online payments");
    expect(hi).not.toContain("Needs Review");
    expect(hi).not.toContain("Conflict Locked");
  });

  it("localizes edited 'added by builder' lines without touching the edit text", () => {
    const ledger = makeLedger();
    const hi = composeSignOff(
      ledger,
      { locale: "hi" },
      editedContentField()
    );
    expect(hi).toContain(`${t("hi", "signOffAddedHeading")}:`);
    expect(hi).toContain("Client provides text and photos");
    expect(hi).not.toContain(t("en", "signOffAddedHeading"));
  });

  it("canonical receipt hashes both languages in the fixed documented order", () => {
    const ledger = makeLedger();
    const receipt = buildCanonicalScopeReceipt(ledger, undefined, {
      projectTitle: "Aroma Bakery",
      includeExcluded: true,
      includeRevisions: false,
    });

    expect(RECEIPT_LANGUAGE_ORDER).toEqual(["en", "hi"]);
    expect(receipt.canonicalText).toContain(
      "BRIEFREADY CANONICAL SCOPE RECEIPT v2"
    );
    expect(receipt.canonicalText).toContain(
      `Sign-Off languages (fixed order): ${RECEIPT_LANGUAGE_ORDER.join(", ")}`
    );

    const enIndex = receipt.canonicalText.indexOf("\n---\n[en]\n");
    const hiIndex = receipt.canonicalText.indexOf("\n---\n[hi]\n");
    expect(enIndex).toBeGreaterThan(-1);
    expect(hiIndex).toBeGreaterThan(enIndex);

    const enBlock = receipt.canonicalText.slice(enIndex, hiIndex);
    const hiBlock = receipt.canonicalText.slice(hiIndex);
    expect(enBlock).toContain(t("en", "signOffConfirmedHeading"));
    expect(enBlock).not.toContain(t("hi", "signOffConfirmedHeading"));
    expect(hiBlock).toContain(t("hi", "signOffConfirmedHeading"));
    expect(hiBlock).not.toContain(t("en", "signOffConfirmedHeading"));

    // Client quotes are byte-identical across both blocks.
    for (const requirement of ledger.requirements) {
      const quote = requirement.evidence_quote;
      if (!quote || !SOURCE.includes(quote)) continue;
      expect(enBlock).toContain(quote);
      expect(hiBlock).toContain(quote);
    }

    const expected = createHash("sha256")
      .update(receipt.canonicalText, "utf8")
      .digest("hex");
    expect(expected).toMatch(/^[0-9a-f]{64}$/);
    expect(
      buildCanonicalScopeReceipt(ledger, undefined, {
        projectTitle: "Aroma Bakery",
        includeExcluded: true,
        includeRevisions: false,
      }).canonicalText
    ).toBe(receipt.canonicalText);
    expect(
      buildCanonicalScopeReceipt(ledger, undefined, {
        projectTitle: "Aroma Bakery v2",
        includeExcluded: true,
        includeRevisions: false,
      }).canonicalText
    ).not.toBe(receipt.canonicalText);
  });

  it("formatI18nTemplate substitutes known variables and leaves unknown ones intact", () => {
    expect(
      formatI18nTemplate(t("hi", "signOffRevisions"), { count: 3 })
    ).toBe("Revisions: 3 round revisions shamil hain.");
    expect(
      formatI18nTemplate(t("en", "signOffRevisions"), { count: 2 })
    ).toBe("Revisions: 2 rounds of revisions included.");
    expect(formatI18nTemplate("Hi {name} {missing}", { name: "Riya" })).toBe(
      "Hi Riya {missing}"
    );
  });

  it("/r# client page routes remaining visible strings through the locale dictionary", () => {
    const page = readProjectFile("src/app/r/page.tsx");
    expect(page).toContain('t(locale, "rLanguageLabel")');
    expect(page).toContain('formatI18nTemplate(t(locale, "rOptionsForQuestion")');
    expect(page).toContain('formatI18nTemplate(t(locale, "rAnswerFor")');
    expect(page).not.toContain('aria-label="Language"');
    expect(page).not.toContain("Your answer for {q.l}");
  });

  it("SignOffPanel passes the chosen locale into deterministic templates", () => {
    const panel = readProjectFile("src/components/SignOffPanel.tsx");
    expect(panel).toContain("locale: signOffLocale");
    expect(panel).toContain('setSignOffLocale("hi")');
    expect(panel).toContain("useEffect");
  });
});
