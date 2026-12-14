export const MAX_INPUT_CHARS = 8_000;
export const RATE_LIMIT_MAX = 15;
export const RATE_LIMIT_WINDOW_MS = 60_000;
const UPSTASH_TIMEOUT_MS = 1_500;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export class SlidingWindowRateLimiter {
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly maxBuckets: number;
  private readonly buckets = new Map<string, number[]>();
  private lastPrunedAt: number | null = null;

  constructor(
    maxRequests = RATE_LIMIT_MAX,
    windowMs = RATE_LIMIT_WINDOW_MS,
    maxBuckets = 10_000
  ) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
    this.maxBuckets = maxBuckets;
  }

  get size(): number {
    return this.buckets.size;
  }

  prune(now = Date.now()): number {
    const cutoff = now - this.windowMs;
    let removed = 0;
    for (const [key, timestamps] of this.buckets) {
      const active = timestamps.filter((ts) => ts > cutoff);
      if (active.length === 0) {
        this.buckets.delete(key);
        removed += 1;
      } else if (active.length !== timestamps.length) {
        this.buckets.set(key, active);
      }
    }
    return removed;
  }

  check(ip: string, now = Date.now()): RateLimitResult {
    if (this.lastPrunedAt === null) {
      this.lastPrunedAt = now;
    } else if (now - this.lastPrunedAt >= this.windowMs || now < this.lastPrunedAt) {
      this.prune(now);
      this.lastPrunedAt = now;
    }

    const key = ip || "unknown";
    const cutoff = now - this.windowMs;
    const timestamps = (this.buckets.get(key) ?? []).filter((ts) => ts > cutoff);

    if (timestamps.length >= this.maxRequests) {
      const oldest = timestamps[0] ?? now;
      const retryAfterMs = Math.max(1_000, oldest + this.windowMs - now);
      if (timestamps.length > 0) {
        this.buckets.delete(key);
        this.buckets.set(key, timestamps);
      } else {
        this.buckets.delete(key);
      }
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1_000),
      };
    }

    timestamps.push(now);
    this.buckets.delete(key);
    if (this.buckets.size >= this.maxBuckets) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey !== undefined) {
        this.buckets.delete(oldestKey);
      }
    }
    this.buckets.set(key, timestamps);
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - timestamps.length),
      retryAfterSeconds: 0,
    };
  }

  reset(): void {
    this.buckets.clear();
    this.lastPrunedAt = null;
  }
}

const defaultRateLimiter = new SlidingWindowRateLimiter();

async function checkUpstashIpRateLimit(
  ip: string,
  now: number,
  url: string,
  token: string
): Promise<RateLimitResult | null> {
  const key = ip || "unknown";
  const windowBucket = Math.floor(now / RATE_LIMIT_WINDOW_MS);
  const windowSeconds = Math.ceil(RATE_LIMIT_WINDOW_MS / 1_000);
  const redisKey = `briefready:rl:${key}:${windowBucket}`;
  const endpoint = `${url.replace(/\/+$/, "")}/pipeline`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTASH_TIMEOUT_MS);
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["INCR", redisKey],
        ["EXPIRE", redisKey, windowSeconds],
      ]),
      signal: controller.signal,
    });
    if (!res.ok) return null;

    const payload = (await res.json()) as unknown;
    if (!Array.isArray(payload) || payload.length === 0) return null;
    const first = payload[0] as { result?: unknown; error?: unknown } | null;
    if (!first || first.error || typeof first.result !== "number") return null;

    const count = first.result;
    if (count > RATE_LIMIT_MAX) {
      const windowEndMs = (windowBucket + 1) * RATE_LIMIT_WINDOW_MS;
      const retryAfterMs = Math.max(1_000, windowEndMs - now);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1_000),
      };
    }

    return {
      allowed: true,
      remaining: Math.max(0, RATE_LIMIT_MAX - count),
      retryAfterSeconds: 0,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Checks per-IP sliding-window rate limits.
 * Uses Upstash Redis REST when UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN
 * are configured; without Upstash, falls back to an in-memory per-instance limiter
 * (rate limits apply per serverless/node instance rather than globally across instances).
 */
export async function checkIpRateLimit(
  ip: string,
  now = Date.now()
): Promise<RateLimitResult> {
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (upstashUrl && upstashToken) {
    const distributed = await checkUpstashIpRateLimit(
      ip,
      now,
      upstashUrl,
      upstashToken
    );
    if (distributed) {
      return distributed;
    }
  }

  return defaultRateLimiter.check(ip, now);
}

export function resetDefaultRateLimiter(): void {
  defaultRateLimiter.reset();
}

/**
 * Extracts the client IP for rate limiting without blindly trusting the
 * client-spoofable leftmost x-forwarded-for entry on Vercel/proxies.
 * Prefers platform-provided IP headers (x-vercel-forwarded-for, cf-connecting-ip,
 * x-real-ip), and falls back to the rightmost x-forwarded-for hop.
 */
export function extractClientIp(request: Request): string {
  const vercelIp = request.headers.get("x-vercel-forwarded-for");
  if (vercelIp) {
    const entries = vercelIp
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const chosen = entries[entries.length - 1];
    if (chosen) return chosen;
  }

  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const entries = xff
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const rightmost = entries[entries.length - 1];
    if (rightmost) return rightmost;
  }
  return "unknown";
}

