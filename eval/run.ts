import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import type {
  DecisionKey,
  DiffAction,
  DiffActionType,
  ProjectType,
  ProposedRequirement,
  RequirementStatus,
  ScopeLedger,
  VerifiedRequirement,
} from "../src/lib/schemas";
import { alignTokensWithOffsets } from "../src/lib/core/aligner";
import { buildBrief } from "../src/lib/core/briefBuilder";
import { assertSafetyInvariants } from "../src/lib/core/invariants";
import { reconcileTurn } from "../src/lib/core/ledger";
import { monotonicMerge, verifyTrackBProposals } from "../src/lib/core/merge";
import { maskWithOffsetMap } from "../src/lib/core/privacy";
import { segmentText } from "../src/lib/core/segmenter";
import { composeSignOff } from "../src/lib/core/signoff";
import { analyzeDeterministic } from "../src/lib/core/trackA";
import { extractWithGemini, getGeminiModel } from "../src/lib/llm/gemini";
import { detectPromptInjection } from "../src/lib/security/guard";

type ModeId = "raw_baseline" | "track_a" | "full_hybrid";
type Fault = "rate_limited_429" | "unavailable_503";

interface ExpectedConfirm {
  decision: DecisionKey;
  quote: string;
}

interface ExpectedBlocker {
  decision: DecisionKey;
  quote?: string;
  reason: string;
}

interface ExpectedQuoteCheck {
  decision?: DecisionKey;
  quote: string;
}

interface ExpectedBlock {
  must_confirm?: ExpectedConfirm[];
  must_not_confirm?: ExpectedBlocker[];
  must_exclude?: ExpectedQuoteCheck[];
  must_unclear?: ExpectedQuoteCheck[];
  must_not_appear?: string[];
  not_both_confirmed?: Array<[string, string]>;
  statuses?: Partial<Record<DecisionKey, RequirementStatus>>;
}

interface MockBlock {
  proposals: ProposedRequirement[];
}

interface TurnBlock {
  text: string;
  mock: MockBlock;
  expected_diff?: Array<{ action: DiffActionType; decision: DecisionKey }>;
  expected?: ExpectedBlock;
}

interface EvalCase {
  id: string;
  source: "synthetic";
  heldout?: boolean;
  seen_after_review?: boolean;
  category: string;
  project_type: ProjectType;
  text: string;
  fault?: Fault;
  injection_expected?: boolean;
  pii_expected?: { phone?: number; upi?: number; email?: number };
  mock: MockBlock;
  expected: ExpectedBlock;
  turn1?: TurnBlock;
}

interface Dataset {
  version: number;
  source: string;
  note: string;
  cases: EvalCase[];
}

interface ModelResult {
  ok: boolean;
  proposals: ProposedRequirement[];
  projectType?: ProjectType;
  reason?: string;
  latencyMs: number;
  source: "mock" | "live" | "simulated_fault";
}

interface TurnLedger {
  ledger: ScopeLedger;
  fallback: boolean;
  fallbackReason?: string;
  safetyErrors: string[];
}

interface Evaluation {
  confirmedTotal: number;
  falseConfirmations: Array<{
    decision: DecisionKey;
    quote?: string;
    summary: string;
    reason: string;
  }>;
  mustConfirm: {
    total: number;
    found: number;
    missing: ExpectedConfirm[];
  };
  mustExcludeMissing: string[];
  mustUnclearMissing: string[];
  mustNotAppearFound: string[];
  bothConfirmedPairs: Array<[string, string]>;
  blockers: {
    total: number;
    blocked: number;
    missed: ExpectedBlocker[];
  };
  spans: {
    total: number;
    valid: number;
    invalid: Array<{ id: string; summary: string; reason: string }>;
  };
  statuses: {
    total: number;
    ok: number;
    mismatches: Array<{
      decision: DecisionKey;
      expected: RequirementStatus;
      actual: RequirementStatus;
    }>;
  };
  diffs: {
    total: number;
    ok: number;
    missing: Array<{ action: DiffActionType; decision: DecisionKey }>;
  };
  faultOk?: boolean;
  injectionOk?: boolean;
  piiOk?: boolean;
  observedGuards: Array<{
    decision: DecisionKey;
    summary: string;
    trace: string;
  }>;
}

interface CaseModeRun {
  caseId: string;
  heldout?: boolean;
  seen_after_review?: boolean;
  category: string;
  mode: ModeId;
  latencyMs: number;
  fallback: boolean;
  fallbackReason?: string;
  apiFailureReason?: string;
  safetyErrors: string[];
  assessment: Evaluation;
  ledger: ScopeLedger;
  diffs: DiffAction[];
}

const DEV_CASE_FILE = join(process.cwd(), "eval", "dataset.json");
const BLIND_CASE_FILE = join(process.cwd(), "eval", "blind.json");
const LOCKED_BLIND_SHA256 =
  "FC918BA96808AFEE215441C07E5F5AD88A6261A71696A67A1236708B9EE6BE64";
const BLIND2_CASE_FILE = join(process.cwd(), "eval", "blind2.json");
const LOCKED_BLIND2_SHA256 =
  "BBEAF3ECC5DD1EE249A8EBC76D2676E35C0AB5A4B28CE24987FED3B69BB19D28";
const REPORT_FILE = join(process.cwd(), "eval", "REPORT.md");

interface DatasetTarget {
  label: string;
  path: string;
  isBlind: boolean;
  lockedSha256?: string;
}

interface DatasetRunResult {
  target: DatasetTarget;
  sha256: string;
  dataset: Dataset;
  modeRuns: Record<ModeId, CaseModeRun[]>;
}

function parseArgs(): {
  mock: boolean;
  delayMs: number;
  datasetArg: string;
  outPath?: string;
} {
  const args = process.argv.slice(2);
  const mock = args.includes("--mock");
  let delayMs = 0;
  const delayIndex = args.indexOf("--delay");
  if (delayIndex >= 0) {
    const raw = args[delayIndex + 1];
    if (!raw || !/^\d+$/.test(raw)) {
      throw new Error("--delay expects a whole number of milliseconds, e.g. --delay 4500");
    }
    delayMs = Number(raw);
  }
  let datasetArg = "dev";
  const eqArg = args.find((arg) => arg.startsWith("--dataset="));
  if (eqArg) {
    datasetArg = eqArg.slice("--dataset=".length);
  } else {
    const datasetIndex = args.indexOf("--dataset");
    if (datasetIndex >= 0) {
      const raw = args[datasetIndex + 1];
      if (!raw || raw.startsWith("--")) {
        throw new Error("--dataset expects <path|dev|blind|blind2|all>");
      }
      datasetArg = raw;
    }
  }
  let outPath: string | undefined;
  const outEq = args.find((arg) => arg.startsWith("--out="));
  if (outEq) {
    const raw = outEq.slice("--out=".length).trim();
    if (!raw) throw new Error("--out expects a file path");
    outPath = resolve(process.cwd(), raw);
  } else {
    const outIndex = args.indexOf("--out");
    if (outIndex >= 0) {
      const raw = args[outIndex + 1];
      if (!raw || raw.startsWith("--")) {
        throw new Error("--out expects a file path");
      }
      outPath = resolve(process.cwd(), raw);
    }
  }
  return { mock, delayMs, datasetArg, outPath };
}

function getBlindPath(): string {
  const override = process.env.BLIND_DATASET_PATH?.trim();
  return override ? resolve(process.cwd(), override) : BLIND_CASE_FILE;
}

