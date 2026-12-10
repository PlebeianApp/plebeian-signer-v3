// Plebeian Signer background worker. Written from scratch; zero third-party code.
import { bytesToHex, hexToBytes, randomBytes } from './lib/bytes.js';
import { generateSecretKey, getPublicKey, isValidSecretKey, isValidPublicKey } from './lib/secp256k1.js';
import { finalizeEvent, verifyEvent } from './lib/event.js';
import * as nip04 from './lib/nip04.js';
import * as nip44 from './lib/nip44.js';
import { decodeKey, nsecEncode } from './lib/bech32.js';
import { createVault, unlockVault, resealVault } from './lib/vault.js';
import { queryRelays, publishRelays } from './lib/relay.js';
import { sha256 } from './lib/hash.js';
import { classify, migrateItem, KIND_GENERAL, KIND_ORDER, KIND_RECEIPT, KIND_GIFT_WRAP } from './lib/orders.js';
import { classifyNode, settleNodeAlerts } from './lib/nodealerts.js';
import * as RM from './lib/readmarks.js';
import * as N46 from './lib/nip46.js';
import { classifyAuction, bidContext, bidInfo, lotRef, lotTitle, KIND_LOT, KIND_BID, KIND_REFUND, KIND_VERDICT } from './lib/auctions.js';

const ext = globalThis.browser ?? globalThis.chrome;
const local = ext.storage.local;
const session = ext.storage.session;

export const DEFAULT_SETTINGS = {
  marketUrl: 'https://plebeian.market',
  relays: ['wss://relay.plebeian.market', 'wss://nos.lol', 'wss://relay.primal.net'],
  autoLockMin: 30,
  pollMin: 1,
  notify: { orders: true, shipping: true, messages: true, bids: true, auctions: true, node: true },
  osNotifications: true,
  theme: 'dusk',
};

const COLORS = ['#ff3eb5', '#ffd53d', '#18b9fe', '#7ee787', '#ff8a3d', '#b892ff'];

// ---------- storage helpers ----------
async function getL(keys) { return local.get(keys); }
async function setL(obj) { return local.set(obj); }
const OLD_DEFAULT_RELAYS = ['wss://relay.plebeian.market', 'wss://relay.damus.io', 'wss://nos.lol', 'wss://relay.primal.net'];
// 1.1.x switches were sale / purchase / message; carry each choice over to the new chips.
function migrateNotify(n = {}) {
  const out = { ...n };
  if ('sale' in n || 'purchase' in n) out.orders ??= n.sale !== false || n.purchase !== false;
  if ('purchase' in n) out.shipping ??= n.purchase !== false;
  if ('message' in n) out.messages ??= n.message !== false;
  delete out.sale; delete out.purchase; delete out.message;
  return out;
}
async function settings() {
  const { settings: s } = await getL('settings');
  const relays = s?.relays && s.relays.join() === OLD_DEFAULT_RELAYS.join() ? DEFAULT_SETTINGS.relays : s?.relays;
  return { ...DEFAULT_SETTINGS, ...(s || {}), ...(relays ? { relays } : {}), notify: { ...DEFAULT_SETTINGS.notify, ...migrateNotify(s?.notify) } };
}

// ---------- paired Plebeian nodes ----------
// A node is paired when you sign in to it with this signer and it serves its public /api/config.
// Its app relay and public relays are added to the ones the alerts read, so the signer sees what
// the node sees. Remove a node in Settings.
const wss = (r) => typeof r === 'string' && /^(wss:\/\/[^\s/]+|ws:\/\/(localhost|127\.0\.0\.1)(:\d+)?)(\/[^\s]*)?$/.test(r.trim()) ? r.trim().replace(/\/$/, '') : null;
const loginOrigins = new Set();
async function nodes() { return (await getL('nodes')).nodes || {}; }
async function pairNode(origin, c) {
  const { perms = {} } = await getL('perms');
  if (!loginOrigins.has(origin) && !perms[origin]) throw new Error('not signed in here');
  let site;
  try { site = new URL(c?.siteUrl || origin).origin; } catch { site = origin; }
  if (site !== origin) site = origin;
  const appRelay = wss(c?.appRelay);
  const publicRelays = (Array.isArray(c?.publicRelays) ? c.publicRelays : []).map(wss).filter(Boolean).slice(0, 8);
  if (!appRelay && !publicRelays.length) return false;
  const all = await nodes();
  const was = all[origin];
  // The node's app key signs its alert DMs (installer ADR-0007); only that key is trusted for them.
  const appPubkey = typeof c?.appPublicKey === 'string' && /^[0-9a-f]{64}$/.test(c.appPublicKey) ? c.appPublicKey : (was?.appPubkey || null);
  all[origin] = { origin, name: String(c?.name || new URL(origin).host).slice(0, 40), appRelay, publicRelays, appPubkey, seen: Date.now(), removed: false };
  if (was?.removed) all[origin].removed = true; // you removed it; signing in again doesn't re-add it
  await setL({ nodes: all });
  if (!was) poll({ silent: true }).catch(() => {});
  return true;
}
async function readRelays(s) {
  const n = Object.values(await nodes()).filter((x) => !x.removed);
  return [...new Set([...s.relays, ...n.flatMap((x) => [x.appRelay, ...x.publicRelays]).filter(Boolean)])];
}
// Links open on the node you use, unless you picked a market yourself in Settings.
async function linkBase(s) {
  if (s.marketUrl !== DEFAULT_SETTINGS.marketUrl) return s.marketUrl;
  const n = Object.values(await nodes()).filter((x) => !x.removed).sort((a, b) => b.seen - a.seen)[0];
  return n?.origin || s.marketUrl;
}
async function profiles() { return (await getL('profiles')).profiles || []; }
async function getSession() { return (await session.get('sess')).sess || null; }
async function setSession(s) { return s ? session.set({ sess: s }) : session.remove('sess'); }

async function touch() {
  const s = await getSession();
  if (s) { s.lastActive = Date.now(); await setSession(s); }
}

async function requireUnlocked() {
  const s = await getSession();
  if (!s) throw new Error('locked');
  return s;
}

async function secretFor(id) {
  const s = await requireUnlocked();
  const hex = s.secrets[id];
  if (!hex) throw new Error('unknown identity');
  return hexToBytes(hex);
}

async function activeProfile() {
  const [list, { activeId }] = [await profiles(), await getL('activeId')];
  return list.find((p) => p.id === activeId) || list[0] || null;
}

// ---------- vault operations ----------
async function saveSecrets(sess) {
  const { vault } = await getL('vault');
  const box = await resealVault(sess.keyHex, vault, { secrets: sess.secrets });
  await setL({ vault: box });
}

async function setup(passphrase) {
  const { vault } = await getL('vault');
  if (vault) throw new Error('already set up');
  if (!passphrase || passphrase.length < 8) throw new Error('Passphrase needs at least 8 characters');
  const { box, keyHex } = await createVault(passphrase, { secrets: {} });
  await setL({ vault: box, profiles: [], activeId: null });
  await setSession({ keyHex, secrets: {}, lastActive: Date.now() });
  return true;
}

