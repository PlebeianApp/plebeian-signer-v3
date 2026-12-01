// Read marks shared with the Plebeian node (Reckless ADR-0073).
// One kind-30078 event per key, d = plebeian:read-marks, NIP-44 encrypted to yourself:
// {"v":1,"marks":{"<stream>":<unix seconds>}}. A mark only rises, so merging is a max per stream.
// Streams are the node's own scopes: orders, purchases, bid-updates, messages:<pubkey>,
// auction-bids:<lot>, auction-settlement:<lot>. A family mark (no ':') covers its whole family.

export const READ_MARKS_KIND = 30078;
export const READ_MARKS_D = 'plebeian:read-marks';
export const MAX_STREAMS = 400;

const ok = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;

export function merge(...maps) {
  const out = {};
  for (const m of maps) {
    if (!m || typeof m !== 'object') continue;
    for (const [k, v] of Object.entries(m)) {
      if (!k || !ok(v)) continue;
      const n = Math.floor(v);
      if (n > (out[k] || 0)) out[k] = n;
    }
  }
  return out;
}

export function cap(marks, max = MAX_STREAMS) {
  const all = Object.entries(marks);
  if (all.length <= max) return { ...marks };
  const fam = all.filter(([k]) => !k.includes(':'));
  const sub = all.filter(([k]) => k.includes(':')).sort((a, b) => b[1] - a[1]);
  return Object.fromEntries([...fam, ...sub.slice(0, Math.max(0, max - fam.length))]);
}

export const raises = (next, base) => Object.entries(next).some(([k, v]) => v > (base[k] || 0));

export const encode = (marks) => JSON.stringify({ v: 1, marks: cap(merge(marks)) });

export function decode(text) {
  try {
    const p = JSON.parse(text);
    return p && p.v === 1 && p.marks && typeof p.marks === 'object' ? merge(p.marks) : {};
  } catch { return {}; }
}

// The mark that decides an item: the higher of its stream's own mark and its family's mark.
export function markFor(marks, stream) {
  if (!stream || !marks) return 0;
  const i = stream.indexOf(':');
  return Math.max(marks[stream] || 0, i > 0 ? marks[stream.slice(0, i)] || 0 : 0);
}

// The node stream for a signer feed item.
export function streamOf(item) {
  if (!item) return null;
  if (item.stream) return item.stream;
  if (item.category === 'messages' && item.counterparty) return `messages:${item.counterparty}`;
  if (item.category === 'orders' || item.category === 'shipping') return item.role === 'purchase' ? 'purchases' : 'orders';
  if (item.category === 'bids') return 'bid-updates';
  if (item.category === 'auctions' && item.lot) return item.icon === 'gavel' ? `auction-bids:${item.lot}` : `auction-settlement:${item.lot}`;
  return null;
}

// Apply shared marks to a feed: an item at or before its stream's mark is read. Returns how many changed.
export function applyMarks(feed, marksByIdentity) {
  let changed = 0;
  for (const f of feed) {
    if (f.read) continue;
    const m = marksByIdentity[f.identityId];
    if (m && f.ts <= markFor(m, streamOf(f))) { f.read = true; changed++; }
  }
  return changed;
}

// Raise local marks for items the user just read: to the item's own time, never "now",
// so an alert the signer has not fetched yet stays unread on the node.
export function raiseFor(items, marksByIdentity) {
  const touched = new Set();
  for (const f of items) {
    const s = streamOf(f);
    if (!s || !ok(f.ts)) continue;
    const m = (marksByIdentity[f.identityId] ??= {});
    if (f.ts > (m[s] || 0)) { m[s] = Math.floor(f.ts); touched.add(f.identityId); }
  }
  return touched;
}

export const template = (content, created_at) => ({ kind: READ_MARKS_KIND, created_at, content, tags: [['d', READ_MARKS_D]] });
export const filter = (pubkey) => ({ kinds: [READ_MARKS_KIND], authors: [pubkey], '#d': [READ_MARKS_D], limit: 3 });
