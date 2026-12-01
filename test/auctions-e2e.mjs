import { chromium } from 'playwright';
import http from 'node:http';
import { startRelay } from './relay.mjs';
const L = '/home/user/workspace/plebeian-signer/src/lib/';
const { generateSecretKey, getPublicKey } = await import(L + 'secp256k1.js');
const { bytesToHex } = await import(L + 'bytes.js');
const { finalizeEvent } = await import(L + 'event.js');
const EXT = '/home/user/workspace/plebeian-signer/dist/chrome';
const SHOTS = '/tmp/e2e/shots12';
const userRelay = startRelay(7777);       // the relay in Settings: no auction traffic here
const nodeRelay = startRelay(7779);       // the node's app relay: only reachable once paired
const NODE = 'http://127.0.0.1:8089';
http.createServer((q, r) => {
  if (q.url === '/api/config') { r.setHeader('content-type', 'application/json'); return r.end(JSON.stringify({ schemaVersion: 'public-config-v1', displayName: 'Plebeian Reckless', siteUrl: NODE, appRelay: 'ws://127.0.0.1:7779', publicRelays: ['wss://bad relay', 'javascript:alert(1)'] })); }
  r.setHeader('content-type', 'text/html'); r.end('<!doctype html><meta charset="utf-8"><title>Node</title><h1>Node</h1>');
}).listen(8089);

