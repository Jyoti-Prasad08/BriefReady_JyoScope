import type { DraftQuestion, OptionLetter, ProjectType } from "../schemas";
import { isLocale, type Locale } from "./i18n";
import { DECISION_RUBRIC, getDecisionPriority } from "./rubric";

export const MAX_CLIENT_LINK_FRAGMENT_CHARS = 1800;
const MAX_DECODE_FRAGMENT_CHARS = 8192;

const BASE64URL_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

const BASE64URL_LOOKUP = (() => {
  const table = new Int16Array(128).fill(-1);
  for (let i = 0; i < BASE64URL_ALPHABET.length; i++) {
    table[BASE64URL_ALPHABET.charCodeAt(i)] = i;
  }
  return table;
})();

export interface ClientLinkQuestion {
  /** 1-based index in the workspace's draft.questions array so codes like 1A match parseOptionReply */
  n: number;
  /** Decision rubric label */
  l: string;
  /** Question text (header line only when options are present) */
  t: string;
  /** Priority tier */
  p: "P0" | "P1";
  /** Optional A-D choices as compact [letter, text] tuples */
  o?: Array<[OptionLetter, string]>;
}

export interface ClientRelayCredentials {
  rid: string;
  rk: string;
}

export interface ClientLinkPayload {
  v: 1;
  pt?: ProjectType;
  lang?: Locale;
  rid?: string;
  rk?: string;
  q: ClientLinkQuestion[];
}

export interface EncodeClientLinkResult {
  fragment: string;
  payload: ClientLinkPayload;
  includedCount: number;
  totalEligibleCount: number;
  truncated: boolean;
  warning: string | null;
}

export type DecodeClientLinkResult =
  | { ok: true; payload: ClientLinkPayload }
  | { ok: false; error: string };

export interface ClientAnswerInput {
  letter?: OptionLetter;
  text?: string;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;

    out += BASE64URL_ALPHABET[b0 >> 2];
    out += BASE64URL_ALPHABET[((b0 & 0x03) << 4) | (b1 >> 4)];
    if (hasB1) {
      out += BASE64URL_ALPHABET[((b1 & 0x0f) << 2) | (b2 >> 6)];
    }
    if (hasB2) {
      out += BASE64URL_ALPHABET[b2 & 0x3f];
    }
  }
  return out;
}

function base64UrlToBytes(input: string): Uint8Array | null {
  const clean = input.replace(/=+$/, "");
  if (!clean || clean.length % 4 === 1) return null;

  const outLen = Math.floor((clean.length * 3) / 4);
  const bytes = new Uint8Array(outLen);
  let outIdx = 0;

  for (let i = 0; i < clean.length; i += 4) {
    const c0 = clean.charCodeAt(i);
    const c1 = clean.charCodeAt(i + 1);
    const c2 = i + 2 < clean.length ? clean.charCodeAt(i + 2) : -1;
    const c3 = i + 3 < clean.length ? clean.charCodeAt(i + 3) : -1;

    if (c0 >= 128 || c1 >= 128) return null;
    const v0 = BASE64URL_LOOKUP[c0];
    const v1 = BASE64URL_LOOKUP[c1];
    if (v0 < 0 || v1 < 0) return null;

    let v2 = 0;
    let v3 = 0;
    if (c2 >= 0) {
      if (c2 >= 128) return null;
      v2 = BASE64URL_LOOKUP[c2];
      if (v2 < 0) return null;
    }
    if (c3 >= 0) {
      if (c3 >= 128) return null;
      v3 = BASE64URL_LOOKUP[c3];
      if (v3 < 0) return null;
    }

    bytes[outIdx++] = (v0 << 2) | (v1 >> 4);
    if (c2 >= 0) {
      bytes[outIdx++] = ((v1 & 0x0f) << 4) | (v2 >> 2);
    }
    if (c3 >= 0) {
      bytes[outIdx++] = ((v2 & 0x03) << 6) | v3;
    }
  }

  return bytes;
}

function encodePayloadToBase64Url(payload: ClientLinkPayload): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  return bytesToBase64Url(bytes);
}

export const RELAY_ID_RE =
  /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[A-Za-z0-9_-]{16,64})$/i;

export function isValidRelayId(val: unknown): val is string {
  return typeof val === "string" && RELAY_ID_RE.test(val);
}

export function isValidRelayKey(val: unknown): val is string {
  if (typeof val !== "string" || !/^[A-Za-z0-9_-]{43,44}$/.test(val)) {
    return false;
  }
  const bytes = base64UrlToBytes(val);
  return bytes !== null && bytes.length === 32;
}

/**
 * Encodes open P0/P1 questions into a compact URL fragment (base64url of minified JSON).
 * Preserves each question's 1-based index in `questions` so option codes align with parseOptionReply.
 * Truncates trailing items/text and returns a warning if over ~2KB.
 */
