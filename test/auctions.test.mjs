// Auction alerts: events shaped like the live relay's (wss://relay.reckless.plebeian.app).
import assert from 'node:assert/strict';
import { classifyAuction, bidContext, bidInfo } from '../src/lib/auctions.js';
import { classify, migrateItem } from '../src/lib/orders.js';

const me = 'a'.repeat(64), rival = 'b'.repeat(64), seller = 'c'.repeat(64), v1 = 'd'.repeat(64);
const lot = `1440:${seller}:npc-hat`, myLot = `1440:${me}:my-lamp`;
const bid = (id, who, coord, amount, ts) => ({ kind: 1441, id, pubkey: who, created_at: ts, tags: [['a', coord]], content: JSON.stringify({ auction: coord, amount }) });
const fact = (kind, bidId, coord, outcome, ts, by = v1) => ({ kind, id: kind + bidId + by, pubkey: by, created_at: ts, content: '{}',
  tags: [['auction', coord], ['bid', bidId], ['height', '1'], ['hash', 'AB'], ['outcome', outcome], ['p', by]] });
const lotEv = { kind: 1440, id: 'l1', pubkey: me, created_at: 1, tags: [['d', 'my-lamp']], content: JSON.stringify({ title: 'Lava lamp' }) };

const myBid = bid('m1', me, lot, 10000, 100);
const ctx = { ...bidContext(me, [myBid], [lotEv]), bids: new Map(), titles: { [lot]: 'Red hat' }, names: { [rival]: 'NPC Ember' }, marketUrl: 'https://reckless.plebeian.app' };
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', name); };

t('bid parses lot and sats', () => assert.deepEqual(bidInfo(myBid), { id: 'm1', bidder: me, lot, amount: 10000, ts: 100 }));
t('outbid by a higher rival bid', () => {
  const a = classifyAuction(bid('r1', rival, lot, 12000, 110), me, ctx);
  assert.equal(a.category, 'bids'); assert.equal(a.title, 'You were outbid on Red hat'); assert.match(a.body, /NPC Ember bid 12,000 sats/);
  assert.equal(a.url, `https://reckless.plebeian.app/auctions/npc-hat?seller=${seller}`);
});
t('a lower rival bid is not an outbid', () => assert.equal(classifyAuction(bid('r0', rival, lot, 9000, 90), me, ctx), null));
t('refund: sats back, keyed by bid so four validators alert once', () => {
  const a = classifyAuction(fact(1443, 'm1', lot, 'refund', 115), me, ctx);
  const b = classifyAuction(fact(1443, 'm1', lot, 'refund', 116, 'e'.repeat(64)), me, ctx);
  assert.equal(a.title, '10,000 sats back in your wallet'); assert.equal(a.body, 'Refunded from Red hat, ready to bid again');
  assert.equal(a.key, b.key);
});
t('an unanchored receipt is ignored', () => {
  const f = fact(1443, 'm1', lot, 'refund', 115); f.tags = f.tags.filter((x) => x[0] !== 'height');
  assert.equal(classifyAuction(f, me, ctx), null);
});
t('someone else\'s refund is ignored', () => assert.equal(classifyAuction(fact(1443, 'zz', lot, 'refund', 115), me, ctx), null));
t('won', () => assert.equal(classifyAuction(fact(1445, 'm1', lot, 'winner', 200), me, ctx).title, 'You won Red hat!'));
t('new bid on my lot', () => {
  const a = classifyAuction(bid('r2', rival, myLot, 5000, 120), me, ctx);
  assert.equal(a.category, 'auctions'); assert.equal(a.title, 'New bid on my-lamp');
});
t('sold, with the winner and sats', () => {
  ctx.bids.set('r2', bidInfo(bid('r2', rival, myLot, 5000, 120)));
  const a = classifyAuction(fact(1445, 'r2', myLot, 'winner', 300), me, ctx);
  assert.equal(a.title, 'Sold! my-lamp'); assert.equal(a.body, 'NPC Ember won it for 5,000 sats'); assert.equal(a.role, 'sale'); assert.equal(a.amount, 5000);
});
t('reserve not met', () => assert.match(classifyAuction(fact(1445, 'r9', myLot, 'reserve_not_met', 300), me, ctx).title, /ended without a sale/));
t('my own bid never alerts me', () => assert.equal(classifyAuction(bid('m2', me, lot, 20000, 130), me, ctx), null));
t('order chips: shipping and orders', () => {
  const ship = classify({ kind: 16, pubkey: seller, tags: [['p', me], ['type', '4'], ['status', 'shipped'], ['order', 'o1']], content: '' }, me);
  assert.equal(ship.category, 'shipping'); assert.equal(ship.role, 'purchase');
  const sale = classify({ kind: 16, pubkey: rival, tags: [['p', me], ['type', '1'], ['order', 'o2'], ['amount', '2100']], content: '' }, me);
  assert.equal(sale.category, 'orders'); assert.equal(sale.role, 'sale');
});
t('1.1.x feed items migrate', () => {
  assert.equal(migrateItem({ category: 'purchase', icon: 'shipping' }).category, 'shipping');
  assert.equal(migrateItem({ category: 'message' }).category, 'messages');
  assert.equal(migrateItem({ category: 'sale' }).role, 'sale');
});
console.log(`${n} passed`);
