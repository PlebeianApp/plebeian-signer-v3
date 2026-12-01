// Shared read marks (Reckless ADR-0073).
import assert from 'node:assert/strict';
import * as RM from '../src/lib/readmarks.js';
import { classify } from '../src/lib/orders.js';
import { classifyAuction, bidContext } from '../src/lib/auctions.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const me = 'a'.repeat(64), them = 'b'.repeat(64), seller = 'c'.repeat(64);
const lot = `1440:${seller}:hat`, myLot = `1440:${me}:lamp`;

t('merge is a max per stream, junk dropped', () =>
  assert.deepEqual(RM.merge({ orders: 10 }, { orders: 4, purchases: 7, x: -1, y: 'z' }), { orders: 10, purchases: 7 }));
t('round trip; wrong version reads as empty', () => {
  assert.deepEqual(RM.decode(RM.encode({ 'bid-updates': 5 })), { 'bid-updates': 5 });
  assert.deepEqual(RM.decode('{"v":2,"marks":{"orders":1}}'), {});
  assert.deepEqual(RM.decode('nope'), {});
});
t('family mark covers its subjects', () => {
  assert.equal(RM.markFor({ 'auction-bids': 50, [`auction-bids:${myLot}`]: 20 }, `auction-bids:${myLot}`), 50);
  assert.equal(RM.markFor({ [`messages:${them}`]: 9 }, `messages:${them}`), 9);
});
t('cap keeps families, newest subjects', () => {
  const m = { orders: 1 }; for (let i = 0; i < 6; i++) m[`messages:${i}`] = 10 + i;
  assert.deepEqual(Object.keys(RM.cap(m, 3)).sort(), ['messages:4', 'messages:5', 'orders']);
});
t('items carry the node stream', () => {
  const msg = classify({ kind: 14, id: 'e', pubkey: them, created_at: 1, tags: [['p', me], ['order', 'o1']], content: 'hi' }, me, {});
  assert.equal(msg.stream, `messages:${them}`);
  const sale = classify({ kind: 16, id: 's', pubkey: them, created_at: 1, tags: [['p', me], ['type', '1'], ['order', 'o1']], content: '' }, me, {});
  assert.equal(sale.stream, 'orders');
  const ctx = { ...bidContext(me, [], [{ kind: 1440, id: 'l', pubkey: me, created_at: 1, tags: [['d', 'lamp']], content: '{}' }]), bids: new Map(), titles: {}, names: {} };
  const lb = classifyAuction({ kind: 1441, id: 'b1', pubkey: them, created_at: 5, tags: [['a', myLot]], content: JSON.stringify({ auction: myLot, amount: 1000 }) }, me, ctx);
  assert.equal(lb.stream, `auction-bids:${myLot}`);
});
t('streamOf works for 1.2.0 items with no stream saved', () => {
  assert.equal(RM.streamOf({ category: 'messages', counterparty: them }), `messages:${them}`);
  assert.equal(RM.streamOf({ category: 'shipping', role: 'purchase' }), 'purchases');
  assert.equal(RM.streamOf({ category: 'bids' }), 'bid-updates');
});
t('a node mark turns older alerts read, newer stay unread', () => {
  const feed = [
    { id: '1', identityId: 'p1', ts: 100, read: false, stream: 'orders' },
    { id: '2', identityId: 'p1', ts: 200, read: false, stream: 'orders' },
    { id: '3', identityId: 'p2', ts: 50, read: false, stream: 'orders' },
  ];
  assert.equal(RM.applyMarks(feed, { p1: { orders: 150 } }), 1);
  assert.deepEqual(feed.map((f) => f.read), [true, false, false]);
});
t('reading in the signer raises to the item time, never now', () => {
  const marks = { p1: { orders: 10 } };
  const touched = RM.raiseFor([{ identityId: 'p1', ts: 120, stream: 'orders' }, { identityId: 'p1', ts: 5, stream: 'orders' }], marks);
  assert.deepEqual(marks.p1, { orders: 120 }); assert.deepEqual([...touched], ['p1']);
});
t('event has only the d tag', () => assert.deepEqual(RM.template('x', 1).tags, [['d', 'plebeian:read-marks']]));
console.log(`readmarks: ${n} passed`);
