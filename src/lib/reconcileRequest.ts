import { maskWithOffsetMap, type MaskResult } from "./core/privacy";
import type { DecisionKey, DraftField, ScopeLedger, UserDraft } from "./schemas";

export interface ReconcileRequestParams {
  apiLedger: ScopeLedger;
  replyText: string;
  existingDraft?: UserDraft | null;
  simulateOutage?: boolean;
  maskRes?: MaskResult;
  namesToHide?: readonly string[];
}

export interface ReconcileRequestBody {
  ledger: ScopeLedger;
  maskedReplyText: string;
  existingDraft: UserDraft | null;
  simulateOutage: boolean;
}

/**
 * Strips raw field values, raw sign-off text, and raw vague quotes from
 * existingDraft before uploading to /api/reconcile-reply. Keeps field keys,
 * edited flags, and source_requirement_ids so PROTECTED_DIFF still works
 * without leaking unmasked PII or mutating the local draft.
 */
export function sanitizeDraftForUpload(
  existingDraft?: UserDraft | null
): UserDraft | null {
  if (!existingDraft) return null;

  const sanitizedFields: Partial<Record<DecisionKey, DraftField>> = {};
  for (const [key, field] of Object.entries(existingDraft.fields)) {
    if (!field) continue;
    sanitizedFields[key as DecisionKey] = {
      ...field,
      value: "",
      source_requirement_ids: [...field.source_requirement_ids],
    };
  }

  return {
    ...existingDraft,
    fields: sanitizedFields,
    questions: existingDraft.questions.map((q) => ({
      ...q,
      vague_quote: null,
    })),
    sign_off_text: "",
  };
}

/**
 * Builds the JSON request body for /api/reconcile-reply with locally masked
 * reply text and a sanitized draft containing zero raw field/quote values.
 */
export function buildReconcileRequestBody(
  params: ReconcileRequestParams
): ReconcileRequestBody {
  const maskRes =
    params.maskRes ??
    maskWithOffsetMap(params.replyText, { namesToHide: params.namesToHide });
  return {
    ledger: params.apiLedger,
    maskedReplyText: maskRes.maskedText,
    existingDraft: sanitizeDraftForUpload(params.existingDraft),
    simulateOutage: Boolean(params.simulateOutage),
  };
}