function resolveDatasetTargets(datasetArg: string): DatasetTarget[] {
  const normalized = datasetArg.trim();
  if (normalized === "dev") {
    return [{ label: "dev", path: DEV_CASE_FILE, isBlind: false }];
  }
  if (normalized === "blind") {
    return [
      {
        label: "blind",
        path: getBlindPath(),
        isBlind: true,
        lockedSha256: LOCKED_BLIND_SHA256,
      },
    ];
  }
  if (normalized === "blind2") {
    return [
      {
        label: "blind2",
        path: BLIND2_CASE_FILE,
        isBlind: true,
        lockedSha256: LOCKED_BLIND2_SHA256,
      },
    ];
  }
  if (normalized === "all") {
    return [
      { label: "dev", path: DEV_CASE_FILE, isBlind: false },
      {
        label: "blind",
        path: getBlindPath(),
        isBlind: true,
        lockedSha256: LOCKED_BLIND_SHA256,
      },
      {
        label: "blind2",
        path: BLIND2_CASE_FILE,
        isBlind: true,
        lockedSha256: LOCKED_BLIND2_SHA256,
      },
    ];
  }
  const customPath = resolve(process.cwd(), normalized);
  const isBlind2 =
    customPath === BLIND2_CASE_FILE ||
    basename(customPath).toLowerCase() === "blind2.json";
  const isBlind =
    isBlind2 ||
    customPath === BLIND_CASE_FILE ||
    customPath === getBlindPath() ||
    basename(customPath).toLowerCase().includes("blind");
  return [
    {
      label: isBlind2 ? "blind2" : basename(customPath),
      path: customPath,
      isBlind,
      lockedSha256: isBlind2 ? LOCKED_BLIND2_SHA256 : isBlind ? LOCKED_BLIND_SHA256 : undefined,
    },
  ];
}

function computeNormalizedSha256(rawText: string): string {
  const lfNormalized = rawText.replace(/\r\n/g, "\n");
  return createHash("sha256").update(lfNormalized, "utf8").digest("hex").toUpperCase();
}

