import type { GeminiExtraction, ProjectType } from "../schemas";
import { GeminiExtractionSchema } from "../schemas";
import {
  buildExtractionPrompt,
  extractWithGemini,
  TRACK_B_SYSTEM_INSTRUCTION,
  type E2EGeminiFault,
  type GeminiExtractResult,
  type GeminiFailureReason,
} from "./gemini";

/**
 * Optional secondary Track B provider (OpenAI-compatible, e.g. Groq).
 *
 * Hard rules enforced here:
 * - Only PII-masked text is ever passed in; there is no raw-text parameter.
 * - The secondary provider is a transport only: its JSON is Zod-validated and
 *   returned to the caller, which MUST still run `verifyTrackBProposals()` and
 *   `monotonicMerge()` before anything reaches the ledger.
 * - Failover happens only for Gemini 429 / 503 / timeout. Anything else keeps
 *   the pre-existing single-provider behavior.
 */

export type LlmProviderId = "gemini" | "groq";

export type SecondaryFailureReason =
  | "rate_limited_429"
  | "unavailable_503"
  | "timeout"
  | "invalid_json_or_zod"
  | "api_error";

export const DEFAULT_SECONDARY_MODEL = "openai/gpt-oss-120b";
export const DEFAULT_SECONDARY_BASE_URL = "https://api.groq.com/openai/v1";
export const DEFAULT_SECONDARY_TIMEOUT_MS = 7_000;
export const DEFAULT_GROQ_AUDIO_MODEL = "whisper-large-v3-turbo";
export const DEFAULT_GROQ_VISION_MODEL = "qwen/qwen3.8-27b";

export interface GroqSharedConfig {
  apiKey: string;
  baseUrl: string;
}

/** Shared Groq endpoint/key config for media failover routes. */
export function getGroqSharedConfigFromEnv(): GroqSharedConfig | null {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) return null;
  return {
    apiKey,
    baseUrl:
      process.env.GROQ_BASE_URL?.trim().replace(/\/+$/, "") ||
      DEFAULT_SECONDARY_BASE_URL,
  };
}

export function getGroqAudioModelFromEnv(): string {
  return process.env.GROQ_AUDIO_MODEL?.trim() || DEFAULT_GROQ_AUDIO_MODEL;
}

export function getGroqVisionModelFromEnv(): string {
  return process.env.GROQ_VISION_MODEL?.trim() || DEFAULT_GROQ_VISION_MODEL;
}

/** Gemini failures that may hand off to the secondary provider. */
export const SECONDARY_TRIGGER_REASONS: ReadonlySet<GeminiFailureReason> =
  new Set<GeminiFailureReason>(["rate_limited_429", "unavailable_503", "timeout"]);

export interface SecondaryProviderConfig {
  apiKey: string;
  model: string;
  baseUrl: string;
  timeoutMs: number;
}

export type ProviderExtractResult =
  | { ok: true; data: GeminiExtraction; model: string }
  | { ok: false; reason: SecondaryFailureReason; error: string };

export interface TrackBProvider {
  readonly id: LlmProviderId;
  /** `maskedText` is the only client text this provider ever receives. */
  extract(
    maskedText: string,
    context: { projectTypeHint?: ProjectType }
  ): Promise<ProviderExtractResult>;
}

export type GroqFetchFn = (
  input: string,
  init: RequestInit
) => Promise<Response>;

function parsePositiveEnvInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getSecondaryProviderConfigFromEnv(): SecondaryProviderConfig | null {
  const env = typeof process !== "undefined" ? process.env : undefined;
  const apiKey = env?.GROQ_API_KEY?.trim();
  if (!apiKey) return null;
  return {
    apiKey,
    model: env?.GROQ_MODEL?.trim() || DEFAULT_SECONDARY_MODEL,
    baseUrl:
      env?.GROQ_BASE_URL?.trim().replace(/\/+$/, "") ||
      DEFAULT_SECONDARY_BASE_URL,
    timeoutMs: parsePositiveEnvInt(
      env?.GROQ_TIMEOUT_MS,
      DEFAULT_SECONDARY_TIMEOUT_MS
    ),
  };
}

