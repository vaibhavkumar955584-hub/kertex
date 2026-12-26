import crypto from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

let warnedMissingKey = false;

function deriveKey(): Buffer {
  const raw = process.env.ENCRYPTION_KEY?.trim();
  if (!raw) {
    if (process.env.NODE_ENV === "production" && !warnedMissingKey) {
      warnedMissingKey = true;
      console.warn(
        "[kertex:crypto] ENCRYPTION_KEY is not set in production. Using deterministic SHA-256 fallback derived from DATABASE_URL/host — set a 32-byte ENCRYPTION_KEY immediately.",
      );
    }
    const seed = process.env.DATABASE_URL || "kertex-local-dev-encryption-key";
    return crypto.createHash("sha256").update(seed).digest();
  }

  // 64 hex chars => 32 raw bytes
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, "hex");
  }

  // Base64-encoded 32-byte key
  const b64 = Buffer.from(raw, "base64");
  if (b64.length === 32 && b64.toString("base64").replace(/=+$/, "") === raw.replace(/=+$/, "")) {
    return b64;
  }

  // UTF-8 32-byte key
  const utf8 = Buffer.from(raw, "utf8");
  if (utf8.length === 32) {
    return utf8;
  }

  if (process.env.NODE_ENV === "production" && !warnedMissingKey) {
    warnedMissingKey = true;
    console.warn(
      "[kertex:crypto] ENCRYPTION_KEY is not 32 bytes; deriving a 32-byte key via SHA-256.",
    );
  }
  return crypto.createHash("sha256").update(raw, "utf8").digest();
}

export interface EncryptedPayload {
  encryptedValue: string;
  ivBase64: string;
}

export function encryptValue(plaintext: string): EncryptedPayload {
  const key = deriveKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const combined = Buffer.concat([encrypted, authTag]);

  return {
    encryptedValue: combined.toString("base64"),
    ivBase64: iv.toString("base64"),
  };
}

export function decryptValue(encryptedValue: string, ivBase64: string): string {
  const key = deriveKey();
  const iv = Buffer.from(ivBase64, "base64");
  const combined = Buffer.from(encryptedValue, "base64");

  if (combined.length < AUTH_TAG_LENGTH) {
    throw new Error("Invalid encrypted payload length");
  }

  const authTag = combined.subarray(combined.length - AUTH_TAG_LENGTH);
  const ciphertext = combined.subarray(0, combined.length - AUTH_TAG_LENGTH);

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString("utf8");
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

export function generateOpaqueToken(prefix = "ktx_live_"): string {
  return `${prefix}${crypto.randomBytes(24).toString("base64url")}`;
}

export function generateUserCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(8);
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += alphabet[bytes[i] % alphabet.length];
    if (i === 3) code += "-";
  }
  return code;
}

export function verifyWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string | null | undefined,
  secret?: string | null,
): boolean {
  const effectiveSecret = (secret ?? process.env.GITHUB_WEBHOOK_SECRET ?? "").trim();
  if (!effectiveSecret || !signatureHeader) {
    return false;
  }

  const expected = `sha256=${crypto
    .createHmac("sha256", effectiveSecret)
    .update(rawBody)
    .digest("hex")}`;

  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(signatureHeader.trim(), "utf8");

  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

const SECRET_PATTERNS: RegExp[] = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
  /\bsk-[a-zA-Z0-9_-]{12,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bghp_[a-zA-Z0-9]{20,}\b/g,
  /\bgho_[a-zA-Z0-9]{20,}\b/g,
  /\bghs_[a-zA-Z0-9]{20,}\b/g,
  /\bgithub_pat_[a-zA-Z0-9_]{22,}\b/g,
  /\bglpat-[a-zA-Z0-9_-]{20,}\b/g,
  /\bxox[bpars]-[a-zA-Z0-9-]{10,}\b/g,
  /(OPENAI_API_KEY|STRIPE_SECRET_KEY|DATABASE_URL|API_SECRET|JWT_SECRET|GITHUB_TOKEN|AWS_SECRET_ACCESS_KEY|ENCRYPTION_KEY)\s*[:=]\s*["']?[^\s"']+["']?/gi,
];

export function maskSecrets(text: string, secretMap?: Record<string, string>): string {
  if (!text) return "";
  let out = text;

  if (secretMap) {
    const entries = Object.values(secretMap)
      .filter((v): v is string => typeof v === "string" && v.length >= 4)
      .sort((a, b) => b.length - a.length);
    for (const secretVal of entries) {
      if (out.includes(secretVal)) {
        out = out.split(secretVal).join("***REDACTED***");
      }
    }
  }

  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern, (match) => {
      if (match.includes("PRIVATE KEY")) {
        return "***REDACTED_PRIVATE_KEY***";
      }
      const sepIdx = match.search(/[:=]/);
      if (sepIdx > 0 && !match.startsWith("http")) {
        const sep = match[sepIdx];
        return `${match.slice(0, sepIdx)}${sep}***REDACTED***`;
      }
      return "***REDACTED***";
    });
  }

  return out;
}

export function maskEnvValue(): string {
  return "••••••••";
}
