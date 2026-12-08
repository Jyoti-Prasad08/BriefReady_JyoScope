function clipQuote(quote?: string | null): string | null {
  const trimmed = quote?.trim();
  if (!trimmed) return null;
  const clipped =
    trimmed.length > 36 ? `${trimmed.slice(0, 35).trimEnd()}…` : trimmed;
  return `“${clipped}”`;
}

function normalizeTracePrefix(code: string): string {
  const trimmed = code.trim();
  if (trimmed.startsWith("FAIL_ALIGN")) return "FAIL_ALIGN";
  if (trimmed.startsWith("FAIL_DIGIT_LOCK:QUOTE_MISMATCH")) {
    return "FAIL_DIGIT_LOCK:QUOTE_MISMATCH";
  }
  if (trimmed.startsWith("FAIL_DIGIT_LOCK:INVENTED")) {
    return "FAIL_DIGIT_LOCK:INVENTED";
  }
  if (trimmed.startsWith("DOWNGRADE_CLAUSE_ROLE")) return "DOWNGRADE_CLAUSE_ROLE";
  if (trimmed.startsWith("CONFLICT_LOCK_TURN_")) return "CONFLICT_LOCK_TURN";
  return trimmed;
}

/**
 * Converts any internal firewall or ledger trace code into a concise
 * plain-English sentence (<= 140 chars) with no raw UPPER_SNAKE tokens.
 */
export function explainTrace(code: string, quote?: string | null): string {
  const key = normalizeTracePrefix(code);
  const quoted = clipQuote(quote);

  switch (key) {
    case "FAIL_ALIGN":
      return "Flagged for review because the quote did not match verbatim text in the message.";
    case "FAIL_DIGIT_LOCK:QUOTE_MISMATCH":
      return "Flagged for review because a number in the quote differed from the client's message.";
    case "FAIL_DIGIT_LOCK:INVENTED":
      return "Flagged for review because the summary included a number not stated by the client.";
    case "REJECT_INSTRUCTION_QUARANTINE":
      return "Blocked because the quote came from an instruction-like prompt rather than a scope request.";
    case "DOWNGRADE_CLAUSE_ROLE":
      return "Marked Unclear because this appeared as background context or a question, not a request.";
    case "BLOCK_HANDOFF_DATE_AS_DEADLINE":
      return "Marked Unclear as a deadline because this date is when the client sends assets, not launch.";
    case "CLAUSE_NEGATION_FLIP_EXCLUDED":
      return "Marked Excluded because the client's sentence explicitly ruled this item out.";
    case "DOWNGRADE_HEDGE_OR_DEFERRAL":
      return "Marked Unclear because the wording is tentative or deferred to a later phase.";
    case "BLOCK_NON_BUDGET_CURRENCY":
      return "Marked Unclear because this amount refers to a price, fee, or threshold, not project budget.";
    case "DOWNGRADE_APPROX_NUMBER_GUARD": {
      const target =
        quote && /[₹$€£]|\b(?:rs|inr|usd|budget|cost|price|k)\b/i.test(quote)
          ? "budget"
          : "figure";
      return quoted
        ? `Marked Unclear because ${quoted} is an estimate, not a fixed ${target}.`
        : `Marked Unclear because this amount is an estimate, not a fixed ${target}.`;
    }
    case "DOWNGRADE_VAGUE_TERM_GUARD":
      return quoted
        ? `Marked Unclear because ${quoted} is subjective or unquantified and needs confirmation.`
        : "Marked Unclear because the wording is subjective or unquantified and needs confirmation.";
    case "REJECT_PII_ONLY_QUOTE":
      return "Flagged for review because the quote only contained contact details or an identifier.";
    case "DOWNGRADE_CATEGORY_MISMATCH":
      return "Flagged for review because the quote does not clearly support this scope category.";
    case "DOWNGRADE_MISSING_BUDGET_WORDING":
      return "Marked Unclear because the amount lacks clear budget or pricing wording in that sentence.";
    case "AMBIGUOUS_REPEATED_QUOTE_POLARITY":
      return "Flagged for review because this phrase appears in both included and excluded parts of the message.";
    case "DOWNGRADE_TRUNCATED_QUANTITY":
      return "Marked Unclear because a nearby qualifier or range was clipped off this figure.";
    case "CONFLICT_LOCK_INTRA_TURN":
      return "Conflict Locked because the message gives contradictory details for this item.";
    case "CONFLICT_LOCK_TURN":
      return "Conflict Locked because the client's reply contradicted an earlier confirmed detail.";
    case "PROTECTED_MANUAL_EDIT":
      return "Kept your manual edit protected until you choose whether to replace it.";
    case "TRACK_A_UNMAPPED_REQUIREMENT":
      return "Flagged for review because this looks like a requirement outside standard categories.";
    default:
      return "Flagged for review by the scope verification firewall.";
  }
}