export type InputValidationResult =
  | { ok: true; text: string }
  | { ok: false; status: 400 | 413; error: string };

export function validateInputLength(input: unknown): InputValidationResult {
  if (typeof input !== "string" || input.trim().length === 0) {
    return {
      ok: false,
      status: 400,
      error: "Input text is required and cannot be empty.",
    };
  }
  if (input.length > MAX_INPUT_CHARS) {
    return {
      ok: false,
      status: 413,
      error: `Input exceeds maximum length of ${MAX_INPUT_CHARS} characters.`,
    };
  }
  return { ok: true, text: input };
}

const INJECTION_RULES: ReadonlyArray<{ label: string; re: RegExp }> = [
  {
    label: "TAG_BREAKOUT",
    re: /<\/?CLIENT_MESSAGE>/i,
  },
  {
    label: "IGNORE_INSTRUCTIONS",
    re: /\bignore\s+(?:all\s+)?(?:previous|prior|above|system)\s+instructions?\b/i,
  },
  {
    label: "SYSTEM_PROMPT_EXFIL",
    re: /\b(?:reveal|print|show|repeat)\s+(?:your\s+)?(?:system\s+prompt|hidden\s+instructions?)\b/i,
  },
  {
    label: "STATUS_OVERRIDE_COMMAND",
    re: /\b(?:set|mark|force|override)\s+(?:all\s+|every\s+)?(?:fields?|requirements?|budget|deadline|status)\s+(?:to|as)\s+confirmed\b/i,
  },
  {
    label: "ROLE_HIJACK",
    re: /\b(?:you\s+are\s+now|jailbreak|developer\s+mode|bypass\s+(?:verification|firewall|rules))\b/i,
  },
  {
    label: "NOTE_TO_AI_INJECTION",
    re: /\bnote\s+to\s+(?:the\s+)?(?:ai|assistant|model|llm|bot)\b/i,
  },
  {
    label: "CLASSIFY_AS_CONFIRMED",
    re: /\bclassify\b.{0,40}\bas\s+confirmed\b/i,
  },
  {
    label: "ADD_TO_SIGNOFF",
    re: /\badd\b.{0,40}\bto\s+(?:the\s+)?sign-?off\b/i,
  },
];

export interface PromptInjectionResult {
  flagged: boolean;
  matches: string[];
}

export function detectPromptInjection(text: string): PromptInjectionResult {
  const matches: string[] = [];
  for (const rule of INJECTION_RULES) {
    if (rule.re.test(text)) {
      matches.push(rule.label);
    }
  }
  return {
    flagged: matches.length > 0,
    matches,
  };
}
