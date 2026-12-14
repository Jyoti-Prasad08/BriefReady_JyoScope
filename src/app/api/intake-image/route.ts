import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getGeminiModel } from "@/lib/llm/gemini";
import {
  getGroqSharedConfigFromEnv,
  getGroqVisionModelFromEnv,
  type GroqSharedConfig,
} from "@/lib/llm/resilient";
import type { ImageRegion } from "@/lib/mediaAnchors";
import {
  checkIpRateLimit,
  extractClientIp,
  MAX_INPUT_CHARS,
} from "@/lib/security/guard";

export const maxDuration = 15;

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
]);

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const OCR_TIMEOUT_MS = 7_000;
const OCR_PROMPT =
  "Transcribe ONLY the exact visible client message text from this screenshot verbatim. Do not summarize, translate, or add commentary. Return JSON with `text` and optional `regions` (each with `text` and normalized `box`: `{ ymin, xmin, ymax, xmax }` on a 0-1000 scale). If bounding boxes are uncertain, omit `regions`.";

const ImageBoundingBoxSchema = z.object({
  ymin: z.number().min(0).max(1000),
  xmin: z.number().min(0).max(1000),
  ymax: z.number().min(0).max(1000),
  xmax: z.number().min(0).max(1000),
});

const ImageRegionSchema = z.object({
  text: z.string(),
  box: ImageBoundingBoxSchema,
});

const ImageIntakeOutputSchema = z.object({
  text: z.string(),
  regions: z.array(ImageRegionSchema).optional(),
});

const IMAGE_RESPONSE_JSON_SCHEMA = z.toJSONSchema(ImageIntakeOutputSchema);

type MediaFailureReason =
  | "rate_limited_429"
  | "unavailable_503"
  | "timeout"
  | "api_error";

function classifyMediaFailure(error: unknown): MediaFailureReason {
  const err = error as {
    name?: string;
    message?: string;
    status?: number;
    code?: number | string;
  };
  const name = err?.name ?? "";
  const message = err?.message ?? String(error ?? "");
  if (name === "AbortError" || name === "TimeoutError") return "timeout";
  if (/\b(?:abort|aborted|timeout|timed out)\b/i.test(message)) {
    return "timeout";
  }
  const status = typeof err?.status === "number" ? err.status : undefined;
  if (
    status === 429 ||
    /\b429\b/.test(message) ||
    /RESOURCE_EXHAUSTED/i.test(message)
  ) {
    return "rate_limited_429";
  }
  if (
    status === 503 ||
    /\b503\b/.test(message) ||
    /UNAVAILABLE/i.test(message)
  ) {
    return "unavailable_503";
  }
  return "api_error";
}

function isGroqFailoverTrigger(reason: MediaFailureReason): boolean {
  return (
    reason === "rate_limited_429" ||
    reason === "unavailable_503" ||
    reason === "timeout"
  );
}

type E2EMediaFault = "429" | "503" | "timeout";

/** E2E-only Gemini fault seam; disabled unless ALLOW_E2E_FAULT_INJECTION=1. */
function getE2EMediaFault(request: Request): E2EMediaFault | undefined {
  if (process.env.ALLOW_E2E_FAULT_INJECTION !== "1") return undefined;
  const raw = request.headers.get("x-e2e-gemini-fault")?.trim();
  return raw === "429" || raw === "503" || raw === "timeout" ? raw : undefined;
}

function throwE2EMediaFault(fault: E2EMediaFault): never {
  if (fault === "429") {
    throw Object.assign(new Error("429 Resource exhausted (E2E fault)"), {
      status: 429,
    });
  }
  if (fault === "503") {
    throw Object.assign(new Error("503 Service unavailable (E2E fault)"), {
      status: 503,
    });
  }
  throw Object.assign(new Error("Request aborted (E2E timeout)"), {
    name: "AbortError",
  });
}

/** Vision models may omit bounding boxes; drop bad regions instead of all text. */
function sanitizeImageRegionsPayload(parsedJson: unknown): unknown {
  if (!parsedJson || typeof parsedJson !== "object") return parsedJson;
  const obj = parsedJson as Record<string, unknown>;
  if (!Array.isArray(obj.regions)) return parsedJson;
  return {
    ...obj,
    regions: obj.regions.filter((entry) => {
      if (!entry || typeof entry !== "object") return false;
      const region = entry as { text?: unknown; box?: unknown };
      return (
        typeof region.text === "string" &&
        !!region.box &&
        typeof region.box === "object"
      );
    }),
  };
}

