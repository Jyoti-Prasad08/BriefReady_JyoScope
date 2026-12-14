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

function makeAudioFormRequest(
  file: File,
  options?: { simulateOutage?: boolean; ip?: string }
): Request {
  const formData = new FormData();
  formData.append("file", file);
  if (options?.simulateOutage) {
    formData.append("simulateOutage", "true");
  }
  return new Request("http://localhost/api/intake-audio", {
    method: "POST",
    headers: {
      "x-forwarded-for": options?.ip ?? "127.0.0.1",
    },
    body: formData,
  });
}

describe("POST /api/intake-audio", () => {
  const originalGeminiKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    resetDefaultRateLimiter();
    mockGenerateContent.mockReset();
  });

  afterEach(() => {
    if (originalGeminiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalGeminiKey;
    }
  });

  it("rejects invalid MIME type with 415", async () => {
    const file = new File([new Uint8Array([1, 2, 3, 4])], "notes.txt", {
      type: "text/plain",
    });
    const res = await intakeAudioPost(makeAudioFormRequest(file));
    expect(res.status).toBe(415);
    const json = (await res.json()) as { error?: string };
    expect(json.error).toMatch(/unsupported/i);
  });

  it("rejects disallowed file extension even with audio MIME with 415", async () => {
    const file = new File([new Uint8Array([1, 2, 3, 4])], "voice.exe", {
      type: "audio/ogg",
    });
    const res = await intakeAudioPost(makeAudioFormRequest(file));
    expect(res.status).toBe(415);
    const json = (await res.json()) as { error?: string };
    expect(json.error).toMatch(/unsupported/i);
  });

  it("rejects audio files larger than 4 MB with 413", async () => {
    const oversized = new Uint8Array(4 * 1024 * 1024 + 16);
    const file = new File([oversized], "whatsapp-note.ogg", {
      type: "audio/ogg",
    });
    const res = await intakeAudioPost(makeAudioFormRequest(file));
    expect(res.status).toBe(413);
    const json = (await res.json()) as { error?: string };
    expect(json.error).toMatch(/4 MB/i);
  });

  it("returns structured graceful fallback when GEMINI_API_KEY is missing", async () => {
    delete process.env.GEMINI_API_KEY;
    const file = new File([new Uint8Array([79, 103, 103, 83])], "note.ogg", {
      type: "audio/ogg",
    });
    const res = await intakeAudioPost(makeAudioFormRequest(file));
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      fallbackReason?: string;
      error?: string;
    };
    expect(json.ok).toBe(false);
    expect(json.fallbackReason).toBe("offline_no_audio");
    expect(json.error).toMatch(/paste text|live mic dictation/i);
  });

  it("returns structured graceful fallback when simulateOutage is true", async () => {
    process.env.GEMINI_API_KEY = "test-dummy-key";
    const file = new File([new Uint8Array([1, 2, 3, 4])], "note.m4a", {
      type: "audio/mp4",
    });
    const res = await intakeAudioPost(
      makeAudioFormRequest(file, { simulateOutage: true })
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      fallbackReason?: string;
      error?: string;
    };
    expect(json.ok).toBe(false);
    expect(json.fallbackReason).toBe("offline_no_audio");
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  it("transcribes valid WhatsApp audio and handles Gemini failure without 500", async () => {
    process.env.GEMINI_API_KEY = "test-dummy-key";
    mockGenerateContent.mockResolvedValueOnce({
      text: "Bhaiya 5-page clinic site chahiye, budget around 25k.",
    });

    const okFile = new File([new Uint8Array([79, 103, 103, 83])], "ptt.opus", {
      type: "audio/ogg; codecs=opus",
    });
    const okRes = await intakeAudioPost(makeAudioFormRequest(okFile));
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as { ok: boolean; text?: string };
    expect(okJson.ok).toBe(true);
    expect(okJson.text).toBe(
      "Bhaiya 5-page clinic site chahiye, budget around 25k."
    );
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);

    mockGenerateContent.mockRejectedValueOnce(new Error("Upstream failure"));
    const failFile = new File([new Uint8Array([1, 2, 3, 4])], "voice.wav", {
      type: "audio/wav",
    });
    const failRes = await intakeAudioPost(makeAudioFormRequest(failFile));
    expect(failRes.status).toBe(200);
    const failJson = (await failRes.json()) as {
      ok: boolean;
      fallbackReason?: string;
      error?: string;
    };
    expect(failJson.ok).toBe(false);
    expect(failJson.fallbackReason).toBe("audio_error");
    expect(failJson.error).toMatch(/paste text|dictation/i);
  });
});
