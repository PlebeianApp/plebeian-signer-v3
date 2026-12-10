# ADR-0002: Node alerts in the signer

Date: 2026-12-10
Status: Accepted

## Context

Plebeian nodes DM their owner when something on the server needs attention
(installer ADR-0003). Those DMs now carry tags inside the encrypted message
(installer ADR-0007): `t=plebeian-node-alert`, `node`, `alert`, `severity` and
`state`. The signer already unwraps gift-wrapped DMs for its Alerts feed.

## Decision

- **Pairing stores the node's key.** When you sign in to a node, the signer
  reads its public `/api/config` (as before) and also keeps `appPublicKey`,
  the key the node signs its alert DMs with.
- **Trust.** A DM is a node alert only if it carries the tag and its author is
  the app key of a paired, not-removed node. The link always goes to that
  node's own origin (`<origin>/admin/node-alerts`), never to a domain named in
  the DM. Anything else falls through to the ordinary rules, which ignore
  non-order DMs.
- **Feed.** Node alerts get their own category `node`, with a red (critical),
  amber (warning) or green (resolved, test) shield. There is no seventh filter
  chip: the popup is full at six. Instead a "Your nodes" card sits above the
  weekly summary, one row per node with open alerts.
- **Resolved.** A `resolved` DM arrives already read and closes earlier open
  items with the same node, alert and identity.
- **Read state** is local only; node alerts have no shared read-mark stream
  (ADR-0073). The node's own page shows the truth.
- **Off switch.** Settings › Alerts › "Your nodes" (`notify.node`) hides them
  from the badge, notifications and the card.
