import { NextResponse } from "next/server";
import { checkIpRateLimit, extractClientIp } from "@/lib/security/guard";
import {
  getRelayStatus,
  isValidRelayRecordId,
  readRelayCiphertext,
  validateRelayWritePayload,
  writeRelayCiphertext,
} from "@/lib/security/relayStore";

export const maxDuration = 10;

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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400 }
    );
  }

  const validated = validateRelayWritePayload(body);
  if (!validated.ok) {
    return NextResponse.json(
      { error: validated.error },
      { status: validated.status }
    );
  }

  const stored = await writeRelayCiphertext(validated.id, {
    iv: validated.iv,
    ct: validated.ct,
  });
  if (!stored.ok) {
    return NextResponse.json(
      { error: stored.error },
      { status: stored.status }
    );
  }

  return NextResponse.json({ ok: true, mode: stored.mode }, { status: 200 });
}

export async function GET(request: Request): Promise<NextResponse> {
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

  const url = new URL(request.url);
  if (url.searchParams.get("status") === "1") {
    return NextResponse.json(getRelayStatus(), { status: 200 });
  }

  const id = url.searchParams.get("id");
  if (!isValidRelayRecordId(id)) {
    return NextResponse.json(
      { error: "Valid relay id query parameter is required." },
      { status: 400 }
    );
  }

  const found = await readRelayCiphertext(id);
  if (!found.ok) {
    return NextResponse.json(
      { error: found.error },
      { status: found.status }
    );
  }

  return NextResponse.json(
    { iv: found.payload.iv, ct: found.payload.ct },
    { status: 200 }
  );
}