async function unlock(passphrase) {
  const { vault } = await getL('vault');
  if (!vault) throw new Error('not set up');
  let res;
  try { res = await unlockVault(passphrase, vault); } catch { throw new Error('wrong passphrase'); }
  await setSession({ keyHex: res.keyHex, secrets: res.data.secrets || {}, lastActive: Date.now() });
  drainPending();
  poll({}).catch(() => {});
  syncPictures().catch(() => {});
  return true;
}

async function verifyPassphrase(passphrase) {
  const { vault } = await getL('vault');
  try { await unlockVault(passphrase, vault); } catch { throw new Error('wrong passphrase'); }
}

async function lock() {
  await setSession(null);
  return true;
}

async function addIdentity({ name, avatar, color, hue, nsec }) {
  const sess = await requireUnlocked();
  let sk;
  if (nsec) {
    const raw = nsec.trim();
    const hex = raw.startsWith('nsec1') ? decodeKey(raw, 'nsec') : raw.toLowerCase();
    if (!isValidSecretKey(hex)) throw new Error('That doesn\u2019t look like a valid nsec');
    sk = hexToBytes(hex);
  } else {
    sk = generateSecretKey();
  }
  const pubkey = bytesToHex(getPublicKey(sk));
  const list = await profiles();
  if (list.some((p) => p.pubkey === pubkey)) throw new Error('You already have this key');
  const id = bytesToHex(randomBytes(6));
  sess.secrets[id] = bytesToHex(sk);
  await saveSecrets(sess);
  await setSession(sess);
  const profile = {
    id, pubkey,
    name: (name || '').trim().slice(0, 40) || `Pleb ${list.length + 1}`,
    avatar: avatar || String(Math.floor(Math.random() * 1e9)),
    color: color || COLORS[list.length % COLORS.length],
    hue: Number.isFinite(+hue) && hue !== null && hue !== '' ? ((Math.round(+hue) % 360) + 360) % 360 : [322, 198, 48, 270, 150, 18][list.length % 6],
    createdAt: Date.now(),
    imported: !!nsec,
  };
  list.push(profile);
  await setL({ profiles: list, activeId: id });
  if (nsec) await syncPictures({ ids: [id] }).catch(() => {});
  return (await profiles()).find((x) => x.id === id) || profile;
}

async function updateIdentity({ id, name, avatar, color, hue }) {
  const list = await profiles();
  const p = list.find((x) => x.id === id);
  if (!p) throw new Error('unknown identity');
  if (name != null) p.name = String(name).trim().slice(0, 40) || p.name;
  if (avatar) p.avatar = avatar;
  if (color) p.color = color;
  if (hue != null && Number.isFinite(+hue)) p.hue = ((Math.round(+hue) % 360) + 360) % 360;
  await setL({ profiles: list });
  return p;
}

async function deleteIdentity({ id, passphrase }) {
  await verifyPassphrase(passphrase);
  const sess = await requireUnlocked();
  delete sess.secrets[id];
  await saveSecrets(sess);
  await setSession(sess);
  const list = (await profiles()).filter((p) => p.id !== id);
  const { activeId, perms = {} } = await getL(['activeId', 'perms']);
  for (const origin of Object.keys(perms)) {
    delete perms[origin][id];
    if (!Object.keys(perms[origin]).length) delete perms[origin];
  }
  await setL({ profiles: list, perms, activeId: activeId === id ? list[0]?.id || null : activeId });
  for (const a of await apps()) if (a.identityId === id) await removeApp({ id: a.id });
  return true;
}

async function revealSecret({ id, passphrase }) {
  await verifyPassphrase(passphrase);
  const sk = await secretFor(id);
  return nsecEncode(bytesToHex(sk));
}

async function changePassphrase({ current, next }) {
  if (!next || next.length < 8) throw new Error('New passphrase needs at least 8 characters');
  const { vault } = await getL('vault');
  let data;
  try { ({ data } = await unlockVault(current, vault)); } catch { throw new Error('wrong passphrase'); }
  const { box, keyHex } = await createVault(next, data);
  await setL({ vault: box });
  await setSession({ keyHex, secrets: data.secrets || {}, lastActive: Date.now() });
  return true;
}


// ---------- profile pictures (kind 0 + Blossom) ----------
const PROFILE_RELAYS = ['wss://purplepag.es', 'wss://relay.nostr.band'];
const DEFAULT_BLOSSOM = ['https://blossom.primal.net', 'https://nostr.download', 'https://24242.io'];
const safeUrl = (u) => { try { const x = new URL(String(u)); return x.protocol === 'https:' || (x.protocol === 'http:' && /^(127\.0\.0\.1|localhost)$/.test(x.hostname)) ? x.href : null; } catch { return null; } };

async function latest(pubkey, kind) {
  const s = await settings();
  const urls = [...new Set([...s.relays, ...(s.lookupRelays ?? PROFILE_RELAYS)])];
  const evs = await queryRelays(urls, [{ kinds: [kind], authors: [pubkey], limit: 2 }], { timeoutMs: 6000 });
  let best = null;
  for (const ev of evs) if (ev.pubkey === pubkey && ev.kind === kind && (!best || ev.created_at > best.created_at) && (await verifyEvent(ev))) best = ev;
  return best;
}
async function readProfile(pubkey) {
  const ev = await latest(pubkey, 0);
  if (!ev) return { found: false, meta: {} };
  let meta = {}; try { meta = JSON.parse(ev.content) || {}; } catch {}
  return { found: true, meta, createdAt: ev.created_at };
}

// Picks up existing profile pictures for identities that do not have one yet,
// and keeps every identity's profile banner (shown behind its card) current.
async function syncPictures({ ids, force = false } = {}) {
  const list = await profiles();
  let changed = 0;
  await Promise.all(list.filter((p) => !ids || ids.includes(p.id)).map(async (p) => {
    const { found, meta } = await readProfile(p.pubkey);
    if (!found) { if (!('banner' in p)) p.banner = null; return; }
    if (force || !p.picture) {
      const pic = safeUrl(meta.picture || meta.image);
      if (pic && pic !== p.picture) { p.picture = pic; changed++; }
    }
    const bn = safeUrl(meta.banner) || null;
    if (bn !== (p.banner || null)) { p.banner = bn; changed++; }
    const dn = String(meta.display_name || meta.displayName || meta.name || '').trim();
    if (dn) p.nostrName = dn.slice(0, 60);
  }));
  const fresh = await profiles();
  for (const f of fresh) { const u = list.find((x) => x.id === f.id); if (u) { f.picture = u.picture; f.banner = u.banner; f.nostrName = u.nostrName; } }
  await setL({ profiles: fresh });
  return { changed };
}

function b64ToBytes(b64) { const bin = atob(b64); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }

