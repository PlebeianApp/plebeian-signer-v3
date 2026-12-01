// NIP-46 remote signing helpers: link parsing, request mapping and message checks. Pure functions, no I/O.
// Written from scratch for Plebeian Signer; see docs/ADR-0001-connect-an-app.md.

export const KIND_NIP46 = 24133;
export const MAX_RELAYS = 5;
export const MAX_AGE_S = 120;

const HEX64 = /^[0-9a-f]{64}$/;

export function cleanRelay(r) {
  const s = String(r || '').trim();
  if (!/^(wss:\/\/[^\s/?#]+|ws:\/\/(localhost|127\.0\.0\.1)(:\d+)?)(\/[^\s]*)?$/.test(s)) return null;
  return s.replace(/\/+$/, '');
}

const textOnly = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, n);

/** Parse a nostrconnect:// or bunker:// link. Throws a friendly error if it isn't usable. */
export function parseLink(input) {
  const raw = String(input || '').trim();
  const m = /^(nostrconnect|bunker):\/\/([0-9a-fA-F]{64})\/?(?:\?(.*))?$/.exec(raw);
  if (!m) throw new Error('That isn\u2019t a nostrconnect:// link');
  const type = m[1];
  const pubkey = m[2].toLowerCase();
  const q = new URLSearchParams(m[3] || '');
  const relays = [...new Set(q.getAll('relay').map(cleanRelay).filter(Boolean))].slice(0, MAX_RELAYS);
  if (!relays.length) throw new Error('The link has no wss:// relay to answer on');
  const secret = textOnly(q.get('secret'), 200);
  if (type === 'nostrconnect' && !secret) throw new Error('The link has no secret, so it can\u2019t be trusted');
  // Some apps (ngit) send name and url as one JSON `metadata` param instead of separate ones.
  let meta = {};
  try { meta = JSON.parse(q.get('metadata') || '{}') || {}; } catch {}
  let url = textOnly(q.get('url') || meta.url, 300);
  try { if (url) { const u = new URL(url); url = /^https?:$/.test(u.protocol) ? u.href : ''; } } catch { url = ''; }
  return {
    type,
    pubkey,
    relays,
    secret,
    perms: textOnly(q.get('perms'), 1000).split(',').map((p) => p.trim()).filter(Boolean).slice(0, 50),
    name: textOnly(q.get('name') || meta.name, 60),
    url,
  };
}

export function bunkerLink(signerPubkey, relays, secret) {
  const q = relays.map((r) => `relay=${encodeURIComponent(r)}`);
  if (secret) q.push(`secret=${encodeURIComponent(secret)}`);
  return `bunker://${signerPubkey}?${q.join('&')}`;
}

/** Metadata from a connect request's fourth param: a display hint only (never used to decide anything). */
export function clientMeta(param) {
  try {
    const o = JSON.parse(String(param || ''));
    return { name: textOnly(o?.name, 60), url: textOnly(o?.url, 300) };
  } catch { return { name: '', url: '' }; }
}

/** A decrypted request body is { id, method, params: string[] }. Returns it cleaned, or null. */
export function readRequest(json) {
  let o;
  try { o = JSON.parse(json); } catch { return null; }
  if (!o || typeof o !== 'object') return null;
  const id = typeof o.id === 'string' || typeof o.id === 'number' ? String(o.id).slice(0, 128) : '';
  if (!id || typeof o.method !== 'string') return null;
  const params = Array.isArray(o.params) ? o.params.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))) : [];
  return { id, method: o.method, params };
}

const isPk = (s) => HEX64.test(String(s || '').toLowerCase());

/**
 * Map a NIP-46 method to the signer's NIP-07 method and params. Returns { local } for methods the connection answers
 * itself, { nip07, params } for ones that go through approvals, or throws for unknown methods and bad params.
 */
export function mapRequest(method, params) {
  switch (method) {
    case 'ping': return { local: 'pong' };
    case 'connect': return { local: 'ack' };
    case 'switch_relays': return { local: null };
    case 'logout': return { local: 'ack', logout: true };
    case 'get_relays': return { relays: true };
    case 'get_public_key': return { nip07: 'getPublicKey', params: {} };
    case 'sign_event': {
      let ev;
      try { ev = JSON.parse(params[0]); } catch { throw new Error('sign_event needs an event'); }
      if (!ev || typeof ev !== 'object' || !Number.isInteger(ev.kind) || ev.kind < 0 || ev.kind > 65535) throw new Error('sign_event needs an event');
      const tags = Array.isArray(ev.tags) ? ev.tags.filter((t) => Array.isArray(t)).map((t) => t.map(String)) : [];
      const created_at = Number.isInteger(ev.created_at) && ev.created_at > 0 ? ev.created_at : Math.floor(Date.now() / 1000);
      return { nip07: 'signEvent', params: { event: { kind: ev.kind, content: String(ev.content ?? ''), tags, created_at } } };
    }
    case 'nip04_encrypt': case 'nip44_encrypt':
    case 'nip04_decrypt': case 'nip44_decrypt': {
      const [pk, text] = params;
      if (!isPk(pk)) throw new Error('invalid pubkey');
      const [nip, op] = method.split('_');
      return { nip07: `${nip}.${op}`, params: op === 'encrypt' ? { pubkey: pk.toLowerCase(), plaintext: String(text ?? '') } : { pubkey: pk.toLowerCase(), ciphertext: String(text ?? '') } };
    }
    default: throw new Error(`unsupported method: ${String(method).slice(0, 40)}`);
  }
}

/** Shape a NIP-07 result as a NIP-46 result string. */
export function resultString(nip07, value) {
  return nip07 === 'signEvent' ? JSON.stringify(value) : String(value);
}

/** NIP-04 ciphertext carries "?iv="; NIP-44 is plain base64. Used to answer in the scheme the app used. */
export const isNip04 = (content) => /\?iv=/.test(String(content || ''));
