import { maskWithOffsetMap } from "./privacy";
import { TBC } from "./briefText";
import type { DecisionKey, ScopeLedger, UserDraft } from "../schemas";

export type MilestonePresetId = "50_50" | "40_30_30" | "100";

export interface MilestonePresetDefinition {
  id: MilestonePresetId;
  label: string;
  shortLabel: string;
  stages: ReadonlyArray<{
    id: string;
    label: string;
    percent: number;
  }>;
}

export const MILESTONE_PRESETS: Record<MilestonePresetId, MilestonePresetDefinition> = {
  "50_50": {
    id: "50_50",
    label: "50/50 (Advance / Launch)",
    shortLabel: "50/50",
    stages: [
      { id: "m1", label: "Advance", percent: 50 },
      { id: "m2", label: "Launch", percent: 50 },
    ],
  },
  "40_30_30": {
    id: "40_30_30",
    label: "40/30/30 (Kickoff / Midpoint / Handover)",
    shortLabel: "40/30/30",
    stages: [
      { id: "m1", label: "Kickoff", percent: 40 },
      { id: "m2", label: "Midpoint", percent: 30 },
      { id: "m3", label: "Handover", percent: 30 },
    ],
  },
  "100": {
    id: "100",
    label: "100% (On Completion)",
    shortLabel: "100%",
    stages: [{ id: "m1", label: "On Completion", percent: 100 }],
  },
};

export interface ParsedConfirmedBudget {
  confirmed: boolean;
  canCalculateMath: boolean;
  rawQuote: string | null;
  budgetDisplay: string;
  amount: number | null;
  hasDecimals: boolean;
  currencySymbol: string;
  currencyCode: string | null;
}

export interface MilestoneRow {
  /** Stable key scoped to preset + stage, e.g. "50_50:m1" */
  key: string;
  label: string;
  percent: number;
  amount: number | null;
  formattedAmount: string;
  paid: boolean;
}

export interface MilestonePlan {
  preset: MilestonePresetId;
  presetLabel: string;
  budgetConfirmed: boolean;
  canCalculateMath: boolean;
  budgetDisplay: string;
  currencySymbol: string;
  parsedTotal: number | null;
  formattedTotal: string;
  paidTotal: number | null;
  remainingTotal: number | null;
  paidTotalFormatted: string;
  remainingTotalFormatted: string;
  rows: MilestoneRow[];
}

export interface MilestoneInvoiceOptions {
  projectTitle?: string;
  clientName?: string;
  builderName?: string;
  paymentNote?: string;
  maskPii?: boolean;
}

function detectCurrency(text: string): { symbol: string; code: string | null } {
  if (/₹|\bRs\.?\b|\bINR\b/i.test(text)) {
    return { symbol: "₹", code: "INR" };
  }
  if (/\$|\bUSD\b/i.test(text)) {
    return { symbol: "$", code: "USD" };
  }
  if (/€|\bEUR\b/i.test(text)) {
    return { symbol: "€", code: "EUR" };
  }
  if (/£|\bGBP\b/i.test(text)) {
    return { symbol: "£", code: "GBP" };
  }
  return { symbol: "", code: null };
}

function formatMoney(
  amount: number,
  currencySymbol: string,
  currencyCode: string | null,
  hasDecimals: boolean
): string {
  const locale = currencyCode === "INR" ? "en-IN" : "en-US";
  const rounded = hasDecimals ? Math.round(amount * 100) / 100 : Math.round(amount);
  const formattedNumber = new Intl.NumberFormat(locale, {
    minimumFractionDigits: hasDecimals && rounded % 1 !== 0 ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  }).format(rounded);
  return currencySymbol ? `${currencySymbol}${formattedNumber}` : formattedNumber;
}

