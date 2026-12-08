import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runWithDeadline } from "../src/lib/llm/deadline";
import { extractWithGemini, type GeminiGenerateFn } from "../src/lib/llm/gemini";

describe("Phase 3A — Deadline wrapper & Gemini retry budget", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("1. Task hangs until aborted (attemptMs 100, totalMs 250, minRetryMs 50): returns timeout, attempts 2, both signals aborted", async () => {
    const signals: AbortSignal[] = [];
    const task = (signal: AbortSignal) => {
      signals.push(signal);
      return new Promise<string>((_, reject) => {
        signal.addEventListener("abort", () => {
          const err = new Error("Aborted");
          err.name = "AbortError";
          reject(err);
        });
      });
    };

    const promise = runWithDeadline(task, {
      attemptMs: 100,
      totalMs: 250,
      minRetryMs: 50,
    });

    await vi.advanceTimersByTimeAsync(260);
    const res = await promise;

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toBe("timeout");
    }
    expect(res.attempts).toBe(2);
    expect(signals).toHaveLength(2);
    expect(signals[0].aborted).toBe(true);
    expect(signals[1].aborted).toBe(true);
  });

  it("2. First attempt hangs, second resolves at 30 ms: ok:true, attempts:2", async () => {
    let call = 0;
    const task = (signal: AbortSignal) => {
      call++;
      if (call === 1) {
        return new Promise<string>((_, reject) => {
          signal.addEventListener("abort", () => {
            const err = new Error("Aborted");
            err.name = "AbortError";
            reject(err);
          });
        });
      }
      return new Promise<string>((resolve) => {
        setTimeout(() => resolve("recovered"), 30);
      });
    };

    const promise = runWithDeadline(task, {
      attemptMs: 100,
      totalMs: 250,
      minRetryMs: 50,
    });

    await vi.advanceTimersByTimeAsync(150);
    const res = await promise;

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value).toBe("recovered");
    }
    expect(res.attempts).toBe(2);
  });

  it("3. First attempt rejects with status 429: attempts 1, no retry, rate_limited_429", async () => {
    let calls = 0;
    const task = async () => {
      calls++;
      const err = new Error("Too many requests") as Error & { status?: number };
      err.status = 429;
      throw err;
    };

    const res = await runWithDeadline(task, {
      attemptMs: 100,
      totalMs: 250,
      minRetryMs: 50,
    });

    expect(calls).toBe(1);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toBe("rate_limited_429");
    }
    expect(res.attempts).toBe(1);
  });

  it("4. First attempt resolves: attempts 1", async () => {
    const task = async () => "ok-value";
    const res = await runWithDeadline(task, {
      attemptMs: 100,
      totalMs: 250,
      minRetryMs: 50,
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value).toBe("ok-value");
    }
    expect(res.attempts).toBe(1);
  });

  it("5. attemptMs 100, totalMs 120, minRetryMs 50: second attempt never starts, attempts 1", async () => {
    let starts = 0;
    const task = (signal: AbortSignal) => {
      starts++;
      return new Promise<string>((_, reject) => {
        signal.addEventListener("abort", () => {
          const err = new Error("Aborted");
          err.name = "AbortError";
          reject(err);
        });
      });
    };

    const promise = runWithDeadline(task, {
      attemptMs: 100,
      totalMs: 120,
      minRetryMs: 50,
    });

    await vi.advanceTimersByTimeAsync(150);
    const res = await promise;

    expect(starts).toBe(1);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toBe("timeout");
    }
    expect(res.attempts).toBe(1);
  });

  it("6. Canary: logging path with email and quote emits structured JSON without email or quote", async () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    const secretEmail = "canary.user@secretfirm.example";
    const secretQuote = "custom walnut conference table for 18 people";

    const mockGen: GeminiGenerateFn = async () =>
      JSON.stringify({
        project_type: "website",
        requirements: [
          {
            decision: "deliverable",
            slot_key: "primary_deliverable",
            proposed_status: "Confirmed",
            facet: "requirement",
            summary: "Website for conference table",
            evidence_quote: secretQuote,
            contradicts_slot_key: null,
          },
        ],
      });

    const res = await extractWithGemini(
      `Email me at ${secretEmail}. Need ${secretQuote}.`,
      { generateFn: mockGen }
    );

    expect(res.ok).toBe(true);
    expect(infoSpy).toHaveBeenCalledTimes(1);

    const allOutputs = [
      ...infoSpy.mock.calls.flat(),
      ...errorSpy.mock.calls.flat(),
      ...logSpy.mock.calls.flat(),
    ]
      .map((item) => (typeof item === "string" ? item : JSON.stringify(item)))
      .join("\n");

    expect(allOutputs).not.toContain(secretEmail);
    expect(allOutputs).not.toContain(secretQuote);

    const parsed = JSON.parse(String(infoSpy.mock.calls[0][0])) as Record<string, unknown>;
    expect(parsed.evt).toBe("gemini_call");
    expect(parsed.status).toBe("ok");
    expect(typeof parsed.ms).toBe("number");
    expect(parsed.attempts).toBe(1);
    expect(typeof parsed.model).toBe("string");
  });
});