async function blossomServers(pubkey) {
  const ev = await latest(pubkey, 10063).catch(() => null);
  const mine = (ev?.tags || []).filter((t) => t[0] === 'server').map((t) => safeUrl(t[1])).filter(Boolean).map((u) => u.replace(/\/$/, ''));
  const s = await settings();
  return [...new Set([...mine, ...(s.blossomServers ?? DEFAULT_BLOSSOM)])];
}

// BUD-02 upload, authorised with a kind 24242 event signed by the identity itself.
async function uploadPicture({ id, data, mime = 'image/jpeg', publish = false }) {
  const sk = await secretFor(id);
  const list = await profiles();
  const p = list.find((x) => x.id === id);
  if (!p) throw new Error('unknown identity');
  const bytes = b64ToBytes(data);
  if (bytes.length > 2_000_000) throw new Error('That picture is too large');
  const hash = bytesToHex(await sha256(bytes));
  const now = Math.floor(Date.now() / 1000);
  const auth = await finalizeEvent({ kind: 24242, created_at: now, content: 'Upload profile picture', tags: [['t', 'upload'], ['x', hash], ['expiration', String(now + 300)]] }, sk);
  const header = `Nostr ${btoa(JSON.stringify(auth))}`;
  let url = null, used = null, lastErr = '';
  for (const server of await blossomServers(p.pubkey)) {
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 20000);
      const r = await fetch(`${server}/upload`, { method: 'PUT', body: bytes, headers: { Authorization: header, 'Content-Type': mime, 'X-SHA-256': hash }, signal: ctl.signal });
      clearTimeout(t);
      if (!r.ok) { lastErr = `${new URL(server).host} said ${r.status}${r.headers.get('x-reason') ? `: ${r.headers.get('x-reason')}` : ''}`; continue; }
      const desc = await r.json().catch(() => ({}));
      url = safeUrl(desc.url) || `${server}/${hash}`; used = server; break;
    } catch (e) { lastErr = `${new URL(server).host} did not respond`; }
  }
  if (!url) throw new Error(`Upload failed. ${lastErr}`.trim());
  const res = await setPicture({ id, url, publish });
  return { ...res, server: new URL(used).host };
}

async function setPicture({ id, url, publish = false }) {
  const clean = url ? safeUrl(url) : null;
  if (url && !clean) throw new Error('Use an https:// image link');
  const list = await profiles();
  const p = list.find((x) => x.id === id);
  if (!p) throw new Error('unknown identity');
  p.picture = clean || null;
  await setL({ profiles: list });
  let published = 0;
  if (publish) published = await publishPicture(p, clean);
  return { picture: p.picture, published };
}

// Updates only the picture in the identity's public kind 0, keeping every other field.
async function publishPicture(p, url) {
  const sk = await secretFor(p.id);
  const { found, meta } = await readProfile(p.pubkey);
  const next = { ...meta };
  if (url) next.picture = url; else delete next.picture;
  if (!found && !next.name) next.name = p.name;
  const ev = await finalizeEvent({ kind: 0, created_at: Math.floor(Date.now() / 1000), tags: [], content: JSON.stringify(next) }, sk);
  const s = await settings();
  const n = await publishRelays([...new Set([...s.relays, ...(s.lookupRelays ?? PROFILE_RELAYS)])], ev);
  if (!n) throw new Error('Saved here, but no relay accepted the profile update');
  return n;
}

// ---------- NIP-07 ----------
const NEEDS_SECRET = new Set(['signEvent', 'nip04.encrypt', 'nip04.decrypt', 'nip44.encrypt', 'nip44.decrypt']);
const METHODS = new Set(['getPublicKey', 'getRelays', ...NEEDS_SECRET]);

function permKey(method, params) {
  if (method === 'signEvent') return `signEvent:${params?.event?.kind}`;
  return method;
}

async function policyFor(origin, identityId, key) {
  const { perms = {} } = await getL('perms');
  return perms[origin]?.[identityId]?.[key] || null;
}

async function setPolicy(origin, identityId, key, value) {
  const { perms = {} } = await getL('perms');
  perms[origin] ??= {};
  perms[origin][identityId] ??= {};
  perms[origin][identityId][key] = value;
  await setL({ perms });
}

async function perform(method, params, profile) {
  if (method === 'getPublicKey') return profile.pubkey;
  const sk = await secretFor(profile.id);
  const peer = () => {
    const pk = String(params?.pubkey || '').toLowerCase();
    if (!isValidPublicKey(pk)) throw new Error('invalid pubkey');
    return hexToBytes(pk);
  };
  switch (method) {
    case 'signEvent': return finalizeEvent(params.event, sk);
    case 'nip04.encrypt': return nip04.encrypt(sk, peer(), String(params.plaintext));
    case 'nip04.decrypt': return nip04.decrypt(sk, peer(), String(params.ciphertext));
    case 'nip44.encrypt': return nip44.encrypt(String(params.plaintext), await nip44.getConversationKey(sk, peer()));
    case 'nip44.decrypt': return nip44.decrypt(String(params.ciphertext), await nip44.getConversationKey(sk, peer()));
    default: throw new Error('unsupported method');
  }
}

const pending = new Map(); // id -> { origin, method, params, key, identityId, resolve, reject, createdAt }
let promptWindowId = null;

async function openPrompt() {
  if (promptWindowId != null) {
    try { await ext.windows.update(promptWindowId, { focused: true }); return; } catch { promptWindowId = null; }
  }
  const w = await ext.windows.create({ url: ext.runtime.getURL('prompt.html'), type: 'popup', width: 400, height: 680, focused: true });
  promptWindowId = w.id;
}

ext.windows.onRemoved.addListener((wid) => {
  if (wid !== promptWindowId) return;
  promptWindowId = null;
  for (const [id, p] of pending) { p.reject(new Error('User closed the prompt')); pending.delete(id); }
});

function notifyPromptChanged() {
  ext.runtime.sendMessage({ type: 'prompt:changed' }).catch(() => {});
  if (pending.size === 0 && promptWindowId != null) {
    const wid = promptWindowId;
    promptWindowId = null;
    setTimeout(() => ext.windows.remove(wid).catch(() => {}), 650); // let the stamp animation play
  }
}

async function drainPending() {
  const sess = await getSession();
  for (const [id, p] of [...pending]) {
    const policy = await policyFor(p.origin, p.identityId, p.key);
    if (policy === 'deny') { p.reject(new Error('Rejected')); pending.delete(id); continue; }
    if (policy === 'allow' && (sess || !NEEDS_SECRET.has(p.method))) {
      pending.delete(id);
      run(p);
    }
  }
  notifyPromptChanged();
}

async function run(p) {
  try {
    const list = await profiles();
    const profile = list.find((x) => x.id === p.identityId);
    if (!profile) throw new Error('identity removed');
    p.resolve(await perform(p.method, p.params, profile));
    await touch();
  } catch (e) {
    p.reject(e);
  }
}

