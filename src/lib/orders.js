// Turns Plebeian marketplace order events into friendly notifications.
// Mirrors the event model used by Plebeian's own dashboard (useNotificationMonitor):
//   kind 16 order processing  (type 1 order, 2 payment request, 3 status, 4 shipping)
//   kind 17 payment receipt
//   kind 14 order / buyer-seller messages
// Newer private order messages arrive gift-wrapped (NIP-59 kind 1059) and are unwrapped first.

export const KIND_GENERAL = 14;
export const KIND_ORDER = 16;
export const KIND_RECEIPT = 17;
export const KIND_GIFT_WRAP = 1059;

const tag = (ev, name) => ev.tags?.find((t) => t[0] === name)?.[1];

const STATUS = {
  pending: ['Order pending', 'is waiting on the seller'],
  confirmed: ['Order confirmed', 'was confirmed by the seller'],
  processing: ['Order in the works', 'is being prepared'],
  completed: ['Order complete', 'is all wrapped up. Enjoy!'],
  cancelled: ['Order cancelled', 'was cancelled'],
};

const SHIPPING = {
  processing: ['Packing your parcel', 'is being packed'],
  shipped: ['It\u2019s on the way', 'has shipped'],
  delivered: ['Delivered', 'has arrived'],
  exception: ['Shipping hiccup', 'hit a snag in transit'],
};

export function formatSats(amount) {
  if (amount == null || amount === '') return '';
  const n = Number(amount);
  if (!Number.isFinite(n)) return '';
  if (Number.isInteger(n)) return `${n.toLocaleString('en-GB')} sats`;
  return n.toFixed(2);
}

function shortId(id) {
  return id ? `#${String(id).slice(0, 6)}` : '';
}

// ev: a public event or an unwrapped rumor. me: hex pubkey of the identity receiving it.
// ctx: { names: {pubkey: name}, products: {ref: title}, marketUrl }
function classifyRaw(ev, me, ctx = {}) {
  if (!ev || ev.pubkey === me) return null;
  const pTags = (ev.tags || []).filter((t) => t[0] === 'p').map((t) => t[1]);
  if (!pTags.includes(me)) return null;

  const who = ctx.names?.[ev.pubkey] || 'Someone';
  const orderId = tag(ev, 'order');
  const base = (ctx.marketUrl || 'https://plebeian.market').replace(/\/$/, '');
  const orderUrl = orderId ? `${base}/dashboard/orders/${encodeURIComponent(orderId)}` : null;
  const sats = formatSats(tag(ev, 'amount'));
  const ref = shortId(orderId);
  const amtN = Number(tag(ev, 'amount'));
  const amount = Number.isFinite(amtN) && amtN > 0 ? amtN : null;

  if (ev.kind === KIND_ORDER) {
    const type = tag(ev, 'type');
    if (type === '1') {
      const items = (ev.tags || []).filter((t) => t[0] === 'item');
      const first = items[0];
      const title = first ? (ctx.products?.[first[1]] || 'an item') : 'something';
      const qty = first && Number(first[2]) > 1 ? ` \u00d7${first[2]}` : '';
      const more = items.length > 1 ? ` + ${items.length - 1} more` : '';
      return {
        category: 'sale', icon: 'sale', title: 'New sale',
        body: `${who} ordered ${title}${qty}${more}${sats ? ` \u00b7 ${sats}` : ''}`,
        orderId, url: orderUrl || `${base}/dashboard/sales/sales`, counterparty: ev.pubkey, amount,
      };
    }
    if (type === '2') {
      return {
        category: 'purchase', icon: 'invoice', title: 'Payment requested',
        body: `${who} sent a payment request${sats ? ` for ${sats}` : ''} ${ref}`.trim(),
        orderId, url: orderUrl || `${base}/dashboard/account/your-purchases`, counterparty: ev.pubkey, amount,
      };
    }
    if (type === '3') {
      const st = STATUS[tag(ev, 'status')] || ['Order update', 'was updated'];
      return {
        category: 'purchase', icon: tag(ev, 'status') === 'cancelled' ? 'cancel' : 'status', title: st[0],
        body: `Order ${ref} ${st[1]}`.replace('  ', ' '),
        orderId, url: orderUrl || `${base}/dashboard/account/your-purchases`, counterparty: ev.pubkey, amount,
      };
    }
    if (type === '4') {
      const st = SHIPPING[tag(ev, 'status')] || ['Shipping update', 'has a shipping update'];
      const tracking = tag(ev, 'tracking');
      return {
        category: 'purchase', icon: 'shipping', title: st[0],
        body: `Order ${ref} ${st[1]}${tracking ? ` \u00b7 tracking ${tracking}` : ''}`,
        orderId, url: orderUrl || `${base}/dashboard/account/your-purchases`, counterparty: ev.pubkey, amount,
      };
    }
    return null;
  }

  if (ev.kind === KIND_RECEIPT) {
    return {
      category: 'sale', icon: 'paid', title: 'Payment received',
      body: `${who} sent a payment receipt${sats ? ` for ${sats}` : ''} ${ref}`.trim(),
      orderId, url: orderUrl || `${base}/dashboard/sales/sales`, counterparty: ev.pubkey, amount,
    };
  }

  if (ev.kind === KIND_GENERAL) {
    // Gift-wrapped kind 14s can be ordinary NIP-17 DMs from other apps; only flag order chatter.
    if (ev._wrapped && !orderId && !/order/i.test(tag(ev, 'subject') || '')) return null;
    const text = (ev.content || '').replace(/\s+/g, ' ').trim();
    return {
      category: 'message', icon: 'message', title: `Message from ${who}`,
      body: text.length > 90 ? text.slice(0, 88) + '\u2026' : text || 'New order message',
      orderId, url: `${base}/dashboard/sales/messages/${ev.pubkey}`, counterparty: ev.pubkey, amount,
    };
  }
  return null;
}

// Categories match the Plebeian node's alert chips: Orders, Shipping, Messages, Bids, Auctions.
// `role` keeps whether it is your sale or your purchase (for the weekly sats summary).
export function classify(ev, me, ctx = {}) {
  const c = classifyRaw(ev, me, ctx);
  if (!c) return null;
  const role = c.category;
  const category = role === 'message' ? 'messages' : c.icon === 'shipping' ? 'shipping' : 'orders';
  // The node's read-mark stream for this item (Kobo ADR-0073).
  const stream = role === 'message' ? `messages:${c.counterparty}` : role === 'purchase' ? 'purchases' : 'orders';
  return { ...c, category, role, stream };
}

// Feed items and settings saved by 1.1.x used sale / purchase / message.
export function migrateItem(f) {
  if (!f || ['orders', 'shipping', 'messages', 'bids', 'auctions', 'node'].includes(f.category)) return f;
  const role = f.category;
  const category = role === 'message' ? 'messages' : f.icon === 'shipping' ? 'shipping' : 'orders';
  return { ...f, category, role };
}