function classifyFetchFailure(error: unknown): SecondaryFailureReason {
  const err = error as { name?: string; message?: string; status?: number };
  const name = err?.name ?? "";
  const message = err?.message ?? String(error ?? "");
  if (name === "AbortError" || name === "TimeoutError") return "timeout";
  if (/\b(?:abort|aborted|timeout|timed out)\b/i.test(message)) return "timeout";
  const status = err?.status;
  if (status === 429 || /\b429\b/.test(message)) return "rate_limited_429";
  if (status === 503 || /\b503\b/.test(message)) return "unavailable_503";
  return "api_error";
}

function classifyHttpStatus(status: number): SecondaryFailureReason {
  if (status === 429) return "rate_limited_429";
  if (status === 503) return "unavailable_503";
  return "api_error";
}

function logProviderCall(entry: {
  provider: LlmProviderId;
  status: "ok" | "error";
  reason: string | null;
  ms: number;
  model: string;
}): void {
  console.info(
    JSON.stringify({
      evt: "llm_provider_call",
      provider: entry.provider,
      status: entry.status,
      reason: entry.reason,
      ms: entry.ms,
      model: entry.model,
    })
  );
}

/**
 * OpenAI-compatible chat-completions adapter (default: Groq).
 * Uses JSON mode + the same extraction prompt as Gemini, then Zod-validates.
 */
export function createSecondaryProvider(
  config: SecondaryProviderConfig,
  fetchFn: GroqFetchFn = (input, init) => fetch(input, init)
): TrackBProvider {
  return {
    id: "groq",
    async extract(maskedText, context) {
      const startedAt = Date.now();
      const body = {
        model: config.model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: TRACK_B_SYSTEM_INSTRUCTION },
          {
            role: "user",
            content: buildExtractionPrompt(maskedText, context.projectTypeHint),
          },
        ],
      };

      let response: Response;
      try {
        response = await fetchFn(`${config.baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${config.apiKey}`,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(config.timeoutMs),
        });
      } catch (error) {
        const reason = classifyFetchFailure(error);
        logProviderCall({
          provider: "groq",
          status: "error",
          reason,
          ms: Date.now() - startedAt,
          model: config.model,
        });
        return {
          ok: false,
          reason,
          error: `Secondary provider request failed (${reason}).`,
        };
      }

      if (!response.ok) {
        const reason = classifyHttpStatus(response.status);
        logProviderCall({
          provider: "groq",
          status: "error",
          reason,
          ms: Date.now() - startedAt,
          model: config.model,
        });
        return {
          ok: false,
          reason,
          error: `Secondary provider returned HTTP ${response.status}.`,
        };
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        logProviderCall({
          provider: "groq",
          status: "error",
          reason: "invalid_json_or_zod",
          ms: Date.now() - startedAt,
          model: config.model,
        });
        return {
          ok: false,
          reason: "invalid_json_or_zod",
          error: "Secondary provider response was not JSON.",
        };
      }

      const content = (
        payload as {
          choices?: Array<{ message?: { content?: unknown } }>;
        }
      )?.choices?.[0]?.message?.content;

      if (typeof content !== "string" || !content.trim()) {
        logProviderCall({
          provider: "groq",
          status: "error",
          reason: "invalid_json_or_zod",
          ms: Date.now() - startedAt,
          model: config.model,
        });
        return {
          ok: false,
          reason: "invalid_json_or_zod",
          error: "Secondary provider returned no message content.",
        };
      }

      try {
        const parsed = GeminiExtractionSchema.safeParse(JSON.parse(content));
        if (!parsed.success) {
          logProviderCall({
            provider: "groq",
            status: "error",
            reason: "invalid_json_or_zod",
            ms: Date.now() - startedAt,
            model: config.model,
          });
          return {
            ok: false,
            reason: "invalid_json_or_zod",
            error: "Secondary provider output failed Zod schema validation.",
          };
        }
        logProviderCall({
          provider: "groq",
          status: "ok",
          reason: null,
          ms: Date.now() - startedAt,
          model: config.model,
        });
        return { ok: true, data: parsed.data, model: config.model };
      } catch {
        logProviderCall({
          provider: "groq",
          status: "error",
          reason: "invalid_json_or_zod",
          ms: Date.now() - startedAt,
          model: config.model,
        });
        return {
          ok: false,
          reason: "invalid_json_or_zod",
          error: "Secondary provider output was not valid JSON.",
        };
      }
    },
  };
}

