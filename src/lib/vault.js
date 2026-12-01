// Passphrase vault: PBKDF2-SHA256 (600k rounds) -> AES-256-GCM, all native WebCrypto.
import { te, td, b64encode, b64decode, randomBytes, bytesToHex, hexToBytes } from './bytes.js';

export const ITERATIONS = 600_000;

export async function deriveKeyBytes(passphrase, salt, iterations = ITERATIONS) {
  const base = await crypto.subtle.importKey('raw', te.encode(passphrase.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, 256);
  return new Uint8Array(bits);
}

async function aes(keyBytes) {
  return crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function seal(keyBytes, salt, iterations, data) {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(keyBytes), te.encode(JSON.stringify(data)));
  return { v: 1, kdf: 'PBKDF2-SHA256', iterations, salt: b64encode(salt), iv: b64encode(iv), ct: b64encode(new Uint8Array(ct)) };
}

export async function open(keyBytes, box) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64decode(box.iv) }, await aes(keyBytes), b64decode(box.ct));
  return JSON.parse(td.decode(new Uint8Array(pt)));
}

export async function createVault(passphrase, data) {
  const salt = randomBytes(16);
  const key = await deriveKeyBytes(passphrase, salt);
  return { box: await seal(key, salt, ITERATIONS, data), keyHex: bytesToHex(key) };
}

// Throws on a wrong passphrase (AES-GCM authentication fails).
export async function unlockVault(passphrase, box) {
  const key = await deriveKeyBytes(passphrase, b64decode(box.salt), box.iterations);
  const data = await open(key, box);
  return { data, keyHex: bytesToHex(key) };
}

export async function resealVault(keyHex, box, data) {
  return seal(hexToBytes(keyHex), b64decode(box.salt), box.iterations, data);
}

export function passphraseStrength(p) {
  if (!p) return 0;
  let score = 0;
  if (p.length >= 8) score++;
  if (p.length >= 12) score++;
  if (p.length >= 16) score++;
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) score++;
  if (/\d/.test(p)) score++;
  if (/[^A-Za-z0-9]/.test(p) || /\s/.test(p)) score++;
  return Math.min(4, Math.floor(score * 4 / 6));
}
