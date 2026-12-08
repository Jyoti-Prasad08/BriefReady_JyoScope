import type {
  DecisionKey,
  RequirementStatus,
  ScopeLedger,
  VerifiedRequirement,
} from "../schemas";
import { DECISION_ORDER, DECISION_RUBRIC } from "./rubric";

export interface SignOffOptions {
  includeExcluded?: boolean;
  includeRevisions?: boolean;
  revisionsCount?: number;
  projectTitle?: string;
}

function resolveDecisionStatusForSignOff(
  activeReqs: VerifiedRequirement[],
  decision: DecisionKey
): RequirementStatus {
  const forKey = activeReqs.filter((r) => r.decision === decision);
  if (forKey.some((r) => r.final_status === "Conflict Locked")) {
    return "Conflict Locked";
  }
  if (forKey.some((r) => r.final_status === "Confirmed")) {
    return "Confirmed";
  }
  if (
    decision === "exclusions" &&
    forKey.some((r) => r.final_status === "Excluded")
  ) {
    return "Excluded";
  }
  if (forKey.some((r) => r.final_status === "Needs Review")) {
    return "Needs Review";
  }
  if (forKey.some((r) => r.final_status === "Unclear")) {
    return "Unclear";
  }
  return "Missing";
}

/**
 * 100% deterministic Sign-Off composer with zero unconfirmed defaults.
 * Revisions line appears ONLY if options.includeRevisions === true.
 */
export function composeSignOff(
  ledger: ScopeLedger,
  options?: SignOffOptions
): string {
  const active = ledger.requirements.filter(
    (r) => r.superseded_by_turn === null
  );
  const confirmed = active.filter((r) => r.final_status === "Confirmed");
  const excluded = active.filter((r) => r.final_status === "Excluded");

  const lines: string[] = [];
  const title = options?.projectTitle?.trim();
  lines.push(title ? `${title} — Scope Sign-Off` : "Scope Sign-Off");
  lines.push("");

  // 1. Confirmed Scope
  lines.push("Confirmed Scope:");
  if (confirmed.length === 0) {
    lines.push("- No scope items confirmed yet.");
  } else {
    for (const decision of DECISION_ORDER) {
      const items = confirmed.filter((i) => i.decision === decision);
      if (items.length === 0) continue;
      const label = DECISION_RUBRIC[decision].label;
      const quotes = items
        .map((i) => i.evidence_quote)
        .filter((q): q is string => Boolean(q && q.trim()));
      lines.push(
        `- ${label}: ${quotes.length > 0 ? quotes.join(" · ") : "To be confirmed"}`
      );
    }
  }

  // 2. Explicitly Excluded (only if present or explicitly toggled true)
  const shouldShowExcluded =
    options?.includeExcluded === true ||
    (options?.includeExcluded !== false && excluded.length > 0);
  if (shouldShowExcluded) {
    lines.push("");
    lines.push("Explicitly Excluded:");
    if (excluded.length === 0) {
      lines.push("- None specified.");
    } else {
      for (const item of excluded) {
        const quote = item.evidence_quote?.trim()
          ? item.evidence_quote
          : "To be confirmed";
        lines.push(`- ${quote}`);
      }
    }
  }

  // 3. To Be Confirmed (never auto-fills defaults)
  const unresolvedDecisions = DECISION_ORDER.filter((decision) => {
    const status = resolveDecisionStatusForSignOff(active, decision);
    return status !== "Confirmed" && status !== "Excluded";
  });

  lines.push("");
  lines.push("To Be Confirmed:");
  if (unresolvedDecisions.length === 0) {
    lines.push("- All 12 scope decisions confirmed.");
  } else {
    for (const decision of unresolvedDecisions) {
      const label = DECISION_RUBRIC[decision].label;
      lines.push(`- ${label}: To be confirmed`);
    }
  }

  // 4. Optional Revisions line ONLY when explicitly opted in
  if (options?.includeRevisions === true) {
    const count = options.revisionsCount ?? 2;
    lines.push("");
    lines.push(`Revisions: ${count} rounds of revisions included.`);
  }

  return lines.join("\n");
}
