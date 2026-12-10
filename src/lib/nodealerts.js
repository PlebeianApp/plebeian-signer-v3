// Node alerts: DMs a paired Plebeian node sends when something on the server needs you
// (installer ADR-0007). The hidden kind 14 message carries tags:
//   t=plebeian-node-alert, node=<domain>, alert=<key>, severity=warning|critical|info, state=open|resolved|test
// Anyone can DM anyone, so these tags are only trusted from the app key of a node you paired
// with this signer. Anything else stays an ordinary DM.

export const NODE_ALERT_TAG = 'plebeian-node-alert';

const tag = (ev, name) => ev.tags?.find((t) => t[0] === name)?.[1];
const hex64 = (s) => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);

// The first line of the DM is "Critical: Relay is down" or "Resolved: Relay is down".
function titleOf(text) {
  const first = String(text || '').split('\n')[0].trim();
  return first.replace(/^(Critical|Warning|Resolved):\s*/, '') || 'Node alert';
}
// The second line is the detail, unless it is the "Fix:" or footer line.
function bodyOf(text) {
  const second = String(text || '').split('\n')[1]?.trim() || '';
  return /^(Fix:|Now:|https:\/\/)/.test(second) || / · \d/.test(second) ? '' : second.slice(0, 120);
}

// ev: an unwrapped rumor. nodes: paired nodes [{ origin, name, appPubkey }].
// Returns null or a feed item (without id/ts/identityId).
export function classifyNode(ev, me, nodes) {
  if (!ev || !ev._wrapped || ev.kind !== 14 || tag(ev, 't') !== NODE_ALERT_TAG) return null;
  if (!(ev.tags || []).some((t) => t[0] === 'p' && t[1] === me)) return null;
  const node = (nodes || []).find((n) => !n.removed && hex64(n.appPubkey) && n.appPubkey === ev.pubkey);
  if (!node) return null;
  let host;
  try { host = new URL(node.origin).host; } catch { return null; }
  // The node names itself in the tag; we only believe the paired origin.
  const state = ['open', 'resolved', 'test'].includes(tag(ev, 'state')) ? tag(ev, 'state') : 'open';
  const severity = ['warning', 'critical', 'info'].includes(tag(ev, 'severity')) ? tag(ev, 'severity') : 'warning';
  const alert = String(tag(ev, 'alert') || 'unknown').slice(0, 80);
  const title = state === 'test' ? 'Test alert' : titleOf(ev.content);
  const icon = state === 'open' ? (severity === 'critical' ? 'node-critical' : 'node-warning') : 'node-ok';
  return {
    category: 'node', role: 'node', icon, node: host, alert, severity, state,
    title: state === 'resolved' ? `Resolved: ${title}` : title,
    body: state === 'test' ? 'Alerts from this node reach you here. Nothing is wrong.' : bodyOf(ev.content),
    url: `${node.origin}/admin/node-alerts`, counterparty: ev.pubkey,
  };
}

// A resolved DM closes earlier open items for the same node and alert.
// Returns how many changed.
export function settleNodeAlerts(feed, item) {
  if (!item || item.category !== 'node' || item.state !== 'resolved') return 0;
  let n = 0;
  for (const f of feed) {
    if (f === item || f.category !== 'node' || f.state !== 'open') continue;
    if (f.node !== item.node || f.alert !== item.alert || f.identityId !== item.identityId || f.ts > item.ts) continue;
    f.state = 'resolved'; f.icon = 'node-ok'; f.read = true; n++;
  }
  return n;
}
