import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_GEMINI_FALLBACK_MODEL,
  DEFAULT_GEMINI_MODEL,
  extractWithGemini,
  type GeminiGenerateFn,
} from "../src/lib/llm/gemini";

function makeValidExtractionJson(quote = "4-page clinic website") {
  return JSON.stringify({
    project_type: "website",
    requirements: [
      {
        decision: "deliverable",
        slot_key: "primary_deliverable",
        proposed_status: "Confirmed",
        facet: "requirement",
        summary: "4-page clinic website",
        evidence_quote: quote,
        contradicts_slot_key: null,
      },
    ],
  });
}

function makeStatusError(status: number, message: string): Error & { status: number } {
  const err = new Error(message) as Error & { status: number };
  err.status = status;
  return err;
}

describe("Phase 3C-1 — 503 Resilience and Model Fallback", () => {
  const prevFallback = process.env.GEMINI_FALLBACK_MODEL;

  beforeEach(() => {
    vi.useFakeTimers();
    delete process.env.GEMINI_FALLBACK_MODEL;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (prevFallback === undefined) {
      delete process.env.GEMINI_FALLBACK_MODEL;
    } else {
      process.env.GEMINI_FALLBACK_MODEL = prevFallback;
    }
  });

  it("(1) 503, 503, ok => ok, attempts 3, primary model", async () => {
    const modelsCalled: string[] = [];
    const mockGen: GeminiGenerateFn = async ({ model }) => {
      modelsCalled.push(model);
      if (modelsCalled.length <= 2) {
        throw makeStatusError(503, "503 UNAVAILABLE");
      }
      return makeValidExtractionJson();
    };

    const promise = extractWithGemini("Need a 4-page clinic website.", {
      generateFn: mockGen,
    });
    await vi.runAllTimersAsync();
    const res = await promise;

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.attempts).toBe(3);
      expect(res.model).toBe(DEFAULT_GEMINI_MODEL);
    }
    expect(modelsCalled).toEqual([
      DEFAULT_GEMINI_MODEL,
      DEFAULT_GEMINI_MODEL,
      DEFAULT_GEMINI_MODEL,
    ]);
  });

  it("(2) primary 503 x3 then fallback ok => ok, model=fallback", async () => {
    const modelsCalled: string[] = [];
    const mockGen: GeminiGenerateFn = async ({ model }) => {
      modelsCalled.push(model);
      if (model === DEFAULT_GEMINI_MODEL) {
        throw makeStatusError(503, "503 UNAVAILABLE");
      }
      return makeValidExtractionJson();
    };

    const promise = extractWithGemini("Need a 4-page clinic website.", {
      generateFn: mockGen,
    });
    await vi.runAllTimersAsync();
    const res = await promise;

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.model).toBe(DEFAULT_GEMINI_FALLBACK_MODEL);
      expect(res.attempts).toBe(4);
    }
    expect(modelsCalled).toEqual([
      DEFAULT_GEMINI_MODEL,
      DEFAULT_GEMINI_MODEL,
      DEFAULT_GEMINI_MODEL,
      DEFAULT_GEMINI_FALLBACK_MODEL,
    ]);
  });

  it("(3) primary 429 => fallback called, primary called once", async () => {
    const modelsCalled: string[] = [];
    const mockGen: GeminiGenerateFn = async ({ model }) => {
      modelsCalled.push(model);
      if (model === DEFAULT_GEMINI_MODEL) {
        throw makeStatusError(429, "429 RESOURCE_EXHAUSTED");
      }
      return makeValidExtractionJson();
    };

    const promise = extractWithGemini("Need a 4-page clinic website.", {
      generateFn: mockGen,
    });
    await vi.runAllTimersAsync();
    const res = await promise;

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.model).toBe(DEFAULT_GEMINI_FALLBACK_MODEL);
      expect(res.attempts).toBe(2);
    }
    expect(modelsCalled).toEqual([
      DEFAULT_GEMINI_MODEL,
      DEFAULT_GEMINI_FALLBACK_MODEL,
    ]);
  });

  it("(4) both 503 => ok:false reason 'unavailable_503', fake elapsed <= 24000", async () => {
    const modelsCalled: string[] = [];
    const start = Date.now();
    const mockGen: GeminiGenerateFn = async ({ model }) => {
      modelsCalled.push(model);
      throw makeStatusError(503, "503 UNAVAILABLE");
    };

    const promise = extractWithGemini("Need a 4-page clinic website.", {
      generateFn: mockGen,
    });
    await vi.runAllTimersAsync();
    const res = await promise;
    const elapsed = Date.now() - start;

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toBe("unavailable_503");
    }
    expect(elapsed).toBeLessThanOrEqual(24_000);
    // Primary: 1 + 2 retries = 3; Fallback: 1 + 1 retry = 2
    expect(modelsCalled).toEqual([
      DEFAULT_GEMINI_MODEL,
      DEFAULT_GEMINI_MODEL,
      DEFAULT_GEMINI_MODEL,
      DEFAULT_GEMINI_FALLBACK_MODEL,
      DEFAULT_GEMINI_FALLBACK_MODEL,
    ]);
  });

  it("(5) fallback '' and primary 503 x3 => ok:false, fallback never called", async () => {
    process.env.GEMINI_FALLBACK_MODEL = "";
    const modelsCalled: string[] = [];
    const mockGen: GeminiGenerateFn = async ({ model }) => {
      modelsCalled.push(model);
      throw makeStatusError(503, "503 UNAVAILABLE");
    };

    const promise = extractWithGemini("Need a 4-page clinic website.", {
      generateFn: mockGen,
    });
    await vi.runAllTimersAsync();
    const res = await promise;

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toBe("unavailable_503");
      expect(res.attempts).toBe(3);
    }
    expect(modelsCalled).toEqual([
      DEFAULT_GEMINI_MODEL,
      DEFAULT_GEMINI_MODEL,
      DEFAULT_GEMINI_MODEL,
    ]);
  });

  it("(6) 404 on primary => no retry, goes to fallback", async () => {
    const modelsCalled: string[] = [];
    const mockGen: GeminiGenerateFn = async ({ model }) => {
      modelsCalled.push(model);
      if (model === DEFAULT_GEMINI_MODEL) {
        throw makeStatusError(404, "404 NOT_FOUND");
      }
      return makeValidExtractionJson();
    };

    const promise = extractWithGemini("Need a 4-page clinic website.", {
      generateFn: mockGen,
    });
    await vi.runAllTimersAsync();
    const res = await promise;

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.model).toBe(DEFAULT_GEMINI_FALLBACK_MODEL);
      expect(res.attempts).toBe(2);
    }
    expect(modelsCalled).toEqual([
      DEFAULT_GEMINI_MODEL,
      DEFAULT_GEMINI_FALLBACK_MODEL,
    ]);
  });
});