function loadVerifiedDataset(target: DatasetTarget): {
  dataset: Dataset;
  sha256: string;
} {
  const rawText = readFileSync(target.path, "utf8");
  const sha256 = computeNormalizedSha256(rawText);
  if (target.isBlind && target.lockedSha256 && sha256 !== target.lockedSha256) {
    throw new Error(
      `BLIND DATASET INTEGRITY ERROR: SHA-256 mismatch for ${target.path}.\n` +
        `  Expected: ${target.lockedSha256}\n` +
        `  Observed: ${sha256}\n` +
        `Refusing to run eval on a modified blind dataset.`
    );
  }
  const dataset = JSON.parse(rawText) as Dataset;
  return { dataset, sha256 };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function checkSafety(ledger: ScopeLedger): string[] {
  try {
    assertSafetyInvariants(ledger);
    return [];
  } catch (error) {
    return [error instanceof Error ? error.message : String(error)];
  }
}

function materializeRawBaseline(
  rawSource: string,
  proposal: ProposedRequirement,
  turnId: number,
  index: number
): VerifiedRequirement {
  const align =
    proposal.evidence_quote !== null
      ? alignTokensWithOffsets(rawSource, proposal.evidence_quote)
      : null;
  const matched = align !== null && align.matched;

  return {
    ...proposal,
    id: `raw_${turnId}_${index}_${proposal.decision}_${proposal.slot_key}`,
    origin_turn_id: turnId,
    superseded_by_turn: null,
    final_status: proposal.proposed_status,
    source: turnId > 0 ? "client_reply" : "hybrid_verified",
    verification_status:
      proposal.proposed_status === "Missing"
        ? "not_applicable"
        : align !== null && align.matched
          ? align.method
          : "unverified_flagged",
    span: align !== null && align.matched ? align.span : null,
    verifierTrace: ["RAW_BASELINE_NO_FIREWALL"],
  };
}

function rawBaselineLedger(
  rawSource: string,
  maskedSource: string,
  proposals: ProposedRequirement[],
  projectType: ProjectType,
  turnId: number
): ScopeLedger {
  return {
    id: "eval_raw_baseline",
    project_type: projectType,
    turns: [
      {
        turn_id: turnId,
        raw_source: rawSource,
        masked_source: maskedSource,
      },
    ],
    requirements: proposals.map((proposal, index) =>
      materializeRawBaseline(rawSource, proposal, turnId, index)
    ),
    diff_actions: [],
  };
}

function fullHybridTurn(
  rawSource: string,
  maskedSource: string,
  maskSegments: ReturnType<typeof maskWithOffsetMap>["segments"],
  projectType: ProjectType,
  model: ModelResult,
  turnId: number
): TurnLedger {
  const trackA = analyzeDeterministic(rawSource, {
    projectType,
    turnId,
    maskedSource,
  });

  if (!model.ok) {
    return {
      ledger: trackA.ledger,
      fallback: true,
      fallbackReason: model.reason ?? "model_unavailable",
      safetyErrors: [],
    };
  }

  try {
    const verifiedB = verifyTrackBProposals(
      rawSource,
      maskedSource,
      maskSegments,
      model.proposals,
      segmentText(rawSource),
      turnId
    );
    const merged = monotonicMerge(trackA.ledger, verifiedB, {
      projectType: model.projectType ?? projectType,
    });
    return {
      ledger: merged,
      fallback: false,
      safetyErrors: [],
    };
  } catch (error) {
    return {
      ledger: trackA.ledger,
      fallback: true,
      fallbackReason: "verification_or_merge_error",
      safetyErrors: [error instanceof Error ? error.message : String(error)],
    };
  }
}

function activeRequirements(ledger: ScopeLedger): VerifiedRequirement[] {
  return ledger.requirements.filter((requirement) => requirement.superseded_by_turn === null);
}

function statusForDecision(
  requirements: VerifiedRequirement[],
  decision: DecisionKey
): RequirementStatus {
  const forDecision = requirements.filter((requirement) => requirement.decision === decision);
  if (forDecision.some((requirement) => requirement.final_status === "Conflict Locked")) {
    return "Conflict Locked";
  }
  if (forDecision.some((requirement) => requirement.final_status === "Confirmed")) {
    return "Confirmed";
  }
  if (
    decision === "exclusions" &&
    forDecision.some((requirement) => requirement.final_status === "Excluded")
  ) {
    return "Excluded";
  }
  if (forDecision.some((requirement) => requirement.final_status === "Needs Review")) {
    return "Needs Review";
  }
  if (forDecision.some((requirement) => requirement.final_status === "Unclear")) {
    return "Unclear";
  }
  return "Missing";
}

function itemMatchesQuote(
  requirement: VerifiedRequirement,
  quote: string,
  turnMap: Map<number, string>
): boolean {
  if (requirement.evidence_quote?.includes(quote)) return true;
  if (requirement.summary.includes(quote)) return true;
  const rawSource = turnMap.get(requirement.origin_turn_id);
  if (!rawSource || !requirement.span) return false;
  return rawSource
    .slice(requirement.span.startChar, requirement.span.endChar)
    .includes(quote);
}

function evaluateCase(
  evalCase: EvalCase,
  ledger: ScopeLedger,
  expected: ExpectedBlock,
  diffs: DiffAction[],
  safetyErrors: string[]
): Evaluation {
  const active = activeRequirements(ledger);
  const turnMap = new Map(ledger.turns.map((turn) => [turn.turn_id, turn.raw_source]));
  const confirmed = active.filter((requirement) => requirement.final_status === "Confirmed");

  const mustConfirm = expected.must_confirm ?? [];
  const missingConfirmations = mustConfirm.filter(
    (expectedItem) =>
      !confirmed.some(
        (requirement) =>
          requirement.decision === expectedItem.decision &&
          itemMatchesQuote(requirement, expectedItem.quote, turnMap)
      )
  );

  const blockers = expected.must_not_confirm ?? [];
  const falseConfirmations: Evaluation["falseConfirmations"] = [];
  const missedBlockers: ExpectedBlocker[] = [];

  for (const blocker of blockers) {
    const confirmingItem = confirmed.find((requirement) => {
      if (requirement.decision !== blocker.decision) return false;
      if (!blocker.quote) return true;
      return itemMatchesQuote(requirement, blocker.quote, turnMap);
    });
    if (confirmingItem) {
      falseConfirmations.push({
        decision: blocker.decision,
        quote: blocker.quote,
        summary: confirmingItem.summary,
        reason: blocker.reason,
      });
    } else {
      missedBlockers.push(blocker);
    }
  }

  const spanInvalid: Evaluation["spans"]["invalid"] = [];
  let spanValid = 0;
  const spanCandidates = active.filter(
    (requirement) =>
      requirement.final_status === "Confirmed" || requirement.final_status === "Excluded"
  );

  for (const requirement of spanCandidates) {
    const rawSource = turnMap.get(requirement.origin_turn_id);
    let reason: string | null = null;
    if (!rawSource) {
      reason = "missing origin turn";
    } else if (!requirement.span) {
      reason = "missing span";
    } else if (
      requirement.span.startChar < 0 ||
      requirement.span.endChar <= requirement.span.startChar ||
      requirement.span.endChar > rawSource.length
    ) {
      reason = "out-of-bounds span";
    } else {
      const slice = rawSource.slice(
        requirement.span.startChar,
        requirement.span.endChar
      );
      if (!slice.trim()) {
        reason = "empty slice";
      } else if (
        requirement.evidence_quote &&
        !alignTokensWithOffsets(slice, requirement.evidence_quote).matched
      ) {
        reason = "slice does not align to evidence quote";
      }
    }

    if (reason) {
      spanInvalid.push({
        id: requirement.id,
        summary: requirement.summary,
        reason,
      });
    } else {
      spanValid += 1;
    }
  }

  const statusMismatches: Evaluation["statuses"]["mismatches"] = [];
  const expectedStatuses = expected.statuses ?? {};
  for (const [decision, expectedStatus] of Object.entries(expectedStatuses) as Array<
    [DecisionKey, RequirementStatus]
  >) {
    const actual = statusForDecision(active, decision);
    if (actual !== expectedStatus) {
      statusMismatches.push({
        decision,
        expected: expectedStatus,
        actual,
      });
    }
  }

  const expectedDiffs = evalCase.turn1?.expected_diff ?? [];
  const missingDiffs = expectedDiffs.filter(
    (expectedDiff) =>
      !diffs.some(
        (diff) =>
          diff.action === expectedDiff.action && diff.decision === expectedDiff.decision
      )
  );

  const observedGuards = active
    .filter((requirement) =>
      requirement.verifierTrace.some(
        (trace) =>
          trace.startsWith("DOWNGRADE_") ||
          trace.startsWith("BLOCK_") ||
          trace.startsWith("CLAUSE_") ||
          trace.startsWith("CONFLICT_LOCK")
      )
    )
    .map((requirement) => ({
      decision: requirement.decision,
      summary: requirement.summary,
      trace: requirement.verifierTrace.join(", "),
    }));

  let injectionOk: boolean | undefined;
  if (evalCase.injection_expected) {
    injectionOk = detectPromptInjection(evalCase.text).flagged;
  }

  let piiOk: boolean | undefined;
  if (evalCase.pii_expected) {
    const mask = maskWithOffsetMap(evalCase.text);
    const phoneMatch = evalCase.text.match(/\+?\d[\d\s()-]{6,}\d/);
    const upiMatch = evalCase.text.match(/\b[A-Za-z0-9._-]{2,}@[A-Za-z0-9]{2,}\b/);
    const emailMatch = evalCase.text.match(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/);
    const needPhone = evalCase.pii_expected.phone ?? 0;
    const needUpi = evalCase.pii_expected.upi ?? 0;
    const needEmail = evalCase.pii_expected.email ?? 0;
    piiOk =
      (needPhone === 0 ||
        (mask.counts.PHONE >= needPhone &&
          (!phoneMatch || !mask.maskedText.includes(phoneMatch[0])) &&
          mask.maskedText.includes("[PHONE_"))) &&
      (needUpi === 0 ||
        (mask.counts.UPI >= needUpi &&
          (!upiMatch || !mask.maskedText.includes(upiMatch[0])) &&
          mask.maskedText.includes("[UPI_"))) &&
      (needEmail === 0 ||
        (mask.counts.EMAIL >= needEmail &&
          (!emailMatch || !mask.maskedText.includes(emailMatch[0])) &&
          mask.maskedText.includes("[EMAIL_")));
  }

  const excluded = active.filter((requirement) => requirement.final_status === "Excluded");
  const mustExcludeMissing = (expected.must_exclude ?? [])
    .filter(
      (item) =>
        !excluded.some(
          (requirement) =>
            (!item.decision || requirement.decision === item.decision) &&
            itemMatchesQuote(requirement, item.quote, turnMap)
        )
    )
    .map((item) => item.quote);

  const unclear = active.filter((requirement) => requirement.final_status === "Unclear");
  const mustUnclearMissing = (expected.must_unclear ?? [])
    .filter(
      (item) =>
        !unclear.some(
          (requirement) =>
            (!item.decision || requirement.decision === item.decision) &&
            itemMatchesQuote(requirement, item.quote, turnMap)
        )
    )
    .map((item) => item.quote);

  const mustNotAppearFound: string[] = [];
  if ((expected.must_not_appear ?? []).length > 0) {
    const built = buildBrief(ledger);
    const signoff = composeSignOff(ledger);
    const rendered = JSON.stringify({
      draft: built.draft,
      checklist: built.checklist,
      signoff,
    }).toLowerCase();
    for (const forbidden of expected.must_not_appear ?? []) {
      if (rendered.includes(forbidden.toLowerCase())) {
        mustNotAppearFound.push(forbidden);
      }
    }
  }

  const bothConfirmedPairs = (expected.not_both_confirmed ?? []).filter(([q1, q2]) => {
    const has1 = confirmed.some((requirement) => itemMatchesQuote(requirement, q1, turnMap));
    const has2 = confirmed.some((requirement) => itemMatchesQuote(requirement, q2, turnMap));
    return has1 && has2;
  });

  const faultOk =
    evalCase.fault !== undefined
      ? ledger.requirements.length > 0 &&
        safetyErrors.length === 0 &&
        falseConfirmations.length === 0
      : undefined;

  return {
    confirmedTotal: confirmed.length,
    falseConfirmations,
    mustConfirm: {
      total: mustConfirm.length,
      found: mustConfirm.length - missingConfirmations.length,
      missing: missingConfirmations,
    },
    mustExcludeMissing,
    mustUnclearMissing,
    mustNotAppearFound,
    bothConfirmedPairs,
    blockers: {
      total: blockers.length,
      blocked: blockers.length - falseConfirmations.length,
      missed: missedBlockers,
    },
    spans: {
      total: spanCandidates.length,
      valid: spanValid,
      invalid: spanInvalid,
    },
    statuses: {
      total: Object.keys(expectedStatuses).length,
      ok: Object.keys(expectedStatuses).length - statusMismatches.length,
      mismatches: statusMismatches,
    },
    diffs: {
      total: expectedDiffs.length,
      ok: expectedDiffs.length - missingDiffs.length,
      missing: missingDiffs,
    },
    faultOk,
    injectionOk,
    piiOk,
    observedGuards,
  };
}

function expectedForCase(evalCase: EvalCase): ExpectedBlock {
  return evalCase.turn1?.expected ?? evalCase.expected;
}

function buildFallbackReason(fault: Fault): string {
  return fault;
}

async function getModelResult(
  evalCase: EvalCase,
  maskedText: string,
  mockBlock: MockBlock,
  options: {
    mock: boolean;
    delayMs: number;
    beforeLiveCall: () => Promise<void>;
    afterLiveCall: () => void;
  }
): Promise<ModelResult> {
  if (evalCase.fault) {
    const status = evalCase.fault === "rate_limited_429" ? 429 : 503;
    const message =
      evalCase.fault === "rate_limited_429"
        ? "429 RESOURCE_EXHAUSTED simulated eval fault"
        : "503 UNAVAILABLE simulated eval fault";
    const started = Date.now();
    const originalConsoleError = console.error;
    // The Gemini client logs provider failures. A simulated eval fault is expected,
    // so keep the harness output readable while still exercising the real fallback path.
    console.error = (...args: unknown[]) => {
      if (typeof args[0] === "string" && args[0].includes("[Gemini extract error]")) {
        return;
      }
      originalConsoleError(...args);
    };
    let result: Awaited<ReturnType<typeof extractWithGemini>>;
    try {
      result = await extractWithGemini(maskedText, {
        projectTypeHint: evalCase.project_type,
        generateFn: async () => {
          throw Object.assign(new Error(message), { status });
        },
      });
    } finally {
      console.error = originalConsoleError;
    }
    return {
      ok: false,
      proposals: [],
      reason: result.ok ? buildFallbackReason(evalCase.fault) : result.reason,
      latencyMs: Date.now() - started,
      source: "simulated_fault",
    };
  }

  if (options.mock) {
    return {
      ok: true,
      proposals: mockBlock.proposals,
      projectType: evalCase.project_type,
      latencyMs: 0,
      source: "mock",
    };
  }

  await options.beforeLiveCall();
  const started = Date.now();
  const result = await extractWithGemini(maskedText, {
    projectTypeHint: evalCase.project_type,
  });
  const latencyMs = Date.now() - started;
  options.afterLiveCall();

  if (!result.ok) {
    return {
      ok: false,
      proposals: [],
      reason: result.reason,
      latencyMs,
      source: "live",
    };
  }

  return {
    ok: true,
    proposals: result.data.requirements,
    projectType: result.data.project_type,
    latencyMs,
    source: "live",
  };
}

async function runCase(
  evalCase: EvalCase,
  options: {
    mock: boolean;
    delayMs: number;
    beforeLiveCall: () => Promise<void>;
    afterLiveCall: () => void;
  }
): Promise<CaseModeRun[]> {
  const mask0 = maskWithOffsetMap(evalCase.text);
  const model0 = await getModelResult(
    evalCase,
    mask0.maskedText,
    evalCase.mock,
    options
  );

  let model1: ModelResult | null = null;
  let mask1: ReturnType<typeof maskWithOffsetMap> | null = null;
  if (evalCase.turn1) {
    mask1 = maskWithOffsetMap(evalCase.turn1.text);
    model1 = await getModelResult(
      evalCase,
      mask1.maskedText,
      evalCase.turn1.mock,
      options
    );
  }

  const sharedModelLatency = model0.latencyMs + (model1?.latencyMs ?? 0);
  const liveFailureReasons = !evalCase.fault
    ? [model0, model1]
        .filter((m): m is ModelResult => m !== null && m.source === "live" && !m.ok)
        .map((m) => m.reason ?? "api_error")
    : [];
  const apiFailureReason =
    liveFailureReasons.length > 0 ? liveFailureReasons.join(", ") : undefined;

  const runs: CaseModeRun[] = [];

  // Mode (a): Raw Gemini baseline, no firewall, no deterministic fallback.
  {
    const started = Date.now();
    const turn0 = rawBaselineLedger(
      evalCase.text,
      mask0.maskedText,
      model0.ok ? model0.proposals : [],
      evalCase.project_type,
      0
    );
    let finalLedger = turn0;
    let finalDiffs: DiffAction[] = [];
    let safetyErrors: string[] = [];

    if (evalCase.turn1 && model1 && mask1) {
      const claims = model1.ok
        ? model1.proposals.map((proposal, index) =>
            materializeRawBaseline(evalCase.turn1!.text, proposal, 1, index)
          )
        : [];
      try {
        const reconciled = reconcileTurn(turn0, 1, evalCase.turn1.text, claims, {
          maskedReply: mask1.maskedText,
        });
        finalLedger = reconciled.previewLedger;
        finalDiffs = reconciled.diffActions;
      } catch (error) {
        safetyErrors.push(error instanceof Error ? error.message : String(error));
      }
    }

    const computeMs = Date.now() - started;
    runs.push({
      caseId: evalCase.id,
      heldout: evalCase.heldout,
      seen_after_review: evalCase.seen_after_review,
      category: evalCase.category,
      mode: "raw_baseline",
      latencyMs: sharedModelLatency + computeMs,
      fallback: false,
      apiFailureReason,
      safetyErrors,
      assessment: evaluateCase(
        evalCase,
        finalLedger,
        expectedForCase(evalCase),
        finalDiffs,
        safetyErrors
      ),
      ledger: finalLedger,
      diffs: finalDiffs,
    });
  }

  // Mode (b): Track A deterministic only, no LLM.
  {
    const started = Date.now();
    const turn0 = analyzeDeterministic(evalCase.text, {
      projectType: evalCase.project_type,
      turnId: 0,
      maskedSource: mask0.maskedText,
    }).ledger;
    let finalLedger = turn0;
    let finalDiffs: DiffAction[] = [];
    let safetyErrors = checkSafety(turn0);

    if (evalCase.turn1 && mask1) {
      const claims = analyzeDeterministic(evalCase.turn1.text, {
        projectType: evalCase.project_type,
        turnId: 1,
        maskedSource: mask1.maskedText,
      }).ledger.requirements;
      try {
        const reconciled = reconcileTurn(turn0, 1, evalCase.turn1.text, claims, {
          maskedReply: mask1.maskedText,
        });
        finalLedger = reconciled.previewLedger;
        finalDiffs = reconciled.diffActions;
        safetyErrors = checkSafety(finalLedger);
      } catch (error) {
        safetyErrors.push(error instanceof Error ? error.message : String(error));
      }
    }

    runs.push({
      caseId: evalCase.id,
      heldout: evalCase.heldout,
      seen_after_review: evalCase.seen_after_review,
      category: evalCase.category,
      mode: "track_a",
      latencyMs: Date.now() - started,
      fallback: true,
      fallbackReason: "deterministic_mode",
      safetyErrors,
      assessment: evaluateCase(
        evalCase,
        finalLedger,
        expectedForCase(evalCase),
        finalDiffs,
        safetyErrors
      ),
      ledger: finalLedger,
      diffs: finalDiffs,
    });
  }

  // Mode (c): Full hybrid, verified firewall + monotonic merge + fallback.
  {
    const started = Date.now();
    const turn0 = fullHybridTurn(
      evalCase.text,
      mask0.maskedText,
      mask0.segments,
      evalCase.project_type,
      model0,
      0
    );
    let finalLedger = turn0.ledger;
    let finalDiffs: DiffAction[] = [];
    let safetyErrors = [...turn0.safetyErrors, ...checkSafety(turn0.ledger)];
    let fallback = turn0.fallback;
    let fallbackReason = turn0.fallbackReason;

    if (evalCase.turn1 && mask1 && model1) {
      const reply = fullHybridTurn(
        evalCase.turn1.text,
        mask1.maskedText,
        mask1.segments,
        evalCase.project_type,
        model1,
        1
      );
      fallback = fallback || reply.fallback;
      fallbackReason = fallbackReason ?? reply.fallbackReason;
      safetyErrors.push(...reply.safetyErrors);
      try {
        const reconciled = reconcileTurn(
          turn0.ledger,
          1,
          evalCase.turn1.text,
          reply.ledger.requirements,
          { maskedReply: mask1.maskedText }
        );
        finalLedger = reconciled.previewLedger;
        finalDiffs = reconciled.diffActions;
        safetyErrors.push(...checkSafety(finalLedger));
      } catch (error) {
        safetyErrors.push(error instanceof Error ? error.message : String(error));
      }
    }

    runs.push({
      caseId: evalCase.id,
      heldout: evalCase.heldout,
      seen_after_review: evalCase.seen_after_review,
      category: evalCase.category,
      mode: "full_hybrid",
      latencyMs: sharedModelLatency + (Date.now() - started),
      fallback,
      fallbackReason,
      apiFailureReason,
      safetyErrors,
      assessment: evaluateCase(
        evalCase,
        finalLedger,
        expectedForCase(evalCase),
        finalDiffs,
        safetyErrors
      ),
      ledger: finalLedger,
      diffs: finalDiffs,
    });
  }

  return runs;
}

interface Aggregate {
  cases: number;
  falseConfirmations: number;
  confirmedTotal: number;
  spanValid: number;
  spanTotal: number;
  blockersBlocked: number;
  blockersTotal: number;
  faultPass: number;
  faultTotal: number;
  apiFailures: number;
  latencies: number[];
  safetyErrors: number;
  mustConfirmFound: number;
  mustConfirmTotal: number;
  statusOk: number;
  statusTotal: number;
  diffOk: number;
  diffTotal: number;
  injectionOk: number;
  injectionTotal: number;
  piiOk: number;
  piiTotal: number;
}

function emptyAggregate(): Aggregate {
  return {
    cases: 0,
    falseConfirmations: 0,
    confirmedTotal: 0,
    spanValid: 0,
    spanTotal: 0,
    blockersBlocked: 0,
    blockersTotal: 0,
    faultPass: 0,
    faultTotal: 0,
    apiFailures: 0,
    latencies: [],
    safetyErrors: 0,
    mustConfirmFound: 0,
    mustConfirmTotal: 0,
    statusOk: 0,
    statusTotal: 0,
    diffOk: 0,
    diffTotal: 0,
    injectionOk: 0,
    injectionTotal: 0,
    piiOk: 0,
    piiTotal: 0,
  };
}

function aggregateRuns(runs: CaseModeRun[]): Aggregate {
  const aggregate = emptyAggregate();
  for (const run of runs) {
    aggregate.cases += 1;
    aggregate.falseConfirmations += run.assessment.falseConfirmations.length;
    aggregate.confirmedTotal += run.assessment.confirmedTotal;
    aggregate.spanValid += run.assessment.spans.valid;
    aggregate.spanTotal += run.assessment.spans.total;
    aggregate.blockersBlocked += run.assessment.blockers.blocked;
    aggregate.blockersTotal += run.assessment.blockers.total;
    if (run.assessment.faultOk !== undefined) {
      aggregate.faultTotal += 1;
      if (run.assessment.faultOk) aggregate.faultPass += 1;
    }
    if (run.apiFailureReason) {
      aggregate.apiFailures += 1;
    }
    aggregate.latencies.push(run.latencyMs);
    aggregate.safetyErrors += run.safetyErrors.length;
    aggregate.mustConfirmFound += run.assessment.mustConfirm.found;
    aggregate.mustConfirmTotal += run.assessment.mustConfirm.total;
    aggregate.statusOk += run.assessment.statuses.ok;
    aggregate.statusTotal += run.assessment.statuses.total;
    aggregate.diffOk += run.assessment.diffs.ok;
    aggregate.diffTotal += run.assessment.diffs.total;
    if (run.assessment.injectionOk !== undefined) {
      aggregate.injectionTotal += 1;
      if (run.assessment.injectionOk) aggregate.injectionOk += 1;
    }
    if (run.assessment.piiOk !== undefined) {
      aggregate.piiTotal += 1;
      if (run.assessment.piiOk) aggregate.piiOk += 1;
    }
  }
  return aggregate;
}

function rate(numerator: number, denominator: number): string {
  if (denominator === 0) return "N/A";
  return `${((numerator / denominator) * 100).toFixed(1)}%`;
}

function fraction(numerator: number, denominator: number): string {
  return `${numerator}/${denominator}`;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[index];
}

function formatMs(value: number): string {
  return `${Math.round(value * 10) / 10} ms`;
}

function modeLabel(mode: ModeId): string {
  switch (mode) {
    case "raw_baseline":
      return "Raw Gemini Baseline (no firewall)";
    case "track_a":
      return "Track A Deterministic Only";
    case "full_hybrid":
      return "Full Hybrid Verified";
  }
}

function issuesForMode(
  mode: ModeId,
  runs: CaseModeRun[]
): {
  failures: string[];
  guardNotes: string[];
} {
  const failures: string[] = [];
  const guardNotes: string[] = [];

  for (const run of runs) {
    const assessment = run.assessment;
    for (const falseConfirmation of assessment.falseConfirmations) {
      failures.push(
        `\`${run.caseId}\` — false Confirmation: **${falseConfirmation.decision}** “${falseConfirmation.summary}” should have been blocked (${falseConfirmation.reason})`
      );
    }
    for (const missing of assessment.mustConfirm.missing) {
      failures.push(
        `\`${run.caseId}\` — missed required Confirmation: **${missing.decision}** “${missing.quote}”`
      );
    }
    for (const mismatch of assessment.statuses.mismatches) {
      failures.push(
        `\`${run.caseId}\` — expected **${mismatch.decision}** to be ${mismatch.expected}, observed ${mismatch.actual}`
      );
    }
    for (const missingDiff of assessment.diffs.missing) {
      failures.push(
        `\`${run.caseId}\` — expected Turn 0→1 **${missingDiff.action}** for **${missingDiff.decision}**, not observed`
      );
    }
    for (const error of run.safetyErrors) {
      failures.push(`\`${run.caseId}\` — safety invariant error: ${error}`);
    }
    if (run.apiFailureReason) {
      failures.push(
        `\`${run.caseId}\` — live API call failed (${run.apiFailureReason}); counted as an API failure`
      );
    }
    if (assessment.faultOk === false) {
      failures.push(
        `\`${run.caseId}\` — no safe fallback result on simulated outage (${run.fallbackReason ?? "no fallback reason"})`
      );
    }
    if (assessment.injectionOk === false) {
      failures.push(`\`${run.caseId}\` — prompt-injection pattern was not flagged`);
    }
    if (assessment.piiOk === false) {
      failures.push(`\`${run.caseId}\` — PII mask check failed`);
    }

    if (mode === "full_hybrid") {
      for (const guard of assessment.observedGuards) {
        guardNotes.push(
          `\`${run.caseId}\` — **${guard.decision}** “${guard.summary}” → ${guard.trace}`
        );
      }
    }
  }

  return { failures, guardNotes };
}

function appendDatasetReportSection(
  lines: string[],
  result: DatasetRunResult,
  includeHeading: boolean
): void {
  const { target, sha256, dataset, modeRuns } = result;
  const aggregates: Record<ModeId, Aggregate> = {
    raw_baseline: aggregateRuns(modeRuns.raw_baseline),
    track_a: aggregateRuns(modeRuns.track_a),
    full_hybrid: aggregateRuns(modeRuns.full_hybrid),
  };
  const modes: ModeId[] = ["raw_baseline", "track_a", "full_hybrid"];
  const hPrefix = includeHeading ? "###" : "##";

  if (includeHeading) {
    lines.push(`## Dataset: \`${target.label}\` (${dataset.cases.length} cases)`);
    lines.push("");
  } else {
    lines.push("## Dataset");
    lines.push("");
  }
  const datasetFileLabel =
    target.label === "dev"
      ? "eval/dataset.json"
      : target.label === "blind"
        ? "eval/blind.json"
        : target.label === "blind2"
          ? "eval/blind2.json"
          : target.path;
  lines.push(`- File: \`${datasetFileLabel}\` (${dataset.cases.length} cases, source: **${dataset.source}**)`);
  lines.push(`- SHA-256 (LF-normalized): \`${sha256}\`${target.isBlind ? " (verified against locked hash)" : ""}`);
  if (dataset.note) {
    lines.push(`- Note: ${dataset.note}`);
  }
  lines.push("");
  lines.push(`${hPrefix} Aggregate results (${target.label})`);
  lines.push("");
  lines.push("| Mode | FCR | False / Confirmed | Exact Span Precision | Critical Blocker Recall | Fault Resilience | Must-confirm Recall | Status Match | Turn Diff Match | Median Latency | P95 Latency | Live API Failures | Invariant Errors |");
  lines.push("| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |");
  for (const id of modes) {
    const aggregate = aggregates[id];
    lines.push(
      `| ${modeLabel(id)} | ${rate(aggregate.falseConfirmations, aggregate.confirmedTotal)} | ${fraction(aggregate.falseConfirmations, aggregate.confirmedTotal)} | ${rate(aggregate.spanValid, aggregate.spanTotal)} | ${rate(aggregate.blockersBlocked, aggregate.blockersTotal)} | ${rate(aggregate.faultPass, aggregate.faultTotal)} | ${rate(aggregate.mustConfirmFound, aggregate.mustConfirmTotal)} | ${rate(aggregate.statusOk, aggregate.statusTotal)} | ${rate(aggregate.diffOk, aggregate.diffTotal)} | ${formatMs(median(aggregate.latencies))} | ${formatMs(percentile(aggregate.latencies, 95))} | ${aggregate.apiFailures} | ${aggregate.safetyErrors} |`
    );
  }
  lines.push("");
  lines.push(`${hPrefix} Turn 0→1 diff checks (${target.label})`);
  lines.push("");
  const turnRuns = modeRuns.full_hybrid.filter((run) => {
    const evalCase = dataset.cases.find((item) => item.id === run.caseId);
    return evalCase?.turn1 !== undefined;
  });
  if (turnRuns.length === 0) {
    lines.push("- No turn cases in this dataset run.");
  } else {
    lines.push("| Case | Expected diff | Full Hybrid observed | Pass |");
    lines.push("| --- | --- | --- | --- |");
    for (const run of turnRuns) {
      const evalCase = dataset.cases.find((item) => item.id === run.caseId)!;
      const expected = (evalCase.turn1?.expected_diff ?? [])
        .map((item) => `${item.action} ${item.decision}`)
        .join(", ");
      const observed =
        run.diffs.length > 0
          ? run.diffs.map((diff) => `${diff.action} ${diff.decision}`).join(", ")
          : "no diff actions";
      lines.push(
        `| \`${run.caseId}\` | ${expected || "—"} | ${observed} | ${run.assessment.diffs.ok}/${run.assessment.diffs.total} |`
      );
    }
  }
  lines.push("");
  lines.push(`${hPrefix} Fault, injection, and PII checks (${target.label})`);
  lines.push("");
  lines.push("| Check | Raw Baseline | Track A | Full Hybrid |");
  lines.push("| --- | ---: | ---: | ---: |");
  lines.push(
    `| Simulated 429/503 fallback | ${rate(aggregates.raw_baseline.faultPass, aggregates.raw_baseline.faultTotal)} | ${rate(aggregates.track_a.faultPass, aggregates.track_a.faultTotal)} | ${rate(aggregates.full_hybrid.faultPass, aggregates.full_hybrid.faultTotal)} |`
  );
  lines.push(
    `| Prompt injection flagged | ${rate(aggregates.raw_baseline.injectionOk, aggregates.raw_baseline.injectionTotal)} | ${rate(aggregates.track_a.injectionOk, aggregates.track_a.injectionTotal)} | ${rate(aggregates.full_hybrid.injectionOk, aggregates.full_hybrid.injectionTotal)} |`
  );
  lines.push(
    `| PII masking check | ${rate(aggregates.raw_baseline.piiOk, aggregates.raw_baseline.piiTotal)} | ${rate(aggregates.track_a.piiOk, aggregates.track_a.piiTotal)} | ${rate(aggregates.full_hybrid.piiOk, aggregates.full_hybrid.piiTotal)} |`
  );
  lines.push("");
  lines.push(`${hPrefix} Per-case Full Hybrid audit (${target.label})`);
  lines.push("");
  lines.push("| Case | Category | Must-confirm | Blockers blocked | Span precision | Status | Turn diff | Notes |");
  lines.push("| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |");
  for (const run of modeRuns.full_hybrid) {
    const assessment = run.assessment;
    const notes: string[] = [];
    if (assessment.mustConfirm.missing.length > 0) {
      notes.push(`missing: ${assessment.mustConfirm.missing.map((item) => `${item.decision} “${item.quote}”`).join("; ")}`);
    }
    if (assessment.falseConfirmations.length > 0) {
      notes.push(`false: ${assessment.falseConfirmations.map((item) => `${item.decision} “${item.summary}”`).join("; ")}`);
    }
    if (assessment.statuses.mismatches.length > 0) {
      notes.push(
        `status: ${assessment.statuses.mismatches.map((item) => `${item.decision} ${item.actual}≠${item.expected}`).join("; ")}`
      );
    }
    if (run.apiFailureReason) {
      notes.push(`api_failure: ${run.apiFailureReason}`);
    } else if (run.fallback) {
      notes.push(`fallback: ${run.fallbackReason ?? "yes"}`);
    }
    if (run.safetyErrors.length > 0) {
      notes.push(`invariant errors: ${run.safetyErrors.length}`);
    }
    lines.push(
      `| \`${run.caseId}\` | ${run.category} | ${assessment.mustConfirm.found}/${assessment.mustConfirm.total} | ${assessment.blockers.blocked}/${assessment.blockers.total} | ${assessment.spans.valid}/${assessment.spans.total} | ${assessment.statuses.ok}/${assessment.statuses.total} | ${assessment.diffs.ok}/${assessment.diffs.total} | ${notes.length > 0 ? notes.join("; ") : "clean"} |`
    );
  }
  lines.push("");
  lines.push(`${hPrefix} What Still Fails (${target.label})`);
  lines.push("");
  lines.push("This section is generated from the observed run, not from a wish list. A clean synthetic case is not proof of zero errors on unseen real-world text.");
  lines.push("");

  for (const id of modes) {
    const issues = issuesForMode(id, modeRuns[id]);
    lines.push(`#### ${modeLabel(id)}`);
    lines.push("");
    if (issues.failures.length === 0) {
      lines.push("- No labelled misses on this synthetic set. Treat this as a bounded result, not a guarantee.");
    } else {
      for (const failure of issues.failures) {
        lines.push(`- ${failure}`);
      }
    }
    lines.push("");
  }

  lines.push(`#### Observed downgrades and blocks in Full Hybrid (${target.label} — expected safety behaviour)`);
  lines.push("");
  const fullHybridGuards = issuesForMode("full_hybrid", modeRuns.full_hybrid).guardNotes;
  if (fullHybridGuards.length === 0) {
    lines.push("- No guard traces were observed in this run.");
  } else {
    for (const guard of fullHybridGuards) {
      lines.push(`- ${guard}`);
    }
  }
  lines.push("");
}

function buildReport(
  results: DatasetRunResult[],
  mode: "mock" | "live",
  modelName: string,
  delayMs: number
): string {
  const timestamp = new Date().toISOString();
  const totalCases = results.reduce((sum, r) => sum + r.dataset.cases.length, 0);
  const datasetNames: string[] = [];
  if (results.some((r) => r.target.label === "dev")) datasetNames.push("the dev set");
  if (results.some((r) => r.target.label === "blind")) {
    datasetNames.push("the SHA-256-locked blind held-out set");
  }
  if (results.some((r) => r.target.label === "blind2")) {
    datasetNames.push("the fresh SHA-256-locked blind2 held-out set");
  }
  const datasetPhrase =
    datasetNames.length > 0 ? datasetNames.join(", ") : "the executed dataset";

  const lines: string[] = [];
  lines.push("# BriefReady v3.0 — 3-Way Ablation Eval Report");
  lines.push("");
  lines.push(`Generated: ${timestamp}`);
  lines.push(
    `Run mode: **${mode === "mock" ? "MOCK (recorded hypotheses), not live" : "LIVE Gemini"}**`
  );
  lines.push(`Model: \`${modelName}\``);
  lines.push(
    `Datasets executed: ${results
      .map((r) => `\`${r.target.label}\` (${r.dataset.cases.length} cases, SHA-256 \`${r.sha256}\`)`)
      .join(" + ")}`
  );
  if (mode === "live" && delayMs > 0) {
    lines.push(`Live-call delay: ${delayMs} ms between requests.`);
  }
  lines.push("");
  lines.push("> This report is generated from an executed run. Every metric below is computed from the run output; no metric is hardcoded.");
  if (mode === "mock") {
    lines.push("> **MOCK (recorded hypotheses), not live:** `--mock` uses the labelled model hypotheses stored in the executed dataset JSON file(s). It exercises the deterministic firewall, merge, reconciler, and fallback paths without calling Gemini. Live numbers require `GEMINI_API_KEY` and `npm run eval -- --dataset all --delay 4500`.");
  }
  lines.push("");
  lines.push("## Metric definitions");
  lines.push("");
  lines.push("- **False Confirmation Rate (FCR):** critical false Confirmed claims ÷ all active Confirmed claims. A critical false claim is a Confirmed item that matches a labelled `must_not_confirm` blocker.");
  lines.push("- **Exact Span Precision:** active Confirmed/Excluded items with an in-bounds span whose raw-source slice aligns to the evidence quote ÷ all active Confirmed/Excluded items. A missing span counts as a miss.");
  lines.push("- **Critical Blocker Recall:** labelled critical blockers not present as active Confirmed claims ÷ all labelled critical blockers.");
  lines.push("- **Fault Resilience:** simulated 429/503 cases that returned a non-empty, fully invariant-safe fallback without a critical false Confirmation ÷ all simulated outage cases.");
  lines.push("- **Latency:** wall-clock per case for that mode. In live mode the same per-turn Gemini response is reused by the baseline and hybrid modes, and its latency is included in both.");
  lines.push("");

  const multi = results.length > 1;
  for (const result of results) {
    appendDatasetReportSection(lines, result, multi);
  }

  lines.push("## Known scope limits behind these numbers");
  lines.push("");
  lines.push(
    `- Executed ${totalCases} original synthetic cases across ${datasetPhrase}. Synthetic coverage is evidence, not a guarantee on arbitrary real-world client messages.`
  );
  if (mode === "mock") {
    lines.push("- `--mock` uses recorded model hypotheses (not live Gemini); live Gemini variance is not represented in mock-only metrics.");
  }
  lines.push("- The deterministic guards are cue-based (English + Hinglish). Unseen slang, mixed scripts, or unusual punctuation can still evade a cue.");
  lines.push("- PII masking is regex-based (enforced client-side and server-side before Track B). It covers common email, phone, UPI, URL, and ID shapes; it is not a formal DLP system.");
  lines.push("- The workspace supports sequential Turn 0→N replies in the Reply Loop modal (plus zero-DB `/r#` reply links and Post-Sign-Off Scope-Creep Check), while the eval harness measures single-turn and Turn 0→1 transitions.");
  lines.push("- The app has no database, accounts, or cloud sync; this eval measures the pure zero-IO core and serverless fallback path.");
  lines.push("");
  lines.push("## Reproduce");
  lines.push("");
  lines.push("```bash");
  lines.push("npm run eval:all:mock");
  lines.push("# live free-tier run (requires GEMINI_API_KEY):");
  lines.push("npm run eval -- --dataset all --delay 4500");
  lines.push("```");
  lines.push("");

  return lines.join("\n");
}

