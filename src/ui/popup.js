// Plebeian Signer popup: onboarding, unlock, Keys, Alerts, Sites and Settings in the Aurora glass design.
import {
  ext, send, esc, $, $$, npub, shortNpub, toast, shake, timeAgo, copy, permLabel, icon, hueOf, orbVars, cardVars, orb,
  favicon, applyTheme, ambient, motes, countUp, bindPeeks, pwField, segSetup, fmt, reduceMotion, STRENGTH, setHTML, addHTML,
} from './common.js';
import { passphraseStrength } from '../lib/vault.js';

const TAB_MODE = new URLSearchParams(location.search).has('tab');
if (TAB_MODE) document.body.className = 'tab';
const app = $('#app');
applyTheme(app);
setHTML(app, '<div class="banner" id="banner" role="status"></div><div id="top"></div><div class="stage" id="stage"></div><div id="tabs"></div><div id="layer"></div>');
ambient(app);

const S = { st: null, feed: [], perms: {}, apps: [], tab: 'keys', filter: 'all', screen: null };
const LOGO = 'icons/logo.svg';
const DAY = 86400;
const active = () => S.st.profiles.find((p) => p.id === S.st.activeId) || S.st.profiles[0];
const unread = () => S.feed.filter((f) => !f.read && S.st.settings.notify[f.category] !== false).length;

// ---------- screen mounting ----------
let current = null;
function mount(html, full = false) {
  const stage = $('#stage'), old = current, el = document.createElement('div');
  el.className = `screen enter${full ? ' full' : ''}`;
  setHTML(el, html);
  stage.appendChild(el); current = el;
  if (old) { old.classList.add('leave'); setTimeout(() => old.remove(), 330); }
  bindPeeks(el);
  return el;
}
// re-render the current tab without the enter animation
function remount(html) {
  if (!current) return mount(html);
  current.classList.remove('enter');
  const top = current.scrollTop; setHTML(current, html); current.scrollTop = top; bindPeeks(current); return current;
}

function topbar(on) {
  const t = $('#top');
  if (!on) { setHTML(t, ''); return; }
  const p = active();
  setHTML(t, `<div class="bar">
    <span class="mark glass strong"><img src="${LOGO}" alt=""></span>
    <div class="title"><b>Plebeian Signer</b><span class="status"><i></i>Unlocked \u00b7 ${esc(p?.name || '')}</span></div>
    <button class="round" id="lockBtn" aria-label="Lock now" title="Lock now">${icon('lock')}</button></div>`);
  $('#lockBtn').onclick = async () => { await send('lock'); await refresh(); };
}
function tabbar(on) {
  const t = $('#tabs');
  if (!on) { setHTML(t, ''); return; }
  const n = unread();
  const tabs = [['keys', 'key', 'Keys'], ['alerts', 'bell', 'Alerts'], ['sites', 'globe', 'Sites'], ['settings', 'gear', 'Settings']];
  setHTML(t, `<nav class="tabbar glass strong" aria-label="Sections"><span class="glide"></span>${tabs.map(([k, i, l]) => `<button data-t="${k}" aria-label="${l}">${icon(i)}${l}${k === 'alerts' && n ? `<span class="pip">${n > 99 ? '99+' : n}</span>` : ''}</button>`).join('')}</nav>`);
  $$('[data-t]', t).forEach((b) => (b.onclick = async () => { if (S.tab === b.dataset.t) return; S.tab = b.dataset.t; glide(); try { [S.feed, S.perms, S.apps] = await Promise.all([send('feed'), send('perms'), send('apps')]); } catch {} if (S.tab === b.dataset.t) renderTab(); }));
  glide();
}
function glide() {
  const idx = ['keys', 'alerts', 'sites', 'settings'].indexOf(S.tab);
  const g = $('.tabbar .glide'); if (g) g.style.transform = `translateX(${idx * 100}%)`;
  $$('.tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.t === S.tab));
}

// ---------- data ----------
async function refresh() {
  S.st = await send('state');
  applyTheme(app, S.st.settings.theme || 'dusk');
  if (!S.st.setUp) return welcome();
  if (S.st.locked) return unlockScreen();
  if (!S.st.profiles.length) return firstIdentity();
  [S.feed, S.perms, S.nodes, S.apps] = await Promise.all([send('feed'), send('perms'), send('nodes'), send('apps').catch(() => [])]);
  send('touch').catch(() => {});
  main();
  // Banners live in each identity's public profile; pull any changes and redraw the cards.
  send('syncProfiles').then(async (r) => {
    if (!r?.changed) return;
    S.st = await send('state');
    if (S.tab === 'keys' && !document.querySelector('.sheet.open')) { topbar(true); tabKeys(false); }
  }).catch(() => {});
}

// ---------- onboarding ----------
const heroMark = (style = '') => `<div class="hero-mark" style="${style}"><span class="halo"></span><span class="ring"></span><span class="ring"></span><span class="disc glass strong"><img src="${LOGO}" alt="Plebeian logo"></span></div>`;

function welcome() {
  closeSheet(); topbar(false); tabbar(false);
  const el = mount(`${heroMark()}
    <div style="text-align:center"><div class="eyebrow">Plebeian Signer</div><div class="h1">Your keys, kept close.</div>
    <p class="lead">Sign in to Nostr apps without sharing your secret key, and hear the moment a sale lands.</p></div>
    <div class="glass" style="padding:2px 0">
      <div class="feat"><span class="fi c-sale">${icon('key')}</span><div><b>Many identities, one vault</b><span>Create or import as many keys as you like</span></div></div>
      <div class="feat"><span class="fi c-ship">${icon('shield')}</span><div><b>You approve every request</b><span>Sites ask first. You decide once or always.</span></div></div>
      <div class="feat"><span class="fi c-paid">${icon('bell')}</span><div><b>Marketplace alerts</b><span>Sales, purchases and messages, in sats</span></div></div>
    </div>
    <div style="margin-top:18px"><button class="btn primary block" id="go">Get started</button></div>`, true);
  $('#go', el).onclick = passphraseScreen;
}

function passphraseScreen() {
  topbar(false); tabbar(false);
  const el = mount(`
    <div class="row" style="margin-top:8px"><button class="round" id="back" aria-label="Back">${icon('back')}</button><div class="grow"></div><span class="queue">Step 1 of 2</span></div>
    <div class="progress"><i class="on"></i><i></i></div>
    <div><div class="h1" style="margin-top:18px">Choose a passphrase</div><p class="lead">It locks your vault on this device. Nobody can recover it, so pick something memorable.</p></div>
    <form id="pf" autocomplete="off">
      <label class="field"><span>Passphrase</span>${pwField('p1', 'At least 8 characters', 'new-password')}</label>
      <div class="meter"><span class="mini orb" id="mini" style="${orbVars(40)};transform:scale(.6);filter:saturate(.3)"></span><span class="bar2"><i id="mbar"></i></span><span class="lbl muted" id="mlbl">Start typing</span></div>
      <label class="field"><span>Confirm passphrase</span><div class="pw"><input class="input" id="p2" type="password" placeholder="Type it again" autocomplete="new-password"></div></label>
      <label class="ack"><input type="checkbox" id="ack"><span>I understand that if I forget this passphrase, the keys in this vault can\u2019t be recovered.</span></label>
      <div class="err" id="perr"></div>
      <button class="btn primary block" id="mk" type="submit">Continue</button>
    </form>`, true);
  $('#back', el).onclick = welcome;
  const p1 = $('#p1', el);
  p1.addEventListener('input', () => {
    const v = p1.value; const sc = !v ? -1 : v.length < 8 ? 0 : Math.max(1, Math.min(4, Number(passphraseStrength(v)) || 0));
    const L = sc < 0 ? ['Start typing', '#847b98', 0, 40] : STRENGTH[sc];
    $('#mbar').style.width = `${L[2]}%`; $('#mbar').style.background = L[1];
    $('#mlbl').textContent = L[0]; $('#mlbl').style.color = L[1];
    const s = Math.max(0, sc);
    $('#mini').setAttribute('style', `${orbVars(L[3])};transform:scale(${0.6 + s * 0.12});filter:saturate(${0.3 + s * 0.2})`);
  });
  $('#pf', el).onsubmit = async (e) => {
    e.preventDefault();
    const a = p1.value, b = $('#p2', el).value, err = $('#perr', el);
    if (a.length < 8) { err.textContent = 'A little longer, at least 8 characters.'; return shake(p1); }
    if (a !== b) { err.textContent = 'Those two don\u2019t match yet.'; return shake($('#p2', el)); }
    if (!$('#ack', el).checked) { err.textContent = 'Please tick the box to confirm.'; return shake($('.ack', el)); }
    const btn = $('#mk', el); btn.disabled = true; setHTML(btn, `${icon('refresh', 'spin')}Sealing your vault\u2026`);
    try { await send('setup', { passphrase: a }); S.st = await send('state'); firstIdentity(); }
    catch (x) { err.textContent = x.message; btn.disabled = false; btn.textContent = 'Continue'; }
  };
}

function identityForm(prefix, hue, name) {
  return `
    <div class="seg glass" id="${prefix}seg"><span class="knob"></span><button type="button" class="on" data-m="roll">${icon('dice')}Roll new</button><button type="button" data-m="import">${icon('import')}Import</button></div>
    <label class="field"><span>Name</span><input class="input" id="${prefix === 'f' ? 'nm' : 'anm'}" value="${esc(name)}" maxlength="40" autocomplete="off"></label>
    <label class="field" id="${prefix}sec" hidden><span>Secret key (nsec or hex)</span><input class="input mono" id="${prefix === 'f' ? 'ns' : 'ans'}" placeholder="nsec1\u2026" autocomplete="off" spellcheck="false"></label>
    <p class="small muted" id="${prefix}hint" style="margin:8px 2px 0">You can add a profile picture once it\u2019s created.</p>
    <div class="err" id="${prefix}err"></div>`;
}
function wireIdentityForm(root, prefix, orbEl, getName, state) {
  segSetup($(`#${prefix}seg`, root), (m) => { $(`#${prefix}sec`, root).hidden = m !== 'import'; state.mode = m; $(`#${prefix}hint`, root).textContent = m === 'import' ? 'If this key already has a Nostr profile picture, it\u2019s picked up automatically.' : 'You can add a profile picture once it\u2019s created.'; });
  const upd = () => { orbEl.style.cssText = `${orbVars(state.hue)};transition:all .8s var(--ease)` + (orbEl.dataset.center ? ';margin:0 auto' : ''); $('b', orbEl).textContent = ((getName() || '?').trim()[0] || '?').toUpperCase(); };
  upd();
  return upd;
}

function firstIdentity() {
  topbar(false); tabbar(false);
  const state = { hue: 322, mode: 'roll' };
  const el = mount(`
    <div class="row" style="margin-top:8px"><div class="grow"></div><span class="queue">Step 2 of 2</span></div>
    <div class="progress"><i class="on"></i><i class="on"></i></div>
    <div style="text-align:center;margin-top:20px"><span id="fOrb" data-center="1" class="orb s112"><b>M</b></span></div>
    <div><div class="h1" style="text-align:center;margin-top:16px">Your first identity</div><p class="lead" style="text-align:center">Roll a brand new key, or bring one you already use.</p></div>
    <form id="idf" autocomplete="off">${identityForm('f', state.hue, 'My Shop')}
    <button class="btn primary block" id="mkid" type="submit">${icon('sparkle')}Create identity</button></form>`, true);
  const upd = wireIdentityForm(el, 'f', $('#fOrb', el), () => $('#nm', el).value, state);
  $('#nm', el).addEventListener('input', upd);
  $('#idf', el).onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#mkid', el); btn.disabled = true; setHTML(btn, `${icon('refresh', 'spin')}${state.mode === 'import' ? 'Importing and looking up profile\u2026' : 'Creating\u2026'}`);
    try {
      await send('addIdentity', { name: $('#nm', el).value, nsec: state.mode === 'import' ? $('#ns', el).value : undefined });
      motes(); toast('Vault created'); S.tab = 'keys';
      setTimeout(refresh, 450);
    } catch (x) { $('#ferr', el).textContent = x.message; shake($('#ns', el)); btn.disabled = false; setHTML(btn, `${icon('sparkle')}Create identity`); }
  };
}