export function encodeClientLinkPayload(
  questions: DraftQuestion[],
  projectType: ProjectType = "general",
  maxFragmentChars: number = MAX_CLIENT_LINK_FRAGMENT_CHARS,
  lang?: Locale,
  relay?: ClientRelayCredentials
): EncodeClientLinkResult {
  const langPatch = lang && isLocale(lang) ? { lang } : {};
  const relayPatch =
    relay && isValidRelayId(relay.rid) && isValidRelayKey(relay.rk)
      ? { rid: relay.rid, rk: relay.rk }
      : {};
  const eligible: ClientLinkQuestion[] = [];

  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    if (q.answered) continue;

    const priority = getDecisionPriority(q.decision, projectType);
    if (priority !== "P0" && priority !== "P1") continue;

    const hasOptions = Boolean(q.options && q.options.length > 0);
    const text = hasOptions
      ? q.question.split("\n")[0]?.trim() || q.question.trim()
      : q.question.trim();

    eligible.push({
      n: i + 1,
      l: DECISION_RUBRIC[q.decision].label,
      t: text,
      p: priority,
      ...(hasOptions
        ? {
            o: q.options!.map(
              (opt) => [opt.letter, opt.text] as [OptionLetter, string]
            ),
          }
        : {}),
    });
  }

  if (eligible.length === 0) {
    const emptyPayload: ClientLinkPayload = {
      v: 1,
      pt: projectType,
      ...langPatch,
      ...relayPatch,
      q: [],
    };
    return {
      fragment: "",
      payload: emptyPayload,
      includedCount: 0,
      totalEligibleCount: 0,
      truncated: false,
      warning: "No open P0/P1 questions to include in a client link.",
    };
  }

  const current = eligible.map((item) => ({ ...item }));
  let payload: ClientLinkPayload = {
    v: 1,
    pt: projectType,
    ...langPatch,
    ...relayPatch,
    q: current,
  };
  let fragment = encodePayloadToBase64Url(payload);
  let truncated = false;

  if (fragment.length > maxFragmentChars) {
    truncated = true;

    // Prefer keeping P0 questions by dropping trailing P1 questions first
    for (let i = current.length - 1; i >= 0 && current.length > 1; i--) {
      if (current[i].p === "P1") {
        current.splice(i, 1);
        payload = { v: 1, pt: projectType, ...langPatch, ...relayPatch, q: current };
        fragment = encodePayloadToBase64Url(payload);
        if (fragment.length <= maxFragmentChars) break;
      }
    }

    // Drop trailing questions if still over the limit
    while (current.length > 1 && fragment.length > maxFragmentChars) {
      current.pop();
      payload = { v: 1, pt: projectType, ...langPatch, ...relayPatch, q: current };
      fragment = encodePayloadToBase64Url(payload);
    }

    // If a single question's text still exceeds the limit, binary-search a safe prefix
    if (current.length === 1 && fragment.length > maxFragmentChars) {
      const originalText = current[0].t;
      let low = 0;
      let high = originalText.length;
      let best = "...";

      while (low <= high) {
        const mid = Math.floor((low + high) / 2);
        const candidate =
          mid < originalText.length
            ? `${originalText.slice(0, mid).trimEnd()}...`
            : originalText;
        current[0] = { ...current[0], t: candidate };
        const candidateFrag = encodePayloadToBase64Url({
          v: 1,
          pt: projectType,
          ...langPatch,
          ...relayPatch,
          q: current,
        });
        if (candidateFrag.length <= maxFragmentChars) {
          best = candidate;
          low = mid + 1;
        } else {
          high = mid - 1;
        }
      }

      current[0] = { ...current[0], t: best };
      payload = { v: 1, pt: projectType, ...langPatch, ...relayPatch, q: current };
      fragment = encodePayloadToBase64Url(payload);
    }
  }

  const warning = truncated
    ? current.length < eligible.length
      ? `Link trimmed to ${current.length} of ${eligible.length} open P0/P1 questions to stay under ~2KB.`
      : "Long question text was trimmed to stay under ~2KB."
    : null;

  return {
    fragment,
    payload,
    includedCount: current.length,
    totalEligibleCount: eligible.length,
    truncated,
    warning,
  };
}

function isOptionLetter(val: unknown): val is OptionLetter {
  return val === "A" || val === "B" || val === "C" || val === "D";
}

function isProjectType(val: unknown): val is ProjectType {
  return (
    val === "website" ||
    val === "app" ||
    val === "design" ||
    val === "general"
  );
}

/**
 * Decodes and validates a client link URL fragment (#...).
 */
