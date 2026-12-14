import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as relayGet, POST as relayPost } from "../src/app/api/relay/route";
import {
  decryptRelayReply,
  encryptRelayReply,
  generateRelayCredentials,
} from "../src/lib/client/relayCrypto";
import {
  decodeClientLinkFragment,
  encodeClientLinkPayload,
} from "../src/lib/core/clientLink";
import {
  checkIpRateLimit,
  RATE_LIMIT_MAX,
  resetDefaultRateLimiter,
} from "../src/lib/security/guard";
import {
  MAX_RELAY_CIPHERTEXT_BYTES,
  resetMemoryRelayStore,
} from "../src/lib/security/relayStore";
import type { DraftQuestion } from "../src/lib/schemas";

function makeRelayPostRequest(body: unknown, ip = "198.51.100.10"): Request {
  return new Request("http://localhost/api/relay", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": ip,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function makeRelayGetRequest(id: string | null, ip = "198.51.100.11"): Request {
  const qs = id === null ? "" : `?id=${encodeURIComponent(id)}`;
  return new Request(`http://localhost/api/relay${qs}`, {
    method: "GET",
    headers: {
      "x-forwarded-for": ip,
    },
  });
}

describe("Encrypted /r# reply relay + optional Upstash rate limiting", () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetDefaultRateLimiter();
    resetMemoryRelayStore();
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("1. relayCrypto generates valid credentials and round-trips AES-256-GCM encryption/decryption", async () => {
    const creds = generateRelayCredentials();
    expect(creds.rid).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );
    expect(creds.rk).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const plaintext = "1A, 2D: Launch by 18 October 🚀 — budget ₹45,000 pakka";
    const { iv, ct } = await encryptRelayReply(plaintext, creds.rk);
    expect(iv).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect(ct).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(ct).not.toContain("October");
    expect(ct).not.toContain("45,000");

    const decrypted = await decryptRelayReply(iv, ct, creds.rk);
    expect(decrypted).toBe(plaintext);

    const otherCreds = generateRelayCredentials();
    await expect(
      decryptRelayReply(iv, ct, otherCreds.rk)
    ).rejects.toThrow();
  });

  it("2. clientLink embeds and decodes optional rid + rk inside the # fragment cleanly", () => {
    const creds = generateRelayCredentials();
    const questions: DraftQuestion[] = [
      {
        id: "q_budget",
        decision: "budget",
        question: "What is your budget range?",
        vague_quote: null,
        options: [
          { letter: "A", text: "₹25,000 - ₹40,000" },
          { letter: "D", text: "Other" },
        ],
        answered: false,
        answered_in_turn: null,
      },
    ];

    const encoded = encodeClientLinkPayload(
      questions,
      "website",
      1800,
      "en",
      creds
    );
    expect(encoded.fragment.length).toBeGreaterThan(0);
    expect(encoded.fragment.length).toBeLessThanOrEqual(1800);

    const decoded = decodeClientLinkFragment(`#${encoded.fragment}`);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.payload.rid).toBe(creds.rid);
    expect(decoded.payload.rk).toBe(creds.rk);
  });

  it("3. /api/relay POST & GET round-trip ciphertext in memory mode and enforce validation/size-cap/404", async () => {
    const creds = generateRelayCredentials();
    const { iv, ct } = await encryptRelayReply("1A, 2B", creds.rk);

    // 404 before submission
    const missingRes = await relayGet(makeRelayGetRequest(creds.rid));
    expect(missingRes.status).toBe(404);

    // 400 on invalid id format
    const badIdPost = await relayPost(
      makeRelayPostRequest({ id: "../bad-id", iv, ct })
    );
    expect(badIdPost.status).toBe(400);

    const badIdGet = await relayGet(makeRelayGetRequest("short"));
    expect(badIdGet.status).toBe(400);

    // 413 when ciphertext exceeds 32 KB
    const oversizedCt = "A".repeat(MAX_RELAY_CIPHERTEXT_BYTES + 1);
    const tooLargePost = await relayPost(
      makeRelayPostRequest({ id: creds.rid, iv, ct: oversizedCt })
    );
    expect(tooLargePost.status).toBe(413);

    // 200 store + retrieve
    const postRes = await relayPost(
      makeRelayPostRequest({ id: creds.rid, iv, ct })
    );
    expect(postRes.status).toBe(200);
    const postJson = (await postRes.json()) as { ok: boolean; mode: string };
    expect(postJson).toEqual({ ok: true, mode: "memory" });

    const getRes = await relayGet(makeRelayGetRequest(creds.rid));
    expect(getRes.status).toBe(200);
    const getJson = (await getRes.json()) as { iv: string; ct: string };
    expect(getJson).toEqual({ iv, ct });

    const decrypted = await decryptRelayReply(getJson.iv, getJson.ct, creds.rk);
    expect(decrypted).toBe("1A, 2B");
  });

  it("4. /api/relay returns 503 when unconfigured in production and uses Upstash REST with 7-day TTL when configured", async () => {
    const creds = generateRelayCredentials();
    const { iv, ct } = await encryptRelayReply("1B", creds.rk);

    vi.stubEnv("NODE_ENV", "production");
    const unconfiguredPost = await relayPost(
      makeRelayPostRequest({ id: creds.rid, iv, ct }, "198.51.100.30")
    );
    expect(unconfiguredPost.status).toBe(503);

    const unconfiguredGet = await relayGet(
      makeRelayGetRequest(creds.rid, "198.51.100.31")
    );
    expect(unconfiguredGet.status).toBe(503);

    // Configure Upstash REST
    process.env.UPSTASH_REDIS_REST_URL = "https://redis.example.upstash.io/";
    process.env.UPSTASH_REDIS_REST_TOKEN = "upstash-secret-token";

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = JSON.parse(String(init?.body ?? "[]")) as Array<
        Array<string | number>
      >;
      expect(url).toBe("https://redis.example.upstash.io/pipeline");
      const cmd = body[0];
      if (cmd[0] === "INCR") {
        return new Response(JSON.stringify([{ result: 1 }, { result: 1 }]), {
          status: 200,
        });
      }
      if (cmd[0] === "SET") {
        expect(cmd[3]).toBe("EX");
        expect(cmd[4]).toBe(604_800);
        return new Response(JSON.stringify([{ result: "OK" }]), { status: 200 });
      }
      if (cmd[0] === "GET") {
        return new Response(
          JSON.stringify([{ result: JSON.stringify({ iv, ct }) }]),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify([]), { status: 500 });
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const upstashPost = await relayPost(
      makeRelayPostRequest({ id: creds.rid, iv, ct }, "198.51.100.32")
    );
    expect(upstashPost.status).toBe(200);
    expect(await upstashPost.json()).toEqual({ ok: true, mode: "upstash" });

    const upstashGet = await relayGet(
      makeRelayGetRequest(creds.rid, "198.51.100.33")
    );
    expect(upstashGet.status).toBe(200);
    expect(await upstashGet.json()).toEqual({ iv, ct });
  });

  it("5. checkIpRateLimit uses Upstash REST when configured and fails open to in-memory limiter if unreachable", async () => {
    process.env.UPSTASH_REDIS_REST_URL = "https://redis.example.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "upstash-token";

    let count = 0;
    globalThis.fetch = vi.fn(async () => {
      count += 1;
      return new Response(
        JSON.stringify([{ result: count }, { result: 1 }]),
        { status: 200 }
      );
    }) as unknown as typeof fetch;

    const now = 1_700_000_010_000;
    const first = await checkIpRateLimit("203.0.113.5", now);
    expect(first).toEqual({
      allowed: true,
      remaining: RATE_LIMIT_MAX - 1,
      retryAfterSeconds: 0,
    });

    count = RATE_LIMIT_MAX; // next call returns RATE_LIMIT_MAX + 1 -> blocked
    const blocked = await checkIpRateLimit("203.0.113.5", now);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);

    // Simulate Upstash outage -> fail open to local in-memory limiter
    globalThis.fetch = vi.fn(async () => {
      throw new Error("network timeout");
    }) as unknown as typeof fetch;

    const fallbackAllowed = await checkIpRateLimit("203.0.113.99", now);
    expect(fallbackAllowed).toEqual({
      allowed: true,
      remaining: RATE_LIMIT_MAX - 1,
      retryAfterSeconds: 0,
    });
  });

  it("6. GET /api/relay?status=1 returns non-sensitive persistent/mode status", async () => {
    const memRes = await relayGet(
      new Request("http://localhost/api/relay?status=1", {
        method: "GET",
        headers: { "x-forwarded-for": "198.51.100.40" },
      })
    );
    expect(memRes.status).toBe(200);
    expect(await memRes.json()).toEqual({ persistent: false, mode: "memory" });

    vi.stubEnv("NODE_ENV", "production");
    const statelessRes = await relayGet(
      new Request("http://localhost/api/relay?status=1", {
        method: "GET",
        headers: { "x-forwarded-for": "198.51.100.41" },
      })
    );
    expect(statelessRes.status).toBe(200);
    expect(await statelessRes.json()).toEqual({
      persistent: false,
      mode: "stateless",
    });

    process.env.UPSTASH_REDIS_REST_URL = "https://redis.example.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "upstash-token";
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify([{ result: 1 }, { result: 1 }]), { status: 200 })
    ) as unknown as typeof fetch;

    const upstashRes = await relayGet(
      new Request("http://localhost/api/relay?status=1", {
        method: "GET",
        headers: { "x-forwarded-for": "198.51.100.42" },
      })
    );
    expect(upstashRes.status).toBe(200);
    expect(await upstashRes.json()).toEqual({
      persistent: true,
      mode: "upstash",
    });
  });
});