function unlockScreen() {
  closeSheet(); topbar(false); tabbar(false);
  const s = S.st.settings;
  const el = mount(`${heroMark('margin-top:46px')}
    <div style="text-align:center"><div class="h1">Welcome back</div><p class="lead">Unlock your vault to sign and see alerts.</p></div>
    <form id="uf"><div>${pwField('pp', 'Passphrase')}<div class="err" id="err"></div></div>
    <button class="btn primary block" id="ub" type="submit">${icon('unlock')}Unlock</button></form>
    <div style="text-align:center;margin-top:14px" class="small muted">${s.autoLockMin ? `Locks itself after ${s.autoLockMin >= 60 ? `${s.autoLockMin / 60} hour${s.autoLockMin > 60 ? 's' : ''}` : `${s.autoLockMin} min`} idle` : 'Locks when the browser closes'}</div>`, true);
  setTimeout(() => $('#pp')?.focus({ preventScroll: true }), 350);
  $('#uf', el).onsubmit = async (e) => {
    e.preventDefault();
    const v = $('#pp', el).value;
    if (!v) { $('#err', el).textContent = 'Enter your passphrase.'; return shake($('#pp', el)); }
    const b = $('#ub', el); b.disabled = true; setHTML(b, `${icon('refresh', 'spin')}Unlocking\u2026`);
    try { await send('unlock', { passphrase: v }); el.classList.add('unlocking'); setTimeout(refresh, 500); }
    catch { $('#err', el).textContent = 'That passphrase didn\u2019t open the vault.'; shake($('#pp', el)); b.disabled = false; setHTML(b, `${icon('unlock')}Unlock`); $('#pp', el).select(); }
  };
}

// ---------- main ----------
function main() { topbar(true); tabbar(true); renderTab(true); }
function renderTab(fresh = true) {
  closeSheet();
  ({ keys: tabKeys, alerts: tabAlerts, sites: tabSites, settings: tabSettings })[S.tab](fresh);
}

function salesStats() {
  const now = Date.now() / 1000, byOrder = new Map(), days = Array(7).fill(0);
  let loose = 0;
  for (const f of S.feed) {
    if ((f.role || f.category) !== 'sale' || !f.amount || now - f.ts > 7 * DAY) continue;
    const k = f.orderId || f.id;
    if (byOrder.has(k)) continue; // order + receipt for the same order count once
    byOrder.set(k, f.amount);
    const d = Math.min(6, Math.floor((now - f.ts) / DAY)); days[6 - d] += f.amount;
    if (!f.orderId) loose++;
  }
  const total = [...byOrder.values()].reduce((a, b) => a + b, 0);
  return { total, count: byOrder.size, days, loose };
}

