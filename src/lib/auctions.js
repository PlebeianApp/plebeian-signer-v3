// Turns Plebeian auction events into friendly alerts, the same ones the Plebeian node shows.
//   kind 1440 auction (the lot)        kind 1441 bid
//   kind 1443 refund receipt           kind 1444 settle receipt
//   kind 1445 verdict (winner / reserve not met)
// Receipts and verdicts are published by each validator and name the bid in a `bid` tag, so one
// outcome arrives up to four times; alerts are keyed by bid, not by event, and show once.

export const KIND_LOT = 1440;
export const KIND_BID = 1441;
export const KIND_REFUND = 1443;
export const KIND_SETTLE = 1444;
export const KIND_VERDICT = 1445;

const tag = (ev, name) => ev.tags?.find((t) => t[0] === name)?.[1];
const json = (s) => { try { return JSON.parse(s); } catch { return null; } };

export function lotRef(coord) {
  const m = /^1440:([0-9a-f]{64}):(.+)$/.exec(coord || '');
  return m ? { seller: m[1], d: m[2], coord } : null;
}

// A bid: which lot it is on and how many sats it locks.
export function bidInfo(ev) {
  if (ev?.kind !== KIND_BID) return null;
  const c = json(ev.content) || {};
  const lot = lotRef(ev.tags.find((t) => t[0] === 'a' && String(t[1]).startsWith('1440:'))?.[1] || c.auction);
  const amount = Number(c.amount);
  if (!lot || !Number.isFinite(amount) || amount <= 0) return null;
  return { id: ev.id, bidder: ev.pubkey, lot: lot.coord, amount, ts: ev.created_at };
}

export function lotTitle(ev) {
  const c = json(ev?.content) || {};
  const t = c.title || tag(ev, 'title');
  return t ? String(t).slice(0, 60) : null;
}

// A validator fact must be anchored to a committed block and name its own signer.
function anchored(ev) {
  return !!(tag(ev, 'height') && tag(ev, 'hash') && tag(ev, 'p') === ev.pubkey);
}

const fmt = (n) => `${Number(n).toLocaleString('en-GB')} sats`;

export function lotUrl(base, coord) {
  const l = lotRef(coord);
  return l ? `${base}/auctions/${encodeURIComponent(l.d)}?seller=${encodeURIComponent(l.seller)}` : base;
}

// ev: an auction event. me: hex pubkey. ctx: {
//   myBids: Map bidId -> bidInfo (this identity's bids), myTop: Map lot -> my highest amount,
//   myLots: Set of my lot coordinates, bids: Map bidId -> bidInfo (any bid we have seen),
//   titles: { coord: title }, names: { pubkey: name }, marketUrl }
// Returns null or { key, category, role, icon, title, body, url, amount, counterparty }.
export function classifyAuction(ev, me, ctx) {
  if (!ev) return null;
  const base = (ctx.marketUrl || 'https://plebeian.market').replace(/\/$/, '');
  const titleOf = (coord) => ctx.titles?.[coord] || lotRef(coord)?.d || 'your lot';
  const nameOf = (pk) => ctx.names?.[pk] || 'Someone';

  if (ev.kind === KIND_BID) {
    const b = bidInfo(ev);
    if (!b || b.bidder === me) return null;
    if (ctx.myLots?.has(b.lot)) {
      return {
        key: `lotbid:${ev.id}`, category: 'auctions', role: 'seller', icon: 'gavel',
        title: `New bid on ${titleOf(b.lot)}`, body: `${nameOf(b.bidder)} bid ${fmt(b.amount)}`,
        url: lotUrl(base, b.lot), amount: b.amount, counterparty: b.bidder, lot: b.lot, stream: `auction-bids:${b.lot}`,
      };
    }
    const mine = ctx.myTop?.get(b.lot);
    if (mine != null && b.amount > mine && b.ts >= (ctx.myTopTs?.get(b.lot) || 0)) {
      return {
        key: `outbid:${ev.id}`, category: 'bids', role: 'bidder', icon: 'outbid',
        title: `You were outbid on ${titleOf(b.lot)}`, body: `${nameOf(b.bidder)} bid ${fmt(b.amount)}. Your sats are on their way back.`,
        url: lotUrl(base, b.lot), amount: b.amount, counterparty: b.bidder, lot: b.lot, stream: 'bid-updates',
      };
    }
    return null;
  }

  if (ev.kind !== KIND_REFUND && ev.kind !== KIND_VERDICT) return null;
  if (!anchored(ev)) return null;
  const bidId = tag(ev, 'bid');
  const outcome = tag(ev, 'outcome');
  const coord = tag(ev, 'auction');
  const myBid = ctx.myBids?.get(bidId);

  if (ev.kind === KIND_REFUND && myBid && outcome === 'refund') {
    return {
      key: `refund:${bidId}`, category: 'bids', role: 'bidder', icon: 'refund',
      title: `${fmt(myBid.amount)} back in your wallet`, body: `Refunded from ${titleOf(myBid.lot)}, ready to bid again`,
      url: lotUrl(base, myBid.lot), amount: myBid.amount, lot: myBid.lot, stream: 'bid-updates',
    };
  }

  if (ev.kind === KIND_VERDICT) {
    if (myBid && outcome === 'winner') {
      return {
        key: `won:${bidId}`, category: 'bids', role: 'purchase', icon: 'trophy',
        title: `You won ${titleOf(myBid.lot)}!`, body: `Your winning bid: ${fmt(myBid.amount)}`,
        url: lotUrl(base, myBid.lot), amount: myBid.amount, lot: myBid.lot, stream: 'bid-updates',
      };
    }
    if (coord && ctx.myLots?.has(coord)) {
      if (outcome === 'winner') {
        const win = ctx.bids?.get(bidId);
        return {
          key: `sold:${coord}`, category: 'auctions', role: 'sale', icon: 'sold',
          title: `Sold! ${titleOf(coord)}`, body: win ? `${nameOf(win.bidder)} won it for ${fmt(win.amount)}` : 'Your auction has a winner',
          url: lotUrl(base, coord), amount: win?.amount ?? null, counterparty: win?.bidder, lot: coord, stream: `auction-settlement:${coord}`,
        };
      }
      if (outcome === 'reserve_not_met') {
        return {
          key: `unsold:${coord}`, category: 'auctions', role: 'seller', icon: 'status',
          title: `${titleOf(coord)} ended without a sale`, body: 'The reserve was not met. Every bidder gets their sats back.',
          url: lotUrl(base, coord), amount: null, lot: coord, stream: `auction-settlement:${coord}`,
        };
      }
    }
  }
  return null;
}

// Builds the per-identity context from that identity's own bids and lots.
export function bidContext(me, myBidEvents, myLotEvents) {
  const myBids = new Map(), myTop = new Map(), myTopTs = new Map();
  for (const ev of myBidEvents) {
    if (ev.pubkey !== me) continue;
    const b = bidInfo(ev);
    if (!b) continue;
    myBids.set(b.id, b);
    if (b.amount > (myTop.get(b.lot) ?? -1)) { myTop.set(b.lot, b.amount); myTopTs.set(b.lot, b.ts); }
  }
  const myLots = new Set(myLotEvents.filter((e) => e.pubkey === me && e.kind === KIND_LOT)
    .map((e) => `1440:${e.pubkey}:${tag(e, 'd')}`).filter((c) => !c.endsWith(':undefined')));
  return { myBids, myTop, myTopTs, myLots };
}
