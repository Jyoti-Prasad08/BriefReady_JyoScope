import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as intakeImagePost } from "@/app/api/intake-image/route";
import {
  decodeClientLinkFragment,
  encodeClientLinkPayload,
} from "@/lib/core/clientLink";
import { DEFAULT_LOCALE, I18N_DICT, t, type I18nKey } from "@/lib/core/i18n";
import type { DraftQuestion } from "@/lib/schemas";
import { resetDefaultRateLimiter } from "@/lib/security/guard";

function makeJsonRequest(body: unknown, ip = "127.0.0.1"): Request {
  return new Request("http://localhost/api/intake-image", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": ip,
    },
    body: JSON.stringify(body),
  });
}

const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

describe("POST /api/intake-image", () => {
  const originalGeminiKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    resetDefaultRateLimiter();
  });

  afterEach(() => {
    if (originalGeminiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalGeminiKey;
    }
  });

  it("rejects disallowed mimeType with 400", async () => {
    const res = await intakeImagePost(
      makeJsonRequest({
        mimeType: "image/svg+xml",
        imageBase64: TINY_PNG_BASE64,
      })
    );
    expect(res.status).toBe(400);
    const json = (await res.json()) as { error?: string };
    expect(json.error).toMatch(/mimeType/i);
  });

  it("rejects decoded payload larger than 4 MB with 413", async () => {
    const oversizedBytes = Buffer.alloc(4 * 1024 * 1024 + 3, 1);
    const oversizedBase64 = oversizedBytes.toString("base64");
    const res = await intakeImagePost(
      makeJsonRequest({
        mimeType: "image/png",
        imageBase64: oversizedBase64,
      })
    );
    expect(res.status).toBe(413);
    const json = (await res.json()) as { error?: string };
    expect(json.error).toMatch(/4 MB/i);
  });

  it("returns safe offline JSON when GEMINI_API_KEY is missing", async () => {
    delete process.env.GEMINI_API_KEY;
    const res = await intakeImagePost(
      makeJsonRequest({
        mimeType: "image/jpeg",
        imageBase64: TINY_PNG_BASE64,
      })
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      fallbackReason?: string;
      error?: string;
    };
    expect(json).toEqual({
      ok: false,
      fallbackReason: "offline_no_ocr",
      error:
        "Screenshot OCR requires Gemini API; paste text or WhatsApp .txt offline.",
    });
  });

  it("returns safe offline JSON when simulateOutage is true", async () => {
    process.env.GEMINI_API_KEY = "test-dummy-key";
    const res = await intakeImagePost(
      makeJsonRequest({
        mimeType: "image/webp",
        imageBase64: TINY_PNG_BASE64,
        simulateOutage: true,
      })
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      fallbackReason?: string;
    };
    expect(json.ok).toBe(false);
    expect(json.fallbackReason).toBe("offline_no_ocr");
  });
});

describe("i18n dictionary completeness", () => {
  it("defaults to en and includes every en key in hi", () => {
    expect(DEFAULT_LOCALE).toBe("en");
    const enKeys = Object.keys(I18N_DICT.en) as I18nKey[];
    const hiKeys = Object.keys(I18N_DICT.hi);
    expect(hiKeys.length).toBe(enKeys.length);

    for (const key of enKeys) {
      expect(Object.prototype.hasOwnProperty.call(I18N_DICT.hi, key)).toBe(true);
      expect(t("en", key).trim().length).toBeGreaterThan(0);
      expect(t("hi", key).trim().length).toBeGreaterThan(0);
    }
  });
});

describe("clientLink lang round-trip & legacy compatibility", () => {
  const sampleQuestions: DraftQuestion[] = [
    {
      id: "q_budget",
      decision: "budget",
      question: "What is your confirmed budget range?",
      vague_quote: null,
      options: [
        { letter: "A", text: "Under ₹20,000" },
        { letter: "B", text: "₹20,000 - ₹40,000" },
        { letter: "D", text: "Other" },
      ],
      answered: false,
      answered_in_turn: null,
    },
  ];

  it("round-trips optional lang field when specified", () => {
    const encoded = encodeClientLinkPayload(sampleQuestions, "website", 1800, "hi");
    expect(encoded.payload.lang).toBe("hi");
    const decoded = decodeClientLinkFragment(`#${encoded.fragment}`);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.payload.lang).toBe("hi");
      expect(decoded.payload.pt).toBe("website");
      expect(decoded.payload.q.length).toBe(1);
    }
  });

  it("decodes legacy payloads without lang field cleanly", () => {
    const legacyPayload = {
      v: 1,
      pt: "website",
      q: [
        {
          n: 1,
          l: "Budget",
          t: "What is your budget?",
          p: "P0",
          o: [["A", "₹25,000"]],
        },
      ],
    };
    const b64 = Buffer.from(JSON.stringify(legacyPayload), "utf8").toString(
      "base64url"
    );
    const decoded = decodeClientLinkFragment(`#${b64}`);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.payload.lang).toBeUndefined();
      expect(decoded.payload.q[0]?.t).toBe("What is your budget?");
    }
  });
});
