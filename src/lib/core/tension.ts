import type { ScopeLedger, VerifiedRequirement } from "../schemas";
import { canonicalizeNumbers } from "./aligner";

export type TensionKind =
  | "HANDOFF_AFTER_DEADLINE"
  | "TIMELINE_VS_SCOPE"
  | "BUDGET_VS_SCOPE"
  | "DEPENDENCY_TENSION"
  | "UNCONFIRMED_HANDOFF_VS_DEADLINE";

export interface ScopeTension {
  id: string;
  kind: TensionKind;
  severity: "high" | "medium";
  title: string;
  clauseAQuote: string;
  clauseBQuote: string;
  explanation: string;
}

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

function makeUtcMs(year: number, monthIdx: number, day: number): number | null {
  if (monthIdx < 0 || monthIdx > 11 || day < 1 || day > 31) return null;
  const dt = new Date(Date.UTC(year, monthIdx, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== monthIdx ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return dt.getTime();
}

export function parseCalendarTimestamp(
  text: string,
  fallbackYear = 2026
): { ms: number; hasExplicitYear: boolean } | null {
  const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(text);
  if (iso) {
    const ms = makeUtcMs(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    if (ms !== null) return { ms, hasExplicitYear: true };
  }

  const dmyMonth =
    /\b(\d{1,2})(?:st|nd|rd|th)?(?:\s+of)?\s+(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)(?:\s+(\d{4}))?\b/i.exec(
      text
    );
  if (dmyMonth) {
    const day = Number(dmyMonth[1]);
    const month = MONTH_MAP[dmyMonth[2].toLowerCase()];
    const hasYear = Boolean(dmyMonth[3]);
    const year = hasYear ? Number(dmyMonth[3]) : fallbackYear;
    const ms = makeUtcMs(year, month, day);
    if (ms !== null) return { ms, hasExplicitYear: hasYear };
  }

  const mdyMonth =
    /\b(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b/i.exec(
      text
    );
  if (mdyMonth) {
    const month = MONTH_MAP[mdyMonth[1].toLowerCase()];
    const day = Number(mdyMonth[2]);
    const hasYear = Boolean(mdyMonth[3]);
    const year = hasYear ? Number(mdyMonth[3]) : fallbackYear;
    const ms = makeUtcMs(year, month, day);
    if (ms !== null) return { ms, hasExplicitYear: hasYear };
  }

  const slash = /\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/.exec(text);
  if (slash) {
    const a = Number(slash[1]);
    const b = Number(slash[2]);
    let year = Number(slash[3]);
    if (year < 100) year += 2000;
    const day = a <= 12 && b > 12 ? b : a;
    const month = a <= 12 && b > 12 ? a - 1 : b - 1;
    const ms = makeUtcMs(year, month, day);
    if (ms !== null) return { ms, hasExplicitYear: true };
  }

  return null;
}

function reqQuote(req: VerifiedRequirement): string {
  return req.evidence_quote?.trim() ? req.evidence_quote.trim() : req.summary;
}

function extractTightDays(text: string): number | null {
  if (/\b(?:asap|quickly|urgently|immediately|jaldi|tomorrow)\b/i.test(text)) {
    return 2;
  }
  const dayMatch = /\b(\d+)\s*(?:days?)\b/i.exec(text);
  if (dayMatch) return Number(dayMatch[1]);
  const weekMatch = /\b(\d+)\s*(?:weeks?)\b/i.exec(text);
  if (weekMatch) return Number(weekMatch[1]) * 7;
  return null;
}

function extractMaxPageCount(reqs: VerifiedRequirement[]): {
  count: number;
  quote: string;
} | null {
  let maxCount = 0;
  let quote = "";
  for (const r of reqs) {
    if (r.decision !== "pages_scope") continue;
    const text = reqQuote(r);
    for (const num of canonicalizeNumbers(text)) {
      const val = Number(num);
      if (Number.isFinite(val) && val > maxCount) {
        maxCount = val;
        quote = text;
      }
    }
  }
  return maxCount > 0 ? { count: maxCount, quote } : null;
}

function extractInrEquivalentBudget(text: string): number | null {
  const nums = [...canonicalizeNumbers(text)]
    .map((n) => Number(n))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (nums.length === 0) return null;
  const maxVal = Math.max(...nums);
  if (/[₹]|\b(?:rs|inr)\b/i.test(text)) return maxVal;
  if (/\$|\busd\b/i.test(text)) return maxVal * 85;
  if (/[€]|\beur\b/i.test(text)) return maxVal * 90;
  if (/[£]|\bgbp\b/i.test(text)) return maxVal * 105;
  return maxVal >= 1000 ? maxVal : null;
}

const COMPLEX_FEATURE_RE =
  /\b(?:e-?commerce|online\s+(?:ordering|booking|appointment\s+booking|checkout|payments?)|(?:card|upi|razorpay|stripe)\s+payment(?:s)?|(?:user\s+)?(?:login|signup|authentication|auth)|admin\s+panel|loyalty\s+points?|live\s+inventory\s+sync|mobile\s+app)\b/i;

/**
 * Pure zero-IO Cross-Clause Schedule & Scope Tension Engine.
 * Detects operational contradictions across separate clauses/decisions
 * (e.g., handoff after launch, tight timeline vs heavy scope, low budget vs complex features,
 * or excluded dependencies).
 */
export function analyzeScopeTensions(ledger: ScopeLedger): ScopeTension[] {
  const tensions: ScopeTension[] = [];
  const active = ledger.requirements.filter(
    (r) => r.superseded_by_turn === null
  );
  const confirmed = active.filter((r) => r.final_status === "Confirmed");
  const excluded = active.filter((r) => r.final_status === "Excluded");

  const deadlines = confirmed.filter((r) => r.decision === "deadline");
  const handoffs = confirmed.filter((r) => r.decision === "responsibilities");

  // 1. Cross-clause Handoff Date vs Launch Deadline
  for (const dl of deadlines) {
    const dlText = reqQuote(dl);
    const dlParsed = parseCalendarTimestamp(dlText);
    if (!dlParsed) continue;
    const dlYear = new Date(dlParsed.ms).getUTCFullYear();

    for (const h of handoffs) {
      const hText = reqQuote(h);
      const hParsed = parseCalendarTimestamp(hText, dlYear);
      if (!hParsed) continue;
      const diffDays = Math.round(
        (dlParsed.ms - hParsed.ms) / (1000 * 60 * 60 * 24)
      );
      if (diffDays <= 2) {
        tensions.push({
          id: `tension_handoff_deadline_${dl.id}_${h.id}`,
          kind: "HANDOFF_AFTER_DEADLINE",
          severity: "high",
          title:
            diffDays < 0
              ? "Client asset handoff is after launch deadline"
              : "Client asset handoff leaves ≤ 2 days before launch",
          clauseAQuote: dlText,
          clauseBQuote: hText,
          explanation:
            diffDays < 0
              ? `Launch deadline ("${dlText}") falls before client handoff ("${hText}"). Move the launch date or pull handoff earlier.`
              : `Client handoff ("${hText}") is only ${diffDays} day(s) before target launch ("${dlText}").`,
        });
      }
    }
  }

  // 2. Tight Timeline vs Multi-Page / Complex Scope
  const pageInfo = extractMaxPageCount(confirmed);
  const complexConfirmed = confirmed.filter((r) =>
    COMPLEX_FEATURE_RE.test(reqQuote(r))
  );
  const deadlineCandidates = active.filter(
    (r) =>
      r.decision === "deadline" &&
      (r.final_status === "Confirmed" || r.final_status === "Unclear")
  );
  for (const dl of deadlineCandidates) {
    const dlText = reqQuote(dl);
    const days = extractTightDays(dlText);
    if (days !== null && days <= 7) {
      if ((pageInfo && pageInfo.count >= 8) || complexConfirmed.length >= 3) {
        const scopeQuote =
          pageInfo && pageInfo.count >= 8
            ? pageInfo.quote
            : complexConfirmed.map(reqQuote).slice(0, 3).join(", ");
        tensions.push({
          id: `tension_timeline_scope_${dl.id}`,
          kind: "TIMELINE_VS_SCOPE",
          severity: "high",
          title: "Aggressive timeline vs heavy scope",
          clauseAQuote: dlText,
          clauseBQuote: scopeQuote,
          explanation: `A ${days}-day turnaround ("${dlText}") conflicts with building "${scopeQuote}". Confirm phased milestones or extend the timeline.`,
        });
        break;
      }
    }
  }

  // 3. Budget vs Complex Scope Tension
  const budgetItems = active.filter(
    (r) =>
      r.decision === "budget" &&
      (r.final_status === "Confirmed" || r.final_status === "Unclear")
  );
  for (const b of budgetItems) {
    const bText = reqQuote(b);
    const inr = extractInrEquivalentBudget(bText);
    const heavyScope =
      ledger.project_type === "app" ||
      (pageInfo !== null && pageInfo.count >= 8) ||
      complexConfirmed.length >= 3;
    if (inr !== null && inr <= 15_000 && heavyScope) {
      const scopeQuote =
        complexConfirmed.length > 0
          ? complexConfirmed.map(reqQuote).slice(0, 3).join(", ")
          : pageInfo?.quote ?? ledger.project_type;
      tensions.push({
        id: `tension_budget_scope_${b.id}`,
        kind: "BUDGET_VS_SCOPE",
        severity: "medium",
        title: "Tight budget ceiling vs complex scope",
        clauseAQuote: bText,
        clauseBQuote: scopeQuote,
        explanation: `Stated budget ("${bText}") may be tight for "${scopeQuote}". Clarify MVP vs Phase 2 scope before quoting.`,
      });
      break;
    }
  }

  // 4. Exclusion vs Dependent Feature Tension
  const authExcluded = excluded.find((r) =>
    /\b(?:login|signup|auth|authentication|accounts?)\b/i.test(reqQuote(r))
  );
  const authDependent = confirmed.find((r) =>
    /\b(?:loyalty\s+points?|user\s+(?:dashboard|portal|profile)|saved\s+(?:orders?|addresses?)|membership)\b/i.test(
      reqQuote(r)
    )
  );
  if (authExcluded && authDependent) {
    tensions.push({
      id: `tension_dep_auth_${authDependent.id}_${authExcluded.id}`,
      kind: "DEPENDENCY_TENSION",
      severity: "medium",
      title: "Confirmed feature may require excluded user login",
      clauseAQuote: reqQuote(authDependent),
      clauseBQuote: reqQuote(authExcluded),
      explanation: `"${reqQuote(authDependent)}" normally relies on user accounts/login, which is currently excluded ("${reqQuote(authExcluded)}").`,
    });
  }

  // 5. Hard Launch Deadline without confirmed content or asset handoff
  const hasConfirmedContentOrHandoff = confirmed.some(
    (r) => r.decision === "content" || r.decision === "responsibilities"
  );
  const unreadyContent = active.find(
    (r) =>
      (r.decision === "content" || r.decision === "assets_design") &&
      /\b(?:not\s+ready|don'?t\s+have|need\s+a\s+logo)\b/i.test(reqQuote(r))
  );
  if (deadlines.length > 0 && (!hasConfirmedContentOrHandoff || unreadyContent)) {
    const dlQuote = reqQuote(deadlines[0]);
    const depQuote = unreadyContent
      ? reqQuote(unreadyContent)
      : "No content/asset handoff date confirmed";
    tensions.push({
      id: `tension_unconfirmed_handoff_${deadlines[0].id}`,
      kind: "UNCONFIRMED_HANDOFF_VS_DEADLINE",
      severity: "medium",
      title: "Launch date fixed without ready client assets",
      clauseAQuote: dlQuote,
      clauseBQuote: depQuote,
      explanation: `Target launch ("${dlQuote}") depends on client copy/assets ("${depQuote}"). Tie launch SLA to asset handoff date.`,
    });
  }

  return tensions;
}
