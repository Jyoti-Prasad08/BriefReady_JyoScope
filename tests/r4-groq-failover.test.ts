import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetDefaultRateLimiter } from "@/lib/security/guard";

const { mockGenerateContent } = vi.hoisted(() => ({
  mockGenerateContent: vi.fn(),
}));

vi.mock("@google/genai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@google/genai")>();
  return {
    ...actual,
    GoogleGenAI: class {
      models = {
        generateContent: mockGenerateContent,
      };
    },
  };
});

import { POST as intakeAudioPost } from "@/app/api/intake-audio/route";
import { POST as intakeImagePost } from "@/app/api/intake-image/route";
import {
  DEFAULT_SECONDARY_MODEL,
  createSecondaryProvider,
  type SecondaryProviderConfig,
} from "@/lib/llm/resilient";

const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

interface GroqCall {
  url: string;
  init: RequestInit;
}

function makeAudioFormRequest(
  file: File,
  options?: {
    simulateOutage?: boolean;
    ip?: string;
    headers?: Record<string, string>;
  }
): Request {
  const formData = new FormData();
  formData.append("file", file);
  if (options?.simulateOutage) {
    formData.append("simulateOutage", "true");
  }
  return new Request("http://localhost/api/intake-audio", {
    method: "POST",
    headers: {
      "x-forwarded-for": options?.ip ?? "198.51.100.10",
      ...options?.headers,
    },
    body: formData,
  });
}

function makeImageRequest(body: unknown, ip = "198.51.100.20"): Request {
  return new Request("http://localhost/api/intake-image", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": ip,
    },
    body: JSON.stringify(body),
  });
}

function geminiError(status: number): Error {
  return Object.assign(new Error(`upstream ${status}`), { status });
}

function geminiTimeout(): Error {
  return Object.assign(new Error("Request aborted"), { name: "AbortError" });
}