function tabKeys(fresh) {
  const list = S.st.profiles, act = active(), ai = Math.max(0, list.indexOf(act));
  const sites = Object.keys(S.perms).filter((o) => S.perms[o][act.id]).length;
  const { total } = salesStats();
  const html = `
    <div class="deck${list.length > 1 ? '' : ' solo'}" id="deck"><div class="track" id="track">${list.map((x, i) => `<div class="slot" data-i="${i}"><div class="idcard${x.banner ? ' has-bnr' : ''}" style="${cardVars(hueOf(x))}" data-i="${i}">
      ${x.banner ? `<img class="bnr" src="${esc(x.banner)}" alt="" referrerpolicy="no-referrer" decoding="async" draggable="false">` : ''}<span class="mesh"></span><span class="rings"></span><span class="shine"></span>
      <div class="top">${orb(x, 44)}<div class="who"><div class="nm">${esc(x.name)}</div></div><span class="tag">${x.id === act.id ? '<i></i>Active' : 'Tap to use'}</span></div>
      <div class="foot"><button class="pk" data-copy="${esc(x.pubkey)}">${esc(shortNpub(x.pubkey))}${icon('copy')}</button></div></div></div>`).join('')}</div></div>
    <div class="dots" id="dots">${list.length > 1 ? list.map((_, i) => `<i class="${i === ai ? 'on' : ''}"></i>`).join('') : ''}</div>
    <div class="tiles">
      <div class="tile glass"><b data-count="${list.length}">0</b><span>${list.length === 1 ? 'Identity' : 'Identities'}</span></div>
      <div class="tile glass"><b data-count="${sites}">0</b><span>${sites === 1 ? 'Site' : 'Sites'}</span></div>
      <div class="tile glass"><b data-count="${total}">0</b><span>Sats this week</span></div>
    </div>
    <div class="sect"><span class="h3">Identities</span><button class="btn sm" id="add">${icon('plus')}Add</button></div>
    <div class="list glass idlist">${list.map((x) => `<div class="li" role="button" tabindex="0" data-id="${x.id}">${orb(x, 40)}<div class="grow"><div class="t">${esc(x.name)}</div><div class="s mono">${esc(shortNpub(x.pubkey))}</div></div>${x.id === act.id ? `<span class="check">${icon('check')}</span>` : ''}<button class="more" data-edit="${x.id}" aria-label="Manage ${esc(x.name)}" title="Manage">${icon('pen')}</button></div>`).join('')}</div>
    ${act.picture ? '' : `<button class="picnudge glass" id="nudge"><span class="ei">${icon('camera')}</span><div class="grow"><b>Add a profile picture</b><span>Shown here and on your public Nostr profile</span></div>${icon('chev', 'chev')}</button>`}
    <div class="note glass" style="margin-top:14px">${icon('shield')}<span>Sites only ever see your public key. Your secret keys stay sealed in this browser behind your passphrase.</span></div>`;
  const el = fresh ? mount(html) : remount(html);
  deckSetup(el, ai); countUp(el);
  $('#add', el).onclick = addSheet;
  if ($('#nudge', el)) $('#nudge', el).onclick = () => manageSheet(act.id);
  $$('[data-copy]', el).forEach((b) => (b.onclick = (e) => { e.stopPropagation(); copy(npub(b.dataset.copy), 'Public key copied'); }));
  $$('.idlist .li', el).forEach((r) => {
    const use = () => useIdentity(r.dataset.id);
    r.onclick = (e) => { if (!e.target.closest('[data-edit]')) use(); };
    r.onkeydown = (e) => { if (e.key === 'Enter' && e.target === r) use(); };
  });
  $$('[data-edit]', el).forEach((b) => (b.onclick = (e) => { e.stopPropagation(); manageSheet(b.dataset.edit); }));
}
async function useIdentity(id) {
  if (id === S.st.activeId) return;
  await send('setActive', { id }); S.st.activeId = id;
  topbar(true); tabKeys(false); toast(`Now signing as ${active().name}`);
}
function deckSetup(el, start) {
  const deck = $('#deck', el), track = $('#track', el), n = S.st.profiles.length;
  let idx = start;
  const w = () => deck.offsetWidth;
  // Each card is 78% of the deck, so the next and previous cards peek in at the sides.
  const SLOT = n > 1 ? 78 : 100, OFF = (100 - SLOT) / 2;
  const pos = (i, px = 0) => `translateX(calc(${OFF - i * SLOT}% + ${px}px))`;
  const go = (i) => {
    idx = Math.max(0, Math.min(n - 1, i)); track.style.transform = pos(idx);
    $$('.slot', el).forEach((s, j) => s.classList.toggle('on', j === idx));
    $$('#dots i', el).forEach((d, j) => d.classList.toggle('on', j === idx));
  };
  const pick = (i) => { const prev = idx; go(i); if (prev !== idx) { const id = S.st.profiles[idx].id; setTimeout(() => useIdentity(id), 650); } };
  track.style.transition = 'none'; go(idx); requestAnimationFrame(() => (track.style.transition = ''));
  $$('#dots i', el).forEach((d, j) => (d.onclick = () => pick(j)));
  deck.tabIndex = 0;
  deck.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') pick(idx - 1); else if (e.key === 'ArrowRight') pick(idx + 1); });
  let sx = 0, sy = 0, dx = 0, drag = false, down = false, card = null;
  deck.addEventListener('pointermove', (e) => {
    if (down) {
      dx = e.clientX - sx;
      if (!drag && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(e.clientY - sy)) { drag = true; track.classList.add('dragging'); if (card) card.style.transform = ''; }
      if (drag) { const edge = (idx === 0 && dx > 0) || (idx === n - 1 && dx < 0) ? 0.3 : 1; track.style.transform = pos(idx, dx * edge); return; }
    }
    if (reduceMotion()) return;
    const c = e.target.closest('.slot.on .idcard'); if (!c || drag) return; card = c;
    const r = c.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
    c.style.transition = 'transform .25s var(--ease)';
    c.style.transform = `rotateY(${(px - 0.5) * 10}deg) rotateX(${(0.5 - py) * 8}deg) translateZ(0)`;
    c.style.setProperty('--mx', `${px * 100}%`); c.style.setProperty('--my', `${py * 100}%`);
  });
  const flat = () => { if (card) { card.style.transition = ''; card.style.transform = ''; } };
  deck.addEventListener('pointerleave', flat);
  deck.addEventListener('pointerdown', (e) => { if (e.target.closest('.pk')) return; down = true; drag = false; sx = e.clientX; sy = e.clientY; dx = 0; });
  const end = (e) => {
    if (!down) return; down = false; track.classList.remove('dragging');
    if (drag) pick(idx + (dx < -w() * 0.15 ? 1 : dx > w() * 0.15 ? -1 : 0));
    else if (e.type === 'pointerup') { const s = e.target.closest('.slot'); if (s && +s.dataset.i !== idx) pick(+s.dataset.i); }
    flat();
  };
  deck.addEventListener('pointerup', end); deck.addEventListener('pointercancel', end);
}

