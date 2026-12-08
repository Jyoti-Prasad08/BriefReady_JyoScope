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
  model: string;
}

export interface DeadlineOptions {
  attemptMs?: number;
  totalMs?: number;
  minRetryMs?: number;
  maxTimeoutRetries?: number;
  models?: string[];
  onLog?: (info: DeadlineLogInfo) => void;
}

export type DeadlineResult<T> =
  | { ok: true; value: T; attempts: number; ms: number; model: string }
  | {
      ok: false;
      reason: DeadlineFailureReason;
      error: string;
      attempts: number;
      ms: number;
      model: string;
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

const BACKOFF_503_MS = [800, 1600] as const;

function isNextModelHttpError(error: unknown): boolean {
  const errObj = error as { status?: number; code?: number; message?: string };
  const status = errObj?.status ?? errObj?.code;
  const msg = errObj?.message ?? String(error ?? "");
  return (
    status === 400 ||
    status === 404 ||
    /\b(?:400|404)\b|NOT_FOUND|INVALID_ARGUMENT/i.test(msg)
  );
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runWithDeadline<T>(
  task: (signal: AbortSignal, model: string) => Promise<T>,
  options?: DeadlineOptions
): Promise<DeadlineResult<T>> {
  const envDefaults = getDeadlineDefaultsFromEnv();
  const attemptMs = options?.attemptMs ?? envDefaults.attemptMs;
  const totalMs = options?.totalMs ?? envDefaults.totalMs;
  const minRetryMs = options?.minRetryMs ?? envDefaults.minRetryMs;
  const maxTimeoutRetries = options?.maxTimeoutRetries ?? 1;
  const models =
    options?.models && options.models.length > 0 ? options.models : [""];

  const startMs = Date.now();
  const deadlineMs = startMs + totalMs;
  let attempts = 0;
  let timeoutRetries = 0;
  let lastFailure: {
    reason: DeadlineFailureReason;
    error: string;
    model: string;
  } | null = null;

  for (let modelIdx = 0; modelIdx < models.length; modelIdx++) {
    const model = models[modelIdx];
    const max503Retries = modelIdx === 0 ? 2 : 1;
    let retries503 = 0;

    while (true) {
      const remaining = deadlineMs - Date.now();
      if (remaining <= 0) {
        const ms = Date.now() - startMs;
        const reason = lastFailure?.reason ?? "timeout";
        const error = lastFailure?.error ?? "Gemini deadline exceeded.";
        const failModel = lastFailure?.model ?? model;
        options?.onLog?.({
          status: "error",
          reason,
          ms,
          attempts,
          model: failModel,
        });
        return {
          ok: false,
          reason,
          error,
          attempts,
          ms,
          model: failModel,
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
            .then(() => task(controller.signal, model))
            .then(finishResolve, finishReject);
        });

        const ms = Date.now() - startMs;
        options?.onLog?.({ status: "ok", reason: null, ms, attempts, model });
        return { ok: true, value, attempts, ms, model };
      } catch (err) {
        const reason = classifyDeadlineError(err, controller.signal.aborted);
        const errorMsg =
          err instanceof Error ? err.message : "Gemini request failed";
        lastFailure = { reason, error: errorMsg, model };

        // if (reason === "timeout") {
        //   if (timeoutRetries < maxTimeoutRetries) {
        //     const remAfter = deadlineMs - Date.now();
        //     if (remAfter >= minRetryMs) {
        //       timeoutRetries += 1;
        //       continue;
        //     }
        //   }
        //   const ms = Date.now() - startMs;
        //   options?.onLog?.({ status: "error", reason, ms, attempts, model });
        //   return {
        //     ok: false,
        //     reason,
        //     error: errorMsg,
        //     attempts,
        //     ms,
        //     model,
        //   };
        // }

        if (reason === "timeout") {
  const remAfter = deadlineMs - Date.now();
  if (remAfter >= minRetryMs) {
    if (modelIdx + 1 < models.length) {
      break; // Fail over to fallbackModel instead of retrying the hung model
    }
    if (timeoutRetries < maxTimeoutRetries) {
      timeoutRetries += 1;
      continue;
    }
  }
  const ms = Date.now() - startMs;
  options?.onLog?.({ status: "error", reason, ms, attempts, model });
  return {
    ok: false,
    reason,
    error: errorMsg,
    attempts,
    ms,
    model,
  };
}

        if (reason === "unavailable_503") {
          if (retries503 < max503Retries) {
            const backoffMs = BACKOFF_503_MS[retries503] ?? 1600;
            const remAfter = deadlineMs - Date.now();
            if (remAfter > backoffMs) {
              await sleepMs(backoffMs);
              retries503 += 1;
              continue;
            }
          }
          break;
        }

        if (reason === "rate_limited_429" || isNextModelHttpError(err)) {
          break;
        }

        const ms = Date.now() - startMs;
        options?.onLog?.({ status: "error", reason, ms, attempts, model });
        return {
          ok: false,
          reason,
          error: errorMsg,
          attempts,
          ms,
          model,
        };
      }
    }
  }

  const ms = Date.now() - startMs;
  const finalReason = lastFailure?.reason ?? "api_error";
  const finalError = lastFailure?.error ?? "Gemini request failed";
  const finalModel = lastFailure?.model ?? models[models.length - 1];
  options?.onLog?.({
    status: "error",
    reason: finalReason,
    ms,
    attempts,
    model: finalModel,
  });
  return {
    ok: false,
    reason: finalReason,
    error: finalError,
    attempts,
    ms,
    model: finalModel,
  };
}