const ctx = await chromium.launchPersistentContext('/tmp/e2e/profile-' + Date.now(), {
  headless: true, viewport: { width: 380, height: 600 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
});
let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
const id = new URL(sw.url()).host;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (p, name) => { await wait(800); await p.screenshot({ path: `${SHOTS}/${name}.png` }); console.log('shot', name); };
await wait(800);
const pop = await ctx.newPage();
await pop.setViewportSize({ width: 380, height: 600 });
await pop.goto(`chrome-extension://${id}/popup.html`);
await pop.click('#go'); await pop.fill('#p1', 'purple otter eats tacos'); await pop.fill('#p2', 'purple otter eats tacos'); await pop.check('#ack');
await pop.click('#mk'); await pop.waitForSelector('#idf', { timeout: 20000 });
const ui = (action, payload = {}) => pop.evaluate(([a, p]) => chrome.runtime.sendMessage({ type: 'ui', action: a, payload: p }), [action, payload]);
await ui('saveSettings', { patch: { relays: ['ws://127.0.0.1:7777'], lookupRelays: [] } });
const meSk = generateSecretKey(); const me = bytesToHex(getPublicKey(meSk));
await ui('addIdentity', { name: 'Bidder', color: '#ff3eb5', nsec: bytesToHex(meSk) });
await pop.reload(); await pop.waitForSelector('#deck');
const st = (await ui('state')).result; const prof = st.profiles[0];
console.log('first poll', (await ui('checkNow')).result);

// sign in on the node: getPublicKey is pre-approved for this origin
await pop.evaluate(([o, i]) => chrome.storage.local.set({ perms: { [o]: { [i]: { getPublicKey: 'allow' } } } }), [NODE, prof.id]);
const site = await ctx.newPage();
await site.goto(NODE); await wait(500);
const pk = await site.evaluate(() => window.nostr.getPublicKey());
await wait(1200);
const nodes = (await ui('nodes')).result;
console.log('paired', pk === me, JSON.stringify(nodes));
console.log('bad relays dropped', nodes[0]?.publicRelays.length === 0);

// auction traffic on the node relay only
const now = Math.floor(Date.now() / 1000);
const seller = generateSecretKey(), sellerPk = bytesToHex(getPublicKey(seller));
const rival = generateSecretKey(), rivalPk = bytesToHex(getPublicKey(rival));
const vals = [1, 2, 3, 4].map(() => generateSecretKey());
const lot = `1440:${sellerPk}:red-hat`;
const add = async (ev, sk) => nodeRelay.add(await finalizeEvent(ev, sk));
await add({ kind: 0, created_at: now - 900, tags: [], content: JSON.stringify({ name: 'NPC Ember' }) }, rival);
await add({ kind: 1440, created_at: now - 900, tags: [['d', 'red-hat']], content: JSON.stringify({ title: 'Satoshi\u2019s red hat', mode: 'anti-snipe' }) }, seller);
const myBid = await finalizeEvent({ kind: 1441, created_at: now - 60, tags: [['a', lot]], content: JSON.stringify({ auction: lot, amount: 25000 }) }, meSk);
nodeRelay.add(myBid);
await add({ kind: 1441, created_at: now - 50, tags: [["a", lot]], content: JSON.stringify({ auction: lot, amount: 27000 }) }, rival);
for (const v of vals) {
  const vp = bytesToHex(getPublicKey(v));
  await add({ kind: 1443, created_at: now - 45, tags: [['auction', lot], ['bid', myBid.id], ['height', '9'], ['hash', 'AB'], ['outcome', 'refund'], ['p', vp]], content: '{}' }, v);
}
// my own lot gets a bid and sells
const myLotD = 'lava-lamp'; const myLot = `1440:${me}:${myLotD}`;
nodeRelay.add(await finalizeEvent({ kind: 1440, created_at: now - 800, tags: [['d', myLotD]], content: JSON.stringify({ title: 'Lava lamp' }) }, meSk));
const rb = await finalizeEvent({ kind: 1441, created_at: now - 30, tags: [["a", myLot]], content: JSON.stringify({ auction: myLot, amount: 50000 }) }, rival);
nodeRelay.add(rb);
for (const v of vals.slice(0, 3)) {
  const vp = bytesToHex(getPublicKey(v));
  await add({ kind: 1445, created_at: now - 10, tags: [['auction', myLot], ['bid', rb.id], ['height', '12'], ['hash', 'CD'], ['outcome', 'winner'], ['p', vp]], content: '{}' }, v);
}
console.log('poll', (await ui('checkNow')).result);
const feed = (await ui('feed')).result;
for (const f of feed) console.log(' -', f.category, '|', f.title, '|', f.body, '|', f.url);
const refunds = feed.filter((f) => f.title === '25,000 sats back in your wallet');
console.log('one refund alert from four validators', refunds.length === 1);
console.log('outbid alert', feed.some((f) => f.title === 'You were outbid on Satoshi\u2019s red hat' && /NPC Ember bid 27,000 sats/.test(f.body)));
console.log('sold alert', feed.some((f) => f.title === 'Sold! Lava lamp' && f.body === 'NPC Ember won it for 50,000 sats'));
console.log('links open on the node', feed.every((f) => f.url.startsWith(NODE + '/auctions/')));
console.log('no second poll duplicates', (await ui('checkNow')).result.added === 0);

for (const theme of ['dusk', 'daylight']) {
  await ui('saveSettings', { patch: { theme } });
  await pop.reload(); await pop.waitForSelector('#deck');
  await wait(1500); await pop.click('[data-t="alerts"]'); await pop.waitForSelector('.alert'); await wait(1500);
  await shot(pop, `${theme}-alerts-all`);
  await pop.click('#aseg [data-m="bids"]'); await wait(1600);
  await shot(pop, `${theme}-alerts-bids`);
  await pop.click('#aseg [data-m="shipping"]'); await wait(1600);
  await shot(pop, `${theme}-alerts-shipping-empty`);
  await pop.click('[data-t="settings"]'); await wait(1600);
  await shot(pop, `${theme}-settings`);
  await pop.evaluate(() => { for (const el of document.querySelectorAll('*')) if (el.scrollHeight > el.clientHeight + 50 && getComputedStyle(el).overflowY !== 'visible') el.scrollTop = 330; }); await wait(600);
  await shot(pop, `${theme}-settings-2`);
}
// unpair
await ui('removeNode', { origin: NODE });
console.log('unpaired', (await ui('nodes')).result.length === 0);
await ctx.close(); process.exit(0);