// ---------- alerts ----------
const CHIP = { sale: ['c-sale', 'sale'], paid: ['c-paid', 'paid'], invoice: ['c-paid', 'invoice'], shipping: ['c-ship', 'shipping'], status: ['c-req', 'status'], cancel: ['c-req', 'cancel'], message: ['c-msg', 'message'], gavel: ['c-sale', 'gavel'], outbid: ['c-paid', 'outbid'], refund: ['c-req', 'refund'], trophy: ['c-paid', 'trophy'], sold: ['c-sale', 'sold'], 'node-critical': ['c-node-crit', 'shield'], 'node-warning': ['c-node-warn', 'shield'], 'node-ok': ['c-node-ok', 'check'] };
function sparkPath(days) {
  const max = Math.max(1, ...days), pts = days.map((v, i) => [2 + i * (126 / 6), 46 - (v / max) * 38]);
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], cx = (x0 + x1) / 2; d += ` C${cx} ${y0} ${cx} ${y1} ${x1} ${y1}`; }
  return { line: d, area: `${d} V52 H2Z` };
}
function tabAlerts(fresh) {
  const f = S.filter, multi = S.st.profiles.length > 1;
  const st = salesStats(), sp = sparkPath(st.days);
  const purchases = S.feed.filter((a) => (a.role || a.category) === 'purchase' && Date.now() / 1000 - a.ts < 7 * DAY).length;
  const row = (a) => {
    const [c, i] = CHIP[a.icon] || ['c-req', 'bell'];
    const who = multi ? S.st.profiles.find((p) => p.id === a.identityId) : null;
    return `<button class="alert glass ${a.read ? '' : 'unread'}" data-alert="${esc(a.id)}"><span class="chip ${c}">${icon(i)}</span>
      <div class="grow"><div class="t"><span>${esc(a.title)}</span><time>${timeAgo(a.ts)}</time></div><div class="b">${esc(a.body)}</div>
      <div class="m">${a.amount && (a.role === 'sale' || a.icon === 'refund' || a.icon === 'trophy') ? `<span class="sats">${fmt(a.amount)} sats</span> \u00b7 ` : ''}${who ? `<span class="who">${orb(who, 14)}${esc(who.name)}</span> \u00b7 ` : ''}${a.category === 'node' ? `<span class="who">${esc(a.node)}</span> \u00b7 ${a.state === 'resolved' ? 'Resolved' : `Open Node alerts ${icon('ext', 'chev')}`}` : a.url ? `Open in Plebeian ${icon('ext', 'chev')}` : ''}</div></div></button>`;
  };
  const listHtml = (f) => {
  const items = S.feed.filter((a) => f === 'all' || a.category === f).sort((a, b) => b.ts - a.ts);
  const sod = new Date(); sod.setHours(0, 0, 0, 0);
  const groups = [['Today', items.filter((a) => a.ts * 1000 >= sod)], ['Earlier', items.filter((a) => a.ts * 1000 < sod)]].filter(([, l]) => l.length);
  const empty = {
    all: ['bell', 'No alerts yet', 'Orders, bids and messages from Plebeian will show up here.'],
    orders: ['sale', 'No orders yet', 'New sales, payments and order updates land here.'],
    shipping: ['shipping', 'Nothing on the move', 'Parcel news for your orders shows up here.'],
    messages: ['message', 'No messages', 'Order chats with buyers and sellers appear here.'],
    node: ['shield', 'Your nodes are fine', 'Problems on a Plebeian node you run show up here.'],
    bids: ['gavel', 'No bids yet', 'Outbid? Won? Refunded? You\u2019ll know here the moment it happens.'],
    auctions: ['sold', 'No auction news', 'Bids on your lots and their results show up here.'],
  }[f] || ['bell', 'Nothing here', ''];
  return `${groups.map(([g, l]) => `<div class="group">${g}</div>${l.map(row).join('')}`).join('') || `<div class="glass empty" style="margin-top:14px"><div class="ei">${icon(empty[0])}</div><b>${empty[1]}</b><p>${empty[2]}</p></div>`}
    ${items.length ? `<div style="text-align:center;margin-top:10px"><button class="btn quiet sm" id="readall">Mark all as read</button></div>` : ''}`;
  };
  const open = {};
  if (S.st.settings.notify.node !== false) for (const a of S.feed) if (a.category === 'node' && a.state === 'open') (open[a.node] ||= []).push(a);
  const nodeCard = Object.keys(open).length ? `<div class="nodes glass strong">${Object.entries(open).map(([n, l]) => {
    const crit = l.some((a) => a.severity === 'critical');
    return `<button class="nrow" data-node="${esc(n)}"><span class="chip ${crit ? 'c-node-crit' : 'c-node-warn'}">${icon('shield')}</span><div class="grow"><div class="t"><span>${esc(n)}</span></div><div class="b">${l.length} open ${l.length === 1 ? 'alert' : 'alerts'} \u00b7 ${esc(l[0].title)}</div></div>${icon('chev', 'chev')}</button>`;
  }).join('')}</div>` : '';
  const html = `${nodeCard}
    <div class="summary glass strong">
      <div class="row2"><div class="eyebrow grow">This week</div><button class="round iconbtn" id="rf" aria-label="Check now" title="Check now">${icon('refresh')}</button></div>
      <div class="big"><span class="sats" data-count="${st.total}">0</span> <span class="small muted" style="font-weight:700;letter-spacing:0">sats</span></div>
      <div class="small muted">${st.count} ${st.count === 1 ? 'sale' : 'sales'} \u00b7 ${purchases} purchase ${purchases === 1 ? 'update' : 'updates'}</div>
      <svg class="spark" viewBox="0 0 130 52" aria-hidden="true"><path class="area" d="${sp.area}"/><path class="line" d="${sp.line}"/></svg>
    </div>
    <div class="seg glass" id="aseg" style="margin-top:14px" data-chips="6"><span class="knob"></span>${[['all', 'All'], ['orders', 'Orders'], ['shipping', 'Shipping'], ['messages', 'Messages'], ['bids', 'Bids'], ['auctions', 'Auctions']].map(([k, l]) => `<button data-m="${k}" class="${f === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div id="alist">${listHtml(f)}</div>`;
  const el = fresh ? mount(html) : remount(html);
  if (fresh) countUp(el); else $$('[data-count]', el).forEach((n) => (n.textContent = fmt(+n.dataset.count)));
  // Filters swap only the list, with a soft crossfade; the summary and slider stay put.
  let swap = 0;
  const bindList = () => {
    const ra = $('#readall', el);
    if (ra) ra.onclick = async () => { await send('markRead', {}); S.feed.forEach((a) => (a.read = true)); tabbar(true); $$('.alert.unread', el).forEach((b) => b.classList.remove('unread')); toast('All caught up'); };
    $$('.nrow', el).forEach((b) => (b.onclick = async () => {
      const l = S.feed.filter((x) => x.category === 'node' && x.state === 'open' && x.node === b.dataset.node);
      const ids = l.filter((x) => !x.read).map((x) => x.id);
      if (ids.length) { await send('markRead', { ids }); l.forEach((x) => (x.read = true)); tabbar(true); }
      if (l[0]?.url) ext.tabs.create({ url: l[0].url });
    }));
    $$('.alert', el).forEach((b) => (b.onclick = async () => {
      const a = S.feed.find((x) => x.id === b.dataset.alert); if (!a) return;
      await send('markRead', { ids: [a.id] }); a.read = true; b.classList.remove('unread'); tabbar(true);
      if (a.url) ext.tabs.create({ url: a.url });
    }));
  };
  segSetup($('#aseg', el), (m) => {
    S.filter = m; const list = $('#alist', el), n = ++swap;
    list.classList.add('swap');
    setTimeout(() => { if (n !== swap) return; setHTML(list, listHtml(m)); bindList(); requestAnimationFrame(() => list.classList.remove('swap')); }, 160);
  });
  $('#rf', el).onclick = async () => {
    const b = $('#rf', el); b.firstElementChild.classList.add('spin');
    try { const r = await send('checkNow'); S.feed = await send('feed'); tabbar(true); tabAlerts(false); toast(r?.added ? `${r.added} new` : 'All caught up'); }
    catch (x) { toast(x.message); b.firstElementChild.classList.remove('spin'); }
  };
  bindList();
}