async function handleNip07(msg, sender) {
  const method = msg.method;
  if (!METHODS.has(method)) throw new Error('unsupported method');
  const origin = senderOrigin(sender);
  if (!origin) throw new Error('unknown origin');
  if (method === 'getRelays') {
    const s = await settings();
    return Object.fromEntries(s.relays.map((r) => [r, { read: true, write: true }]));
  }
  const profile = await activeProfile();
  if (!profile) {
    ext.tabs.create({ url: ext.runtime.getURL('popup.html?tab=1') });
    throw new Error('Plebeian Signer has no keys yet');
  }
  return authorize(origin, profile, method, msg.params);
}

// One approval path for websites and connected apps: stored policy first, otherwise the approval window.
const MAX_WAITING_PER_ORIGIN = 20;
async function authorize(origin, profile, method, params) {
  const key = permKey(method, params);
  const policy = await policyFor(origin, profile.id, key);
  if (policy === 'deny') throw new Error('Rejected');
  const sess = await getSession();
  if (policy === 'allow' && (sess || !NEEDS_SECRET.has(method))) {
    const result = await perform(method, params, profile);
    await touch();
    return result;
  }
  if ([...pending.values()].filter((p) => p.origin === origin).length >= MAX_WAITING_PER_ORIGIN) throw new Error('Too many requests waiting');
  return new Promise((resolve, reject) => {
    const id = bytesToHex(randomBytes(8));
    pending.set(id, { id, origin, method, params, key, identityId: profile.id, resolve, reject, createdAt: Date.now() });
    openPrompt();
    notifyPromptChanged();
  });
}

function senderOrigin(sender) {
  try { return sender.origin && sender.origin !== 'null' ? sender.origin : new URL(sender.url).origin; } catch { return null; }
}

async function promptList() {
  const list = await profiles();
  const sess = await getSession();
  const appsById = Object.fromEntries((await apps()).map((a) => [appOrigin(a), a]));
  // Names and lot titles we already know, so the approval window can say "Kiln & Coin", not an npub.
  const { lookupCache = {} } = await getL('lookupCache');
  const names = { ...(lookupCache.names || {}) };
  for (const x of list) if (x.name) names[x.pubkey] = x.name;
  const titles = { ...(lookupCache.titles || {}) };
  const wanted = new Set(), coords = new Set();
  for (const p of pending.values()) {
    if (p.params?.pubkey) wanted.add(p.params.pubkey);
    for (const t of p.params?.event?.tags || []) {
      if (t[0] === 'p') wanted.add(t[1]);
      if (t[0] === 'a' && String(t[1]).startsWith('1440:')) { coords.add(t[1]); wanted.add(String(t[1]).split(':')[1]); }
    }
  }
  return {
    names: Object.fromEntries([...wanted].filter((k) => names[k]).map((k) => [k, names[k]])),
    titles: Object.fromEntries([...coords].filter((k) => titles[k]).map((k) => [k, titles[k]])),
    locked: !sess,
    items: [...pending.values()].map((p) => ({
      id: p.id, origin: p.origin, method: p.method, key: p.key,
      app: appsById[p.origin] ? { name: appsById[p.origin].name || 'Connected app', url: appsById[p.origin].url || '' } : null,
      needsSecret: NEEDS_SECRET.has(p.method),
      event: p.method === 'signEvent' ? p.params?.event : undefined,
      peer: p.params?.pubkey,
      plaintext: /encrypt$/.test(p.method) ? String(p.params?.plaintext ?? '').slice(0, 2000) : undefined,
      identity: list.find((x) => x.id === p.identityId) || null,
    })),
  };
}

async function promptDecide({ id, decision }) {
  const p = pending.get(id);
  if (!p) return false;
  if (decision === 'reject' || decision === 'never') {
    if (decision === 'never') await setPolicy(p.origin, p.identityId, p.key, 'deny');
    pending.delete(id);
    p.reject(new Error('Rejected'));
    if (decision === 'never') await drainPending(); else notifyPromptChanged();
    return true;
  }
  if (NEEDS_SECRET.has(p.method) && !(await getSession())) throw new Error('locked');
  if (decision === 'always') await setPolicy(p.origin, p.identityId, p.key, 'allow');
  pending.delete(id);
  await run(p);
  if (decision === 'always') await drainPending(); else notifyPromptChanged();
  return true;
}

// ---------- order notifications ----------
let polling = null;
function poll(opts) {
  if (!polling) polling = doPoll(opts).finally(() => { polling = null; });
  return polling;
}

async function unwrapGift(wrap, sk) {
  const seal = JSON.parse(await nip44.decrypt(wrap.content, await nip44.getConversationKey(sk, hexToBytes(wrap.pubkey))));
  if (seal.kind !== 13 || !(await verifyEvent(seal))) throw new Error('bad seal');
  const rumor = JSON.parse(await nip44.decrypt(seal.content, await nip44.getConversationKey(sk, hexToBytes(seal.pubkey))));
  if (rumor.pubkey !== seal.pubkey) throw new Error('rumor author mismatch');
  rumor._wrapped = true;
  if (!rumor.id) rumor.id = wrap.id;
  return rumor;
}

async function lookupContext(events, s, cache) {
  const names = cache.names || {};
  const products = cache.products || {};
  const authors = [...new Set(events.map((e) => e.pubkey))].filter((pk) => !names[pk]);
  const refs = [...new Set(events.flatMap((e) => (e.tags || []).filter((t) => t[0] === 'item').map((t) => t[1])))]
    .filter((r) => r && !products[r] && r.startsWith('30402:'));
  const filters = [];
  if (authors.length) filters.push({ kinds: [0], authors });
  for (const r of refs.slice(0, 20)) {
    const [, pk, ...d] = r.split(':');
    filters.push({ kinds: [30402], authors: [pk], '#d': [d.join(':')], limit: 1 });
  }
  if (filters.length) {
    const found = await queryRelays(s.relays, filters, { timeoutMs: 5000 });
    for (const ev of found) {
      if (ev.kind === 0) {
        try { const m = JSON.parse(ev.content); const n = m.display_name || m.displayName || m.name; if (n) names[ev.pubkey] = String(n).slice(0, 40); } catch {}
      } else if (ev.kind === 30402) {
        const d = ev.tags.find((t) => t[0] === 'd')?.[1];
        const title = ev.tags.find((t) => t[0] === 'title')?.[1];
        if (d && title) products[`30402:${ev.pubkey}:${d}`] = title.slice(0, 60);
      }
    }
  }
  return { names, products };
}

