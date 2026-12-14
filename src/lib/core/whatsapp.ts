export interface WhatsAppMessage {
  index: number;
  timestamp: string;
  sender: string;
  text: string;
  isSystem: boolean;
}

export interface WhatsAppParseResult {
  isWhatsAppExport: boolean;
  messages: WhatsAppMessage[];
  speakers: string[];
  defaultClientSpeakers: string[];
  quarantinedSpeakers: string[];
}

export interface WhatsAppCleanOptions {
  allowedSpeakers?: string[];
  includeSpeakerPrefix?: boolean;
}

export interface WhatsAppCleanResult {
  isWhatsAppExport: boolean;
  cleanedText: string;
  speakers: string[];
  includedSpeakers: string[];
  quarantinedSpeakers: string[];
  keptMessageCount: number;
  quarantinedMessageCount: number;
  removedSystemLines: number;
}

const DIRECTIONAL_MARKS_RE = /[\u200e\u200f\ufeff]/g;
const ANDROID_LINE_RE =
  /^(\d{1,2}[/-]\d{1,2}[/-]\d{2,4},\s+\d{1,2}:\d{2}(?:\s*[ap]m)?)\s+-\s+(.*)$/i;
const IOS_LINE_RE =
  /^\[(\d{1,4}[/-]\d{1,2}[/-]\d{1,4},\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]m)?)\]\s+(.*)$/i;

const SELF_SPEAKER_RE = /^(?:you|me|myself|self)$/i;
const SYSTEM_NOTICE_RE =
  /^(?:messages and calls are end-to-end encrypted|this message was deleted|you deleted this message|missed (?:voice|video) call|waiting for this message|null|<?media omitted>?|(?:image|video|audio|sticker|[d]ocument|gif|contact card) omitted)$/i;
const SYSTEM_ACTION_RE =
  /\b(?:created group|added you|left|changed the subject|changed this group's icon|security code changed)\b/i;

function stripMarks(line: string): string {
  return line.replace(DIRECTIONAL_MARKS_RE, "").trimEnd();
}

function isOmittedOrDeletedBody(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  return SYSTEM_NOTICE_RE.test(trimmed);
}

/**
 * Returns true if rawText resembles a WhatsApp Android or iOS chat export.
 */
export function detectWhatsAppExport(rawText: string): boolean {
  const lines = rawText.split(/\r?\n/);
  let matchedLines = 0;
  for (const rawLine of lines) {
    const line = stripMarks(rawLine).trimStart();
    if (!line) continue;
    if (ANDROID_LINE_RE.test(line) || IOS_LINE_RE.test(line)) {
      matchedLines += 1;
      if (matchedLines >= 2) return true;
    }
  }
  return false;
}

/**
 * Parses WhatsApp chat export lines into structured speaker messages and identifies
 * likely self/non-client speakers for default speaker quarantine.
 */
export function parseWhatsAppExport(rawText: string): WhatsAppParseResult {
  const isExport = detectWhatsAppExport(rawText);
  if (!isExport) {
    return {
      isWhatsAppExport: false,
      messages: [],
      speakers: [],
      defaultClientSpeakers: [],
      quarantinedSpeakers: [],
    };
  }

  const lines = rawText.split(/\r?\n/);
  const messages: WhatsAppMessage[] = [];
  const speakerSet = new Set<string>();

  for (const rawLine of lines) {
    const line = stripMarks(rawLine);
    const trimmed = line.trimStart();
    const headerMatch = ANDROID_LINE_RE.exec(trimmed) ?? IOS_LINE_RE.exec(trimmed);

    if (headerMatch) {
      const timestamp = headerMatch[1].trim();
      const rest = headerMatch[2].trim();
      const colonIdx = rest.indexOf(": ");

      if (colonIdx > 0) {
        const sender = rest.slice(0, colonIdx).trim();
        const body = rest.slice(colonIdx + 2).trim();
        const isSys =
          isOmittedOrDeletedBody(body) || SYSTEM_NOTICE_RE.test(rest);
        if (!isSys) {
          speakerSet.add(sender);
        }
        messages.push({
          index: messages.length,
          timestamp,
          sender,
          text: body,
          isSystem: isSys,
        });
      } else {
        const isSys =
          SYSTEM_NOTICE_RE.test(rest) || SYSTEM_ACTION_RE.test(rest) || true;
        messages.push({
          index: messages.length,
          timestamp,
          sender: "",
          text: rest,
          isSystem: isSys,
        });
      }
    } else if (messages.length > 0 && trimmed.length > 0) {
      const prev = messages[messages.length - 1];
      if (!prev.isSystem) {
        prev.text = `${prev.text}\n${trimmed}`;
      }
    }
  }

  const speakers = [...speakerSet];
  const quarantinedSpeakers = speakers.filter((s) => SELF_SPEAKER_RE.test(s));
  const nonSelfSpeakers = speakers.filter((s) => !SELF_SPEAKER_RE.test(s));
  const defaultClientSpeakers =
    nonSelfSpeakers.length > 0 ? nonSelfSpeakers : speakers;

  return {
    isWhatsAppExport: true,
    messages,
    speakers,
    defaultClientSpeakers,
    quarantinedSpeakers:
      nonSelfSpeakers.length > 0 ? quarantinedSpeakers : [],
  };
}

/**
 * Strips WhatsApp timestamps, sender prefixes, and system/media lines, while
 * quarantining non-client speakers so freelancer/other messages never enter scope.
 */
export function cleanWhatsAppExport(
  rawText: string,
  options?: WhatsAppCleanOptions
): WhatsAppCleanResult {
  const parsed = parseWhatsAppExport(rawText);
  if (!parsed.isWhatsAppExport) {
    return {
      isWhatsAppExport: false,
      cleanedText: rawText,
      speakers: [],
      includedSpeakers: [],
      quarantinedSpeakers: [],
      keptMessageCount: 0,
      quarantinedMessageCount: 0,
      removedSystemLines: 0,
    };
  }

  const allowedSet = new Set(
    options?.allowedSpeakers ?? parsed.defaultClientSpeakers
  );
  const includedSpeakers = parsed.speakers.filter((s) => allowedSet.has(s));
  const quarantinedSpeakers = parsed.speakers.filter((s) => !allowedSet.has(s));

  const keptLines: string[] = [];
  let keptMessageCount = 0;
  let quarantinedMessageCount = 0;
  let removedSystemLines = 0;

  for (const msg of parsed.messages) {
    if (msg.isSystem || isOmittedOrDeletedBody(msg.text)) {
      removedSystemLines += 1;
      continue;
    }
    if (!allowedSet.has(msg.sender)) {
      quarantinedMessageCount += 1;
      continue;
    }
    keptMessageCount += 1;
    keptLines.push(
      options?.includeSpeakerPrefix ? `${msg.sender}: ${msg.text}` : msg.text
    );
  }

  return {
    isWhatsAppExport: true,
    cleanedText: keptLines.join("\n"),
    speakers: parsed.speakers,
    includedSpeakers,
    quarantinedSpeakers,
    keptMessageCount,
    quarantinedMessageCount,
    removedSystemLines,
  };
}