export function decodeClientLinkFragment(
  rawHash: string
): DecodeClientLinkResult {
  const trimmed = rawHash.trim().replace(/^#/, "");
  if (!trimmed) {
    return { ok: false, error: "This client question link has no data." };
  }
  if (trimmed.length > MAX_DECODE_FRAGMENT_CHARS) {
    return { ok: false, error: "This client question link is too large to read." };
  }

  const bytes = base64UrlToBytes(trimmed);
  if (!bytes) {
    return { ok: false, error: "This client question link is malformed." };
  }

  let parsed: unknown;
  try {
    const json = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    parsed = JSON.parse(json);
  } catch {
    return { ok: false, error: "Could not read questions from this link." };
  }

  if (!parsed || typeof parsed !== "object") {
    return { ok: false, error: "Invalid client link payload." };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.v !== 1 || !Array.isArray(obj.q)) {
    return { ok: false, error: "Unsupported client link version." };
  }

  const validatedQuestions: ClientLinkQuestion[] = [];
  for (const rawItem of obj.q) {
    if (!rawItem || typeof rawItem !== "object") {
      return { ok: false, error: "Invalid question entry in link." };
    }
    const item = rawItem as Record<string, unknown>;
    if (
      typeof item.n !== "number" ||
      !Number.isInteger(item.n) ||
      item.n < 1 ||
      item.n > 99 ||
      typeof item.l !== "string" ||
      !item.l.trim() ||
      typeof item.t !== "string" ||
      !item.t.trim() ||
      (item.p !== "P0" && item.p !== "P1")
    ) {
      return { ok: false, error: "Malformed question data in link." };
    }

    let options: Array<[OptionLetter, string]> | undefined;
    if (item.o !== undefined) {
      if (!Array.isArray(item.o)) {
        return { ok: false, error: "Malformed option list in link." };
      }
      options = [];
      for (const pair of item.o) {
        if (
          !Array.isArray(pair) ||
          pair.length !== 2 ||
          !isOptionLetter(pair[0]) ||
          typeof pair[1] !== "string" ||
          !pair[1].trim()
        ) {
          return { ok: false, error: "Malformed option entry in link." };
        }
        options.push([pair[0], pair[1]]);
      }
    }

    validatedQuestions.push({
      n: item.n,
      l: item.l.trim(),
      t: item.t.trim(),
      p: item.p,
      ...(options && options.length > 0 ? { o: options } : {}),
    });
  }

  if (validatedQuestions.length === 0) {
    return { ok: false, error: "No open questions were found in this link." };
  }

  const hasValidRelay = isValidRelayId(obj.rid) && isValidRelayKey(obj.rk);

  return {
    ok: true,
    payload: {
      v: 1,
      ...(isProjectType(obj.pt) ? { pt: obj.pt } : {}),
      ...(isLocale(obj.lang) ? { lang: obj.lang } : {}),
      ...(hasValidRelay ? { rid: obj.rid as string, rk: obj.rk as string } : {}),
      q: validatedQuestions,
    },
  };
}

/**
 * Formats client selections and free-text notes into a reply code compatible with parseOptionReply()
 * and ReplyLoopModal.
 */
export function formatClientReplyCode(
  questions: ClientLinkQuestion[],
  answers: Record<number, ClientAnswerInput>
): string {
  const optionParts: string[] = [];
  const freeTextParts: string[] = [];
  let hasNote = false;

  for (const q of questions) {
    const ans = answers[q.n];
    if (!ans) continue;

    if (q.o && q.o.length > 0 && ans.letter) {
      const note = ans.text?.trim().replace(/\s+/g, " ") ?? "";
      if (ans.letter === "D" && note) {
        hasNote = true;
        optionParts.push(`${q.n}D: ${note}`);
      } else {
        optionParts.push(`${q.n}${ans.letter}`);
      }
    } else if (ans.text && ans.text.trim()) {
      const cleaned = ans.text.trim().replace(/\s+/g, " ");
      // Prefix with [Label] so free-text starting with "A ..." never triggers OPTION_SEGMENT_RE
      freeTextParts.push(`[${q.l}] ${cleaned}`);
    }
  }

  if (optionParts.length === 0 && freeTextParts.length === 0) {
    return "";
  }

  if (freeTextParts.length === 0 && !hasNote) {
    return optionParts.join(", ");
  }

  return [...optionParts, ...freeTextParts].join("\n");
}

export type DecodeClientReplyResult =
  | { ok: true; replyCode: string }
  | { ok: false; error: string };

/**
 * Encodes a client reply code into a URL-safe base64url hash fragment (#reply=...).
 */
export function encodeClientReplyFragment(replyCode: string): string {
  if (!replyCode.trim()) return "";
  const bytes = new TextEncoder().encode(replyCode);
  return `#reply=${bytesToBase64Url(bytes)}`;
}

/**
 * Decodes and validates a #reply=... URL fragment produced by encodeClientReplyFragment.
 */
export function decodeClientReplyFragment(
  rawHash: string
): DecodeClientReplyResult {
  const trimmed = rawHash.trim().replace(/^#/, "");
  if (!trimmed.startsWith("reply=")) {
    return { ok: false, error: "Invalid client reply link." };
  }

  const encoded = trimmed.slice("reply=".length);
  if (!encoded) {
    return { ok: false, error: "This client reply link has no data." };
  }
  if (encoded.length > MAX_DECODE_FRAGMENT_CHARS) {
    return { ok: false, error: "This client reply link is too large to read." };
  }

  const bytes = base64UrlToBytes(encoded);
  if (!bytes) {
    return { ok: false, error: "This client reply link is malformed." };
  }

  try {
    const replyCode = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (!replyCode.trim()) {
      return { ok: false, error: "This client reply link has no answers." };
    }
    return { ok: true, replyCode };
  } catch {
    return { ok: false, error: "Could not read reply answers from this link." };
  }
}
