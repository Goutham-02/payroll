import crypto from 'node:crypto';
import { getEnv } from './env.js';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

function getEncryptionKeyBuffer() {
  return Buffer.from(getEnv().DATA_ENCRYPTION_KEY, 'hex');
}

function getHashKeyBuffer() {
  return Buffer.from(getEnv().DATA_HASH_KEY, 'hex');
}

/**
 * Encrypts sensitive PII/financial strings using AES-256-GCM.
 * Output format: base64(iv):base64(authTag):base64(ciphertext)
 */
export function encryptSensitive(plaintext) {
  if (!plaintext) {
    return null;
  }
  const trimmed = String(plaintext).trim();
  if (!trimmed) {
    return null;
  }
  const key = getEncryptionKeyBuffer();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(trimmed, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSensitive(payload) {
  if (!payload) {
    return null;
  }
  const parts = payload.split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted payload format');
  }
  const [ivB64, tagB64, dataB64] = parts;
  if (!ivB64 || !tagB64 || !dataB64) {
    throw new Error('Malformed encrypted payload components');
  }
  const key = getEncryptionKeyBuffer();
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(tagB64, 'base64');
  const encrypted = Buffer.from(dataB64, 'base64');

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

/**
 * Deterministic keyed HMAC-SHA256 blind index for exact-match uniqueness and duplicate checks
 * on encrypted columns (e.g., UAN, Aadhaar) without exposing plaintext in the database.
 */
export function hashForLookup(value) {
  if (!value) {
    return null;
  }
  const normalized = String(value).trim().toUpperCase();
  if (!normalized) {
    return null;
  }
  return crypto.createHmac('sha256', getHashKeyBuffer()).update(normalized).digest('hex');
}

export function extractLast4(value) {
  if (!value) {
    return null;
  }
  const trimmed = String(value).trim();
  if (!trimmed) {
    return null;
  }
  return trimmed.length <= 4 ? trimmed : trimmed.slice(-4);
}

export function maskWithLast4(last4, totalLen = 12) {
  if (!last4) {
    return null;
  }
  const maskLen = Math.max(0, totalLen - last4.length);
  return `${'*'.repeat(maskLen)}${last4}`;
}
