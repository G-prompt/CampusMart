import { createHmac, timingSafeEqual } from "node:crypto";

const HEX_512 = /^[0-9a-f]{128}$/;
const TOLERANCE_SECONDS = 300;

function equalsDigest(expected: Buffer, hex: string): boolean {
  return HEX_512.test(hex) && timingSafeEqual(expected, Buffer.from(hex, "hex"));
}

/** Checks bytes as received; never JSON.parse/stringify before validating the signature. */
export function verifyPaystackWebhookSignature(
  raw: Buffer,
  currentHeader: string | undefined,
  legacyHeader: string | undefined,
  signingSecret: string | undefined,
  testSecretKey: string | undefined,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  if (!Buffer.isBuffer(raw)) return false;
  if (currentHeader) {
    // Never downgrade to the legacy header when a new-style signature was supplied.
    if (!signingSecret?.startsWith("whsec_")) return false;
    let timestamp: number | null = null;
    const signatures: string[] = [];
    for (const segment of currentHeader.split(",")) {
      const equals = segment.indexOf("=");
      if (equals < 0) continue;
      const key = segment.slice(0, equals).trim();
      const value = segment.slice(equals + 1).trim();
      if (key === "t") {
        if (timestamp !== null || !/^\d+$/.test(value)) return false;
        timestamp = Number(value);
      } else if (key === "v1") {
        const colon = value.indexOf(":");
        if (colon > 0 && /^whk_[A-Za-z0-9_-]+$/.test(value.slice(0, colon))) {
          signatures.push(value.slice(colon + 1));
        }
      }
    }
    if (timestamp === null || !Number.isSafeInteger(timestamp) || Math.abs(nowSeconds - timestamp) > TOLERANCE_SECONDS || signatures.length === 0) return false;
    const digest = createHmac("sha512", signingSecret).update(`${timestamp}.`).update(raw).digest();
    return signatures.some((signature) => equalsDigest(digest, signature));
  }
  if (!testSecretKey?.startsWith("sk_test_") || !legacyHeader) return false;
  const digest = createHmac("sha512", testSecretKey).update(raw).digest();
  return equalsDigest(digest, legacyHeader);
}