// Your own bids and lots (last 14 days), then what happened to them: refunds, results, new bids
// and anyone bidding over you. Validator receipts name the bid in a `bid` tag.
async function auctionEvents(list, relays, since, cache) {
  const pubkeys = list.map((p) => p.pubkey);
  const horizon = Math.floor(Date.now() / 1000) - 14 * 86400;
  const mine = await queryRelays(relays, [
    { kinds: [KIND_BID], authors: pubkeys, since: horizon, limit: 500 },
    { kinds: [KIND_LOT], authors: pubkeys, since: horizon, limit: 200 },
  ]);
  const verified = [];
  for (const ev of mine) if (await verifyEvent(ev)) verified.push(ev);
  const byId = {};
  for (const pk of pubkeys) byId[pk] = bidContext(pk, verified.filter((e) => e.kind === KIND_BID), verified.filter((e) => e.kind === KIND_LOT));
  const myBidIds = [...new Set(Object.values(byId).flatMap((c) => [...c.myBids.keys()]))];
  const myLots = [...new Set(Object.values(byId).flatMap((c) => [...c.myLots]))];
  const bidLots = [...new Set(Object.values(byId).flatMap((c) => [...c.myTop.keys()]))];
  const titles = { ...(cache.titles || {}) };
  for (const ev of verified.filter((e) => e.kind === KIND_LOT)) {
    const d = ev.tags.find((t) => t[0] === 'd')?.[1]; const t = lotTitle(ev);
    if (d && t) titles[`1440:${ev.pubkey}:${d}`] = t;
  }
  if (!myBidIds.length && !myLots.length) return { events: [], byId, bids: new Map(), titles, people: [] };
  const sinceQ = since - 120;
  const filters = [];
  const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
  // Receipts are looked up over the whole window: a late or re-sent receipt still lands, once.
  for (const ids of chunk(myBidIds, 100)) filters.push({ kinds: [KIND_REFUND, KIND_VERDICT], '#bid': ids, since: horizon });
  for (const lots of chunk([...new Set([...myLots, ...bidLots])], 50)) filters.push({ kinds: [KIND_BID], '#a': lots, since: sinceQ });
  for (const lots of chunk(myLots, 50)) filters.push({ kinds: [KIND_VERDICT], '#auction': lots, since: sinceQ });
  const missing = bidLots.filter((c) => !titles[c]).slice(0, 20);
  for (const c of missing) { const l = lotRef(c); filters.push({ kinds: [KIND_LOT], authors: [l.seller], '#d': [l.d], limit: 1 }); }
  const found = await queryRelays(relays, filters);
  const events = [];
  const bids = new Map();
  for (const ev of found) {
    if (!(await verifyEvent(ev))) continue;
    if (ev.kind === KIND_LOT) {
      const d = ev.tags.find((t) => t[0] === 'd')?.[1]; const t = lotTitle(ev);
      if (d && t) titles[`1440:${ev.pubkey}:${d}`] = t;
      continue;
    }
    if (ev.kind === KIND_BID) { const b = bidInfo(ev); if (b) bids.set(b.id, b); }
    events.push(ev);
  }
  events.sort((a, b) => a.created_at - b.created_at);
  const people = events.filter((e) => e.kind === KIND_BID);
  return { events, byId, bids, titles, people };
}

async function doPoll({ silent = false } = {}) {
  const list = await profiles();
  if (!list.length) return { added: 0 };
  const s = await settings();
  const sess = await getSession();
  const now = Math.floor(Date.now() / 1000);
  const { notifState = {}, feed = [], lookupCache = {} } = await getL(['notifState', 'feed', 'lookupCache']);
  const firstRun = !notifState.since;
  const since = notifState.since || now - 14 * 86400;
  const wrapSince = notifState.wrapSince || now - 14 * 86400;
  const pubkeys = list.map((p) => p.pubkey);
  const filters = [{ kinds: [KIND_ORDER, KIND_RECEIPT, KIND_GENERAL], '#p': pubkeys, since: since - 120 }];
  if (sess) filters.push({ kinds: [KIND_GIFT_WRAP], '#p': pubkeys, since: wrapSince - 2 * 86400 - 120 });

  const relays = await readRelays(s);
  const marketUrl = await linkBase(s);
  const events = await queryRelays(relays, filters);
  const seen = new Set(notifState.seen || []);
  const fresh = [];
  for (const ev of events) {
    if (seen.has(ev.id)) continue;
    seen.add(ev.id);
    if (!(await verifyEvent(ev))) continue;
    if (ev.kind === KIND_GIFT_WRAP) {
      const target = list.find((p) => ev.tags.some((t) => t[0] === 'p' && t[1] === p.pubkey));
      if (!target || !sess?.secrets[target.id]) continue;
      try { fresh.push({ ev: await unwrapGift(ev, hexToBytes(sess.secrets[target.id])), wrapId: ev.id }); } catch {}
    } else {
      fresh.push({ ev });
    }
  }

  const auction = await auctionEvents(list, relays, since, lookupCache);
  const ctxCache = fresh.length || auction.events.length
    ? await lookupContext([...fresh.map((f) => f.ev), ...auction.people], { ...s, relays }, lookupCache) : lookupCache;
  ctxCache.titles = Object.fromEntries(Object.entries(auction.titles).slice(-300));
  const feedIds = new Set(feed.map((f) => f.id));
  const added = [];
  for (const p of list) {
    const ctx = { ...auction.byId[p.pubkey], bids: auction.bids, titles: auction.titles, names: ctxCache.names, marketUrl };
    for (const ev of auction.events) {
      if (seen.has(ev.id)) continue;
      const c = classifyAuction(ev, p.pubkey, ctx);
      if (!c) continue;
      const id = c.key + p.id;
      if (feedIds.has(id)) continue;
      feedIds.add(id);
      const { key, ...item } = c;
      added.push({ ...item, id, ts: ev.created_at || now, identityId: p.id, read: firstRun });
    }
  }
  for (const ev of auction.events) seen.add(ev.id);
  const paired = Object.values(await nodes()).filter((x) => !x.removed);
  for (const { ev } of fresh) {
    for (const p of list) {
      const c = classifyNode(ev, p.pubkey, paired) || classify(ev, p.pubkey, { ...ctxCache, marketUrl });
      if (!c || feedIds.has(ev.id + p.id)) continue;
      feedIds.add(ev.id + p.id);
      added.push({ ...c, id: ev.id + p.id, ts: ev.created_at || now, identityId: p.id, read: firstRun });
    }
  }
  const merged = [...added, ...feed.map(migrateItem)].sort((a, b) => b.ts - a.ts);
  // A "resolved" DM closes the node alert it answers; it arrives read, so the badge only counts problems.
  for (const item of added.filter((a) => a.category === 'node')) {
    if (item.state === 'resolved') { item.read = true; settleNodeAlerts(merged, item); }
  }
  const nextFeed = merged.slice(0, 150);
  const seenArr = [...seen].slice(-3000);
  await setL({
    feed: nextFeed,
    lookupCache: ctxCache,
    notifState: { since: now, wrapSince: sess ? now : wrapSince, seen: seenArr, lastPoll: Date.now() },
  });

  if (!firstRun && !silent && s.osNotifications) {
    for (const item of added.filter((a) => s.notify[a.category] !== false && !a.read).slice(0, 5)) {
      const who = list.length > 1 ? ` (${list.find((p) => p.id === item.identityId)?.name})` : '';
      ext.notifications.create(item.id, {
        type: 'basic', iconUrl: ext.runtime.getURL('icons/icon-128.png'),
        title: item.title + who, message: item.body || '',
      }).catch(() => {});
    }
  }
  await updateBadge();
  if (added.length) ext.runtime.sendMessage({ type: 'feed:changed' }).catch(() => {});
  // Alerts read on the node (or another browser) turn read here too.
  await syncMarks().catch(() => 0);
  return { added: added.length };
}