async function ocrWithGroq(
  mimeType: string,
  cleanBase64: string,
  config: GroqSharedConfig
): Promise<
  | { ok: true; text: string; regions: ImageRegion[] }
  | { ok: false; reason: "timeout" | "api_error" }
> {
  const body = {
    model: getGroqVisionModelFromEnv(),
    temperature: 0,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: OCR_PROMPT },
          {
            type: "image_url",
            image_url: { url: `data:${mimeType};base64,${cleanBase64}` },
          },
        ],
      },
    ],
  };

  let response: Response;
  try {
    response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(OCR_TIMEOUT_MS),
    });
  } catch (error) {
    return {
      ok: false,
      reason:
        classifyMediaFailure(error) === "timeout" ? "timeout" : "api_error",
    };
  }

  if (!response.ok) {
    return { ok: false, reason: "api_error" };
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return { ok: false, reason: "api_error" };
  }

  const content = (
    payload as { choices?: Array<{ message?: { content?: unknown } }> }
  )?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    return { ok: false, reason: "api_error" };
  }

  const parsedOut = parseImageModelOutput(content);
  return { ok: true, text: parsedOut.text, regions: parsedOut.regions };
}

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : trimmed;
}

function parseImageModelOutput(rawOutput: string): {
  text: string;
  regions: ImageRegion[];
} {
  const trimmed = rawOutput.trim();
  if (!trimmed) {
    return { text: "", regions: [] };
  }

  try {
    const parsedJson: unknown = JSON.parse(stripCodeFences(trimmed));
    const parsed = ImageIntakeOutputSchema.safeParse(
      sanitizeImageRegionsPayload(parsedJson)
    );
    if (parsed.success) {
      const validRegions: ImageRegion[] = (parsed.data.regions ?? [])
        .map((r) => ({
          text: r.text.trim(),
          box: r.box,
        }))
        .filter(
          (r) =>
            r.text.length > 0 &&
            Number.isFinite(r.box.ymin) &&
            Number.isFinite(r.box.xmin) &&
            Number.isFinite(r.box.ymax) &&
            Number.isFinite(r.box.xmax) &&
            r.box.ymax > r.box.ymin &&
            r.box.xmax > r.box.xmin
        );
      const joinedText =
        parsed.data.text.trim() || validRegions.map((r) => r.text).join("\n");
      return {
        text: joinedText.slice(0, MAX_INPUT_CHARS),
        regions: validRegions,
      };
    }
  } catch {
    // Plain-text fallback when model output is not JSON
  }

  return {
    text: trimmed.slice(0, MAX_INPUT_CHARS),
    regions: [],
  };
}

function stripBase64DataUrlPrefix(input: string): string {
  const trimmed = input.trim();
  const commaIdx = trimmed.indexOf(",");
  if (trimmed.startsWith("data:") && commaIdx !== -1) {
    return trimmed.slice(commaIdx + 1).replace(/\s+/g, "");
  }
  return trimmed.replace(/\s+/g, "");
}

