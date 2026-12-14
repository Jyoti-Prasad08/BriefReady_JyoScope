import type { DiffActionType, VerifiedRequirement } from "@/lib/schemas";

export const DIFF_ACTION_DISPLAY_LABELS: Record<DiffActionType, string> = {
  PROMOTE: "Answered",
  SUPERSEDE: "Replaced",
  CONFLICT_LOCK: "Conflict - pick one",
  PROTECTED_DIFF: "Your edit kept",
};

export const REQUIREMENT_SOURCE_DISPLAY_LABELS: Record<
  VerifiedRequirement["source"],
  string
> = {
  trackA: "Rule check",
  hybrid_verified: "AI + rule check",
  client_reply: "Client reply",
  user: "Added by you",
};

export const VERIFICATION_STATUS_DISPLAY_LABELS: Record<
  VerifiedRequirement["verification_status"],
  string
> = {
  verified_exact: "Exact quote match",
  verified_normalized: "Normalized quote match",
  unverified_flagged: "Unverified (flagged)",
  not_applicable: "Manual entry",
};

export function formatDiffActionLabel(action: DiffActionType): string {
  return DIFF_ACTION_DISPLAY_LABELS[action];
}

export function formatRequirementSource(
  source: VerifiedRequirement["source"]
): string {
  return REQUIREMENT_SOURCE_DISPLAY_LABELS[source];
}

export function formatVerificationStatus(
  status: VerifiedRequirement["verification_status"]
): string {
  return VERIFICATION_STATUS_DISPLAY_LABELS[status];
}

const FALLBACK_REASON_LABELS: Record<string, string> = {
  http_429: "API busy, switched to instant local check",
  rate_limited_429: "API busy, switched to instant local check",
  missing_api_key: "local mode",
  simulated_outage: "simulated outage",
  network_error: "connection unavailable, running local check",
  timeout: "AI timed out, running local check",
  unavailable_503: "AI service unavailable, running local check",
  invalid_json_or_zod: "AI format rejected, running local check",
  tour_preview: "interactive tour preview",
};

export function formatFallbackBadgeText(
  fallbackReason: string | null | undefined,
  prefix = "Offline Rules"
): string {
  const key = (fallbackReason ?? "").trim();
  const mapped =
    FALLBACK_REASON_LABELS[key] ??
    (key.startsWith("http_")
      ? "API unavailable, switched to instant local check"
      : "local check");
  return `${prefix} — ${mapped}`;
}