export type SecondaryStatus = "not_configured" | "skipped" | "ok" | "failed";

export type ResilientExtractResult =
  | {
      ok: true;
      provider: LlmProviderId;
      data: GeminiExtraction;
      model: string;
      attempts: number;
      secondaryStatus: SecondaryStatus;
    }
  | {
      ok: false;
      provider: null;
      reason: GeminiFailureReason;
      error: string;
      attempts: number;
      primaryReason: GeminiFailureReason;
      secondaryStatus: SecondaryStatus;
      secondaryReason?: SecondaryFailureReason;
    };

export interface ExtractWithFailoverOptions {
  projectTypeHint?: ProjectType;
  e2eFault?: E2EGeminiFault;
  /** Test seam: defaults to `extractWithGemini`. */
  geminiExtractFn?: (
    maskedText: string,
    options?: { projectTypeHint?: ProjectType; e2eFault?: E2EGeminiFault }
  ) => Promise<GeminiExtractResult>;
  /** `undefined` => read env; `null` => explicitly disable the secondary. */
  secondaryProvider?: TrackBProvider | null;
  secondaryConfig?: SecondaryProviderConfig | null;
  groqFetchFn?: GroqFetchFn;
}

function resolveSecondaryProvider(
  options?: ExtractWithFailoverOptions
): TrackBProvider | null {
  if (options?.secondaryProvider !== undefined) return options.secondaryProvider;
  const config =
    options?.secondaryConfig ?? getSecondaryProviderConfigFromEnv();
  if (!config) return null;
  return createSecondaryProvider(config, options?.groqFetchFn);
}

/**
 * Gemini first; on 429/503/timeout try the optional secondary provider.
 * Both providers return untrusted proposals that the caller must verify.
 */
export async function extractWithFailover(
  maskedText: string,
  options?: ExtractWithFailoverOptions
): Promise<ResilientExtractResult> {
  const geminiExtractFn = options?.geminiExtractFn ?? extractWithGemini;
  const primary = await geminiExtractFn(maskedText, {
    projectTypeHint: options?.projectTypeHint,
    e2eFault: options?.e2eFault,
  });

  if (primary.ok) {
    return {
      ok: true,
      provider: "gemini",
      data: primary.data,
      model: primary.model,
      attempts: primary.attempts,
      secondaryStatus: "skipped",
    };
  }

  const secondary = resolveSecondaryProvider(options);
  const baseFailure: {
    ok: false;
    provider: null;
    reason: GeminiFailureReason;
    error: string;
    attempts: number;
    primaryReason: GeminiFailureReason;
  } = {
    ok: false,
    provider: null,
    reason: primary.reason,
    error: primary.error,
    attempts: primary.attempts,
    primaryReason: primary.reason,
  };

  if (!secondary) {
    return { ...baseFailure, secondaryStatus: "not_configured" };
  }
  if (!SECONDARY_TRIGGER_REASONS.has(primary.reason)) {
    return { ...baseFailure, secondaryStatus: "skipped" };
  }

  const secondaryResult = await secondary.extract(maskedText, {
    projectTypeHint: options?.projectTypeHint,
  });

  if (secondaryResult.ok) {
    return {
      ok: true,
      provider: secondary.id,
      data: secondaryResult.data,
      model: secondaryResult.model,
      attempts: primary.attempts + 1,
      secondaryStatus: "ok",
    };
  }

  return {
    ...baseFailure,
    secondaryStatus: "failed",
    secondaryReason: secondaryResult.reason,
  };
}