async function updateBadge() {
  const { feed = [] } = await getL('feed');
  const s = await settings();
  const n = feed.filter((f) => !f.read && s.notify[f.category] !== false).length;
  await ext.action.setBadgeBackgroundColor({ color: '#ff3eb5' });
  if (ext.action.setBadgeTextColor) ext.action.setBadgeTextColor({ color: '#ffffff' }).catch?.(() => {});
  await ext.action.setBadgeText({ text: n ? (n > 99 ? '99+' : String(n)) : '' });
}

async function markRead(ids) {
  const { feed = [], readMarks = {} } = await getL(['feed', 'readMarks']);
  const now = [];
  for (const f of feed) if ((!ids || ids.includes(f.id)) && !f.read) { f.read = true; now.push(f); }
  RM.raiseFor(now, readMarks);
  await setL({ feed, readMarks });
  await updateBadge();
  if (now.length) syncMarks().catch(() => {});
  return true;
}

// ---------- read marks shared with the node (Kobo ADR-0073) ----------
// Each unlocked key reads its encrypted kind-30078 blob, merges it into its local marks (max per stream),
// marks matching alerts read, and publishes a merged blob only when this signer raised something.
let syncing = null;
function syncMarks() {
  if (!syncing) syncing = doSyncMarks().finally(() => { syncing = null; });
  return syncing;
}
async function doSyncMarks() {
  const sess = await getSession();
  if (!sess) return 0;
  const list = await profiles();
  const relays = await readRelays(await settings());
  const { readMarks = {}, marksShared = {} } = await getL(['readMarks', 'marksShared']);
  for (const p of list) {
    const hex = sess.secrets?.[p.id];
    if (!hex) continue;
    try {
      const sk = hexToBytes(hex);
      const ck = await nip44.getConversationKey(sk, hexToBytes(p.pubkey));
      let remote = {}, newest = 0;
      for (const ev of await queryRelays(relays, [RM.filter(p.pubkey)], { timeoutMs: 5000 })) {
        if (ev.pubkey !== p.pubkey || ev.kind !== RM.READ_MARKS_KIND || !(await verifyEvent(ev))) continue;
        try { remote = RM.merge(remote, RM.decode(await nip44.decrypt(ev.content, ck))); } catch { continue; }
        newest = Math.max(newest, ev.created_at || 0);
      }
      const mine = RM.merge(readMarks[p.id], remote);
      readMarks[p.id] = mine;
      if (RM.raises(mine, remote)) {
        const created = Math.max(Math.floor(Date.now() / 1000), newest + 1);
        const ev = await finalizeEvent(RM.template(await nip44.encrypt(RM.encode(mine), ck), created), sk);
        const res = await publishRelays(relays, ev, { timeoutMs: 6000 });
        if (res > 0) marksShared[p.id] = { at: created };
      }
    } catch {}
  }
  const { feed = [] } = await getL('feed');
  const changed = RM.applyMarks(feed, readMarks);
  await setL(changed ? { feed, readMarks, marksShared } : { readMarks, marksShared });
  if (changed) {
    await updateBadge();
    ext.runtime.sendMessage({ type: 'feed:changed' }).catch(() => {});
  }
  return changed;
}

ext.notifications.onClicked.addListener(async (nid) => {
  const { feed = [] } = await getL('feed');
  const item = feed.find((f) => f.id === nid);
  if (item?.url) ext.tabs.create({ url: item.url });
  await markRead([nid]);
  ext.notifications.clear(nid);
});


// ---------- connected apps (NIP-46 remote signing, docs/ADR-0001-connect-an-app.md) ----------
// Each app gets its own connection key. Requests arrive over the app's relays as kind 24133 events, go through the
// same approvals as websites (origin `app:<id>`), and are answered on the same relays.
async function apps() { return (await getL('apps')).apps || []; }
async function saveApps(list) { await setL({ apps: list }); }
const appOrigin = (a) => `app:${a.id}`;
const nowS = () => Math.floor(Date.now() / 1000);
const BUNKER_TTL_MS = 10 * 60_000;

const links = new Map(); // relay url -> { ws, open, retry, timer }
const SUB = 'ps-apps';
let keepalive = null;

function appFilter(list) {
  return { kinds: [N46.KIND_NIP46], '#p': list.map((a) => a.signerPk), since: nowS() - N46.MAX_AGE_S };
}

async function ensureLinks() {
  const list = (await apps()).filter((a) => !a.pending || Date.now() - a.createdAt < BUNKER_TTL_MS);
  const want = new Set(list.flatMap((a) => a.relays));
  for (const [url, l] of links) if (!want.has(url)) { l.closing = true; clearTimeout(l.timer); try { l.ws.close(); } catch {} links.delete(url); }
  for (const url of want) {
    const l = links.get(url);
    if (!l) openLink(url);
    else if (l.open) l.ws.send(JSON.stringify(['REQ', SUB, appFilter(list.filter((a) => a.relays.includes(url)))]));
  }
  if (want.size && !keepalive) keepalive = setInterval(pingLinks, 20_000);
  if (!want.size && keepalive) { clearInterval(keepalive); keepalive = null; }
}

// Chrome keeps the background worker alive while WebSocket messages flow; refreshing the subscription is the message.
async function pingLinks() {
  const list = await apps();
  for (const [url, l] of links) if (l.open) { try { l.ws.send(JSON.stringify(['REQ', SUB, appFilter(list.filter((a) => a.relays.includes(url)))])); } catch {} }
}

function openLink(url) {
  const l = { ws: null, open: false, retry: links.get(url)?.retry || 0, timer: null, closing: false };
  links.set(url, l);
  try { l.ws = new WebSocket(url); } catch { return scheduleRetry(url, l); }
  l.ws.onopen = async () => {
    l.open = true; l.retry = 0;
    const list = (await apps()).filter((a) => a.relays.includes(url));
    if (list.length) l.ws.send(JSON.stringify(['REQ', SUB, appFilter(list)]));
  };
  l.ws.onmessage = (m) => {
    let msg; try { msg = JSON.parse(m.data); } catch { return; }
    if (msg[0] === 'EVENT' && msg[1] === SUB && msg[2]) onAppEvent(msg[2]).catch(() => {});
  };
  l.ws.onclose = () => { l.open = false; if (!l.closing && links.get(url) === l) scheduleRetry(url, l); };
  l.ws.onerror = () => {};
}

