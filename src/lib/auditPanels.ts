import type { CommercialRiskFlag, RiskSeverity } from "./core/riskRadar";
import type { ScopeTension } from "./core/tension";

export type BannerTone = "neutral" | "success" | "low" | "medium" | "high";

export interface AuditPanelStateInput {
  commercialRisks: readonly CommercialRiskFlag[];
  scopeTensions: readonly ScopeTension[];
  uncoveredCount: number;
  unresolvedConflictsCount: number;
  blockedByCodeCount: number;
}

export interface AuditPanelDefaults {
  riskRadarExpanded: boolean;
  tensionExpanded: boolean;
  coverageExpanded: boolean;
  showConflicts: boolean;
  showBlockedByCode: boolean;
  expandedTopLevelCount: number;
}

export interface AuditBannerSummary {
  title: string;
  badgeText: string;
  tone: BannerTone;
}

export function getHighestRiskSeverity(
  risks: readonly CommercialRiskFlag[]
): RiskSeverity | null {
  if (risks.some((r) => r.severity === "high")) return "high";
  if (risks.some((r) => r.severity === "medium")) return "medium";
  if (risks.some((r) => r.severity === "low")) return "low";
  return null;
}

export function getHighestTensionSeverity(
  tensions: readonly ScopeTension[]
): "high" | "medium" | null {
  if (tensions.some((t) => t.severity === "high")) return "high";
  if (tensions.some((t) => t.severity === "medium")) return "medium";
  return null;
}

/**
 * Pure decision helper determining which Audit tab panels start expanded
 * by default and which empty action panels are hidden.
 */
export function getDefaultAuditPanelStates(
  input: AuditPanelStateInput
): AuditPanelDefaults {
  const riskRadarExpanded = getHighestRiskSeverity(input.commercialRisks) === "high";
  const tensionExpanded = getHighestTensionSeverity(input.scopeTensions) === "high";
  const coverageExpanded = false;
  const showConflicts = input.unresolvedConflictsCount > 0;
  const showBlockedByCode = input.blockedByCodeCount > 0;

  // Readiness + Extracted Claims + Open Blockers are always expanded (3).
  // Conflicts expand only when non-empty; Blocked-by-Code starts collapsed when shown.
  // Risk Radar and Tension expand by default only when a high-severity item exists.
  const expandedTopLevelCount =
    3 +
    (showConflicts ? 1 : 0) +
    (riskRadarExpanded ? 1 : 0) +
    (tensionExpanded ? 1 : 0) +
    (coverageExpanded ? 1 : 0);

  return {
    riskRadarExpanded,
    tensionExpanded,
    coverageExpanded,
    showConflicts,
    showBlockedByCode,
    expandedTopLevelCount,
  };
}

function capitalizeSeverity(sev: "high" | "medium" | "low"): string {
  return sev === "high" ? "High" : sev === "medium" ? "Medium" : "Low";
}

export function formatRiskRadarBanner(
  risks: readonly CommercialRiskFlag[]
): AuditBannerSummary {
  if (risks.length === 0) {
    return {
      title: "Commercial Risk Radar: no findings",
      badgeText: "No findings",
      tone: "success",
    };
  }
  const highest = getHighestRiskSeverity(risks) ?? "low";
  return {
    title: `Commercial Risk Radar (${risks.length})`,
    badgeText: `Highest: ${capitalizeSeverity(highest)}`,
    tone: highest,
  };
}

export function formatTensionBanner(
  tensions: readonly ScopeTension[]
): AuditBannerSummary {
  if (tensions.length === 0) {
    return {
      title: "Schedule & Scope Tension Engine: no findings",
      badgeText: "No findings",
      tone: "success",
    };
  }
  const highest = getHighestTensionSeverity(tensions) ?? "medium";
  return {
    title: `Schedule & Scope Tension Engine (${tensions.length})`,
    badgeText: `Highest: ${capitalizeSeverity(highest)}`,
    tone: highest,
  };
}

export function formatCoverageBanner(uncoveredCount: number): AuditBannerSummary {
  if (uncoveredCount === 0) {
    return {
      title: "Coverage Check: all sentences covered",
      badgeText: "0 uncovered",
      tone: "success",
    };
  }
  return {
    title: `Coverage Check (${uncoveredCount})`,
    badgeText: `${uncoveredCount} sentence${uncoveredCount === 1 ? "" : "s"} unextracted`,
    tone: "medium",
  };
}
