export async function computeScopeReceiptSha256(
  canonicalText: string
): Promise<string> {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj?.subtle) {
    throw new Error("Web Crypto API (crypto.subtle) is unavailable.");
  }
  const bytes = new TextEncoder().encode(canonicalText);
  const digestBuffer = await cryptoObj.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digestBuffer), (b) =>
    b.toString(16).padStart(2, "0")
  ).join("");
}

export function formatShortFingerprint(hexHash: string): string {
  const clean = hexHash.trim();
  if (clean.length < 20) return clean;
  return `sha256:${clean.slice(0, 12)}…${clean.slice(-6)}`;
}
