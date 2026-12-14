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
