import crypto from 'crypto';

// Authenticated encryption (AES-256-GCM) for personally-identifiable refund data
// (name, IBAN, BIC) so it is never stored in plaintext at rest. The key comes from
// PII_ENCRYPTION_KEY (32 bytes, hex-encoded — generate with `openssl rand -hex 32`).
//
// Stored format: "v1:<iv>:<authTag>:<ciphertext>" (each part base64). The version
// prefix lets us rotate the scheme later, and lets decrypt() transparently pass
// through legacy plaintext values written before encryption was introduced.

const ALGORITHM = 'aes-256-gcm';
const VERSION = 'v1';
const IV_BYTES = 12;

let cachedKey: Buffer | null = null;

function getKey(): Buffer {
  if (cachedKey) return cachedKey;
  const raw = process.env.PII_ENCRYPTION_KEY;
  if (!raw) {
    throw new Error('PII_ENCRYPTION_KEY environment variable is required');
  }
  const key = Buffer.from(raw, 'hex');
  if (key.length !== 32) {
    throw new Error('PII_ENCRYPTION_KEY must be 32 bytes encoded as 64 hex characters');
  }
  cachedKey = key;
  return key;
}

/** Validate the key is present and well-formed; call at startup to fail fast. */
export function assertPiiKey(): void {
  getKey();
}

export function encryptPII(plaintext: string): string {
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, getKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    VERSION,
    iv.toString('base64'),
    tag.toString('base64'),
    ciphertext.toString('base64'),
  ].join(':');
}

export function decryptPII(stored: string | null | undefined): string | null {
  if (stored == null) return null;
  // Legacy rows written before encryption was added are stored as plaintext and
  // won't carry the version prefix — return them unchanged.
  if (!stored.startsWith(`${VERSION}:`)) return stored;

  const [, ivB64, tagB64, ctB64] = stored.split(':');
  const iv = Buffer.from(ivB64, 'base64');
  const tag = Buffer.from(tagB64, 'base64');
  const ciphertext = Buffer.from(ctB64, 'base64');
  const decipher = crypto.createDecipheriv(ALGORITHM, getKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}
