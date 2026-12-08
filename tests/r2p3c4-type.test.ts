import { describe, expect, it } from "vitest";
import { analyzeDeterministic, detectProjectType, detectProjectTypes } from "../src/lib/core/trackA";
import { SAMPLE_PRESETS } from "../src/components/InputComposer";
import { formatProjectTypeLabel } from "../src/components/AuditTabs";

describe("Phase 3C-4 — Deterministic Project Type Scorer", () => {
  it("scores Website, App, Design, Hinglish, General, and multi-type inputs accurately", () => {
    expect(detectProjectType("Need a Shopify store for handmade candles.")).toBe("website");
    expect(detectProjectType("We want an Android app for delivery tracking.")).toBe("app");
    expect(detectProjectType("Redesign our onboarding flow in Figma, 5 screens.")).toBe("design");
    expect(detectProjectType("Mujhe ek mobile app chahiye.")).toBe("app");
    expect(detectProjectType("Brochure aur visiting card design karwana hai.")).toBe("design");
    expect(detectProjectType("Need a script that matches invoices to manifests nightly.")).toBe("general");

    const multi = detectProjectTypes("Need a website and a mobile app.");
    expect(multi.primary).toBe("website");
    expect(multi.secondary).toContain("app");
  });

  it("breaks ties by first mention and populates secondary_types on ScopeLedger", () => {
    const appFirst = analyzeDeterministic("Need a mobile app and a website.");
    expect(appFirst.ledger.project_type).toBe("app");
    expect(appFirst.ledger.secondary_types).toContain("website");

    const webFirst = analyzeDeterministic("Need a website and a mobile app.");
    expect(webFirst.ledger.project_type).toBe("website");
    expect(webFirst.ledger.secondary_types).toContain("app");

    const general = analyzeDeterministic("Need a script that matches invoices to manifests nightly.");
    expect(general.ledger.project_type).toBe("general");
    expect(general.ledger.secondary_types ?? []).toEqual([]);
  });

  it("respects manual projectType override without adding secondary_types", () => {
    const manual = analyzeDeterministic("Need a website and a mobile app.", {
      projectType: "design",
    });
    expect(manual.ledger.project_type).toBe("design");
    expect(manual.ledger.secondary_types).toBeUndefined();
  });

  it("preserves expected detection across all 6 sample presets", () => {
    const byId = new Map(SAMPLE_PRESETS.map((p) => [p.id, p]));
    expect(detectProjectType(byId.get("short_vague")!.text)).toBe("website");
    expect(detectProjectType(byId.get("detailed_bakery")!.text)).toBe("website");
    expect(detectProjectType(byId.get("hinglish_whatsapp")!.text)).toBe("website");
    expect(detectProjectType(byId.get("contradictory")!.text)).toBe("website");
    expect(detectProjectType(byId.get("non_web_brochure")!.text)).toBe("design");
    expect(detectProjectType(byId.get("prompt_injection")!.text)).toBe("website");
  });

  it("formats UI project type labels cleanly and never blank", () => {
    expect(formatProjectTypeLabel("website")).toBe("Website");
    expect(formatProjectTypeLabel("website", ["app"])).toBe("Website + App");
    expect(formatProjectTypeLabel("general")).toBe("General (no clear type)");
  });
});