// ---------- sites ----------
const permChips = (o, byId) => {
  const ids = Object.keys(S.perms[o] || {});
  return ids.flatMap((i) => Object.entries(S.perms[o][i]).map(([k, v]) => `<span class="perm ${v === 'allow' ? '' : 'deny'}" title="${v === 'allow' ? 'Always allowed' : 'Always blocked'}${ids.length > 1 ? ` \u00b7 ${esc(byId[i]?.name || '')}` : ''}">${icon(v === 'allow' ? 'check' : 'x')}${esc(permLabel(k))}<button data-o="${esc(o)}" data-i="${esc(i)}" data-k="${esc(k)}" aria-label="Remove">${icon('x')}</button></span>`)).join('');
};
function appsSection(byId) {
  const list = S.apps || [];
  return `<div class="sect" style="margin-top:6px"><span class="h3">Connected apps</span><button class="btn sm" id="capp">${icon('link')}Connect an app</button></div>
    ${list.map((a) => `<div class="site glass appcard" data-app="${esc(a.id)}"><div class="row"><span class="fav brand app-ico">${icon('terminal')}</span>
      <div class="grow" style="min-width:0"><div style="font-weight:720;overflow:hidden;text-overflow:ellipsis">${esc(a.name || 'Connected app')}</div>
      <div class="small muted"><span class="relay inline"><i class="${a.live ? '' : 'idle'}"></i></span>${a.live ? 'Listening' : 'Connecting\u2026'} \u00b7 as ${esc(byId[a.identityId]?.name || 'removed identity')}${a.lastUsed ? ` \u00b7 ${esc(timeAgo(Math.floor(a.lastUsed / 1000)))}` : ''}</div></div>
      <button class="btn sm quiet danger" data-unapp="${esc(a.id)}">Disconnect</button></div>
      <div class="perms">${permChips(a.origin, byId)}</div></div>`).join('') || `<div class="note glass">${icon('link')}<span>Let an app outside the browser, such as ngit, ask this signer for signatures. Your keys stay here, and every request still asks you.</span></div>`}`;
}
function tabSites(fresh) {
  const origins = Object.keys(S.perms).filter((o) => !o.startsWith('app:')).sort();
  const byId = Object.fromEntries(S.st.profiles.map((p) => [p.id, p]));
  const html = `${appsSection(byId)}
    <div class="sect"><span class="h3">Connected sites</span><span class="small muted">${origins.length} ${origins.length === 1 ? 'site' : 'sites'}</span></div>
    ${origins.map((o) => {
      let host = o; try { host = new URL(o).host; } catch {}
      const ids = Object.keys(S.perms[o]);
      return `<div class="site glass" data-origin="${esc(o)}"><div class="row">${favicon(host)}
        <div class="grow" style="min-width:0"><div style="font-weight:720;overflow:hidden;text-overflow:ellipsis">${esc(host)}</div><div class="small muted">as ${ids.map((i) => esc(byId[i]?.name || 'removed identity')).join(', ')}</div></div>
        <button class="btn sm quiet danger" data-forget="${esc(o)}">Forget</button></div>
        <div class="perms">${ids.flatMap((i) => Object.entries(S.perms[o][i]).map(([k, v]) => `<span class="perm ${v === 'allow' ? '' : 'deny'}" title="${v === 'allow' ? 'Always allowed' : 'Always blocked'}${ids.length > 1 ? ` \u00b7 ${esc(byId[i]?.name || '')}` : ''}">${icon(v === 'allow' ? 'check' : 'x')}${esc(permLabel(k))}<button data-o="${esc(o)}" data-i="${esc(i)}" data-k="${esc(k)}" aria-label="Remove">${icon('x')}</button></span>`)).join('')}</div></div>`;
    }).join('') || `<div class="glass empty"><div class="ei">${icon('globe')}</div><b>No sites yet</b><p>When you choose \u201calways\u201d for a site, it shows up here so you can change your mind later.</p></div>`}
    ${origins.length ? '<p class="small muted" style="text-align:center;margin-top:14px">Remove a permission to be asked again next time.</p>' : ''}`;
  const el = fresh ? mount(html) : remount(html);
  $$('.perm button', el).forEach((b) => (b.onclick = async () => {
    b.closest('.perm').classList.add('gone');
    await send('revoke', { origin: b.dataset.o, identityId: b.dataset.i, key: b.dataset.k });
    S.perms = await send('perms'); setTimeout(() => tabSites(false), 380);
  }));
  $('#capp', el).onclick = connectSheet;
  $$('[data-unapp]', el).forEach((b) => (b.onclick = async () => {
    const card = b.closest('.site'); card.style.transition = 'all .5s var(--ease)'; card.style.opacity = 0; card.style.transform = 'translateX(30px)';
    await send('removeApp', { id: b.dataset.unapp }); [S.apps, S.perms] = await Promise.all([send('apps'), send('perms')]);
    setTimeout(() => tabSites(false), 420); toast('App disconnected');
  }));
  $$('[data-forget]', el).forEach((b) => (b.onclick = async () => {
    const card = b.closest('.site'); card.style.transition = 'all .5s var(--ease)'; card.style.opacity = 0; card.style.transform = 'translateX(30px)';
    await send('revoke', { origin: b.dataset.forget }); S.perms = await send('perms');
    setTimeout(() => tabSites(false), 420); toast('Site forgotten');
  }));
}