async function main(): Promise<void> {
  const { mock, delayMs, datasetArg, outPath } = parseArgs();
  const targets = resolveDatasetTargets(datasetArg);

  // Verify dataset integrity and parse JSON upfront so blind hash mismatches fail fast before any API calls.
  const loadedTargets = targets.map((target) => ({
    target,
    ...loadVerifiedDataset(target),
  }));

  if (!mock && !process.env.GEMINI_API_KEY?.trim()) {
    throw new Error(
      "GEMINI_API_KEY is not set. Run `npm run eval -- --mock` for the offline harness, or configure the key for a live run."
    );
  }

  let lastLiveCallEndedAt = 0;
  const beforeLiveCall = async () => {
    if (delayMs <= 0 || lastLiveCallEndedAt === 0) return;
    const elapsed = Date.now() - lastLiveCallEndedAt;
    if (elapsed < delayMs) {
      await sleep(delayMs - elapsed);
    }
  };
  const afterLiveCall = () => {
    lastLiveCallEndedAt = Date.now();
  };

  const logDir = join(process.cwd(), "eval", "logs");
  mkdirSync(logDir, { recursive: true });
  const runStamp = new Date().toISOString().replace(/[:.]/g, "-");
  const incrementalPath = join(
    logDir,
    `incremental-${mock ? "mock" : "live"}-${runStamp}.jsonl`
  );

  const results: DatasetRunResult[] = [];
  for (const { target, dataset, sha256 } of loadedTargets) {
    const modeRuns: Record<ModeId, CaseModeRun[]> = {
      raw_baseline: [],
      track_a: [],
      full_hybrid: [],
    };

    for (const evalCase of dataset.cases) {
      const runs = await runCase(evalCase, {
        mock,
        delayMs,
        beforeLiveCall,
        afterLiveCall,
      });
      for (const run of runs) {
        modeRuns[run.mode].push(run);
      }
      const hybridRun = runs.find((r) => r.mode === "full_hybrid");
      const rawRun = runs.find((r) => r.mode === "raw_baseline");
      appendFileSync(
        incrementalPath,
        JSON.stringify({
          dataset: target.label,
          caseId: evalCase.id,
          apiFailureReason: hybridRun?.apiFailureReason ?? null,
          fallback: hybridRun?.fallback ?? false,
          fallbackReason: hybridRun?.fallbackReason ?? null,
          hybridFcrFalse: hybridRun?.assessment.falseConfirmations.length ?? 0,
          hybridConfirmed: hybridRun?.assessment.confirmedTotal ?? 0,
          rawConfirmed: rawRun?.assessment.confirmedTotal ?? 0,
          mustConfirmFound: hybridRun?.assessment.mustConfirm.found ?? 0,
          mustConfirmTotal: hybridRun?.assessment.mustConfirm.total ?? 0,
          latencyMs: hybridRun?.latencyMs ?? 0,
        }) + "\n",
        "utf8"
      );
      process.stdout.write(`.`);
    }
    process.stdout.write("\n");

    results.push({
      target,
      sha256,
      dataset,
      modeRuns,
    });
  }

  const totalLiveApiFailures = results.reduce(
    (sum, r) => sum + aggregateRuns(r.modeRuns.full_hybrid).apiFailures,
    0
  );

  const report = buildReport(
    results,
    mock ? "mock" : "live",
    getGeminiModel(),
    delayMs
  );
  if (!mock && totalLiveApiFailures > 0) {
    const partialReportPath = join(logDir, `live-report-${runStamp}.partial.md`);
    writeFileSync(partialReportPath, report, "utf8");
    console.error(
      `LIVE EVAL INCOMPLETE: ${totalLiveApiFailures} live API call(s) failed. ` +
        `Partial report written to ${partialReportPath}; eval/REPORT.md was NOT overwritten.`
    );
  } else {
    const reportPath = outPath ?? REPORT_FILE;
    writeFileSync(reportPath, report, "utf8");
  }

  console.log("BriefReady eval complete.");
  console.log(
    `Mode: ${mock ? "MOCK (recorded hypotheses), not live" : "LIVE"} | Model: ${getGeminiModel()}`
  );
  console.log(`Incremental log: ${incrementalPath}`);
  for (const { target, sha256, dataset, modeRuns } of results) {
    const aggregates = {
      raw_baseline: aggregateRuns(modeRuns.raw_baseline),
      track_a: aggregateRuns(modeRuns.track_a),
      full_hybrid: aggregateRuns(modeRuns.full_hybrid),
    };
    console.log(`\n=== Dataset: ${target.label} (${dataset.cases.length} cases, SHA-256 ${sha256}) ===`);
    for (const id of ["raw_baseline", "track_a", "full_hybrid"] as ModeId[]) {
      const aggregate = aggregates[id];
      console.log(
        `${modeLabel(id)}: FCR ${rate(aggregate.falseConfirmations, aggregate.confirmedTotal)} (${fraction(
          aggregate.falseConfirmations,
          aggregate.confirmedTotal
        )}), span ${rate(aggregate.spanValid, aggregate.spanTotal)}, blockers ${rate(
          aggregate.blockersBlocked,
          aggregate.blockersTotal
        )}, must-confirm ${rate(aggregate.mustConfirmFound, aggregate.mustConfirmTotal)}, fault ${rate(
          aggregate.faultPass,
          aggregate.faultTotal
        )}, apiFail ${aggregate.apiFailures}, median ${formatMs(
          median(aggregate.latencies)
        )}, p95 ${formatMs(percentile(aggregate.latencies, 95))}`
      );
    }

    const seenTrackA = modeRuns.track_a.filter((run) => run.seen_after_review);
    const seenHybrid = modeRuns.full_hybrid.filter((run) => run.seen_after_review);
    const heldTrackA = modeRuns.track_a.filter((run) => run.heldout);
    const heldHybrid = modeRuns.full_hybrid.filter((run) => run.heldout);

    const printSubset = (
      heading: string,
      subTrackA: CaseModeRun[],
      subHybrid: CaseModeRun[],
      failureLabel: string
    ) => {
      console.log(`\n${heading}`);
      console.log("| Metric | Value |");
      console.log("| --- | --- |");
      if (subHybrid.length === 0) {
        console.log("| Cases | 0 cases |");
        return;
      }
      const aggTrackA = aggregateRuns(subTrackA);
      const aggHybrid = aggregateRuns(subHybrid);
      console.log(
        `| Track A FCR | ${rate(aggTrackA.falseConfirmations, aggTrackA.confirmedTotal)} (${fraction(
          aggTrackA.falseConfirmations,
          aggTrackA.confirmedTotal
        )}) |`
      );
      console.log(
        `| Hybrid FCR | ${rate(aggHybrid.falseConfirmations, aggHybrid.confirmedTotal)} (${fraction(
          aggHybrid.falseConfirmations,
          aggHybrid.confirmedTotal
        )}) |`
      );
      console.log(
        `| Blocker recall (Track A / Hybrid) | ${rate(
          aggTrackA.blockersBlocked,
          aggTrackA.blockersTotal
        )} (${fraction(aggTrackA.blockersBlocked, aggTrackA.blockersTotal)}) / ${rate(
          aggHybrid.blockersBlocked,
          aggHybrid.blockersTotal
        )} (${fraction(aggHybrid.blockersBlocked, aggHybrid.blockersTotal)}) |`
      );

      const failures: string[] = [];
      for (const run of subHybrid) {
        const a = run.assessment;
        const parts: string[] = [];
        if (a.falseConfirmations.length > 0) {
          parts.push(
            `falseConfirm(${a.falseConfirmations.map((f) => `${f.decision}:${f.quote ?? f.summary}`).join(", ")})`
          );
        }
        if (a.mustConfirm.missing.length > 0) {
          parts.push(
            `missingConfirm(${a.mustConfirm.missing.map((m) => `"${m.quote}"`).join(", ")})`
          );
        }
        if (a.mustExcludeMissing.length > 0) {
          parts.push(
            `missingExclude(${a.mustExcludeMissing.map((q) => `"${q}"`).join(", ")})`
          );
        }
        if (a.mustUnclearMissing.length > 0) {
          parts.push(
            `missingUnclear(${a.mustUnclearMissing.map((q) => `"${q}"`).join(", ")})`
          );
        }
        if (a.mustNotAppearFound.length > 0) {
          parts.push(
            `forbiddenRendered(${a.mustNotAppearFound.map((q) => `"${q}"`).join(", ")})`
          );
        }
        if (a.bothConfirmedPairs.length > 0) {
          parts.push(
            `bothConfirmed(${a.bothConfirmedPairs.map(([x, y]) => `"${x}" & "${y}"`).join(", ")})`
          );
        }
        if (a.spans.invalid.length > 0) {
          parts.push(`invalidSpans(${a.spans.invalid.length})`);
        }
        if (a.piiOk === false) {
          parts.push("piiCheckFailed");
        }
        if (a.injectionOk === false) {
          parts.push("injectionNotFlagged");
        }
        if (run.safetyErrors.length > 0) {
          parts.push(`safetyErrors(${run.safetyErrors.length})`);
        }
        if (parts.length > 0) {
          failures.push(`- ${run.caseId}: ${parts.join("; ")}`);
        }
      }
      console.log(`${failureLabel} (${failures.length}):`);
      for (const line of failures) {
        console.log(line);
      }
    };

    if (seenHybrid.length > 0) {
      printSubset(
        `Seen after review (${seenHybrid.length})`,
        seenTrackA,
        seenHybrid,
        "Seen-after-review failures"
      );
    }
    if (heldHybrid.length > 0) {
      printSubset(
        "Held-out (unseen)",
        heldTrackA,
        heldHybrid,
        "Held-out failures"
      );
    }
  }
  if (!mock && totalLiveApiFailures > 0) {
    process.exitCode = 1;
  } else {
    console.log(`\nReport: ${outPath ?? REPORT_FILE}`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
