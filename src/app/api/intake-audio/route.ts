import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getGeminiModel } from "@/lib/llm/gemini";
import type { AudioTranscriptSegment } from "@/lib/mediaAnchors";
import {
  checkIpRateLimit,
  extractClientIp,
  MAX_INPUT_CHARS,
} from "@/lib/security/guard";

export const maxDuration = 15;

const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
const AUDIO_TIMEOUT_MS = 10_000;
const AUDIO_PROMPT =
  "Transcribe ONLY the exact spoken words in this voice note verbatim, preserving English and Hindi/Hinglish accurately without translating, summarizing, or inventing scope items. Return JSON with `text` and optional timestamped `segments` (each with `text`, `startSec`, `endSec` in seconds). If timestamps are uncertain, omit `segments`.";

const AudioSegmentSchema = z.object({
  text: z.string(),
  startSec: z.number().min(0),
  endSec: z.number().min(0),
});

const AudioIntakeOutputSchema = z.object({
  text: z.string(),
  segments: z.array(AudioSegmentSchema).optional(),
});

const AUDIO_RESPONSE_JSON_SCHEMA = z.toJSONSchema(AudioIntakeOutputSchema);

function parseAudioModelOutput(rawOutput: string): {
  text: string;
  segments: AudioTranscriptSegment[];
} {
  const trimmed = rawOutput.trim();
  if (!trimmed) {
    return { text: "", segments: [] };
  }

  try {
    const parsedJson: unknown = JSON.parse(trimmed);
    const parsed = AudioIntakeOutputSchema.safeParse(parsedJson);
    if (parsed.success) {
      const validSegments: AudioTranscriptSegment[] = (
        parsed.data.segments ?? []
      )
        .map((s) => ({
          text: s.text.trim(),
          startSec: s.startSec,
          endSec: s.endSec,
        }))
        .filter(
          (s) =>
            s.text.length > 0 &&
            Number.isFinite(s.startSec) &&
            Number.isFinite(s.endSec) &&
            s.startSec >= 0 &&
            s.endSec >= s.startSec
        );
      const joinedText =
        parsed.data.text.trim() || validSegments.map((s) => s.text).join(" ");
      return {
        text: joinedText.slice(0, MAX_INPUT_CHARS),
        segments: validSegments,
      };
    }
  } catch {
    // Plain-text fallback when model output is not JSON
  }

  return {
    text: trimmed.slice(0, MAX_INPUT_CHARS),
    segments: [],
  };
}

const ALLOWED_EXTENSIONS = new Set([
  ".ogg",
  ".opus",
  ".m4a",
  ".mp3",
  ".wav",
  ".webm",
]);

const MIME_TO_CANONICAL: Record<string, string> = {
  "audio/ogg": "audio/ogg",
  "application/ogg": "audio/ogg",
  "audio/opus": "audio/ogg",
  "audio/mp4": "audio/mp4",
  "audio/x-m4a": "audio/mp4",
  "audio/m4a": "audio/mp4",
  "audio/mpeg": "audio/mpeg",
  "audio/mp3": "audio/mpeg",
  "audio/wav": "audio/wav",
  "audio/wave": "audio/wav",
  "audio/x-wav": "audio/wav",
  "audio/webm": "audio/webm",
  "video/webm": "audio/webm",
};

const EXT_TO_CANONICAL: Record<string, string> = {
  ".ogg": "audio/ogg",
  ".opus": "audio/ogg",
  ".m4a": "audio/mp4",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".webm": "audio/webm",
};

function getFileExtension(fileName: string): string {
  const trimmed = fileName.trim().toLowerCase();
  const dotIdx = trimmed.lastIndexOf(".");
  if (dotIdx === -1) return "";
  return trimmed.slice(dotIdx);
}

function normalizeMimeType(rawMime: string): string {
  return rawMime.split(";")[0]?.trim().toLowerCase() ?? "";
}

function stripBase64DataUrlPrefix(input: string): string {
  const trimmed = input.trim();
  const commaIdx = trimmed.indexOf(",");
  if (trimmed.startsWith("data:") && commaIdx !== -1) {
    return trimmed.slice(commaIdx + 1).replace(/\s+/g, "");
  }
  return trimmed.replace(/\s+/g, "");
}

function resolveValidatedAudioMime(
  rawMime: string,
  fileName: string
): { ok: true; mimeType: string } | { ok: false; error: string } {
  const baseMime = normalizeMimeType(rawMime);
  const ext = getFileExtension(fileName);

  if (ext && !ALLOWED_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      error:
        "Unsupported audio file extension. Allowed: .ogg, .opus, .m4a, .mp3, .wav, .webm.",
    };
  }

  if (baseMime) {
    const canonical = MIME_TO_CANONICAL[baseMime];
    if (!canonical) {
      return {
        ok: false,
        error:
          "Unsupported audio MIME type. Allowed: .ogg, .opus, .m4a, .mp3, .wav, .webm.",
      };
    }
    return { ok: true, mimeType: canonical };
  }

  if (ext && EXT_TO_CANONICAL[ext]) {
    return { ok: true, mimeType: EXT_TO_CANONICAL[ext] };
  }

  return {
    ok: false,
    error:
      "Unsupported audio format. Please upload a .ogg, .opus, .m4a, .mp3, .wav, or .webm voice note.",
  };
}

