import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

let warnedFallbackKey = false;

function getRawSecretMaterial(): string {
  const configured = process.env.SOCIAL_TOKEN_ENCRYPTION_KEY?.trim();
  if (configured) return configured;

  if (process.env.NODE_ENV === "production") {
    if (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 16) {
      if (!warnedFallbackKey) {
        warnedFallbackKey = true;
        console.warn(
          "[social-publisher] SOCIAL_TOKEN_ENCRYPTION_KEY ist nicht gesetzt – leite Schlüssel aus JWT_SECRET ab.",
        );
      }
      return `${process.env.JWT_SECRET}:social-publisher-token-key`;
    }
    throw new Error(
      "SOCIAL_TOKEN_ENCRYPTION_KEY (oder JWT_SECRET mit >= 16 Zeichen) muss in Produktion gesetzt sein.",
    );
  }
  return `${process.env.JWT_SECRET || "dev-only-social-publisher-fallback"}:social-publisher-token-key`;
}

export function getTokenEncryptionKey(): Buffer {
  const configured = process.env.SOCIAL_TOKEN_ENCRYPTION_KEY?.trim();
  if (configured && /^[0-9a-fA-F]{64}$/.test(configured)) {
    return Buffer.from(configured, "hex");
  }
  return createHash("sha256").update(getRawSecretMaterial(), "utf8").digest();
}

function getHmacSigningKey(): Buffer {
  return createHash("sha256")
    .update(`hmac:${getRawSecretMaterial()}:${process.env.JWT_SECRET || ""}`, "utf8")
    .digest();
}

export function encryptSecret(plaintext: string): string {
  const key = getTokenEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    "v1",
    iv.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(":");
}

export function decryptSecret(ciphertext: string): string {
  const parts = ciphertext.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Ungültiges Token-Verschlüsselungsformat.");
  }
  const [, ivB64, tagB64, dataB64] = parts;
  const key = getTokenEncryptionKey();
  const iv = Buffer.from(ivB64, "base64url");
  const tag = Buffer.from(tagB64, "base64url");
  const data = Buffer.from(dataB64, "base64url");

  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
  return decrypted.toString("utf8");
}

/* ── Signierte Medien-URLs für Meta-Crawler ── */

export function signMediaAccessParams(
  mediaId: string,
  ttlSeconds: number = 7200,
  nowMs: number = Date.now(),
): { exp: number; sig: string } {
  const exp = Math.floor(nowMs / 1000) + Math.max(60, ttlSeconds);
  const sig = createHmac("sha256", getHmacSigningKey())
    .update(`media:${mediaId}:${exp}`)
    .digest("base64url");
  return { exp, sig };
}

export function verifyMediaAccessParams(
  mediaId: string,
  expParam: string | null,
  sigParam: string | null,
  nowMs: number = Date.now(),
): boolean {
  if (!mediaId || !expParam || !sigParam) return false;
  const exp = Number(expParam);
  if (!Number.isInteger(exp) || exp <= Math.floor(nowMs / 1000)) {
    return false;
  }
  const expectedSig = createHmac("sha256", getHmacSigningKey())
    .update(`media:${mediaId}:${exp}`)
    .digest("base64url");

  const actualBuf = Buffer.from(sigParam, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (actualBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(actualBuf, expectedBuf);
}

/* ── OAuth CSRF State Token ── */

export interface OAuthStatePayload {
  username: string;
  userId?: string;
  nonce: string;
  platform?: "facebook";
}

export function createOAuthStateToken(
  payload: OAuthStatePayload,
  ttlSeconds: number = 900,
  nowMs: number = Date.now(),
): string {
  const exp = Math.floor(nowMs / 1000) + ttlSeconds;
  const bodyB64 = Buffer.from(JSON.stringify({ ...payload, exp }), "utf8").toString("base64url");
  const sig = createHmac("sha256", getHmacSigningKey())
    .update(`oauth-state:${bodyB64}`)
    .digest("base64url");
  return `${bodyB64}.${sig}`;
}

export function verifyOAuthStateToken(
  token: string,
  nowMs: number = Date.now(),
): OAuthStatePayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [bodyB64, sig] = parts;
  if (!bodyB64 || !sig) return null;

  const expectedSig = createHmac("sha256", getHmacSigningKey())
    .update(`oauth-state:${bodyB64}`)
    .digest("base64url");

  const actualBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(bodyB64, "base64url").toString("utf8")) as OAuthStatePayload & {
      exp?: number;
    };
    if (
      typeof parsed.username !== "string" ||
      !parsed.username ||
      typeof parsed.nonce !== "string" ||
      !parsed.nonce ||
      typeof parsed.exp !== "number" ||
      parsed.exp <= Math.floor(nowMs / 1000)
    ) {
      return null;
    }
    return {
      username: parsed.username,
      ...(typeof parsed.userId === "string" ? { userId: parsed.userId } : {}),
      nonce: parsed.nonce,
      ...(parsed.platform === "facebook" ? { platform: parsed.platform } : {}),
    };
  } catch {
    return null;
  }
}

/* ── Meta signed_request Verification (Deauthorize & Data Deletion) ── */

export interface MetaSignedRequestPayload {
  user_id?: string;
  issued_at?: number;
  algorithm?: string;
  [key: string]: unknown;
}

export function parseMetaSignedRequest(
  signedRequest: string,
  appSecret: string,
): MetaSignedRequestPayload {
  if (!signedRequest || !appSecret) {
    throw new Error("signed_request oder META_APP_SECRET fehlt.");
  }

  const dotIdx = signedRequest.indexOf(".");
  if (dotIdx <= 0) {
    throw new Error("Ungültiges signed_request-Format.");
  }

  const encodedSig = signedRequest.slice(0, dotIdx);
  const payloadSegment = signedRequest.slice(dotIdx + 1);
  if (!encodedSig || !payloadSegment) {
    throw new Error("Unvollständiger signed_request.");
  }

  const sig = Buffer.from(encodedSig, "base64url");
  const rawJson = Buffer.from(payloadSegment, "base64url").toString("utf8");

  let data: MetaSignedRequestPayload;
  try {
    data = JSON.parse(rawJson) as MetaSignedRequestPayload;
  } catch {
    throw new Error("signed_request-Payload ist kein gültiges JSON.");
  }

  if (typeof data.algorithm !== "string" || data.algorithm.toUpperCase() !== "HMAC-SHA256") {
    throw new Error(`Nicht unterstützter signed_request-Algorithmus: ${String(data.algorithm)}`);
  }

  const expectedSig = createHmac("sha256", appSecret).update(payloadSegment, "utf8").digest();
  if (sig.length !== expectedSig.length || !timingSafeEqual(sig, expectedSig)) {
    throw new Error("Ungültige signed_request-Signatur.");
  }

  if (typeof data.issued_at === "number" && Number.isFinite(data.issued_at)) {
    const nowSec = Math.floor(Date.now() / 1000);
    if (data.issued_at < nowSec - 86_400 || data.issued_at > nowSec + 300) {
      throw new Error("signed_request ist abgelaufen.");
    }
  }

  return data;
}
