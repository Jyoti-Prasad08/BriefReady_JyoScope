import { describe, expect, it } from "vitest";
import {
  formatCoverageBanner,
  formatRiskRadarBanner,
  formatTensionBanner,
  getDefaultAuditPanelStates,
} from "../src/lib/auditPanels";
import { detectCommercialRisks } from "../src/lib/core/riskRadar";
import { analyzeScopeTensions } from "../src/lib/core/tension";
import { analyzeDeterministic } from "../src/lib/core/trackA";

describe("Task 4b — AuditTabs collapse/expand defaults and banner summaries", () => {
  it("collapses Risk Radar, Tension, and Coverage banners on clean input and keeps <= 4 top-level panels expanded", () => {
    const cleanText =
      "Need a 5-page bakery website with online ordering by 20 April 2026. Client will email menu copy and photos by 10 April 2026. Budget is ₹45,000. Include 2 rounds of revisions. Exclude blog and newsletter.";
    const { ledger } = analyzeDeterministic(cleanText);
    const risks = detectCommercialRisks(ledger);
    const tensions = analyzeScopeTensions(ledger);

    const defaults = getDefaultAuditPanelStates({
      commercialRisks: risks,
      scopeTensions: tensions,
      uncoveredCount: 0,
      unresolvedConflictsCount: 0,
      blockedByCodeCount: 0,
    });

    expect(risks).toHaveLength(0);
    expect(tensions).toHaveLength(0);
    expect(defaults.riskRadarExpanded).toBe(false);
    expect(defaults.tensionExpanded).toBe(false);
    expect(defaults.coverageExpanded).toBe(false);
    expect(defaults.showConflicts).toBe(false);
    expect(defaults.showBlockedByCode).toBe(false);
    expect(defaults.expandedTopLevelCount).toBe(3);
    expect(defaults.expandedTopLevelCount).toBeLessThanOrEqual(4);

    expect(formatRiskRadarBanner(risks)).toEqual({
      title: "Commercial Risk Radar: no findings",
      badgeText: "No findings",
      tone: "success",
    });
    expect(formatTensionBanner(tensions)).toEqual({
      title: "Schedule & Scope Tension Engine: no findings",
      badgeText: "No findings",
      tone: "success",
    });
    expect(formatCoverageBanner(0)).toEqual({
      title: "Coverage Check: all sentences covered",
      badgeText: "0 uncovered",
      tone: "success",
    });
  });

  it("keeps Risk Radar and Tension collapsed by default when findings are only low/medium, showing count and highest severity", () => {
    const mediumRiskText =
      "Need a 4-page clinic website with online booking by 15 August 2026. Budget is ₹40,000. Free lifetime support included.";
    const { ledger } = analyzeDeterministic(mediumRiskText);
    const risks = detectCommercialRisks(ledger);

    const defaults = getDefaultAuditPanelStates({
      commercialRisks: risks,
      scopeTensions: [
        {
          id: "t_med",
          kind: "BUDGET_VS_SCOPE",
          severity: "medium",
          title: "Medium tension",
          clauseAQuote: "₹40,000",
          clauseBQuote: "online booking",
          explanation: "Tight budget for booking scope.",
        },
      ],
      uncoveredCount: 2,
      unresolvedConflictsCount: 0,
      blockedByCodeCount: 0,
    });

    expect(defaults.riskRadarExpanded).toBe(false);
    expect(defaults.tensionExpanded).toBe(false);
    expect(defaults.coverageExpanded).toBe(false);
    expect(defaults.expandedTopLevelCount).toBe(3);

    const riskBanner = formatRiskRadarBanner(risks);
    expect(riskBanner.title).toContain("Commercial Risk Radar (");
    expect(riskBanner.badgeText).toBe("Highest: Medium");
    expect(riskBanner.tone).toBe("medium");

    const tensionBanner = formatTensionBanner([
      {
        id: "t_med",
        kind: "BUDGET_VS_SCOPE",
        severity: "medium",
        title: "Medium tension",
        clauseAQuote: "₹40,000",
        clauseBQuote: "online booking",
        explanation: "Tight budget for booking scope.",
      },
    ]);
    expect(tensionBanner).toEqual({
      title: "Schedule & Scope Tension Engine (1)",
      badgeText: "Highest: Medium",
      tone: "medium",
    });

    expect(formatCoverageBanner(2)).toEqual({
      title: "Coverage Check (2)",
      badgeText: "2 sentences unextracted",
      tone: "medium",
    });
  });

  it("expands Risk Radar by default when a high-severity commercial risk is detected", () => {
    const riskyText =
      "Build a 4-page tutoring website. We expect unlimited revisions until happy and payment after launch.";
    const { ledger } = analyzeDeterministic(riskyText);
    const risks = detectCommercialRisks(ledger);
    const tensions = analyzeScopeTensions(ledger);

    const defaults = getDefaultAuditPanelStates({
      commercialRisks: risks,
      scopeTensions: tensions,
      uncoveredCount: 0,
      unresolvedConflictsCount: 0,
      blockedByCodeCount: 0,
    });

    expect(risks.some((r) => r.severity === "high")).toBe(true);
    expect(defaults.riskRadarExpanded).toBe(true);
    expect(formatRiskRadarBanner(risks).badgeText).toBe("Highest: High");
    expect(formatRiskRadarBanner(risks).tone).toBe("high");
  });

  it("expands Tension Engine by default when a high-severity schedule tension is detected", () => {
    const tensionText =
      "Build a 5-page bakery website launching on 10 March 2026. Neha will email the menu PDF and store photos by 15 March 2026.";
    const { ledger } = analyzeDeterministic(tensionText);
    const tensions = analyzeScopeTensions(ledger);

    const defaults = getDefaultAuditPanelStates({
      commercialRisks: [],
      scopeTensions: tensions,
      uncoveredCount: 0,
      unresolvedConflictsCount: 1,
      blockedByCodeCount: 2,
    });

    expect(tensions.some((t) => t.severity === "high")).toBe(true);
    expect(defaults.tensionExpanded).toBe(true);
    expect(defaults.showConflicts).toBe(true);
    expect(defaults.showBlockedByCode).toBe(true);
    expect(formatTensionBanner(tensions).badgeText).toBe("Highest: High");
  });
});
