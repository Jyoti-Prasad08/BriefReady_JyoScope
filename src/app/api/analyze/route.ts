import { NextResponse } from "next/server";
import { buildBrief } from "@/lib/core/briefBuilder";
import { assertSafetyInvariants } from "@/lib/core/invariants";
import { monotonicMerge, verifyTrackBProposals } from "@/lib/core/merge";
import { maskWithOffsetMap } from "@/lib/core/privacy";
import { segmentText } from "@/lib/core/segmenter";
import { analyzeDeterministic } from "@/lib/core/trackA";
import { extractBlockedProposals } from "@/lib/core/verifier";
import type { E2EGeminiFault } from "@/lib/llm/gemini";
import { extractWithFailover } from "@/lib/llm/resilient";
import {
  ProjectTypeSchema,
  WorkflowModeSchema,
  type ProjectType,
  type WorkflowMode,
} from "@/lib/schemas";
import {
  checkIpRateLimit,
  detectPromptInjection,
  extractClientIp,
  validateInputLength,
} from "@/lib/security/guard";

export const maxDuration = 30;

const VALID_E2E_FAULTS = new Set<E2EGeminiFault>([
  "429",
  "503",
  "timeout",
  "malformed_then_ok",
  "malformed_twice",
]);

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
    maskedText?: unknown;
    text?: unknown;
    projectType?: unknown;
    workflowMode?: unknown;
    simulateOutage?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const lengthCheck = validateInputLength(body?.maskedText ?? body?.text);
  if (!lengthCheck.ok) {
    return NextResponse.json(
      { error: lengthCheck.error },
      { status: lengthCheck.status }
    );
  }
  // Never trust client-supplied maskedText: always enforce server-side PII masking.
  const maskedText = maskWithOffsetMap(lengthCheck.text).maskedText;

  let projectTypeOverride: ProjectType | undefined;
  if (body?.projectType !== undefined && body?.projectType !== null) {
    const parsedType = ProjectTypeSchema.safeParse(body.projectType);
    if (!parsedType.success) {
      return NextResponse.json(
        { error: "Invalid projectType." },
        { status: 400 }
      );
    }
    projectTypeOverride = parsedType.data;
  }

  let workflowMode: WorkflowMode = "new_project";
  if (body?.workflowMode !== undefined && body?.workflowMode !== null) {
    const parsedMode = WorkflowModeSchema.safeParse(body.workflowMode);
    if (!parsedMode.success) {
      return NextResponse.json(
        { error: "Invalid workflowMode." },
        { status: 400 }
      );
    }
    workflowMode = parsedMode.data;
  }

  const simulateOutage = body?.simulateOutage === true;
  const injection = detectPromptInjection(maskedText);

  const trackA = analyzeDeterministic(maskedText, {
    projectType: projectTypeOverride,
    workflowMode,
    maskedSource: maskedText,
  });

  if (simulateOutage) {
    assertSafetyInvariants(trackA.ledger);
    const { draft, checklist, topBlockers } = buildBrief(trackA.ledger, {
      workflowMode,
    });
    return NextResponse.json(
      {
        mode: "deterministic_fallback",
        fallbackReason: "simulated_outage",
        provider: null,
        ledger: trackA.ledger,
        draft,
        checklist,
        topBlockers,
        promptInjectionDetected: injection.flagged,
        blocked_by_code: [],
      },
      { status: 200 }
    );
  }

  const rawFaultHeader =
    process.env.ALLOW_E2E_FAULT_INJECTION === "1"
      ? request.headers.get("x-e2e-gemini-fault")?.trim()
      : undefined;
  const e2eFault =
    rawFaultHeader && VALID_E2E_FAULTS.has(rawFaultHeader as E2EGeminiFault)
      ? (rawFaultHeader as E2EGeminiFault)
      : undefined;

  try {
    // Gemini first; optional secondary provider (Groq) on 429/503/timeout.
    // Both providers receive only PII-masked text and their output must pass
    // verifyTrackBProposals() + monotonicMerge() below.
    const llmRes = await extractWithFailover(maskedText, {
      projectTypeHint: projectTypeOverride,
      e2eFault,
    });

    if (!llmRes.ok) {
      assertSafetyInvariants(trackA.ledger);
      const { draft, checklist, topBlockers } = buildBrief(trackA.ledger, {
        workflowMode,
      });
      return NextResponse.json(
        {
          mode: "deterministic_fallback",
          fallbackReason: llmRes.reason,
          provider: null,
          ledger: trackA.ledger,
          draft,
          checklist,
          topBlockers,
          promptInjectionDetected: injection.flagged,
          blocked_by_code: [],
        },
        { status: 200 }
      );
    }

    const clauses = segmentText(maskedText);
    const verifiedTrackB = verifyTrackBProposals(
      maskedText,
      maskedText,
      [],
      llmRes.data.requirements,
      clauses,
      0
    );
    const blockedByCode = extractBlockedProposals(
      llmRes.data.requirements,
      verifiedTrackB
    );

    const mergedLedger = monotonicMerge(trackA.ledger, verifiedTrackB, {
      projectType: projectTypeOverride ?? trackA.projectType,
      secondaryTypes: projectTypeOverride ? undefined : trackA.secondaryTypes,
    });
    const ledgerWithMode =
      workflowMode !== "new_project"
        ? { ...mergedLedger, workflow_mode: workflowMode }
        : mergedLedger;
    const { draft, checklist, topBlockers } = buildBrief(ledgerWithMode, {
      workflowMode,
    });
    assertSafetyInvariants(ledgerWithMode, draft);

    return NextResponse.json(
      {
        mode: "hybrid_verified",
        provider: llmRes.provider,
        ledger: ledgerWithMode,
        draft,
        checklist,
        topBlockers,
        promptInjectionDetected: injection.flagged,
        blocked_by_code: blockedByCode,
      },
      { status: 200 }
    );
  } catch {
    assertSafetyInvariants(trackA.ledger);
    const { draft, checklist, topBlockers } = buildBrief(trackA.ledger, {
      workflowMode,
    });
    return NextResponse.json(
      {
        mode: "deterministic_fallback",
        fallbackReason: "unexpected_error",
        provider: null,
        ledger: trackA.ledger,
        draft,
        checklist,
        topBlockers,
        promptInjectionDetected: injection.flagged,
        blocked_by_code: [],
      },
      { status: 200 }
    );
  }
}
