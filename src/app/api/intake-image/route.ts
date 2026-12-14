import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { NextResponse } from "next/server";
import { getGeminiModel } from "@/lib/llm/gemini";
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
  "Transcribe ONLY the exact visible client message text from this screenshot verbatim. Do not summarize, translate, or add commentary.";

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

  try {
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
        abortSignal: controller.signal,
      },
    });

    const text = (response.text ?? "").trim().slice(0, MAX_INPUT_CHARS);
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

    return NextResponse.json({ ok: true, text }, { status: 200 });
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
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
