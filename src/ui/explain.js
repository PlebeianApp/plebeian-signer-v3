// Plain-language explanations for approval requests: what the site is asking for, who it acts as,
// and a friendly preview of the content. The raw event is always still available under
// "See the technical details". Every value from a site goes through esc().
import { esc, shortNpub } from './common.js';

const tag = (ev, n) => ev?.tags?.find((t) => t[0] === n)?.[1];
const tagsOf = (ev, n) => (ev?.tags || []).filter((t) => t[0] === n).map((t) => t[1]).filter(Boolean);
const json = (s) => { try { const v = JSON.parse(s); return v && typeof v === 'object' ? v : null; } catch { return null; } };
const sats = (n) => `${Math.round(Number(n)).toLocaleString('en-GB')} sats`;
const clip = (s, n = 600) => { s = String(s ?? ''); return s.length > n ? `${s.slice(0, n)}\u2026` : s; };
const hostOf = (u) => { try { return new URL(u).host; } catch { return String(u || ''); } };
const IMG = /\.(png|jpe?g|gif|webp|avif|svg)(\?|#|$)/i;

// Note text: links and hashtags highlighted, image links shown as a chip (never loaded, so the
// site can't learn your IP from the approval window).
function richText(s) {
  const out = [], images = [];
  const re = /(https?:\/\/[^\s<]+)|(#[\p{L}\p{N}_]+)|(nostr:[a-z0-9]+)/giu;
  let last = 0, m;
  s = clip(s, 900);
  while ((m = re.exec(s))) {
    out.push(esc(s.slice(last, m.index)));
    if (m[1]) {
      if (IMG.test(m[1])) { images.push(m[1]); out.push(''); }
      else { let path = ''; try { path = new URL(m[1]).pathname.length > 1 ? '/\u2026' : ''; } catch {} out.push(`<span class="lnk">${esc(hostOf(m[1]) + path)}</span>`); }
    } else if (m[2]) out.push(`<span class="lnk">${esc(m[2])}</span>`);
    else out.push(`<span class="lnk">${esc(m[3].slice(0, 18))}\u2026</span>`);
    last = m.index + m[0].length;
  }
  out.push(esc(s.slice(last)));
  const text = out.join('').trim();
  return { text, images };
}

const rows = (list) => `<div class="pv-rows">${list.filter(([, v]) => v !== undefined && v !== null && v !== '')
  .map(([k, v]) => `<div class="row2"><span>${esc(k)}</span><b>${esc(clip(v, 80))}</b></div>`).join('')}</div>`;
const text = (s) => `<div class="txt">${esc(clip(s, 900))}</div>`;
const chips = (list) => list.length ? `<div class="chips">${list.slice(0, 6).map((t) => `<span class="tagc">${esc(t)}</span>`).join('')}</div>` : '';
const imgChips = (list) => list.map((u) => `<div class="imgchip">Image \u00b7 ${esc(hostOf(u))}</div>`).join('');

// A JSON object becomes readable rows instead of a block of code.
function jsonRows(o) {
  const show = (v) => {
    if (Array.isArray(v)) return `${v.length} ${v.length === 1 ? 'item' : 'items'}`;
    const t = String(v);
    // Keys, ids and coordinates: long runs with no spaces read better shortened in the middle.
    return t.length > 28 && !/\s/.test(t) ? `${t.slice(0, 12)}\u2026${t.slice(-8)}` : t;
  };
  const list = Object.entries(o).filter(([, v]) => v === null || Array.isArray(v) || ['string', 'number', 'boolean'].includes(typeof v)).slice(0, 8)
    .map(([k, v]) => [k.replace(/[_-]/g, ' ').replace(/^./, (c) => c.toUpperCase()), show(v)]);
  const more = Object.keys(o).length - list.length;
  return rows(list) + (more > 0 ? `<div class="small muted" style="margin-top:6px">${more} more ${more === 1 ? 'field' : 'fields'} in the technical details</div>` : '');
}

// Text with a block of data stuck on the end (some apps do this): split it so the words read as
// words and the data shows as rows.
function splitData(s) {
  s = String(s || '');
  for (let i = s.indexOf('{'); i !== -1; i = s.indexOf('{', i + 1)) {
    const o = json(s.slice(i));
    if (o) return { words: s.slice(0, i).trim(), data: o };
  }
  return { words: s, data: null };
}

function contentPreview(ev) {
  if (!ev?.content) return '';
  const o = json(ev.content);
  return `<div class="pv glass">${o ? jsonRows(o) : text(ev.content)}</div>`;
}

// ctx: { names: {pubkey: name}, titles: {coord: title}, site }
export function explain(item, ctx = {}) {
  const names = ctx.names || {}, site = ctx.site || 'This site';
  const who = (pk) => (pk && names[pk]) || (/^[0-9a-f]{64}$/i.test(pk || '') ? shortNpub(pk.toLowerCase()) : 'someone');
  const ev = item.event;
  const r = (title, plain, label, preview = '') => ({ title, plain, label, preview });

  switch (item.method) {
    case 'getPublicKey':
      return r('Know <em>who you are</em>', `Lets ${site} see your public key. It can\u2019t sign anything or see your secret key.`, 'Sharing');
    case 'nip04.encrypt': case 'nip44.encrypt': {
      const pt = item.plaintext || '';
      const o = json(pt);
      return r('Send a <em>private message</em>', `Encrypted so only ${who(item.peer)} can read it.`, 'Sending as',
        `<div class="pv glass"><div class="ph">To <b>${esc(who(item.peer))}</b></div>${pt ? (o ? jsonRows(o) : text(pt)) : ''}</div>`);
    }
    case 'nip04.decrypt': case 'nip44.decrypt':
      return r('Read a <em>private message</em>', `Lets ${site} read a message ${who(item.peer)} sent you.`, 'Reading as');
    case 'signEvent': break;
    default:
      return r(`<em>${esc(item.method)}</em>`, 'A request this signer doesn\u2019t recognise.', 'As');
  }

  const k = ev?.kind;
  const c = json(ev?.content) || {};
  switch (k) {
    case 0:
      return r('Update your <em>profile</em>', 'Changes your public name and picture everywhere on Nostr.', 'Updating',
        `<div class="pv glass">${rows([['Name', c.display_name || c.displayName || c.name], ['About', c.about], ['Website', c.website],
          ['Lightning', c.lud16 || c.lud06], ['Picture', c.picture ? 'Changed' : ''], ['Banner', c.banner ? 'Changed' : ''], ['Verified as', c.nip05]])}</div>`);
    case 1: {
      const reply = tagsOf(ev, 'e').length > 0;
      const { words, data } = splitData(ev.content);
      const { text: t, images } = richText(words);
      const tags = [...new Set(tagsOf(ev, 't').map((x) => `#${x}`))].filter((x) => !(ev.content || '').toLowerCase().includes(x.toLowerCase()));
      return r(reply ? 'Post a <em>reply</em>' : 'Post a <em>public note</em>', 'Anyone on Nostr can see it. Notes can\u2019t be edited later.', 'Posting as',
        `<div class="pv glass">${t ? `<div class="txt">${t}</div>` : (data ? '' : '<span class="small muted">No text</span>')}${imgChips(images)}${chips(tags)}</div>${data ? `<div class="pv glass"><div class="ph">Data included with this note</div>${jsonRows(data)}</div>` : ''}`);
    }
    case 3: {
      const n = tagsOf(ev, 'p').length;
      return r('Update <em>who you follow</em>', 'This replaces your whole follow list with the one below.', 'Updating',
        `<div class="pv glass">${rows([['Following', `${n.toLocaleString('en-GB')} ${n === 1 ? 'person' : 'people'}`], ['Hashtags', tagsOf(ev, 't').length || '']])}</div>`);
    }
    case 4: case 14:
      return r('Send a <em>private message</em>', `To ${who(tag(ev, 'p'))}.`, 'Sending as', contentPreview(ev));
    case 5:
      return r('Delete <em>something you posted</em>', 'Asks relays to remove it. Copies others saved may remain.', 'Deleting as',
        `<div class="pv glass">${rows([['Items', String(tagsOf(ev, 'e').length + tagsOf(ev, 'a').length)], ['Reason', ev.content]])}</div>`);
    case 6:
      return r('<em>Repost</em> a note', 'Shares it with your followers.', 'Reposting as');
    case 7: {
      const v = ev.content || '+';
      const what = v === '+' ? 'Like' : v === '-' ? 'Dislike' : v;
      return r(`React with <em>${esc(what)}</em>`, `Public reaction to a post by ${who(tag(ev, 'p'))}.`, 'Reacting as');
    }
    case 9734: {
      const amt = Number(tag(ev, 'amount')) / 1000;
      return r('Request a <em>zap</em>', `Prepares a Lightning payment to ${who(tag(ev, 'p'))}. You still confirm the payment in your wallet.`, 'Zapping as',
        `<div class="pv glass">${amt > 0 ? `<div class="big">${esc(sats(amt))}</div>` : ''}${ev.content ? text(ev.content) : ''}</div>`);
    }
    case 1440:
      return r('List an <em>auction lot</em>', 'Publishes your lot so people can bid in sats.', 'Selling as',
        `<div class="pv glass">${rows([['Lot', c.title || tag(ev, 'title')], ['Starts at', c.start_price || c.startPrice ? sats(c.start_price || c.startPrice) : ''], ['Reserve', c.reserve ? sats(c.reserve) : '']])}</div>`);
    case 1441: {
      const coord = tagsOf(ev, 'a').find((a) => String(a).startsWith('1440:')) || c.auction;
      const seller = String(coord || '').split(':')[1];
      const title = (ctx.titles || {})[coord] || String(coord || '').split(':').slice(2).join(':') || 'this lot';
      return r('Place a <em>bid</em>', 'Your sats are held for this bid. If you\u2019re outbid they come straight back.', 'Bidding as',
        `<div class="pv glass">${Number(c.amount) > 0 ? `<div class="big">${esc(sats(c.amount))}</div>` : ''}
          <div class="lotrow"><b>${esc(clip(title, 60))}</b>${seller ? `<span class="small muted">Lot by ${esc(who(seller))}</span>` : ''}</div>
          ${c.proofs || c.token ? '<div class="okline">Paid from your Cashu wallet</div>' : ''}</div>`);
    }
    case 30402: {
      const price = ev.tags.find((t) => t[0] === 'price');
      return r('Publish a <em>product listing</em>', 'Lists it for sale on Nostr marketplaces.', 'Selling as',
        `<div class="pv glass">${rows([['Title', tag(ev, 'title')], ['Price', !price ? '' : /^(sats?|sat)$/i.test(price[2] || '') && isFinite(price[1]) ? sats(price[1]) : `${isFinite(price[1]) ? Number(price[1]).toLocaleString('en-GB') : price[1]} ${price[2] || ''}`.trim()], ['Summary', tag(ev, 'summary')], ['Location', tag(ev, 'location')]])}</div>`);
    }
    case 30023:
      return r('Publish an <em>article</em>', 'A long-form post anyone on Nostr can read.', 'Publishing as',
        `<div class="pv glass">${rows([['Title', tag(ev, 'title')], ['Summary', tag(ev, 'summary')]])}</div>`);
    case 10002: {
      const list = tagsOf(ev, 'r');
      return r('Update your <em>relay list</em>', 'Tells apps which relays to use to find your posts.', 'Updating',
        `<div class="pv glass">${list.slice(0, 8).map((u) => `<div class="row2"><span>Relay</span><b>${esc(hostOf(u))}</b></div>`).join('')}${list.length > 8 ? `<div class="small muted">and ${list.length - 8} more</div>` : ''}</div>`);
    }
    case 22242:
      return r('Sign in to a <em>relay</em>', `Proves to ${hostOf(tag(ev, 'relay')) || 'the relay'} that it\u2019s you. Nothing is posted.`, 'Signing in as');
    case 27235:
      return r(`Sign in to <em>${esc(hostOf(tag(ev, 'u')) || site)}</em>`, 'Proves it\u2019s you to that website. Nothing is posted.', 'Signing in as');
    case 24133:
      return r('Connect a <em>remote app</em>', 'Lets an app ask this signer for signatures.', 'Connecting as');
    case 24242:
      return r(`${tag(ev, 't') === 'delete' ? 'Delete a file from' : 'Upload a file to'} <em>Blossom</em>`, tag(ev, 't') === 'delete' ? 'Lets a media server remove a file for you.' : 'Lets a media server store a file for you.', tag(ev, 't') === 'delete' ? 'Deleting as' : 'Uploading as');
    case 16: case 17:
      return r(k === 16 ? 'Send an <em>order update</em>' : 'Send a <em>payment receipt</em>', `To ${who(tag(ev, 'p'))}, about an order.`, 'Sending as', contentPreview(ev));
    case 30617:
      return r('Announce a <em>git repository</em>', 'Publishes the repository so others can find it.', 'Publishing as',
        `<div class="pv glass">${rows([['Repository', tag(ev, 'name') || tag(ev, 'd')], ['Description', tag(ev, 'description')]])}</div>`);
    case 1617: case 1618: case 1619: case 1621:
      return r({ 1617: 'Send a <em>git patch</em>', 1618: 'Open a <em>pull request</em>', 1619: 'Update a <em>pull request</em>', 1621: 'Open an <em>issue</em>' }[k],
        'Public on the repository.', 'Posting as',
        `<div class="pv glass">${rows([['Subject', tag(ev, 'subject') || String(ev.content || '').split('\n')[0]], ['Repository', String(tag(ev, 'a') || '').split(':').slice(2).join(':')]])}</div>`);
    default: {
      const v = item.kindName;
      return r(v ? `${esc(v[0].toUpperCase() + v.slice(1))}` : `Sign a <em>kind ${esc(k)}</em> event`,
        v ? 'Signed with your key and published by this site.' : 'This signer doesn\u2019t know this type yet. Check the details before allowing.', 'Signing as', contentPreview(ev));
    }
  }
}
