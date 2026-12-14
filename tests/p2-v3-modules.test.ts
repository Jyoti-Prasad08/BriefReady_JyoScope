import { describe, expect, it } from "vitest";
import { analyzeDeterministic } from "../src/lib/core/trackA";
import {
  cleanWhatsAppExport,
  detectWhatsAppExport,
  parseWhatsAppExport,
} from "../src/lib/core/whatsapp";
import { detectCommercialRisks } from "../src/lib/core/riskRadar";
import { analyzeScopeTensions } from "../src/lib/core/tension";
import { evaluatePostSignOffCreep } from "../src/lib/core/scopeCreep";

describe("P2 — v3.0 Core Modules (zero-IO)", () => {
  describe("1. whatsapp.ts (cleaner & speaker quarantine)", () => {
    const sampleExport = [
      "12/04/26, 10:02 am - Messages and calls are end-to-end encrypted.",
      "12/04/26, 10:03 am - Priya Studio: Need a 5-page clinic website with appointment booking.",
      "12/04/26, 10:04 am - You: Sure, maybe we can add a blog and charge ₹50,000?",
      "12/04/26, 10:05 am - Priya Studio: Budget is ₹32,000. No online payments.",
      "12/04/26, 10:06 am - Priya Studio: <Media omitted>",
    ].join("\n");

    it("detects WhatsApp export and quarantines self speaker ('You') + system lines by default", () => {
      expect(detectWhatsAppExport(sampleExport)).toBe(true);
      expect(detectWhatsAppExport("Need a 4-page clinic website.")).toBe(false);

      const parsed = parseWhatsAppExport(sampleExport);
      expect(parsed.speakers).toEqual(["Priya Studio", "You"]);
      expect(parsed.defaultClientSpeakers).toEqual(["Priya Studio"]);
      expect(parsed.quarantinedSpeakers).toEqual(["You"]);

      const cleaned = cleanWhatsAppExport(sampleExport);
      expect(cleaned.isWhatsAppExport).toBe(true);
      expect(cleaned.cleanedText).toContain("5-page clinic website");
      expect(cleaned.cleanedText).toContain("Budget is ₹32,000");
      expect(cleaned.cleanedText).not.toContain("Priya Studio:");
      expect(cleaned.cleanedText).not.toContain("10:03 am");
      expect(cleaned.cleanedText).not.toContain("₹50,000");
      expect(cleaned.cleanedText).not.toContain("Media omitted");
      expect(cleaned.cleanedText).not.toContain("end-to-end encrypted");
      expect(cleaned.quarantinedMessageCount).toBe(1);
    });

    it("supports explicit speaker allowlist for multi-speaker chats", () => {
      const iOSExport = [
        "[14/05/26, 09:15:10 AM] Client Meera: Need a portfolio website.",
        "[14/05/26, 09:16:00 AM] Partner Dev: Let's discuss pricing separately.",
      ].join("\n");
      const cleaned = cleanWhatsAppExport(iOSExport, {
        allowedSpeakers: ["Client Meera"],
      });
      expect(cleaned.cleanedText).toBe("Need a portfolio website.");
      expect(cleaned.quarantinedSpeakers).toEqual(["Partner Dev"]);
    });
  });

  describe("2. riskRadar.ts (Commercial Risk Radar)", () => {
    it("flags unlimited revisions and pay-after-launch while ignoring negated risks", () => {
      const risky =
        "Build a 4-page tutoring site. We expect unlimited revisions until happy and payment after launch.";
      const { ledger } = analyzeDeterministic(risky);
      const flags = detectCommercialRisks(ledger);

      expect(flags.some((f) => f.code === "RISK_UNLIMITED_REVISIONS" && f.severity === "high")).toBe(true);
      expect(flags.some((f) => f.code === "RISK_PAY_AFTER_LAUNCH" && f.severity === "high")).toBe(true);

      const safe =
        "Build a 4-page tutoring site. No unlimited revisions needed; max 2 rounds and 50% advance.";
      const { ledger: safeLedger } = analyzeDeterministic(safe);
      const safeFlags = detectCommercialRisks(safeLedger);
      expect(safeFlags.some((f) => f.code === "RISK_UNLIMITED_REVISIONS")).toBe(false);
    });
  });

  describe("3. tension.ts (Cross-Clause Schedule/Scope Tension Engine)", () => {
    it("detects handoff date on/after launch deadline and exclusion-vs-feature dependencies", () => {
      const raw =
        "Build a 5-page bakery website launching on 10 March 2026. Neha will email the menu PDF and store photos by 15 March 2026. Include loyalty points module. No user login.";
      const { ledger } = analyzeDeterministic(raw);
      const tensions = analyzeScopeTensions(ledger);

      expect(tensions.some((t) => t.kind === "HANDOFF_AFTER_DEADLINE")).toBe(true);
      expect(tensions.some((t) => t.kind === "DEPENDENCY_TENSION")).toBe(true);
    });

    it("detects tight timeline vs large page/feature scope", () => {
      const raw =
        "Build a 12-page e-commerce website with online ordering, user login, admin panel, and search filters in 3 days.";
      const { ledger } = analyzeDeterministic(raw);
      const tensions = analyzeScopeTensions(ledger);
      expect(tensions.some((t) => t.kind === "TIMELINE_VS_SCOPE")).toBe(true);
    });
  });

  describe("4. scopeCreep.ts (Post-Sign-Off Scope-Creep Mode)", () => {
    it("flags reopened exclusions, new additions, and locked baseline changes with a deterministic change-order reply", () => {
      const lockedRaw =
        "Need a 5-page clinic website with contact form. No online payments or blog section. Budget is ₹35,000. Launch by 25 April 2026.";
      const { ledger: lockedLedger } = analyzeDeterministic(lockedRaw);

      const followUpRaw =
        "Hey, please add Razorpay payments, a blog section, and dark mode. Also make it 8 pages instead of 5.";
      const { ledger: followUpAnalysis } = analyzeDeterministic(followUpRaw, {
        projectType: lockedLedger.project_type,
        turnId: 1,
      });

      const report = evaluatePostSignOffCreep(
        lockedLedger,
        followUpAnalysis.requirements,
        followUpRaw
      );

      expect(report.hasCreep).toBe(true);
      expect(report.counts.reopensExclusion).toBeGreaterThanOrEqual(2);
      expect(report.counts.newAdditions).toBeGreaterThanOrEqual(1);
      expect(report.counts.baselineChanges).toBeGreaterThanOrEqual(1);
      expect(report.changeOrderReply).toContain("Change Request");
    });
  });
});
