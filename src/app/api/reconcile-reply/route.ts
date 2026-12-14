import { NextResponse } from "next/server";
import { buildBrief } from "@/lib/core/briefBuilder";
import { assertSafetyInvariants } from "@/lib/core/invariants";
import { reconcileTurn } from "@/lib/core/ledger";
import { monotonicMerge, verifyTrackBProposals } from "@/lib/core/merge";
import { maskWithOffsetMap } from "@/lib/core/privacy";
import { segmentText } from "@/lib/core/segmenter";
import { analyzeDeterministic } from "@/lib/core/trackA";
import type { LlmProviderId } from "@/lib/llm/resilient";
import { extractWithFailover } from "@/lib/llm/resilient";
import {
  ScopeLedgerSchema,
  UserDraftSchema,
  type UserDraft,
  type VerifiedRequirement,
} from "@/lib/schemas";
import {
  checkIpRateLimit,
  detectPromptInjection,
  extractClientIp,
  validateInputLength,
} from "@/lib/security/guard";

export const maxDuration = 30;

export async function POST(request: Request): Promise<NextResponse> {
  const ip = extractClientIp(request);
  const rate = await checkIpRateLimit(ip);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait before trying again." },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSeconds) },
      }
    );
  }

  let body: {
    ledger?: unknown;
    maskedReplyText?: unknown;
    replyText?: unknown;
    existingDraft?: unknown;
    simulateOutage?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const lengthCheck = validateInputLength(
    body?.maskedReplyText ?? body?.replyText
  );
  if (!lengthCheck.ok) {
    return NextResponse.json(
      { error: lengthCheck.error },
      { status: lengthCheck.status }
    );
  }
  // Never trust client-supplied maskedReplyText: always enforce server-side PII masking.
  const maskedReplyText = maskWithOffsetMap(lengthCheck.text).maskedText;

  const parsedLedger = ScopeLedgerSchema.safeParse(body?.ledger);
  if (!parsedLedger.success) {
    return NextResponse.json(
      { error: "Valid ScopeLedger is required." },
      { status: 400 }
    );
  }
  const ledger = parsedLedger.data;

  let existingDraft: UserDraft | undefined;
  if (body?.existingDraft !== undefined && body?.existingDraft !== null) {
    const parsedDraft = UserDraftSchema.safeParse(body.existingDraft);
    if (parsedDraft.success) {
      const d = parsedDraft.data;
      const maskedFields: UserDraft["fields"] = {};
      for (const [key, field] of Object.entries(d.fields)) {
        if (!field) continue;
        maskedFields[key as keyof UserDraft["fields"]] = {
          ...field,
          value: field.value ? maskWithOffsetMap(field.value).maskedText : field.value,
        };
      }
      existingDraft = {
        ...d,
        fields: maskedFields,
        questions: d.questions.map((q) => ({
          ...q,
          vague_quote: q.vague_quote
            ? maskWithOffsetMap(q.vague_quote).maskedText
            : q.vague_quote,
        })),
        sign_off_text: d.sign_off_text
          ? maskWithOffsetMap(d.sign_off_text).maskedText
          : d.sign_off_text,
      };
    }
  }

  const simulateOutage = body?.simulateOutage === true;
  const injection = detectPromptInjection(maskedReplyText);
  const nextTurnId =
    ledger.turns.length > 0
      ? Math.max(...ledger.turns.map((t) => t.turn_id)) + 1
      : 1;

  const replyTrackA = analyzeDeterministic(maskedReplyText, {
    projectType: ledger.project_type,
    turnId: nextTurnId,
    maskedSource: maskedReplyText,
  });

  let mode: "hybrid_verified" | "deterministic_fallback" =
    "deterministic_fallback";
  let fallbackReason: string | undefined = simulateOutage
    ? "simulated_outage"
    : undefined;
  let replyClaims: VerifiedRequirement[] = replyTrackA.ledger.requirements;
  let llmProvider: LlmProviderId | null = null;

  if (!simulateOutage) {
    try {
      // Gemini first; secondary provider only on 429/503/timeout. Output is
      // always re-verified through the firewall before merging.
      const llmRes = await extractWithFailover(maskedReplyText, {
        projectTypeHint: ledger.project_type,
      });

      if (llmRes.ok) {
        const replyClauses = segmentText(maskedReplyText);
        const verifiedB = verifyTrackBProposals(
          maskedReplyText,
          maskedReplyText,
          [],
          llmRes.data.requirements,
          replyClauses,
          nextTurnId
        );
        const mergedReply = monotonicMerge(replyTrackA.ledger, verifiedB, {
          projectType: ledger.project_type,
        });
        replyClaims = mergedReply.requirements;
        mode = "hybrid_verified";
        llmProvider = llmRes.provider;
        fallbackReason = undefined;
      } else {
        fallbackReason = llmRes.reason;
      }
    } catch {
      fallbackReason = "unexpected_error";
    }
  }

  const reconciled = reconcileTurn(
    ledger,
    nextTurnId,
    maskedReplyText,
    replyClaims,
    {
      maskedReply: maskedReplyText,
      existingDraft,
    }
  );

  const { draft: previewDraft, checklist: previewChecklist, topBlockers } =
    buildBrief(reconciled.previewLedger, { existingDraft });

  assertSafetyInvariants(reconciled.previewLedger, previewDraft);

  return NextResponse.json(
    {
      mode,
      provider: llmProvider,
      ...(fallbackReason ? { fallbackReason } : {}),
      diff: reconciled.diffActions,
      previewLedger: reconciled.previewLedger,
      previewDraft,
      previewChecklist,
      topBlockers,
      answeredDecisions: reconciled.answeredDecisions,
      nextTurnId,
      ignoredStale: reconciled.ignoredStale,
      promptInjectionDetected: injection.flagged,
    },
    { status: 200 }
  );
}