interface ParsedAudioPayload {
  base64Data: string;
  byteLength: number;
  mimeType: string;
  simulateOutage: boolean;
}

async function parseAudioRequest(
  request: Request
): Promise<
  | { ok: true; payload: ParsedAudioPayload }
  | { ok: false; status: 400 | 413 | 415; error: string }
> {
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();

  if (contentType.includes("multipart/form-data")) {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return {
        ok: false,
        status: 400,
        error: "Invalid multipart form data.",
      };
    }

    const entry = formData.get("file") ?? formData.get("audio");
    if (!(entry instanceof File)) {
      return {
        ok: false,
        status: 400,
        error: "Audio file is required.",
      };
    }

    const mimeCheck = resolveValidatedAudioMime(entry.type, entry.name);
    if (!mimeCheck.ok) {
      return { ok: false, status: 415, error: mimeCheck.error };
    }

    if (entry.size > MAX_AUDIO_BYTES) {
      return {
        ok: false,
        status: 413,
        error: "Audio file exceeds the 4 MB size limit.",
      };
    }

    const buffer = Buffer.from(await entry.arrayBuffer());
    if (buffer.length === 0) {
      return { ok: false, status: 400, error: "Audio file cannot be empty." };
    }
    if (buffer.length > MAX_AUDIO_BYTES) {
      return {
        ok: false,
        status: 413,
        error: "Audio file exceeds the 4 MB size limit.",
      };
    }

    const outageRaw = formData.get("simulateOutage");
    const simulateOutage = outageRaw === "true" || outageRaw === "1";

    return {
      ok: true,
      payload: {
        base64Data: buffer.toString("base64"),
        byteLength: buffer.length,
        mimeType: mimeCheck.mimeType,
        simulateOutage,
      },
    };
  }

  let body: {
    audioBase64?: unknown;
    mimeType?: unknown;
    fileName?: unknown;
    simulateOutage?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return { ok: false, status: 400, error: "Invalid JSON payload." };
  }

  const rawMime = typeof body?.mimeType === "string" ? body.mimeType : "";
  const fileName = typeof body?.fileName === "string" ? body.fileName : "";
  const mimeCheck = resolveValidatedAudioMime(rawMime, fileName);
  if (!mimeCheck.ok) {
    return { ok: false, status: 415, error: mimeCheck.error };
  }

  if (typeof body?.audioBase64 !== "string" || !body.audioBase64.trim()) {
    return {
      ok: false,
      status: 400,
      error: "audioBase64 is required and cannot be empty.",
    };
  }

  const cleanBase64 = stripBase64DataUrlPrefix(body.audioBase64);
  if (
    !cleanBase64 ||
    cleanBase64.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(cleanBase64)
  ) {
    return {
      ok: false,
      status: 400,
      error: "audioBase64 must be valid base64 audio data.",
    };
  }

  const decoded = Buffer.from(cleanBase64, "base64");
  if (decoded.length === 0) {
    return {
      ok: false,
      status: 400,
      error: "audioBase64 decoded to empty audio data.",
    };
  }
  if (decoded.length > MAX_AUDIO_BYTES) {
    return {
      ok: false,
      status: 413,
      error: "Audio file exceeds the 4 MB size limit.",
    };
  }

  return {
    ok: true,
    payload: {
      base64Data: cleanBase64,
      byteLength: decoded.length,
      mimeType: mimeCheck.mimeType,
      simulateOutage: body?.simulateOutage === true,
    },
  };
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

  const parsed = await parseAudioRequest(request);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (parsed.payload.simulateOutage || !apiKey) {
    return NextResponse.json(
      {
        ok: false,
        fallbackReason: "offline_no_audio",
        error:
          "Voice note transcription requires Gemini API; please paste text or use live mic dictation.",
      },
      { status: 200 }
    );
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), AUDIO_TIMEOUT_MS);

  try {
    const ai = new GoogleGenAI({ apiKey, apiVersion: "v1beta" });
    const response = await ai.models.generateContent({
      model: getGeminiModel(),
      contents: [
        {
          inlineData: {
            mimeType: parsed.payload.mimeType,
            data: parsed.payload.base64Data,
          },
        },
        AUDIO_PROMPT,
      ],
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        responseMimeType: "application/json",
        responseJsonSchema: AUDIO_RESPONSE_JSON_SCHEMA,
        abortSignal: controller.signal,
      },
    });

    const parsedOut = parseAudioModelOutput(response.text ?? "");
    const text = parsedOut.text;
    if (!text) {
      return NextResponse.json(
        {
          ok: false,
          fallbackReason: "empty_audio",
          error:
            "No spoken words could be transcribed from this voice note. Please paste text or use live mic dictation.",
        },
        { status: 200 }
      );
    }

    return NextResponse.json(
      { ok: true, text, segments: parsedOut.segments },
      { status: 200 }
    );
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return NextResponse.json(
      {
        ok: false,
        fallbackReason: isAbort ? "timeout" : "audio_error",
        error: isAbort
          ? "Voice note transcription timed out. Please paste text or use live mic dictation."
          : "Voice note transcription failed. Please paste text or use live mic dictation instead.",
      },
      { status: 200 }
    );
  } finally {
    clearTimeout(timeoutId);
  }
}