function groqAudioResponse(): Response {
  return new Response(
    JSON.stringify({
      text: "Client ko 4-page site chahiye. Budget 30k tak.",
      segments: [
        { id: 0, text: "Client ko 4-page site chahiye.", start: 0.2, end: 2.4 },
        { id: 1, text: "Budget 30k tak.", start: 2.4, end: 4.1 },
      ],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
}

function groqImageResponse(): Response {
  return new Response(
    JSON.stringify({
      choices: [
        {
          message: {
            content: JSON.stringify({
              text: "Client: 5 page clinic site, budget 30k.",
              regions: [],
            }),
          },
        },
      ],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
}

describe("R4 Groq failover - text, audio, image", () => {
  const originalEnv = {
    geminiKey: process.env.GEMINI_API_KEY,
    groqKey: process.env.GROQ_API_KEY,
    groqModel: process.env.GROQ_MODEL,
    groqBaseUrl: process.env.GROQ_BASE_URL,
    groqTimeout: process.env.GROQ_TIMEOUT_MS,
    groqAudioModel: process.env.GROQ_AUDIO_MODEL,
    groqVisionModel: process.env.GROQ_VISION_MODEL,
    allowFault: process.env.ALLOW_E2E_FAULT_INJECTION,
  };

  const restore = (key: string, value: string | undefined) => {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  };

  beforeEach(() => {
    resetDefaultRateLimiter();
    mockGenerateContent.mockReset();
    process.env.GEMINI_API_KEY = "test-gemini-key";
    process.env.GROQ_API_KEY = "test-groq-key";
    process.env.GROQ_MODEL = "openai/gpt-oss-120b";
    process.env.GROQ_BASE_URL = "https://api.groq.com/openai/v1";
    delete process.env.GROQ_AUDIO_MODEL;
    delete process.env.GROQ_VISION_MODEL;
    process.env.ALLOW_E2E_FAULT_INJECTION = "0";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    resetDefaultRateLimiter();
    restore("GEMINI_API_KEY", originalEnv.geminiKey);
    restore("GROQ_API_KEY", originalEnv.groqKey);
    restore("GROQ_MODEL", originalEnv.groqModel);
    restore("GROQ_BASE_URL", originalEnv.groqBaseUrl);
    restore("GROQ_TIMEOUT_MS", originalEnv.groqTimeout);
    restore("GROQ_AUDIO_MODEL", originalEnv.groqAudioModel);
    restore("GROQ_VISION_MODEL", originalEnv.groqVisionModel);
    restore("ALLOW_E2E_FAULT_INJECTION", originalEnv.allowFault);
  });

  it("defaults the text secondary model to openai/gpt-oss-120b with JSON mode", async () => {
    expect(DEFAULT_SECONDARY_MODEL).toBe("openai/gpt-oss-120b");

    const config: SecondaryProviderConfig = {
      apiKey: "test-groq-key",
      model: DEFAULT_SECONDARY_MODEL,
      baseUrl: "https://api.groq.com/openai/v1",
      timeoutMs: 2_000,
    };
    let captured: GroqCall | null = null;
    const provider = createSecondaryProvider(config, async (url, init) => {
      captured = { url, init };
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  project_type: "website",
                  requirements: [],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });

    const res = await provider.extract("Need a 2-page site.", {});
    expect(res.ok).toBe(true);
    expect(captured).not.toBeNull();
    const call = captured as unknown as GroqCall;
    expect(call.url).toBe("https://api.groq.com/openai/v1/chat/completions");
    const payload = JSON.parse(String(call.init.body)) as {
      model: string;
      response_format: { type: string };
    };
    expect(payload.model).toBe("openai/gpt-oss-120b");
    expect(payload.response_format.type).toBe("json_object");
  });

  it("audio: Gemini 429 -> Groq whisper failover normalizes .opus and maps segments", async () => {
    mockGenerateContent.mockRejectedValueOnce(geminiError(429));
    let captured: GroqCall | null = null;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      captured = { url, init };
      return groqAudioResponse();
    });

    const file = new File([new Uint8Array([79, 103, 103, 83])], "ptt-2026.opus", {
      type: "audio/ogg; codecs=opus",
    });
    const res = await intakeAudioPost(makeAudioFormRequest(file));
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      provider?: string;
      text?: string;
      segments?: Array<{ text: string; startSec: number; endSec: number }>;
    };

    expect(json.ok).toBe(true);
    expect(json.provider).toBe("groq");
    expect(json.text).toContain("4-page site");
    expect(json.segments).toEqual([
      { text: "Client ko 4-page site chahiye.", startSec: 0.2, endSec: 2.4 },
      { text: "Budget 30k tak.", startSec: 2.4, endSec: 4.1 },
    ]);

    const call = captured as unknown as GroqCall;
    expect(call.url).toBe("https://api.groq.com/openai/v1/audio/transcriptions");
    const form = call.init.body as FormData;
    expect(form.get("model")).toBe("whisper-large-v3-turbo");
    expect(form.get("response_format")).toBe("verbose_json");
    expect(form.get("timestamp_granularities[]")).toBe("segment");
    const uploaded = form.get("file") as File;
    expect(uploaded.name).toBe("ptt-2026.ogg");
    expect(uploaded.type).toBe("audio/ogg");
  });

  it("audio: Gemini 503 and timeout also fail over to Groq", async () => {
    const fetchMock = vi.fn(async () => groqAudioResponse());
    vi.stubGlobal("fetch", fetchMock);

    mockGenerateContent.mockRejectedValueOnce(geminiError(503));
    const res503 = await intakeAudioPost(
      makeAudioFormRequest(
        new File([new Uint8Array([1, 2, 3])], "note.ogg", { type: "audio/ogg" }),
        { ip: "198.51.100.11" }
      )
    );
    const json503 = (await res503.json()) as { ok: boolean; provider?: string };
    expect(json503.ok).toBe(true);
    expect(json503.provider).toBe("groq");

    mockGenerateContent.mockRejectedValueOnce(geminiTimeout());
    const resTimeout = await intakeAudioPost(
      makeAudioFormRequest(
        new File([new Uint8Array([4, 5, 6])], "note.wav", { type: "audio/wav" }),
        { ip: "198.51.100.12" }
      )
    );
    const jsonTimeout = (await resTimeout.json()) as {
      ok: boolean;
      provider?: string;
    };
    expect(jsonTimeout.ok).toBe(true);
    expect(jsonTimeout.provider).toBe("groq");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("audio: Groq timeout/error returns a clean offline fallback", async () => {
    mockGenerateContent.mockRejectedValueOnce(geminiError(429));
    vi.stubGlobal("fetch", async () => {
      throw Object.assign(new Error("aborted"), { name: "AbortError" });
    });

    const timeoutRes = await intakeAudioPost(
      makeAudioFormRequest(
        new File([new Uint8Array([7, 8])], "note.ogg", { type: "audio/ogg" }),
        { ip: "198.51.100.13" }
      )
    );
    expect(timeoutRes.status).toBe(200);
    const timeoutJson = (await timeoutRes.json()) as {
      ok: boolean;
      fallbackReason?: string;
      error?: string;
    };
    expect(timeoutJson.ok).toBe(false);
    expect(timeoutJson.fallbackReason).toBe("timeout");
    expect(timeoutJson.error).toMatch(/paste text|dictation/i);

    resetDefaultRateLimiter();
    mockGenerateContent.mockRejectedValueOnce(geminiError(429));
    vi.stubGlobal("fetch", async () => new Response("boom", { status: 500 }));
    const errorRes = await intakeAudioPost(
      makeAudioFormRequest(
        new File([new Uint8Array([9, 10])], "note.ogg", { type: "audio/ogg" }),
        { ip: "198.51.100.14" }
      )
    );
    const errorJson = (await errorRes.json()) as {
      ok: boolean;
      fallbackReason?: string;
    };
    expect(errorJson.ok).toBe(false);
    expect(errorJson.fallbackReason).toBe("audio_error");
  });

  it("audio: no Groq call when simulateOutage is true or GROQ_API_KEY is unset", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const outageRes = await intakeAudioPost(
      makeAudioFormRequest(
        new File([new Uint8Array([11])], "note.ogg", { type: "audio/ogg" }),
        { ip: "198.51.100.15", simulateOutage: true }
      )
    );
    const outageJson = (await outageRes.json()) as { ok: boolean };
    expect(outageJson.ok).toBe(false);
    expect(mockGenerateContent).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();

    resetDefaultRateLimiter();
    delete process.env.GROQ_API_KEY;
    mockGenerateContent.mockRejectedValueOnce(geminiError(429));
    const res = await intakeAudioPost(
      makeAudioFormRequest(
        new File([new Uint8Array([12])], "note.ogg", { type: "audio/ogg" }),
        { ip: "198.51.100.16" }
      )
    );
    const json = (await res.json()) as { ok: boolean };
    expect(json.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("media E2E fault header is honored only when ALLOW_E2E_FAULT_INJECTION=1", async () => {
    const fetchMock = vi.fn(async () => groqAudioResponse());
    vi.stubGlobal("fetch", fetchMock);

    process.env.ALLOW_E2E_FAULT_INJECTION = "0";
    mockGenerateContent.mockResolvedValueOnce({ text: "gemini transcript" });
    const ignoredRes = await intakeAudioPost(
      makeAudioFormRequest(
        new File([new Uint8Array([21])], "note.ogg", { type: "audio/ogg" }),
        { ip: "198.51.100.17", headers: { "x-e2e-gemini-fault": "429" } }
      )
    );
    const ignoredJson = (await ignoredRes.json()) as {
      ok: boolean;
      provider?: string;
    };
    expect(ignoredJson.ok).toBe(true);
    expect(ignoredJson.provider).toBe("gemini");
    expect(fetchMock).not.toHaveBeenCalled();

    resetDefaultRateLimiter();
    process.env.ALLOW_E2E_FAULT_INJECTION = "1";
    const faultRes = await intakeAudioPost(
      makeAudioFormRequest(
        new File([new Uint8Array([22])], "note.ogg", { type: "audio/ogg" }),
        { ip: "198.51.100.18", headers: { "x-e2e-gemini-fault": "429" } }
      )
    );
    const faultJson = (await faultRes.json()) as {
      ok: boolean;
      provider?: string;
    };
    expect(faultJson.ok).toBe(true);
    expect(faultJson.provider).toBe("groq");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
  });

  it("image: Gemini 429 -> Groq vision failover parses JSON with empty regions", async () => {
    mockGenerateContent.mockRejectedValueOnce(geminiError(429));
    let captured: GroqCall | null = null;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      captured = { url, init };
      return groqImageResponse();
    });

    const res = await intakeImagePost(
      makeImageRequest({
        mimeType: "image/png",
        imageBase64: TINY_PNG_BASE64,
      })
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      provider?: string;
      text?: string;
      regions?: unknown[];
    };
    expect(json.ok).toBe(true);
    expect(json.provider).toBe("groq");
    expect(json.text).toBe("Client: 5 page clinic site, budget 30k.");
    expect(json.regions).toEqual([]);

    const call = captured as unknown as GroqCall;
    expect(call.url).toBe("https://api.groq.com/openai/v1/chat/completions");
    const payload = JSON.parse(String(call.init.body)) as {
      model: string;
      response_format: { type: string };
      messages: Array<{
        role: string;
        content: string | Array<{ type: string; image_url?: { url: string } }>;
      }>;
    };
    expect(payload.model).toBe("qwen/qwen3.8-27b");
    expect(payload.response_format.type).toBe("json_object");
    const userMessage = payload.messages.find((m) =>
      Array.isArray(m.content)
    );
    const userParts = userMessage?.content;
    expect(Array.isArray(userParts)).toBe(true);
    const imagePart = (
      userParts as Array<{ type: string; image_url?: { url: string } }>
    ).find((part) => part.type === "image_url");
    expect(imagePart?.image_url?.url).toBe(
      `data:image/png;base64,${TINY_PNG_BASE64}`
    );
  });

  it("image: Gemini 503/timeout fail over, Groq error falls back cleanly", async () => {
    const fetchMock = vi.fn(async () => groqImageResponse());
    vi.stubGlobal("fetch", fetchMock);

    mockGenerateContent.mockRejectedValueOnce(geminiError(503));
    const res503 = await intakeImagePost(
      makeImageRequest(
        { mimeType: "image/png", imageBase64: TINY_PNG_BASE64 },
        "198.51.100.21"
      )
    );
    const json503 = (await res503.json()) as { ok: boolean; provider?: string };
    expect(json503.ok).toBe(true);
    expect(json503.provider).toBe("groq");

    mockGenerateContent.mockRejectedValueOnce(geminiTimeout());
    const resTimeout = await intakeImagePost(
      makeImageRequest(
        { mimeType: "image/jpeg", imageBase64: TINY_PNG_BASE64 },
        "198.51.100.22"
      )
    );
    const jsonTimeout = (await resTimeout.json()) as {
      ok: boolean;
      provider?: string;
    };
    expect(jsonTimeout.ok).toBe(true);
    expect(jsonTimeout.provider).toBe("groq");

    resetDefaultRateLimiter();
    mockGenerateContent.mockRejectedValueOnce(geminiError(429));
    vi.stubGlobal("fetch", async () => {
      throw Object.assign(new Error("aborted"), { name: "AbortError" });
    });
    const timeoutRes = await intakeImagePost(
      makeImageRequest(
        { mimeType: "image/webp", imageBase64: TINY_PNG_BASE64 },
        "198.51.100.23"
      )
    );
    const timeoutJson = (await timeoutRes.json()) as {
      ok: boolean;
      fallbackReason?: string;
    };
    expect(timeoutJson.ok).toBe(false);
    expect(timeoutJson.fallbackReason).toBe("timeout");
  });

  it("image: Groq vision fenced JSON parses cleanly into text", async () => {
    mockGenerateContent.mockRejectedValueOnce(geminiError(429));
    vi.stubGlobal(
      "fetch",
      async () =>
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content:
                    "```json\n" +
                    JSON.stringify({
                      text: "Client: 5 page clinic site.",
                      regions: [],
                    }) +
                    "\n```",
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
    );

    const res = await intakeImagePost(
      makeImageRequest(
        { mimeType: "image/png", imageBase64: TINY_PNG_BASE64 },
        "198.51.100.26"
      )
    );
    const json = (await res.json()) as { ok: boolean; text?: string };
    expect(json.ok).toBe(true);
    expect(json.text).toBe("Client: 5 page clinic site.");
  });

  it("image: no Groq call when simulateOutage is true or GROQ_API_KEY is unset", async () => {    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const outageRes = await intakeImagePost(
      makeImageRequest(
        {
          mimeType: "image/png",
          imageBase64: TINY_PNG_BASE64,
          simulateOutage: true,
        },
        "198.51.100.24"
      )
    );
    const outageJson = (await outageRes.json()) as { ok: boolean };
    expect(outageJson.ok).toBe(false);
    expect(mockGenerateContent).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();

    resetDefaultRateLimiter();
    delete process.env.GROQ_API_KEY;
    mockGenerateContent.mockRejectedValueOnce(geminiError(429));
    const res = await intakeImagePost(
      makeImageRequest(
        { mimeType: "image/png", imageBase64: TINY_PNG_BASE64 },
        "198.51.100.25"
      )
    );
    const json = (await res.json()) as { ok: boolean };
    expect(json.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
