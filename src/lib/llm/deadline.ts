export const DEFAULT_ATTEMPT_MS = 12_000;
export const DEFAULT_TOTAL_MS = 24_000;
export const DEFAULT_MIN_RETRY_MS = 6_000;

export type DeadlineFailureReason =
  | "rate_limited_429"
  | "unavailable_503"
  | "timeout"
  | "api_error";

export interface DeadlineLogInfo {
  status: "ok" | "error";
  reason: string | null;
  ms: number;
  attempts: number;
}

export interface DeadlineOptions {
  attemptMs?: number;
  totalMs?: number;
  minRetryMs?: number;
  maxTimeoutRetries?: number;
  onLog?: (info: DeadlineLogInfo) => void;
}

export type DeadlineResult<T> =
  | { ok: true; value: T; attempts: number; ms: number }
  | {
      ok: false;
      reason: DeadlineFailureReason;
      error: string;
      attempts: number;
      ms: number;
    };

function parsePositiveEnvInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getDeadlineDefaultsFromEnv(): {
  attemptMs: number;
  totalMs: number;
  minRetryMs: number;
} {
  const env = typeof process !== "undefined" ? process.env : undefined;
  return {
    attemptMs: parsePositiveEnvInt(env?.GEMINI_ATTEMPT_MS, DEFAULT_ATTEMPT_MS),
    totalMs: parsePositiveEnvInt(env?.GEMINI_TOTAL_MS, DEFAULT_TOTAL_MS),
    minRetryMs: DEFAULT_MIN_RETRY_MS,
  };
}

export function classifyDeadlineError(
  error: unknown,
  aborted: boolean
): DeadlineFailureReason {
  if (aborted) return "timeout";

  const errObj = error as {
    name?: string;
    message?: string;
    status?: number;
    code?: number;
  };
  const name = errObj?.name ?? "";
  const msg = errObj?.message ?? String(error ?? "");
  const status = errObj?.status ?? errObj?.code;

  if (
    name === "AbortError" ||
    /\b(?:abort|aborted|timeout|timed out)\b/i.test(msg)
  ) {
    return "timeout";
  }
  if (status === 429 || /\b429\b|RESOURCE_EXHAUSTED|rate.?limit/i.test(msg)) {
    return "rate_limited_429";
  }
  if (status === 503 || /\b503\b|UNAVAILABLE|overloaded/i.test(msg)) {
    return "unavailable_503";
  }
  return "api_error";
}

export async function runWithDeadline<T>(
  task: (signal: AbortSignal) => Promise<T>,
  options?: DeadlineOptions
): Promise<DeadlineResult<T>> {
  const envDefaults = getDeadlineDefaultsFromEnv();
  const attemptMs = options?.attemptMs ?? envDefaults.attemptMs;
  const totalMs = options?.totalMs ?? envDefaults.totalMs;
  const minRetryMs = options?.minRetryMs ?? envDefaults.minRetryMs;
  const maxTimeoutRetries = options?.maxTimeoutRetries ?? 1;

  const startMs = Date.now();
  const deadlineMs = startMs + totalMs;
  let attempts = 0;
  let timeoutRetries = 0;

  while (true) {
    const remaining = deadlineMs - Date.now();
    if (remaining <= 0) {
      const ms = Date.now() - startMs;
      options?.onLog?.({ status: "error", reason: "timeout", ms, attempts });
      return {
        ok: false,
        reason: "timeout",
        error: "Gemini deadline exceeded.",
        attempts,
        ms,
      };
    }

    attempts += 1;
    const sliceMs = Math.max(1, Math.min(attemptMs, remaining));
    const controller = new AbortController();

    try {
      const value = await new Promise<T>((resolve, reject) => {
        let settled = false;
        const finishResolve = (val: T) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(val);
        };
        const finishReject = (err: unknown) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(err);
        };
        const timer = setTimeout(() => {
          controller.abort();
          const abortErr = new Error("Request timed out");
          abortErr.name = "AbortError";
          finishReject(abortErr);
        }, sliceMs);

        Promise.resolve()
          .then(() => task(controller.signal))
          .then(finishResolve, finishReject);
      });

      const ms = Date.now() - startMs;
      options?.onLog?.({ status: "ok", reason: null, ms, attempts });
      return { ok: true, value, attempts, ms };
    } catch (err) {
      const reason = classifyDeadlineError(err, controller.signal.aborted);
      if (reason === "timeout" && timeoutRetries < maxTimeoutRetries) {
        const remAfter = deadlineMs - Date.now();
        if (remAfter >= minRetryMs) {
          timeoutRetries += 1;
          continue;
        }
      }

      const ms = Date.now() - startMs;
      options?.onLog?.({ status: "error", reason, ms, attempts });
      return {
        ok: false,
        reason,
        error: err instanceof Error ? err.message : "Gemini request failed",
        attempts,
        ms,
      };
    }
  }
}
