import type { ScopeLedger } from "../schemas";
import { segmentText } from "./segmenter";
import { hasNegationCue } from "./verifier";

export type RiskSeverity = "high" | "medium" | "low";

export interface CommercialRiskFlag {
  id: string;
  code: string;
  severity: RiskSeverity;
  title: string;
  quote: string | null;
  turnId: number | null;
  recommendation: string;
}

interface RiskPatternRule {
  code: string;
  severity: RiskSeverity;
  title: string;
  re: RegExp;
  recommendation: string;
}

const COMMERCIAL_RISK_RULES: readonly RiskPatternRule[] = [
  {
    code: "RISK_UNLIMITED_REVISIONS",
    severity: "high",
    title: "Unlimited revisions requested",
    re: /\b(?:unlimited|endless|infinite)\s+(?:\w+\s+){0,2}(?:revisions?|changes?|edits?|iterations?|tweaks?)\b|\bas\s+many\s+(?:revisions?|changes?)\s+as\s+(?:needed|required|we\s+want)\b|\bkeep\s+(?:changing|revising)\s+until\s+(?:happy|satisfied)\b/i,
    recommendation:
      "Replace open-ended revisions with an explicit cap (e.g., max 2 revision rounds) in Acceptance & Sign-Off.",
  },
  {
    code: "RISK_PAY_AFTER_LAUNCH",
    severity: "high",
    title: "Payment deferred until launch or subjective approval",
    re: /\b(?:pay(?:ment|ments)?\s+(?:after|post|on|upon|once)\s+(?:launch|go[\s-]?live|delivery|completion|approval|it\s+is\s+live|satisfied)|100%\s+(?:after|on)\s+(?:completion|delivery|launch)|no\s+(?:advance|deposit|upfront)|without\s+(?:any\s+)?(?:advance|deposit|upfront)|pay\s+(?:only\s+)?if\s+(?:it\s+)?(?:works|sells|we\s+like\s+it))\b/i,
    recommendation:
      "Lock milestone payments (e.g., upfront deposit + pre-launch sign-off milestone) before starting build work.",
  },
  {
    code: "RISK_UNPAID_SPEC_WORK",
    severity: "high",
    title: "Unpaid sample / spec work requested",
    re: /\b(?:free\s+(?:sample|demo|mockup|prototype|draft|trial)\s+(?:first|before)|do\s+a\s+(?:test|sample)\s+(?:design|page)\s+for\s+free|work\s+on\s+spec)\b/i,
    recommendation:
      "Clarify paid discovery or milestone fee before producing custom mockups or prototypes.",
  },
  {
    code: "RISK_OPEN_ENDED_SUPPORT",
    severity: "medium",
    title: "Free ongoing or lifetime support implied",
    re: /\b(?:free\s+(?:lifetime|forever|ongoing)\s+(?:support|maintenance|updates?)|lifetime\s+(?:support|maintenance|updates?)\s+(?:included|free)|24\s*\/\s*7\s+support\s+included)\b/i,
    recommendation:
      "Define a bounded post-launch bug-fix period (e.g., 14 days) and separate ongoing retainer terms.",
  },
];

/**
 * Pure zero-IO Commercial Risk Radar scanning client turns and ledger state
 * for high-risk commercial traps (unlimited revisions, pay after launch, unpaid spec).
 */
export function detectCommercialRisks(ledger: ScopeLedger): CommercialRiskFlag[] {
  const flags: CommercialRiskFlag[] = [];
  const seen = new Set<string>();

  for (const turn of ledger.turns) {
    const clauses = segmentText(turn.raw_source);
    for (const clause of clauses) {
      if (clause.role === "instruction" || clause.role === "exclusion") {
        continue;
      }
      if (hasNegationCue(clause.text)) {
        continue;
      }
      for (const rule of COMMERCIAL_RISK_RULES) {
        const match = rule.re.exec(clause.text);
        if (!match) continue;
        const key = `${rule.code}:${turn.turn_id}:${match[0].toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        flags.push({
          id: `risk_${rule.code.toLowerCase()}_t${turn.turn_id}_${flags.length}`,
          code: rule.code,
          severity: rule.severity,
          title: rule.title,
          quote: match[0].trim(),
          turnId: turn.turn_id,
          recommendation: rule.recommendation,
        });
      }
    }
  }

  const activeReqs = ledger.requirements.filter(
    (r) => r.superseded_by_turn === null
  );
  const hasConfirmedTerms = activeReqs.some(
    (r) => r.decision === "terms_acceptance" && r.final_status === "Confirmed"
  );
  if (!hasConfirmedTerms && !flags.some((f) => f.code === "RISK_UNLIMITED_REVISIONS")) {
    flags.push({
      id: "risk_missing_terms_cap",
      code: "RISK_MISSING_TERMS_CAP",
      severity: "low",
      title: "No revision cap or payment milestone confirmed",
      quote: null,
      turnId: null,
      recommendation:
        "Confirm revision limits and payment milestones before quoting or starting work.",
    });
  }

  const order: Record<RiskSeverity, number> = { high: 0, medium: 1, low: 2 };
  return flags.sort((a, b) => order[a.severity] - order[b.severity]);
}
