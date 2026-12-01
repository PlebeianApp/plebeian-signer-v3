// Hashing built on the browser's native WebCrypto (no bundled libraries).
import { concat, te } from './bytes.js';

export async function sha256(bytes) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
}

export async function hmacSha256(key, data) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}

// RFC 5869 HKDF, split into its two halves because NIP-44 uses them separately.
export function hkdfExtract(salt, ikm) {
  return hmacSha256(salt, ikm);
}

export async function hkdfExpand(prk, info, length) {
  const blocks = [];
  let prev = new Uint8Array(0);
  let total = 0;
  for (let i = 1; total < length; i++) {
    prev = await hmacSha256(prk, concat(prev, info, new Uint8Array([i])));
    blocks.push(prev);
    total += prev.length;
  }
  return concat(...blocks).slice(0, length);
}

const tagCache = new Map();
export async function taggedHash(tag, ...msgs) {
  let th = tagCache.get(tag);
  if (!th) {
    th = await sha256(te.encode(tag));
    tagCache.set(tag, th);
  }
  return sha256(concat(th, th, ...msgs));
}
