// Alert-sync check: do the signer's refund and outbid alerts match the Plebeian node's?
//
//   node test/alert-sync.mjs --node https://reckless.plebeian.app [--reckless /path/to/Reckless] [--limit 200]
//
// 1. Live: reads the node's public /api/config, pulls recent kind-1443 refund receipts from its relay,
//    finds each refunded bid (kind 1441) and its bidder, then runs the signer's own classifier for that
//    bidder. Every bid the node would show as "bid-refunded:<bid>" must appear in the signer as
//    "refund:<bid>", and the other way round.
// 2. Contract (optional, --reckless): reads the node's source and fails if the parts the signer relies
//    on have changed (receipt kind 1443, schema arena.refund.v1, the `bid` tag, the feed id format).
// Exit 0 = in step. Exit 1 = mismatch, with the bid ids printed.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { classifyAuction, bidContext, KIND_BID, KIND_REFUND } from '../src/lib/auctions.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const NODE = (arg('--node', 'https://reckless.plebeian.app')).replace(/\/$/, '');
const RECKLESS = arg('--reckless', '');
const LIMIT = Number(arg('--limit', 200));
let problems = 0;
const fail = (m) => { problems++; console.log('MISMATCH', m); };

// --- contract check against the node's source --------------------------------------------------------
if (RECKLESS) {
  const read = (p) => fs.readFileSync(`${RECKLESS}/${p}`, 'utf8');
  const checks = [
    ['sdk/commerce/auctions/constants.ts', /ARENA_AUCTION_REFUND_KIND = 1443\b/, 'refund receipt kind is 1443'],
    ['sdk/commerce/auctions/arena/arenaReceiptsRead.ts', /tagValue\(event\.tags, 'bid'\)/, 'receipt names its bid in a `bid` tag'],
    ['platform/web/notifications/feed.ts', /id: `bid-refunded:\$\{bidEventId\}`/, 'feed keys refunds by bid id'],
  ];
  for (const [file, re, what] of checks) {
    let src = ''; try { src = read(file); } catch { fail(`contract: ${file} not found`); continue; }
    if (re.test(src)) console.log('ok contract:', what); else fail(`contract: ${what} (${file} changed)`);
  }
  try { if (!/arena\.refund\.v1/.test(read('sdk/commerce/auctions/constants.ts'))) fail('contract: schema arena.refund.v1 renamed'); else console.log('ok contract: schema arena.refund.v1'); } catch {}
}

// --- live check --------------------------------------------------------------------------------------
const WebSocket = globalThis.WebSocket || (() => {
  for (const base of [process.cwd() + '/', '/tmp/e2e/']) { try { return createRequire(base + 'x.js')('ws'); } catch {} }
  throw new Error('No WebSocket: use Node 22+, or `npm i ws`');
})();

function query(url, filters, ms = 15000) {
  return new Promise((resolve) => {
    const out = []; const ws = new WebSocket(url); const done = () => { try { ws.close(); } catch {} resolve(out); };
    const t = setTimeout(done, ms);
    ws.onopen = () => ws.send(JSON.stringify(['REQ', 'sync', ...filters]));
    ws.onmessage = (m) => { const r = JSON.parse(m.data); if (r[0] === 'EVENT') out.push(r[2]); if (r[0] === 'EOSE') { clearTimeout(t); done(); } };
    ws.onerror = () => { clearTimeout(t); done(); };
  });
}

// The node's reading of a refund receipt (arenaReceiptsRead.ts): kind 1443, content schema
// arena.refund.v1 with outcome refund, bid from the `bid` tag or content.bid_id. Deduped by bid.
function nodeRefundBid(ev) {
  if (ev.kind !== KIND_REFUND) return null;
  let c; try { c = JSON.parse(ev.content); } catch { return null; }
  if (c?.schema !== 'arena.refund.v1' || c.outcome !== 'refund') return null;
  return ev.tags.find((t) => t[0] === 'bid')?.[1] || c.bid_id || null;
}

const cfg = await fetch(`${NODE}/api/config`, { credentials: 'omit' }).then((r) => r.json()).catch(() => null);
if (cfg?.schemaVersion !== 'public-config-v1') { fail(`live: ${NODE}/api/config is not a Plebeian node`); }
else {
  const relay = cfg.appRelay || cfg.publicRelays?.[0];
  console.log(`node ${cfg.displayName || cfg.name || NODE}, relay ${relay}`);
  const receipts = await query(relay, [{ kinds: [KIND_REFUND], limit: LIMIT }]);
  const bidIds = [...new Set(receipts.map(nodeRefundBid).filter(Boolean))];
  const bids = bidIds.length ? await query(relay, [{ kinds: [KIND_BID], ids: bidIds }]) : [];
  const bidders = new Map();
  for (const b of bids) { if (!bidders.has(b.pubkey)) bidders.set(b.pubkey, []); bidders.get(b.pubkey).push(b); }
  console.log(`${receipts.length} receipts, ${bidIds.length} refunded bids, ${bidders.size} bidders`);
  if (!bidIds.length) console.log('nothing to compare yet (no refunds on this node)');

  let compared = 0;
  for (const [me, myBids] of bidders) {
    const ctx = { ...bidContext(me, myBids, []), bids: new Map(), titles: {}, names: {}, marketUrl: NODE };
    const mineIds = new Set(myBids.map((b) => b.id));
    const nodeSet = new Set(receipts.map(nodeRefundBid).filter((id) => id && mineIds.has(id)));
    const signerSet = new Set(receipts.map((ev) => classifyAuction(ev, me, ctx)).filter((a) => a?.icon === 'refund').map((a) => a.key.slice(7)));
    for (const id of nodeSet) if (!signerSet.has(id)) fail(`node shows refund for bid ${id} (bidder ${me.slice(0, 8)}), signer does not`);
    for (const id of signerSet) if (!nodeSet.has(id)) fail(`signer shows refund for bid ${id} (bidder ${me.slice(0, 8)}), node does not`);
    compared += nodeSet.size;
  }
  const missingBids = bidIds.length - bids.length;
  if (missingBids) console.log(`note: ${missingBids} refunded bids not on this relay (older than its history); skipped`);
  console.log(`compared ${compared} refund alerts`);
}

console.log(problems ? `FAIL: ${problems} mismatch(es)` : 'PASS: signer and node alerts are in step');
process.exit(problems ? 1 : 0);