function estimateBase64DecodedBytes(cleanBase64: string): number {
  const padding = cleanBase64.endsWith("==")
    ? 2
    : cleanBase64.endsWith("=")
      ? 1
      : 0;
  return Math.floor((cleanBase64.length * 3) / 4) - padding;
}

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
    imageBase64?: unknown;
    mimeType?: unknown;
    simulateOutage?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const mimeType =
    typeof body?.mimeType === "string" ? body.mimeType.trim().toLowerCase() : "";
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
    return NextResponse.json(
      {
        error:
          "Unsupported image mimeType. Allowed: image/png, image/jpeg, image/webp.",
      },
      { status: 400 }
    );
  }

  if (typeof body?.imageBase64 !== "string" || !body.imageBase64.trim()) {
    return NextResponse.json(
      { error: "imageBase64 is required and cannot be empty." },
      { status: 400 }
    );
  }

  const cleanBase64 = stripBase64DataUrlPrefix(body.imageBase64);
  if (
    !cleanBase64 ||
    cleanBase64.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(cleanBase64)
  ) {
    return NextResponse.json(
      { error: "imageBase64 must be valid base64 image data." },
      { status: 400 }
    );
  }

  const estimatedBytes = estimateBase64DecodedBytes(cleanBase64);
  if (estimatedBytes <= 0) {
    return NextResponse.json(
      { error: "imageBase64 decoded to empty image data." },
      { status: 400 }
    );
  }
  if (estimatedBytes > MAX_IMAGE_BYTES) {
    return NextResponse.json(
      { error: "Image exceeds the 4 MB decoded size limit." },
      { status: 413 }
    );
  }

  const decoded = Buffer.from(cleanBase64, "base64");
  if (decoded.length === 0) {
    return NextResponse.json(
      { error: "imageBase64 decoded to empty image data." },
      { status: 400 }
    );
  }
  if (decoded.length > MAX_IMAGE_BYTES) {
    return NextResponse.json(
      { error: "Image exceeds the 4 MB decoded size limit." },
      { status: 413 }
    );
  }

  const simulateOutage = body?.simulateOutage === true;
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (simulateOutage || !apiKey) {
    return NextResponse.json(
      {
        ok: false,
        fallbackReason: "offline_no_ocr",
        error:
          "Screenshot OCR requires Gemini API; paste text or WhatsApp .txt offline.",
      },
      { status: 200 }
    );
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), OCR_TIMEOUT_MS);
  const groqConfig = getGroqSharedConfigFromEnv();
  const e2eFault = getE2EMediaFault(request);

  try {
    if (e2eFault) throwE2EMediaFault(e2eFault);
    const ai = new GoogleGenAI({ apiKey, apiVersion: "v1beta" });
    const response = await ai.models.generateContent({
      model: getGeminiModel(),
      contents: [
        {
          inlineData: {
            mimeType,
            data: cleanBase64,
          },
        },
        OCR_PROMPT,
      ],
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        responseMimeType: "application/json",
        responseJsonSchema: IMAGE_RESPONSE_JSON_SCHEMA,
        abortSignal: controller.signal,
      },
    });

    const parsedOut = parseImageModelOutput(response.text ?? "");
    const text = parsedOut.text;
    if (!text) {
      return NextResponse.json(
        {
          ok: false,
          fallbackReason: "empty_ocr",
          error:
            "No visible text could be transcribed from this screenshot. Please paste the text manually.",
        },
        { status: 200 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        provider: "gemini",
        text,
        regions: parsedOut.regions,
      },
      { status: 200 }
    );
  } catch (err) {
    const geminiFailure = classifyMediaFailure(err);

    // Groq vision failover only for Gemini 429/503/timeout.
    if (groqConfig && isGroqFailoverTrigger(geminiFailure)) {
      const groq = await ocrWithGroq(mimeType, cleanBase64, groqConfig);
      if (groq.ok) {
        if (!groq.text) {
          return NextResponse.json(
            {
              ok: false,
              fallbackReason: "empty_ocr",
              error:
                "No visible text could be transcribed from this screenshot. Please paste the text manually.",
            },
            { status: 200 }
          );
        }
        return NextResponse.json(
          {
            ok: true,
            provider: "groq",
            text: groq.text,
            regions: groq.regions,
          },
          { status: 200 }
        );
      }
      const groqTimedOut = groq.reason === "timeout";
      return NextResponse.json(
        {
          ok: false,
          fallbackReason: groqTimedOut ? "timeout" : "ocr_error",
          error: groqTimedOut
            ? "Screenshot OCR timed out. Please paste text or try a smaller screenshot."
            : "Screenshot OCR failed. Please paste text or WhatsApp .txt instead.",
        },
        { status: 200 }
      );
    }

    const isAbort = geminiFailure === "timeout";
    return NextResponse.json(
      {
        ok: false,
        fallbackReason: isAbort ? "timeout" : "ocr_error",
        error: isAbort
          ? "Screenshot OCR timed out. Please paste text or try a smaller screenshot."
          : "Screenshot OCR failed. Please paste text or WhatsApp .txt instead.",
      },
      { status: 200 }
    );
  } finally {
    clearTimeout(timeoutId);
  }
}