// ---------- settings ----------
function tabSettings(fresh) {
  const s = S.st.settings, isPleb = s.marketUrl === 'https://plebeian.market';
  const pref = localStorage.getItem('pleb-theme') || s.theme || 'dusk';
  const sw = (k, t, sub) => `<label class="li plain"><div class="grow"><div class="t">${t}</div>${sub ? `<div class="s">${sub}</div>` : ''}</div><input type="checkbox" class="switch" data-n="${k}" ${s.notify[k] !== false ? 'checked' : ''}></label>`;
  const html = `
    <div class="sect" style="margin-top:6px"><span class="h3">Marketplace</span></div>
    <div class="list glass">
      <div class="li plain"><span class="fav brand"><img src="${LOGO}" alt=""></span><div class="grow"><select class="select selectwide" id="mkt"><option value="pleb" ${isPleb ? 'selected' : ''}>plebeian.market</option><option value="custom" ${isPleb ? '' : 'selected'}>Another Plebeian site\u2026</option></select></div></div>
      <div class="addrow" id="mkrow" ${isPleb ? 'hidden' : ''}><input class="input" id="mku" placeholder="https://your-market.example" value="${esc(isPleb ? '' : s.marketUrl)}"><button class="btn sm" id="mks">Save</button></div>
    </div>
    ${S.nodes?.length ? `<div class="sect"><span class="h3">Paired markets</span><span class="small muted">alerts use their relays</span></div>
    <div class="list glass">${S.nodes.map((n) => `<div class="li plain relay"><i class="idle"></i><div class="grow"><div class="t">${esc(n.name)}</div><div class="s mono">${esc(n.origin.replace(/^https?:\/\//, ''))}</div></div><button class="rm" data-unpair="${esc(n.origin)}" aria-label="Unpair ${esc(n.name)}">${icon('x')}</button></div>`).join('')}</div>` : ''}
    <div class="sect"><span class="h3">Alerts</span></div>
    <div class="list glass">${sw('orders', 'Orders', 'New sales, payments and order updates')}${sw('shipping', 'Shipping', 'Packed, shipped and delivered')}${sw('messages', 'Messages', 'Buyer and seller order chats')}${sw('bids', 'Bids', 'Outbid, won and sats refunded')}${sw('auctions', 'Auctions', 'Bids on your lots and results')}${sw('node', 'Your nodes', 'Problems on a Plebeian node you run')}
      <label class="li plain"><div class="grow"><div class="t">Desktop notifications</div><div class="s">Pop up even when the popup is closed</div></div><input type="checkbox" class="switch" id="osn" ${s.osNotifications ? 'checked' : ''}></label>
      <div class="li plain"><div class="grow"><div class="t">Check every</div></div><select class="select" id="pm">${[1, 5, 15, 30].map((v) => `<option value="${v}" ${+s.pollMin === v ? 'selected' : ''}>${v} min</option>`).join('')}</select></div></div>
    <div class="sect"><span class="h3">Security</span></div>
    <div class="list glass">
      <div class="li plain"><div class="grow"><div class="t">Auto-lock</div><div class="s">Idle time before asking again</div></div><select class="select" id="al">${[[5, '5 min'], [15, '15 min'], [30, '30 min'], [60, '1 hour'], [240, '4 hours'], [0, 'Browser close']].map(([v, l]) => `<option value="${v}" ${+s.autoLockMin === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <button class="li plain" id="chpw"><div class="grow"><div class="t">Change passphrase</div></div>${icon('chev', 'chev')}</button>
      <button class="li plain" id="lockNow"><div class="grow"><div class="t">Lock now</div></div>${icon('lock', 'chev')}</button></div>
    <div class="sect"><span class="h3">Appearance</span></div>
    <div class="seg glass" id="tseg"><span class="knob"></span>${[['dusk', 'moon', 'Dusk'], ['daylight', 'sun', 'Daylight'], ['system', 'auto', 'System']].map(([k, i, l]) => `<button data-m="${k}" class="${pref === k ? 'on' : ''}">${icon(i)}${l}</button>`).join('')}</div>
    <div class="sect" style="margin-top:8px"><span class="h3">Relays</span><span class="small muted">${s.relays.length} in use</span></div>
    <div class="list glass">${s.relays.map((r) => `<div class="li plain relay"><i class="idle"></i><div class="grow mono" style="font-size:12.5px;overflow:hidden;text-overflow:ellipsis">${esc(r.replace(/^wss?:\/\//, ''))}</div><button class="rm" data-rm="${esc(r)}" aria-label="Remove ${esc(r)}">${icon('x')}</button></div>`).join('')}
      <form class="addrow" id="rf2"><input class="input mono" id="nr" placeholder="wss://relay.example" autocomplete="off" spellcheck="false"><button class="btn sm" type="submit">${icon('plus')}Add</button></form></div>
    <p class="small muted" style="text-align:center;margin-top:14px">Plebeian Signer ${esc(ext.runtime.getManifest().version)}</p>`;
  const el = fresh ? mount(html) : remount(html);
  const save = async (patch, msg) => { S.st.settings = await send('saveSettings', { patch }); if (msg) toast(msg); };
  $$('[data-n]', el).forEach((c) => (c.onchange = () => save({ notify: { [c.dataset.n]: c.checked } }, `${c.closest('.li').querySelector('.t').textContent} alerts ${c.checked ? 'on' : 'off'}`).then(() => tabbar(true))));
  $('#osn', el).onchange = (e) => save({ osNotifications: e.target.checked }, `Desktop notifications ${e.target.checked ? 'on' : 'off'}`);
  $('#pm', el).onchange = (e) => save({ pollMin: +e.target.value }, 'Saved');
  $('#al', el).onchange = (e) => save({ autoLockMin: +e.target.value }, 'Saved');
  $('#mkt', el).onchange = (e) => {
    const custom = e.target.value === 'custom'; $('#mkrow', el).hidden = !custom;
    if (!custom) save({ marketUrl: 'https://plebeian.market' }, 'Watching plebeian.market'); else $('#mku', el).focus();
  };
  $('#mks', el).onclick = () => { try { const u = new URL($('#mku', el).value.trim()); if (!/^https?:$/.test(u.protocol)) throw 0; save({ marketUrl: u.origin }, `Watching ${u.host}`); } catch { toast('That address doesn\u2019t look right'); shake($('#mku', el)); } };
  $('#chpw', el).onclick = passphraseSheet;
  $('#lockNow', el).onclick = async () => { await send('lock'); await refresh(); };
  segSetup($('#tseg', el), (m) => { applyTheme(app, m); save({ theme: m }); });
  $$('[data-unpair]', el).forEach((b) => (b.onclick = async () => {
    await send('removeNode', { origin: b.dataset.unpair });
    S.nodes = await send('nodes'); toast('Market unpaired'); tabSettings(false);
  }));
  $$('[data-rm]', el).forEach((b) => (b.onclick = async () => {
    if (S.st.settings.relays.length <= 1) return toast('Keep at least one relay');
    await save({ relays: S.st.settings.relays.filter((r) => r !== b.dataset.rm) }, 'Relay removed'); tabSettings(false);
  }));
  $('#rf2', el).onsubmit = async (e) => {
    e.preventDefault(); const v = $('#nr', el).value.trim();
    if (!/^wss?:\/\/[^\s/]+/.test(v)) { toast('Relays start with wss://'); return shake($('#nr', el)); }
    if (S.st.settings.relays.includes(v)) return toast('Already in the list');
    await save({ relays: [...S.st.settings.relays, v] }, 'Relay added'); tabSettings(false);
  };
}

// ---------- connect an app (NIP-46) ----------
function connectSheet() {
  const act = active();
  const ids = S.st.profiles.map((p) => `<option value="${esc(p.id)}" ${p.id === act?.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
  const body = openSheet(`
    <div class="h2">Connect an app</div>
    <div class="sub">For apps that can\u2019t use the browser, such as ngit. Your key stays here and every signature still asks you.</div>
    <form id="cf" autocomplete="off">
      <label class="field"><span>Paste the app\u2019s nostrconnect:// link</span><textarea class="input mono linkbox" id="cu" rows="3" spellcheck="false" placeholder="nostrconnect://\u2026"></textarea></label>
      ${S.st.profiles.length > 1 ? `<label class="field"><span>Sign as</span><select class="select selectwide" id="cid">${ids}</select></label>` : ''}
      <div class="err" id="cerr"></div>
      <button class="btn primary block" type="submit" id="cgo">${icon('link')}Connect</button>
    </form>
    <div class="or"><span>or</span></div>
    <div id="bk"><button class="btn block" id="bgo">${icon('key')}Give the app a bunker:// link</button>
      <p class="small muted" style="text-align:center;margin:8px 0 0">For apps that ask for a bunker URL instead.</p></div>`);
  const ident = () => $('#cid', body)?.value || act?.id;
  setTimeout(() => $('#cu', body)?.focus(), 250);
  $('#cf', body).onsubmit = async (e) => {
    e.preventDefault();
    const b = $('#cgo', body); b.disabled = true; setHTML(b, `${icon('refresh', 'spin')}Connecting\u2026`); $('#cerr', body).textContent = '';
    try {
      const a = await send('connectApp', { uri: $('#cu', body).value, identityId: ident() });
      [S.apps, S.perms] = await Promise.all([send('apps'), send('perms')]);
      closeSheet(); motes(10); toast(`${a.name} connected`); if (S.tab === 'sites') setTimeout(() => tabSites(false), 200);
    } catch (x) { $('#cerr', body).textContent = x.message; shake($('#cu', body)); b.disabled = false; setHTML(b, `${icon('link')}Connect`); }
  };
  $('#bgo', body).onclick = async () => {
    const box = $('#bk', body);
    try {
      const r = await send('bunkerApp', { identityId: ident() });
      $('#cf', body).style.display = 'none'; $('.or', body).style.display = 'none';
      setHTML(box, `<label class="field"><span>Copy this into the app</span><textarea class="input mono linkbox" id="bl" rows="4" readonly spellcheck="false">${esc(r.link)}</textarea></label>
        <button class="btn block" id="bcopy">${icon('copy')}Copy bunker link</button>
        <p class="small muted wait" id="bwait">${icon('refresh', 'spin')}Waiting for the app \u00b7 works once, for 10 minutes</p>`);
      $('#bcopy', box).onclick = () => copy(r.link, 'Bunker link copied');
      const gen = sheetGen, t0 = Date.now();
      const tick = async () => {
        if (gen !== sheetGen || !document.contains(box)) return;
        const st = await send('bunkerStatus', { id: r.id }).catch(() => ({ gone: true }));
        if (st.connected) {
          [S.apps, S.perms] = await Promise.all([send('apps'), send('perms')]);
          closeSheet(); motes(10); toast(`${st.name || 'App'} connected`); if (S.tab === 'sites') setTimeout(() => tabSites(false), 200); return;
        }
        if (st.gone || Date.now() - t0 > 10 * 60_000) { $('#bwait', box).textContent = 'This link has expired. Close and make a new one.'; return; }
        setTimeout(tick, 1500);
      };
      setTimeout(tick, 1500);
    } catch (x) { toast(x.message); }
  };
}

// ---------- sheets ----------
let sheetGen = 0;
function openSheet(html) {
  const layer = $('#layer'); sheetGen++;
  setHTML(layer, `<div class="scrim"></div><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div><div class="sheet-body">${html}</div></div>`);
  const sheet = $('.sheet', layer), scrim = $('.scrim', layer);
  requestAnimationFrame(() => requestAnimationFrame(() => sheet.classList.add('open')));
  scrim.addEventListener('click', closeSheet);
  let sy = 0, dy = 0, down = false;
  sheet.addEventListener('pointerdown', (e) => { if (e.target.closest('button,input,textarea,select,.hue,.secret,label')) return; if (sheet.scrollTop > 0) return; down = true; sy = e.clientY; dy = 0; sheet.setPointerCapture(e.pointerId); });
  sheet.addEventListener('pointermove', (e) => { if (!down) return; dy = Math.max(0, e.clientY - sy); if (dy > 4) sheet.classList.add('dragging'); sheet.style.transform = `translateY(${dy}px)`; scrim.style.opacity = 1 - dy / 500; });
  const up = () => { if (!down) return; down = false; sheet.classList.remove('dragging'); sheet.style.transform = ''; scrim.style.opacity = ''; if (dy > 110) closeSheet(); };
  sheet.addEventListener('pointerup', up); sheet.addEventListener('pointercancel', up);
  const body = $('.sheet-body', layer); bindPeeks(body);
  return body;
}
function closeSheet() {
  const layer = $('#layer'), sheet = $('.sheet', layer), scrim = $('.scrim', layer);
  if (!sheet) return;
  sheet.classList.remove('open'); sheet.style.transform = ''; scrim.classList.add('out');
  const gen = sheetGen; setTimeout(() => { if (gen === sheetGen) setHTML(layer, ''); }, 650);
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#layer .sheet')) closeSheet(); });

function addSheet() {
  const state = { hue: [48, 198, 150, 270, 18, 322][S.st.profiles.length % 6], mode: 'roll' };
  const body = openSheet(`
    <div class="row"><div class="grow"><div class="h2">New identity</div><div class="sub">Lives in the same vault, behind the same passphrase.</div></div><span id="aOrb" class="orb s56"><b>N</b></span></div>
    <form id="af" autocomplete="off">${identityForm('a', state.hue, '')}
    <button class="btn primary block" type="submit" id="addGo">${icon('sparkle')}Create identity</button></form>`);
  const upd = wireIdentityForm(body, 'a', $('#aOrb', body), () => $('#anm', body).value || 'N', state);
  $('#anm', body).addEventListener('input', upd);
  $('#anm', body).placeholder = `Pleb ${S.st.profiles.length + 1}`;
  $('#af', body).onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#addGo', body); btn.disabled = true; setHTML(btn, `${icon('refresh', 'spin')}${state.mode === 'import' ? 'Importing\u2026' : 'Creating\u2026'}`);
    try {
      const p = await send('addIdentity', { name: $('#anm', body).value, hue: state.hue, nsec: state.mode === 'import' ? $('#ans', body).value : undefined });
      S.st = await send('state'); closeSheet(); motes(); topbar(true); setTimeout(() => tabKeys(false), 200); toast(`${p.name} is ready`);
    } catch (x) { $('#aerr', body).textContent = x.message; shake($('#ans', body)); btn.disabled = false; setHTML(btn, `${icon('sparkle')}Create identity`); }
  };
}

function manageSheet(id) {
  const p = S.st.profiles.find((x) => x.id === id); if (!p) return;
  const body = openSheet(`
    <div class="row"><div class="grow" style="min-width:0"><div class="h2">${esc(p.name)}</div><div class="sub mono">${esc(shortNpub(p.pubkey))}</div></div></div>
    <div id="mbody">
      <div class="avedit"><span id="mav">${orb(p, 72)}</span><div class="grow"><div class="acts">
        <button class="btn sm primary" id="pup">${icon('camera')}${p.picture ? 'Change' : 'Upload'}</button>
        <button class="btn sm" id="plink">${icon('link')}Link</button>
        ${p.picture ? `<button class="btn sm quiet danger" id="prm">Remove</button>` : ''}
        <button class="btn sm quiet" id="pfetch" title="Use the picture from this key\u2019s Nostr profile">${icon('refresh')}From profile</button></div></div></div>
      <form class="addrow" id="plf" hidden style="padding:8px 0 0"><input class="input" id="plu" placeholder="https://\u2026/picture.jpg" autocomplete="off" spellcheck="false"><button class="btn sm" type="submit">Use</button></form>
      <label class="pubopt"><input type="checkbox" id="ppub" checked><span>Also update the public Nostr profile of <b>${esc(p.name)}</b> (${esc(shortNpub(p.pubkey))}) so marketplaces show it too</span></label>
      <div class="err" id="perr2"></div>
      <label class="field"><span>Name in this signer</span><input class="input" id="mnm" value="${esc(p.name)}" maxlength="40" autocomplete="off"></label>
      <button class="btn primary block" id="msave">Save name</button>
      <div class="list glass" style="margin-top:14px">
        <button class="li plain" id="mcopy"><div class="grow"><div class="t">Copy public key</div><div class="s">npub, safe to share</div></div>${icon('copy', 'chev')}</button>
        <button class="li plain" id="show"><div class="grow"><div class="t">Show secret key</div><div class="s">For backup. Never share it.</div></div>${icon('eye', 'chev')}</button>
        <button class="li plain" id="mdel"><div class="grow"><div class="t" style="color:var(--danger)">Remove identity</div><div class="s">Back up the secret key first</div></div>${icon('trash', 'chev')}</button>
      </div>
    </div>`);
  const busy = (on) => { const o = $('#mav .orb', body); if (!o) return; $('.busy', o)?.remove(); if (on) addHTML(o, 'beforeend', `<span class="busy">${icon('refresh', 'spin')}</span>`); };
  const after = async (res, msg) => {
    S.st = await send('state');
    closeSheet(); topbar(true); setTimeout(() => { if (S.tab === 'keys') tabKeys(false); }, 200);
    motes(10); toast(res?.published ? `${msg} \u00b7 profile sent to ${res.published} relays` : msg);
  };
  const pub = () => $('#ppub', body).checked;
  const fail = (x) => { busy(false); $('#perr2', body).textContent = x.message; };
  $('#pup', body).onclick = () => {
    // File pickers can close a toolbar popup, so uploads happen in a full tab.
    if (!TAB_MODE) { ext.tabs.create({ url: ext.runtime.getURL(`popup.html?tab=1&pic=${encodeURIComponent(id)}`) }); window.close(); return; }
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = async () => {
      const f = inp.files?.[0]; if (!f) return;
      $('#perr2', body).textContent = ''; busy(true);
      try {
        const data = await squareJpeg(f);
        const res = await send('uploadPicture', { id, data, mime: 'image/jpeg', publish: pub() });
        await after(res, `Picture saved to ${res.server}`);
      } catch (x) { fail(x); }
    };
    inp.click();
  };
  $('#plink', body).onclick = () => { const f = $('#plf', body); f.hidden = !f.hidden; if (!f.hidden) $('#plu', body).focus(); };
  $('#plf', body).onsubmit = async (e) => {
    e.preventDefault(); busy(true);
    try { const res = await send('setPicture', { id, url: $('#plu', body).value.trim(), publish: pub() }); await after(res, 'Picture updated'); } catch (x) { fail(x); }
  };
  if ($('#prm', body)) $('#prm', body).onclick = async () => { busy(true); try { const res = await send('setPicture', { id, url: null, publish: pub() }); await after(res, 'Picture removed'); } catch (x) { fail(x); } };
  $('#pfetch', body).onclick = async () => {
    busy(true);
    try {
      await send('syncPictures', { ids: [id], force: true });
      S.st = await send('state'); const np = S.st.profiles.find((x) => x.id === id); busy(false);
      if (np?.picture) { setHTML($('#mav', body), orb(np, 72)); topbar(true); toast('Picture picked up from the Nostr profile'); }
      else toast('No profile picture found on the relays');
    } catch (x) { fail(x); }
  };
  $('#msave', body).onclick = async () => {
    await send('updateIdentity', { id, name: $('#mnm', body).value });
    S.st = await send('state'); closeSheet(); topbar(true); setTimeout(() => tabKeys(false), 200); toast('Saved');
  };
  $('#mcopy', body).onclick = () => copy(npub(p.pubkey), 'Public key copied');
  const gate = (title, sub, cta, danger, onOk) => {
    setHTML($('#mbody', body), `<div class="sub" style="margin-top:6px">${sub}</div>
      <form id="pg">${pwField('gp', 'Passphrase')}<div class="err" id="gerr"></div>
      <button class="btn ${danger ? 'danger' : 'primary'} block" type="submit" style="margin-top:12px">${cta}</button></form>`);
    $('.h2', body).textContent = title; bindPeeks(body);
    setTimeout(() => $('#gp', body)?.focus(), 200);
    $('#pg', body).onsubmit = async (e) => {
      e.preventDefault();
      try { await onOk($('#gp', body).value); } catch (x) { $('#gerr', body).textContent = x.message === 'wrong passphrase' ? 'That passphrase didn\u2019t match.' : x.message; shake($('#gp', body)); }
    };
  };
  $('#show', body).onclick = () => gate('Show secret key', 'Enter your passphrase to reveal the nsec for this identity.', `${icon('eye')}Reveal`, false, async (pw) => {
    const nsec = await send('revealSecret', { id, passphrase: pw });
    setHTML($('#mbody', body), `<div class="secret glass strong" id="sec" title="Tap to blur"><span>${esc(nsec)}</span></div>
      <div class="note" style="margin-top:10px">${icon('shield')}<span>Anyone with this key controls this identity. Store it somewhere offline.</span></div>
      <button class="btn primary block" id="cpsec" style="margin-top:12px">${icon('copy')}Copy secret key</button>`);
    const sec = $('#sec', body); requestAnimationFrame(() => sec.classList.add('show'));
    sec.onclick = () => sec.classList.toggle('show');
    $('#cpsec', body).onclick = () => copy(nsec, 'Secret key copied. Clear your clipboard after use.');
  });
  $('#mdel', body).onclick = () => gate(`Remove ${p.name}?`, 'This deletes the secret key from this browser and forgets its site permissions. Enter your passphrase to confirm.', `${icon('trash')}Remove identity`, true, async (pw) => {
    await send('deleteIdentity', { id, passphrase: pw });
    closeSheet(); toast(`${p.name} removed`); setTimeout(refresh, 300);
  });
}

function passphraseSheet() {
  const body = openSheet(`<div class="h2">Change passphrase</div><div class="sub">Your keys stay the same. Only the lock changes.</div>
    <form id="cpf" class="stack" autocomplete="off">${pwField('cur', 'Current passphrase')}${pwField('nx1', 'New passphrase (8+ characters)', 'new-password')}
    <div class="pw"><input class="input" id="nx2" type="password" placeholder="Type the new one again" autocomplete="new-password"></div>
    <div class="err" id="cerr"></div><button class="btn primary block" type="submit">Change passphrase</button></form>`);
  $('#cpf', body).onsubmit = async (e) => {
    e.preventDefault();
    const cur = $('#cur', body).value, a = $('#nx1', body).value, b = $('#nx2', body).value, err = $('#cerr', body);
    if (a.length < 8) { err.textContent = 'At least 8 characters, please.'; return shake($('#nx1', body)); }
    if (a !== b) { err.textContent = 'The new ones don\u2019t match.'; return shake($('#nx2', body)); }
    try { await send('changePassphrase', { current: cur, next: a }); closeSheet(); motes(12); toast('Passphrase changed'); }
    catch (x) { err.textContent = x.message === 'wrong passphrase' ? 'Current passphrase is wrong.' : x.message; shake($('#cur', body)); }
  };
}

// Centre-crops a picture to a square JPEG (max 512px) and returns base64.
async function squareJpeg(file) {
  if (!/^image\//.test(file.type)) throw new Error('Choose an image file');
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height), size = Math.min(512, side);
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, size, size);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

// ---------- live updates ----------
let bannerT;
function banner(item) {
  const b = $('#banner');
  setHTML(b, `<span class="bm glass strong"><img src="${LOGO}" alt=""></span><div class="grow" style="min-width:0"><div class="row"><b class="grow">${esc(item.title)}</b><span class="small muted">now</span></div><p>${esc(item.body)}</p>${item.amount && item.category === 'sale' ? `<span class="sats bs">+${fmt(item.amount)} sats</span>` : ''}</div>`);
  b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
  b.onclick = () => { b.classList.remove('show'); S.tab = 'alerts'; S.filter = 'all'; glide(); renderTab(true); };
  clearTimeout(bannerT); bannerT = setTimeout(() => b.classList.remove('show'), 6000);
}
ext.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'apps:changed' && S.st && !S.st.locked) {
    Promise.all([send('apps'), send('perms')]).then(([a, p]) => { S.apps = a; S.perms = p; if (S.tab === 'sites' && !$('#layer .sheet')) tabSites(false); }).catch(() => {});
    return;
  }
  if (msg?.type !== 'feed:changed' || !S.st || S.st.locked || !S.st.profiles.length) return;
  (async () => {
    const before = new Set(S.feed.map((f) => f.id));
    S.feed = await send('feed');
    const fresh = S.feed.filter((f) => !before.has(f.id) && !f.read && S.st.settings.notify[f.category] !== false).sort((a, b) => b.ts - a.ts);
    tabbar(true);
    if (fresh.length) {
      banner(fresh[0]);
      const bell = $('.tabbar [data-t="alerts"]'); bell?.classList.add('sway'); setTimeout(() => bell?.classList.remove('sway'), 1700);
    }
    if (S.tab === 'alerts' && !$('#layer .sheet')) tabAlerts(false);
  })().catch(() => {});
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if ((S.st?.settings.theme || 'dusk') === 'system') applyTheme(app, 'system'); });

const PIC = new URLSearchParams(location.search).get('pic');
refresh().then(() => { if (PIC && S.st?.profiles.some((p) => p.id === PIC)) setTimeout(() => manageSheet(PIC), 500); }).catch((e) => { mount(`<div class="glass empty" style="margin-top:80px"><div class="ei">${icon('x')}</div><b>Something went wrong</b><p>${esc(e.message)}</p></div>`, true); });
