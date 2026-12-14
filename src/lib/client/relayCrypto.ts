import type { ClientRelayCredentials } from "../core/clientLink";

const BASE64URL_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

const BASE64URL_LOOKUP = (() => {
  const table = new Int16Array(128).fill(-1);
  for (let i = 0; i < BASE64URL_ALPHABET.length; i++) {
    table[BASE64URL_ALPHABET.charCodeAt(i)] = i;
  }
  return table;
})();

export function bytesToBase64Url(bytes: Uint8Array): string {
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

export function base64UrlToBytes(input: string): Uint8Array | null {
  const clean = input.trim().replace(/=+$/, "");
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

function getWebCrypto(): Crypto {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj || !cryptoObj.subtle || !cryptoObj.getRandomValues) {
    throw new Error("Web Crypto API (crypto.subtle) is unavailable.");
  }
  return cryptoObj;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function generateUuidV4(cryptoObj: Crypto): string {
  if (typeof cryptoObj.randomUUID === "function") {
    return cryptoObj.randomUUID();
  }
  const bytes = cryptoObj.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Generates a fresh relay ID and 256-bit base64url AES-GCM key.
 * The key stays strictly inside the URL #fragment and localStorage; never send it to the server.
 */
export function generateRelayCredentials(): ClientRelayCredentials {
  const cryptoObj = getWebCrypto();
  const rid = generateUuidV4(cryptoObj);
  const rawKey = cryptoObj.getRandomValues(new Uint8Array(32));
  return {
    rid,
    rk: bytesToBase64Url(rawKey),
  };
}

async function importAesGcmKey(
  rkBase64Url: string,
  usage: "encrypt" | "decrypt"
): Promise<CryptoKey> {
  const cryptoObj = getWebCrypto();
  const keyBytes = base64UrlToBytes(rkBase64Url);
  if (!keyBytes || keyBytes.length !== 32) {
    throw new Error("Invalid relay encryption key.");
  }
  return cryptoObj.subtle.importKey(
    "raw",
    toArrayBuffer(keyBytes),
    { name: "AES-GCM", length: 256 },
    false,
    [usage]
  );
}

export async function encryptRelayReply(
  plaintext: string,
  rkBase64Url: string
): Promise<{ iv: string; ct: string }> {
  const cryptoObj = getWebCrypto();
  const key = await importAesGcmKey(rkBase64Url, "encrypt");
  const iv = cryptoObj.getRandomValues(new Uint8Array(12));
  const plainBytes = new TextEncoder().encode(plaintext);
  const cipherBuffer = await cryptoObj.subtle.encrypt(
    { name: "AES-GCM", iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(plainBytes)
  );
  return {
    iv: bytesToBase64Url(iv),
    ct: bytesToBase64Url(new Uint8Array(cipherBuffer)),
  };
}

export async function decryptRelayReply(
  ivBase64Url: string,
  ctBase64Url: string,
  rkBase64Url: string
): Promise<string> {
  const cryptoObj = getWebCrypto();
  const iv = base64UrlToBytes(ivBase64Url);
  if (!iv || iv.length !== 12) {
    throw new Error("Invalid relay IV.");
  }
  const ct = base64UrlToBytes(ctBase64Url);
  if (!ct || ct.length < 16) {
    throw new Error("Invalid relay ciphertext.");
  }
  const key = await importAesGcmKey(rkBase64Url, "decrypt");
  const plainBuffer = await cryptoObj.subtle.decrypt(
    { name: "AES-GCM", iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(ct)
  );
  return new TextDecoder("utf-8", { fatal: true }).decode(plainBuffer);
}