function extractSingleMonetaryAmount(
  quote: string
): { amount: number; hasDecimals: boolean } | null {
  // Reject explicit ranges or multi-value budgets so we never invent a midpoint
  const rangeHint = /\b(?:to|between)\b|[-–—]/i;
  const tokenRe = /(?:₹|\$|€|£|INR|USD|EUR|GBP|Rs\.?)?\s*(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*([kK])?/g;

  const matches: Array<{ value: number; hasDecimals: boolean }> = [];
  for (const m of quote.matchAll(tokenRe)) {
    const rawNum = m[1].replace(/,/g, "");
    const suffix = m[2];
    const base = Number(rawNum);
    if (!Number.isFinite(base) || base <= 0) continue;
    const scaled = suffix ? base * 1000 : base;
    const hasDecimals = rawNum.includes(".") && !suffix;
    matches.push({ value: scaled, hasDecimals });
  }

  if (matches.length !== 1) {
    return null;
  }

  if (rangeHint.test(quote) && /\d\s*(?:[-–—]|to)\s*(?:₹|\$|€|£|Rs\.?)?\s*\d/i.test(quote)) {
    return null;
  }

  return { amount: matches[0].value, hasDecimals: matches[0].hasDecimals };
}

/**
 * Resolves the budget ONLY from a Confirmed ledger requirement (or a user-edited Confirmed field).
 * Unconfirmed, unclear, missing, excluded, or conflict-locked budgets return "To be confirmed"
 * with split math disabled.
 */
export function parseConfirmedBudget(
  ledger: ScopeLedger,
  draftFields?: UserDraft["fields"]
): ParsedConfirmedBudget {
  const unconfirmed: ParsedConfirmedBudget = {
    confirmed: false,
    canCalculateMath: false,
    rawQuote: null,
    budgetDisplay: TBC,
    amount: null,
    hasDecimals: false,
    currencySymbol: "",
    currencyCode: null,
  };

  const budgetField = draftFields?.budget;
  let quoteText = "";

  if (budgetField?.edited) {
    if (
      budgetField.status !== "Confirmed" ||
      !budgetField.value.trim() ||
      budgetField.value.trim().toLowerCase() === TBC.toLowerCase()
    ) {
      return unconfirmed;
    }
    quoteText = budgetField.value.trim();
  } else {
    const budgetReqs = ledger.requirements.filter((r) => r.decision === "budget");
    const hasConflict = budgetReqs.some(
      (r) => r.final_status === "Conflict Locked"
    );
    if (hasConflict) {
      return unconfirmed;
    }

    const supersededIds = new Set(
      ledger.diff_actions
        .filter((d) => d.action === "SUPERSEDE" && d.existing_requirement_id)
        .map((d) => d.existing_requirement_id as string)
    );

    const confirmed = budgetReqs.filter(
      (r) => r.final_status === "Confirmed" && !supersededIds.has(r.id)
    );
    if (confirmed.length === 0) {
      return unconfirmed;
    }

    // If draft field exists and disagrees with Confirmed status, fail closed
    if (budgetField && budgetField.status !== "Confirmed") {
      return unconfirmed;
    }

    const latest = confirmed[confirmed.length - 1];
    const quote = latest.evidence_quote?.trim() || latest.summary.trim();
    if (!quote || quote.toLowerCase() === TBC.toLowerCase()) {
      return unconfirmed;
    }
    quoteText = quote;
  }

  const currency = detectCurrency(quoteText);
  const parsed = extractSingleMonetaryAmount(quoteText);
  if (!parsed) {
    return {
      confirmed: true,
      canCalculateMath: false,
      rawQuote: quoteText,
      budgetDisplay: quoteText,
      amount: null,
      hasDecimals: false,
      currencySymbol: currency.symbol,
      currencyCode: currency.code,
    };
  }

  return {
    confirmed: true,
    canCalculateMath: true,
    rawQuote: quoteText,
    budgetDisplay: quoteText,
    amount: parsed.amount,
    hasDecimals: parsed.hasDecimals,
    currencySymbol: currency.symbol,
    currencyCode: currency.code,
  };
}

/**
 * Computes deterministic payment milestone rows from a Confirmed budget.
 * Uses minor-unit remainder distribution on the last milestone so parts always sum exactly to the total.
 */
export function computeMilestonePlan(
  ledger: ScopeLedger,
  preset: MilestonePresetId,
  paidMilestoneIds: string[] = [],
  draftFields?: UserDraft["fields"]
): MilestonePlan {
  const def = MILESTONE_PRESETS[preset] ?? MILESTONE_PRESETS["50_50"];
  const budget = parseConfirmedBudget(ledger, draftFields);
  const paidSet = new Set(paidMilestoneIds);

  if (!budget.confirmed || !budget.canCalculateMath || budget.amount === null) {
    const rows: MilestoneRow[] = def.stages.map((stage) => {
      const key = `${def.id}:${stage.id}`;
      return {
        key,
        label: stage.label,
        percent: stage.percent,
        amount: null,
        formattedAmount: TBC,
        paid: paidSet.has(key),
      };
    });

    return {
      preset: def.id,
      presetLabel: def.label,
      budgetConfirmed: budget.confirmed,
      canCalculateMath: false,
      budgetDisplay: budget.budgetDisplay,
      currencySymbol: budget.currencySymbol,
      parsedTotal: null,
      formattedTotal: budget.confirmed ? budget.budgetDisplay : TBC,
      paidTotal: null,
      remainingTotal: null,
      paidTotalFormatted: TBC,
      remainingTotalFormatted: TBC,
      rows,
    };
  }

  const scale = budget.hasDecimals ? 100 : 1;
  const totalUnits = Math.round(budget.amount * scale);
  let allocatedUnits = 0;

  const rows: MilestoneRow[] = def.stages.map((stage, idx) => {
    const isLast = idx === def.stages.length - 1;
    const stageUnits = isLast
      ? totalUnits - allocatedUnits
      : Math.round((totalUnits * stage.percent) / 100);
    allocatedUnits += stageUnits;

    const amount = stageUnits / scale;
    const key = `${def.id}:${stage.id}`;
    return {
      key,
      label: stage.label,
      percent: stage.percent,
      amount,
      formattedAmount: formatMoney(
        amount,
        budget.currencySymbol,
        budget.currencyCode,
        budget.hasDecimals
      ),
      paid: paidSet.has(key),
    };
  });

  const paidUnits = rows.reduce((acc, row) => {
    if (!row.paid || row.amount === null) return acc;
    return acc + Math.round(row.amount * scale);
  }, 0);
  const remainingUnits = Math.max(0, totalUnits - paidUnits);
  const paidTotal = paidUnits / scale;
  const remainingTotal = remainingUnits / scale;

  return {
    preset: def.id,
    presetLabel: def.label,
    budgetConfirmed: true,
    canCalculateMath: true,
    budgetDisplay: budget.budgetDisplay,
    currencySymbol: budget.currencySymbol,
    parsedTotal: budget.amount,
    formattedTotal: formatMoney(
      budget.amount,
      budget.currencySymbol,
      budget.currencyCode,
      budget.hasDecimals
    ),
    paidTotal,
    remainingTotal,
    paidTotalFormatted: formatMoney(
      paidTotal,
      budget.currencySymbol,
      budget.currencyCode,
      budget.hasDecimals
    ),
    remainingTotalFormatted: formatMoney(
      remainingTotal,
      budget.currencySymbol,
      budget.currencyCode,
      budget.hasDecimals
    ),
    rows,
  };
}

const DELIVERABLE_DECISIONS: ReadonlyArray<DecisionKey> = [
  "deliverable",
  "pages_scope",
  "features",
];

function getConfirmedDeliverableLines(
  ledger: ScopeLedger,
  draftFields?: UserDraft["fields"]
): string[] {
  const lines: string[] = [];
  const supersededIds = new Set(
    ledger.diff_actions
      .filter((d) => d.action === "SUPERSEDE" && d.existing_requirement_id)
      .map((d) => d.existing_requirement_id as string)
  );

  for (const decision of DELIVERABLE_DECISIONS) {
    const field = draftFields?.[decision];
    if (field?.edited) {
      if (
        field.status === "Confirmed" &&
        field.value.trim() &&
        field.value.trim().toLowerCase() !== TBC.toLowerCase()
      ) {
        lines.push(`- [Added by builder, please confirm] ${field.value.trim()}`);
      }
      continue;
    }

    const reqs = ledger.requirements.filter((r) => r.decision === decision);
    if (reqs.some((r) => r.final_status === "Conflict Locked")) {
      continue;
    }

    for (const r of reqs) {
      if (r.final_status === "Confirmed" && !supersededIds.has(r.id)) {
        const quote = r.evidence_quote?.trim() || r.summary.trim();
        if (quote) lines.push(`- "${quote}"`);
      }
    }
  }

  return lines.length > 0 ? lines : [`- ${TBC}`];
}

/**
 * Generates a deterministic Markdown Milestone & Invoice Draft from confirmed facts only.
 * Respects `maskPii` by masking emails, phones, UPIs, URLs, and IDs when enabled.
 */
export function composeMilestoneInvoiceDraft(
  ledger: ScopeLedger,
  plan: MilestonePlan,
  options: MilestoneInvoiceOptions = {},
  draftFields?: UserDraft["fields"]
): string {
  const title = options.projectTitle?.trim() || "Project";
  const client = options.clientName?.trim();
  const builder = options.builderName?.trim();
  const paymentNote = options.paymentNote?.trim();

  const lines: string[] = [`# ${title} — Payment Milestones & Invoice Draft`, ""];

  if (client) lines.push(`Client: ${client}`);
  if (builder) lines.push(`Builder: ${builder}`);
  lines.push(`Confirmed Budget: ${plan.budgetConfirmed ? plan.formattedTotal : TBC}`);
  lines.push(`Milestone Split: ${plan.presetLabel}`);
  lines.push("");

  lines.push("## Confirmed Deliverables");
  lines.push(...getConfirmedDeliverableLines(ledger, draftFields));
  lines.push("");

  lines.push("## Payment Milestones");
  lines.push("| Milestone | Split | Amount | Status |");
  lines.push("| --- | --- | --- | --- |");
  for (const row of plan.rows) {
    const status = row.paid ? "[x] Paid" : "[ ] Unpaid";
    lines.push(`| ${row.label} | ${row.percent}% | ${row.formattedAmount} | ${status} |`);
  }
  lines.push("");

  if (plan.canCalculateMath) {
    lines.push(`Paid to Date: ${plan.paidTotalFormatted}`);
    lines.push(`Balance Remaining: ${plan.remainingTotalFormatted}`);
  } else {
    lines.push(`Paid to Date: ${TBC}`);
    lines.push(`Balance Remaining: ${TBC}`);
  }

  if (paymentNote) {
    lines.push("");
    lines.push("## Payment / UPI Note");
    lines.push(paymentNote);
  }

  const rawOutput = lines.join("\n");
  if (options.maskPii) {
    return maskWithOffsetMap(rawOutput).maskedText;
  }
  return rawOutput;
}