function scheduleRetry(url, l) {
  l.retry = Math.min(l.retry + 1, 6);
  l.timer = setTimeout(() => { if (links.get(url) === l) openLink(url); }, 1000 * 2 ** l.retry);
}

// Each request is answered once, even if several relays (or a restarted worker) deliver it again.
const handled = new Set();
async function seenBefore(id) {
  if (handled.has(id)) return true;
  handled.add(id);
  const { appSeen = [] } = await session.get('appSeen');
  if (appSeen.includes(id)) return true;
  await session.set({ appSeen: [...appSeen.slice(-300), id] });
  return false;
}

async function onAppEvent(ev) {
  if (ev?.kind !== N46.KIND_NIP46 || typeof ev.content !== 'string' || ev.content.length > 200_000) return;
  if (nowS() - ev.created_at > N46.MAX_AGE_S) return;
  const to = ev.tags?.find((t) => t[0] === 'p')?.[1];
  let list = await apps();
  let app = list.find((a) => a.signerPk === to);
  if (!app) return;
  if (app.clientPubkey && ev.pubkey !== app.clientPubkey) return;
  if (await seenBefore(ev.id)) return;
  if (!(await verifyEvent(ev))) return;
  const sk = hexToBytes(app.signerSk), peer = hexToBytes(ev.pubkey);
  const legacy = N46.isNip04(ev.content);
  let body;
  try { body = legacy ? await nip04.decrypt(sk, peer, ev.content) : await nip44.decrypt(ev.content, await nip44.getConversationKey(sk, peer)); } catch { return; }
  const req = N46.readRequest(body);
  if (!req) return;

  if (!app.clientPubkey) {
    // A bunker:// link waiting for its app: only a connect with the one-time secret binds it.
    if (req.method !== 'connect' || !app.secret || req.params[1] !== app.secret || Date.now() - app.createdAt > BUNKER_TTL_MS) return;
    const meta = N46.clientMeta(req.params[3]);
    list = await apps();
    app = list.find((a) => a.id === app.id);
    if (!app || app.clientPubkey) return;
    Object.assign(app, { clientPubkey: ev.pubkey, secret: null, pending: false, name: app.name || meta.name || 'Connected app', url: app.url || meta.url, lastUsed: Date.now() });
    await saveApps(list);
    await setPolicy(appOrigin(app), app.identityId, 'getPublicKey', 'allow');
    ext.runtime.sendMessage({ type: 'apps:changed' }).catch(() => {});
    return replyApp(app, req.id, 'ack', null, legacy);
  }

  let mapped;
  try { mapped = N46.mapRequest(req.method, req.params); } catch (e) { return replyApp(app, req.id, null, e.message, legacy); }
  if ('local' in mapped) {
    await replyApp(app, req.id, mapped.local, null, legacy);
    if (mapped.logout) await removeApp({ id: app.id });
    return;
  }
  if (mapped.relays) {
    const s = await settings();
    return replyApp(app, req.id, JSON.stringify(Object.fromEntries(s.relays.map((r) => [r, { read: true, write: true }]))), null, legacy);
  }
  const profile = (await profiles()).find((p) => p.id === app.identityId);
  if (!profile) return replyApp(app, req.id, null, 'identity removed', legacy);
  touchApp(app.id);
  try {
    const value = await authorize(appOrigin(app), profile, mapped.nip07, mapped.params);
    await replyApp(app, req.id, N46.resultString(mapped.nip07, value), null, legacy);
  } catch (e) {
    await replyApp(app, req.id, null, e?.message || 'Rejected', legacy);
  }
}

async function touchApp(id) {
  const list = await apps();
  const a = list.find((x) => x.id === id);
  if (a) { a.lastUsed = Date.now(); await saveApps(list); }
}

async function replyApp(app, reqId, result, error, legacy = false) {
  const sk = hexToBytes(app.signerSk), peer = hexToBytes(app.clientPubkey);
  const body = JSON.stringify(error ? { id: reqId, result: result ?? '', error } : { id: reqId, result });
  const content = legacy ? await nip04.encrypt(sk, peer, body) : await nip44.encrypt(body, await nip44.getConversationKey(sk, peer));
  const ev = await finalizeEvent({ kind: N46.KIND_NIP46, created_at: nowS(), tags: [['p', app.clientPubkey]], content }, sk);
  return publishApp(app, ev);
}

async function publishApp(app, ev) {
  let sent = 0;
  const cold = [];
  for (const url of app.relays) {
    const l = links.get(url);
    if (l?.open) { try { l.ws.send(JSON.stringify(['EVENT', ev])); sent++; } catch { cold.push(url); } } else cold.push(url);
  }
  if (cold.length) sent += await publishRelays(cold, ev, { timeoutMs: 6000 });
  return sent;
}

async function connectApp({ uri, identityId }) {
  const link = N46.parseLink(uri);
  if (link.type !== 'nostrconnect') throw new Error('That\u2019s a bunker:// link, which goes into the app, not here');
  const profile = (await profiles()).find((p) => p.id === identityId) || (await activeProfile());
  if (!profile) throw new Error('Add a key first');
  const list = await apps();
  if (list.some((a) => a.clientPubkey === link.pubkey)) throw new Error('That app is already connected');
  const sk = generateSecretKey();
  const app = {
    id: bytesToHex(randomBytes(6)), clientPubkey: link.pubkey, signerSk: bytesToHex(sk), signerPk: bytesToHex(getPublicKey(sk)),
    relays: link.relays, identityId: profile.id, name: link.name || 'Connected app', url: link.url, perms: link.perms,
    createdAt: Date.now(), lastUsed: Date.now(), pending: false, secret: null,
  };
  await saveApps([...list, app]);
  await setPolicy(appOrigin(app), profile.id, 'getPublicKey', 'allow');
  await ensureLinks();
  // The connect answer goes to the app with its own secret as the result; the app checks it before trusting us.
  const sent = await replyApp(app, bytesToHex(randomBytes(8)), link.secret);
  if (!sent) {
    await removeApp({ id: app.id });
    throw new Error('None of the app\u2019s relays answered. Check your connection and try again.');
  }
  return publicApp(app);
}

async function bunkerApp({ identityId }) {
  const profile = (await profiles()).find((p) => p.id === identityId) || (await activeProfile());
  if (!profile) throw new Error('Add a key first');
  const s = await settings();
  const relays = s.relays.map(N46.cleanRelay).filter(Boolean).slice(0, 3);
  if (!relays.length) throw new Error('Add a wss:// relay in Settings first');
  const list = (await apps()).filter((a) => !(a.pending && Date.now() - a.createdAt > BUNKER_TTL_MS));
  const sk = generateSecretKey();
  const app = {
    id: bytesToHex(randomBytes(6)), clientPubkey: null, signerSk: bytesToHex(sk), signerPk: bytesToHex(getPublicKey(sk)),
    relays, identityId: profile.id, name: '', url: '', perms: [], createdAt: Date.now(), lastUsed: 0, pending: true, secret: bytesToHex(randomBytes(12)),
  };
  await saveApps([...list, app]);
  await ensureLinks();
  return { ...publicApp(app), link: N46.bunkerLink(app.signerPk, relays, app.secret) };
}

