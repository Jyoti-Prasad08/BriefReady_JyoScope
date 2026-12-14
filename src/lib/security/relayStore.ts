import { RELAY_ID_RE } from "../core/clientLink";

export const RELAY_TTL_SECONDS = 604_800; // 7 days
export const MAX_RELAY_CIPHERTEXT_BYTES = 32 * 1024;
const UPSTASH_RELAY_TIMEOUT_MS = 2_500;
const MAX_MEMORY_RELAY_ENTRIES = 1_000;
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;

export interface RelayCipherPayload {
  iv: string;
  ct: string;
}

interface MemoryRelayEntry extends RelayCipherPayload {
  expiresAt: number;
}

const memoryRelayStore = new Map<string, MemoryRelayEntry>();

export function resetMemoryRelayStore(): void {
  memoryRelayStore.clear();
}

export function isValidRelayRecordId(id: unknown): id is string {
  return typeof id === "string" && RELAY_ID_RE.test(id);
}

export type ValidateRelayPayloadResult =
  | { ok: true; id: string; iv: string; ct: string }
  | { ok: false; status: 400 | 413; error: string };

export function validateRelayWritePayload(
  body: unknown
): ValidateRelayPayloadResult {
  if (!body || typeof body !== "object") {
    return { ok: false, status: 400, error: "Invalid relay payload." };
  }
  const obj = body as Record<string, unknown>;
  if (!isValidRelayRecordId(obj.id)) {
    return {
      ok: false,
      status: 400,
      error: "Relay id must be a valid UUID or nanoid.",
    };
  }
  if (
    typeof obj.iv !== "string" ||
    !BASE64URL_RE.test(obj.iv) ||
    obj.iv.length < 16 ||
    obj.iv.length > 24
  ) {
    return { ok: false, status: 400, error: "Invalid relay IV." };
  }
  if (
    typeof obj.ct !== "string" ||
    !BASE64URL_RE.test(obj.ct) ||
    obj.ct.length < 22
  ) {
    return { ok: false, status: 400, error: "Invalid relay ciphertext." };
  }
  const ctBytes = Buffer.byteLength(obj.ct, "utf8");
  const totalBytes = Buffer.byteLength(
    JSON.stringify({ iv: obj.iv, ct: obj.ct }),
    "utf8"
  );
  if (
    ctBytes > MAX_RELAY_CIPHERTEXT_BYTES ||
    totalBytes > MAX_RELAY_CIPHERTEXT_BYTES
  ) {
    return {
      ok: false,
      status: 413,
      error: "Encrypted payload exceeds 32 KB limit.",
    };
  }
  return { ok: true, id: obj.id, iv: obj.iv, ct: obj.ct };
}

function getUpstashConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ""), token };
}

export type RelayMode = "upstash" | "memory" | "stateless";

function isMemoryRelayAllowed(): boolean {
  return (
    process.env.NODE_ENV !== "production" ||
    process.env.ALLOW_E2E_FAULT_INJECTION === "1"
  );
}

export function getRelayStatus(): { persistent: boolean; mode: RelayMode } {
  if (getUpstashConfig()) {
    return { persistent: true, mode: "upstash" };
  }
  if (isMemoryRelayAllowed()) {
    return { persistent: false, mode: "memory" };
  }
  return { persistent: false, mode: "stateless" };
}

async function runUpstashPipeline(
  url: string,
  token: string,
  commands: Array<Array<string | number>>
): Promise<Array<{ result?: unknown; error?: unknown }> | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTASH_RELAY_TIMEOUT_MS);
  try {
    const res = await fetch(`${url}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(commands),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as unknown;
    return Array.isArray(data)
      ? (data as Array<{ result?: unknown; error?: unknown }>)
      : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function pruneExpiredMemory(now: number): void {
  for (const [k, entry] of memoryRelayStore) {
    if (entry.expiresAt <= now) {
      memoryRelayStore.delete(k);
    }
  }
}

export type RelayWriteResult =
  | { ok: true; mode: "upstash" | "memory" }
  | { ok: false; status: 503; error: string };

export async function writeRelayCiphertext(
  id: string,
  payload: RelayCipherPayload,
  now = Date.now()
): Promise<RelayWriteResult> {
  const upstash = getUpstashConfig();
  if (upstash) {
    const key = `briefready:relay:${id}`;
    const serialized = JSON.stringify({ iv: payload.iv, ct: payload.ct });
    const res = await runUpstashPipeline(upstash.url, upstash.token, [
      ["SET", key, serialized, "EX", RELAY_TTL_SECONDS],
    ]);
    if (!res || res[0]?.error) {
      return {
        ok: false,
        status: 503,
        error: "Encrypted relay store is temporarily unavailable.",
      };
    }
    return { ok: true, mode: "upstash" };
  }

  if (!isMemoryRelayAllowed()) {
    return {
      ok: false,
      status: 503,
      error: "Cross-device encrypted relay is not configured on this server.",
    };
  }

  pruneExpiredMemory(now);
  if (
    !memoryRelayStore.has(id) &&
    memoryRelayStore.size >= MAX_MEMORY_RELAY_ENTRIES
  ) {
    const oldestKey = memoryRelayStore.keys().next().value;
    if (oldestKey !== undefined) {
      memoryRelayStore.delete(oldestKey);
    }
  }
  memoryRelayStore.set(id, {
    iv: payload.iv,
    ct: payload.ct,
    expiresAt: now + RELAY_TTL_SECONDS * 1_000,
  });
  return { ok: true, mode: "memory" };
}

export type RelayReadResult =
  | { ok: true; payload: RelayCipherPayload }
  | { ok: false; status: 404 | 503; error: string };

export async function readRelayCiphertext(
  id: string,
  now = Date.now()
): Promise<RelayReadResult> {
  const upstash = getUpstashConfig();
  if (upstash) {
    const key = `briefready:relay:${id}`;
    const res = await runUpstashPipeline(upstash.url, upstash.token, [
      ["GET", key],
    ]);
    if (!res || res[0]?.error) {
      return {
        ok: false,
        status: 503,
        error: "Encrypted relay store is temporarily unavailable.",
      };
    }
    const raw = res[0]?.result;
    if (typeof raw !== "string") {
      return {
        ok: false,
        status: 404,
        error: "No client reply found or relay entry expired.",
      };
    }
    try {
      const parsed = JSON.parse(raw) as Partial<RelayCipherPayload>;
      if (typeof parsed.iv === "string" && typeof parsed.ct === "string") {
        return { ok: true, payload: { iv: parsed.iv, ct: parsed.ct } };
      }
    } catch {
      // Fall through to 404 on malformed record
    }
    return {
      ok: false,
      status: 404,
      error: "No client reply found or relay entry expired.",
    };
  }

  if (!isMemoryRelayAllowed()) {
    return {
      ok: false,
      status: 503,
      error: "Cross-device encrypted relay is not configured on this server.",
    };
  }

  const entry = memoryRelayStore.get(id);
  if (!entry || entry.expiresAt <= now) {
    if (entry) memoryRelayStore.delete(id);
    return {
      ok: false,
      status: 404,
      error: "No client reply found or relay entry expired.",
    };
  }
  return { ok: true, payload: { iv: entry.iv, ct: entry.ct } };
}
