// Node alert DMs (installer ADR-0007): trusted only from a paired node's app key.
import assert from 'node:assert/strict';
import { classifyNode, settleNodeAlerts, NODE_ALERT_TAG } from '../src/lib/nodealerts.js';
import { classify } from '../src/lib/orders.js';
import { streamOf } from '../src/lib/readmarks.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const me = 'a'.repeat(64), nodeKey = 'd'.repeat(64), stranger = 'e'.repeat(64);
const nodes = [{ origin: 'https://staging.plebeian.app', name: 'Staging', appPubkey: nodeKey }];
const dm = (over = {}, tags = {}) => ({
  kind: 14, pubkey: nodeKey, _wrapped: true, created_at: 100,
  content: 'Critical: Relay is down\nThe relay stopped 2 minutes ago.\nFix: Restart the relay in Admin › Node alerts\nhttps://staging.plebeian.app/admin/node-alerts\nstaging.plebeian.app · 10 Dec 11:00 UTC',
  tags: Object.entries({ p: me, t: NODE_ALERT_TAG, node: 'staging.plebeian.app', alert: 'service:relay', severity: 'critical', state: 'open', ...tags }).map(([k, v]) => [k, v]),
  ...over,
});

t('an open alert from a paired node', () => {
  const c = classifyNode(dm(), me, nodes);
  assert.equal(c.category, 'node');
  assert.equal(c.icon, 'node-critical');
  assert.equal(c.title, 'Relay is down');
  assert.equal(c.body, 'The relay stopped 2 minutes ago.');
  assert.equal(c.node, 'staging.plebeian.app');
  assert.equal(c.url, 'https://staging.plebeian.app/admin/node-alerts');
});
t('warning and test DMs', () => {
  assert.equal(classifyNode(dm({}, { severity: 'warning' }), me, nodes).icon, 'node-warning');
  const c = classifyNode(dm({ content: 'Test alert from staging.plebeian.app' }, { alert: 'test', severity: 'info', state: 'test' }), me, nodes);
  assert.equal(c.title, 'Test alert'); assert.equal(c.icon, 'node-ok');
});
t('a stranger using the tag is not a node alert', () => {
  assert.equal(classifyNode(dm({ pubkey: stranger }), me, nodes), null);
  assert.equal(classify(dm({ pubkey: stranger }), me, {}), null); // nor an order message
});
t('the paired origin wins over what the DM claims', () => {
  assert.equal(classifyNode(dm({}, { node: 'evil.example' }), me, nodes).url, 'https://staging.plebeian.app/admin/node-alerts');
});
t('a removed node, a node without a key, or an unwrapped event are ignored', () => {
  assert.equal(classifyNode(dm(), me, [{ ...nodes[0], removed: true }]), null);
  assert.equal(classifyNode(dm(), me, [{ ...nodes[0], appPubkey: null }]), null);
  assert.equal(classifyNode(dm({ _wrapped: false }), me, nodes), null);
  assert.equal(classifyNode(dm({}, { p: stranger }), me, nodes), null);
});
t('resolved closes the matching open item only', () => {
  const open = { ...classifyNode(dm(), me, nodes), id: 'o', ts: 100, identityId: 'i1', read: false };
  const other = { ...classifyNode(dm({}, { alert: 'disk' }), me, nodes), id: 'x', ts: 100, identityId: 'i1', read: false };
  const res = { ...classifyNode(dm({ content: 'Resolved: Relay is down\nNow: Running' }, { state: 'resolved' }), me, nodes), id: 'r', ts: 200, identityId: 'i1' };
  assert.equal(res.title, 'Resolved: Relay is down');
  assert.equal(settleNodeAlerts([res, open, other], res), 1);
  assert.equal(open.state, 'resolved'); assert.equal(open.read, true); assert.equal(open.icon, 'node-ok');
  assert.equal(other.state, 'open');
});
t('node items keep no shared read mark', () => assert.equal(streamOf({ category: 'node' }), null));
console.log(`${n} node alert tests passed`);