async function removeApp({ id }) {
  const list = await apps();
  const a = list.find((x) => x.id === id);
  await saveApps(list.filter((x) => x.id !== id));
  if (a) {
    const { perms = {} } = await getL('perms');
    delete perms[appOrigin(a)];
    await setL({ perms });
    for (const [pid, p] of [...pending]) if (p.origin === appOrigin(a)) { pending.delete(pid); p.reject(new Error('Disconnected')); }
    notifyPromptChanged();
  }
  await ensureLinks();
  ext.runtime.sendMessage({ type: 'apps:changed' }).catch(() => {});
  return true;
}

function publicApp(a) {
  const live = a.relays.filter((u) => links.get(u)?.open).length;
  return {
    id: a.id, origin: appOrigin(a), name: a.name, url: a.url, identityId: a.identityId, relays: a.relays, perms: a.perms || [],
    createdAt: a.createdAt, lastUsed: a.lastUsed, pending: !!a.pending, expired: !!a.pending && Date.now() - a.createdAt > BUNKER_TTL_MS, live,
  };
}

async function appsList() {
  const list = await apps();
  const keep = list.filter((a) => !(a.pending && Date.now() - a.createdAt > BUNKER_TTL_MS));
  if (keep.length !== list.length) { await saveApps(keep); ensureLinks(); }
  return keep.filter((a) => !a.pending).map(publicApp);
}

// ---------- alarms ----------
async function scheduleAlarms() {
  const s = await settings();
  await ext.alarms.create('poll', { periodInMinutes: Math.max(1, Number(s.pollMin) || 1), delayInMinutes: 0.1 });
  await ext.alarms.create('autolock', { periodInMinutes: 1 });
  await ext.alarms.create('apps', { periodInMinutes: 1 });
}

ext.alarms.onAlarm.addListener(async (a) => {
  if (a.name === 'poll') poll({}).catch(() => {});
  if (a.name === 'apps') ensureLinks().catch(() => {});
  if (a.name === 'autolock') {
    const s = await settings();
    const sess = await getSession();
    if (sess && s.autoLockMin > 0 && Date.now() - (sess.lastActive || 0) > s.autoLockMin * 60_000) await lock();
  }
});

ext.runtime.onInstalled.addListener(async ({ reason }) => {
  await scheduleAlarms();
  if (reason === 'install') ext.tabs.create({ url: ext.runtime.getURL('popup.html?tab=1') });
});
ext.runtime.onStartup?.addListener(scheduleAlarms);

// ---------- message router ----------
const isExtensionPage = (sender) => sender.id === ext.runtime.id && String(sender.url || '').startsWith(ext.runtime.getURL(''));

const UI = {
  async state() {
    const [{ vault, activeId }, list, sess, s] = [await getL(['vault', 'activeId']), await profiles(), await getSession(), await settings()];
    return { setUp: !!vault, locked: !sess, profiles: list, activeId: activeId || list[0]?.id || null, settings: s };
  },
  setup: ({ passphrase }) => setup(passphrase),
  unlock: ({ passphrase }) => unlock(passphrase),
  lock,
  addIdentity,
  updateIdentity,
  deleteIdentity,
  revealSecret,
  changePassphrase,
  async setActive({ id }) { await setL({ activeId: id }); return true; },
  async feed() { return ((await getL('feed')).feed || []).map(migrateItem); },
  async nodes() { return Object.values(await nodes()).filter((x) => !x.removed); },
  async removeNode({ origin }) { const all = await nodes(); if (all[origin]) all[origin].removed = true; await setL({ nodes: all }); return true; },
  markRead: ({ ids }) => markRead(ids),
  async clearFeed() { await setL({ feed: [] }); await updateBadge(); return true; },
  checkNow: () => poll({}),
  async perms() { return (await getL('perms')).perms || {}; },
  async revoke({ origin, identityId, key }) {
    const { perms = {} } = await getL('perms');
    if (key) delete perms[origin]?.[identityId]?.[key];
    else if (identityId) delete perms[origin]?.[identityId];
    else delete perms[origin];
    for (const o of Object.keys(perms)) {
      for (const i of Object.keys(perms[o])) if (!Object.keys(perms[o][i]).length) delete perms[o][i];
      if (!Object.keys(perms[o]).length) delete perms[o];
    }
    await setL({ perms });
    return true;
  },
  async saveSettings({ patch }) {
    const s = await settings();
    const next = { ...s, ...patch, notify: { ...s.notify, ...(patch.notify || {}) } };
    next.relays = (next.relays || []).map((r) => String(r).trim()).filter((r) => /^wss?:\/\//.test(r));
    if (!next.relays.length) next.relays = DEFAULT_SETTINGS.relays;
    await setL({ settings: next });
    await scheduleAlarms();
    await updateBadge();
    return next;
  },
  promptList,
  promptDecide,
  apps: appsList,
  connectApp,
  bunkerApp,
  removeApp,
  async bunkerStatus({ id }) { const a = (await apps()).find((x) => x.id === id); return a ? { connected: !a.pending, name: a.name } : { gone: true }; },
  touch,
  syncPictures,
  // Called when the popup opens: refreshes banners and pictures at most every 10 minutes,
  // or straight away when an identity has never been checked for a banner.
  async syncProfiles() {
    const { profileSyncAt = 0 } = await getL('profileSyncAt');
    const unchecked = (await profiles()).some((p) => !('banner' in p));
    if (!unchecked && Date.now() - profileSyncAt < 600_000) return { changed: 0 };
    await setL({ profileSyncAt: Date.now() });
    return syncPictures();
  },
  uploadPicture,
  setPicture,
};

ext.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (msg?.type === 'nip07') {
      if (!sender.tab) throw new Error('bad sender');
      const r = await handleNip07(msg, sender);
      if (msg.method === 'getPublicKey') loginOrigins.add(senderOrigin(sender));
      return r;
    }
    if (msg?.type === 'node') {
      if (!sender.tab) throw new Error('bad sender');
      const origin = senderOrigin(sender);
      if (!origin || !/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(origin)) throw new Error('not a node');
      return pairNode(origin, msg.config);
    }
    if (msg?.type === 'ui') {
      if (!isExtensionPage(sender)) throw new Error('forbidden');
      const fn = UI[msg.action];
      if (!fn) throw new Error('unknown action');
      return fn(msg.payload || {});
    }
    return undefined;
  })().then(
    (result) => sendResponse({ ok: true, result }),
    (e) => sendResponse({ ok: false, error: e?.message || String(e) }),
  );
  return true;
});

scheduleAlarms();
updateBadge();
ensureLinks().catch(() => {});
