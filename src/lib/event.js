// Nostr event hashing and signing (NIP-01), written for Plebeian Signer.
import { bytesToHex, hexToBytes, te } from './bytes.js';
import { sha256 } from './hash.js';
import { schnorrSign, schnorrVerify, getPublicKey } from './secp256k1.js';

export function serialize(ev) {
  return JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content]);
}

export async function eventId(ev) {
  return bytesToHex(await sha256(te.encode(serialize(ev))));
}

export function validateTemplate(t) {
  if (!t || typeof t !== 'object') throw new Error('event must be an object');
  if (!Number.isInteger(t.kind) || t.kind < 0 || t.kind > 65535) throw new Error('invalid kind');
  if (typeof t.content !== 'string') throw new Error('content must be a string');
  const tags = t.tags ?? [];
  if (!Array.isArray(tags) || !tags.every((x) => Array.isArray(x) && x.every((y) => typeof y === 'string'))) {
    throw new Error('tags must be arrays of strings');
  }
  const created_at = t.created_at ?? Math.floor(Date.now() / 1000);
  if (!Number.isInteger(created_at) || created_at < 0) throw new Error('invalid created_at');
  return { kind: t.kind, content: t.content, tags, created_at };
}

export async function finalizeEvent(template, secret) {
  const base = validateTemplate(template);
  const ev = { ...base, pubkey: bytesToHex(getPublicKey(secret)) };
  ev.id = await eventId(ev);
  ev.sig = bytesToHex(await schnorrSign(hexToBytes(ev.id), secret));
  return ev;
}

export async function verifyEvent(ev) {
  try {
    if ((await eventId(ev)) !== ev.id) return false;
    return await schnorrVerify(hexToBytes(ev.sig), hexToBytes(ev.id), hexToBytes(ev.pubkey));
  } catch {
    return false;
  }
}
