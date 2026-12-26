// Shared UI helpers for Plebeian Signer pages. Hand-written icons, orbs and motion helpers.
import { npubEncode } from '../lib/bech32.js';

export const ext = globalThis.browser ?? globalThis.chrome;

export async function send(action, payload = {}) {
  const res = await ext.runtime.sendMessage({ type: 'ui', action, payload });
  if (!res) throw new Error('No response from extension');
  if (!res.ok) throw new Error(res.error);
  return res.result;
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/**
 * The one place UI markup reaches the DOM. Callers still escape every dynamic value with
 * esc(); this parses the markup in an inert document and drops anything executable
 * (script-like elements, on* handlers, javascript: / data: links except data:image)
 * before swapping it in, so a missed esc() cannot run code in the extension.
 */
const DROP = 'script,iframe,object,embed,frame,frameset,base,meta,link';
export const setHTML = (el, html) => {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  for (const bad of doc.body.querySelectorAll(DROP)) bad.remove();
  for (const node of doc.body.querySelectorAll('*')) {
    for (const { name, value } of [...node.attributes]) {
      const n = name.toLowerCase();
      const v = value.replace(/[\s\u0000-\u001f]/g, '').toLowerCase();
      if (n.startsWith('on')) node.removeAttribute(name);
      else if (['href', 'src', 'xlink:href', 'action', 'formaction'].includes(n) && (v.startsWith('javascript:') || v.startsWith('vbscript:') || (v.startsWith('data:') && !v.startsWith('data:image/') ))) node.removeAttribute(name);
    }
  }
  el.replaceChildren(...doc.body.childNodes);
  return el;
};
/** setHTML's cleaning, added at the start or end of el instead of replacing its children. */
export const addHTML = (el, where, html) => {
  const box = setHTML(document.createElement('div'), html);
  if (where === 'afterbegin') el.prepend(...box.childNodes);
  else el.append(...box.childNodes);
  return el;
};
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const npub = (hex) => npubEncode(hex);
export const shortNpub = (hex) => { const n = npubEncode(hex); return `${n.slice(0, 12)}\u2026${n.slice(-6)}`; };
export const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const fmt = (n) => Number(n || 0).toLocaleString('en-GB');

// ---------- icons (24x24, 1.6 stroke) ----------
const P = {
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M15 8l2 2"/>',
  bell: '<path d="M6 16V11a6 6 0 1112 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 004 0"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M21.2 12h-2.4M5.2 12H2.8M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7M18.5 18.5l-1.7-1.7M7.2 7.2L5.5 5.5"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="3"/><path d="M8 10.5V7.5a4 4 0 018 0v3"/>',
  unlock: '<rect x="4.5" y="10.5" width="15" height="10" rx="3"/><path d="M8 10.5V7.5a4 4 0 017.6-1.8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="3"/><path d="M15.5 8.5V6.5a2 2 0 00-2-2h-7a2 2 0 00-2 2v7a2 2 0 002 2h2"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M4 4l16 16M10 6c.6-.1 1.3-.5 2-.5 6 0 9.5 6.5 9.5 6.5a17 17 0 01-2.6 3.3M6.5 7.5A16 16 0 002.5 12S6 18.5 12 18.5c1.6 0 3-.4 4.2-1"/>',
  chev: '<path d="M9 6l6 6-6 6"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="9" cy="9" r="1.1" fill="currentColor"/><circle cx="15" cy="15" r="1.1" fill="currentColor"/><circle cx="15" cy="9" r="1.1" fill="currentColor"/><circle cx="9" cy="15" r="1.1" fill="currentColor"/>',
  import: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 17v2.5h16V17"/>',
  shield: '<path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.2-7.5 9.5-4.3-1.3-7.5-4.9-7.5-9.5V6z"/><path d="M8.8 12l2.2 2.2 4.4-4.4"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z"/>',
  auto: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 010 17z" fill="currentColor" stroke="none"/>',
  ext: '<path d="M14 4.5h5.5V10M19.5 4.5L11 13M17 14v4.5a1.5 1.5 0 01-1.5 1.5h-10A1.5 1.5 0 014 18.5v-10A1.5 1.5 0 015.5 7H10"/>',
  refresh: '<path d="M20 12a8 8 0 11-2.4-5.7"/><path d="M20 4v5h-5"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
  camera: '<path d="M4 8.5A2.5 2.5 0 016.5 6h1.8l1.4-2h4.6l1.4 2h1.8A2.5 2.5 0 0120 8.5v8a2.5 2.5 0 01-2.5 2.5h-11A2.5 2.5 0 014 16.5z"/><circle cx="12" cy="12.5" r="3.5"/>',
  link: '<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/>',
  terminal: '<rect x="3" y="4.5" width="18" height="15" rx="3"/><path d="M7 10l3 2.5L7 15M12.5 15H17"/>',
  pen: '<path d="M4 20l1-4.5L15.5 5a2.1 2.1 0 013 3L8 18.5z"/><path d="M13.5 7l3 3"/>',
  // alert kinds
  sale: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6.5a3 3 0 016 0V8"/>',
  paid: '<path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z"/>',
  invoice: '<rect x="5.5" y="3" width="13" height="18" rx="2.5"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  shipping: '<path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9"/>',
  status: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  cancel: '<circle cx="12" cy="12" r="8.5"/><path d="M9 9l6 6M15 9l-6 6"/>',
  message: '<path d="M4 5.5h16v10H9l-5 4z"/>',
  gavel: '<path d="M13.5 4.5l6 6M11 7l6 6M12.2 5.8l-4.4 4.4M18.2 11.8l-4.4 4.4M10 12l-6 6"/><path d="M13 20.5h7"/>',
  outbid: '<path d="M12 19V6M6.5 11.5L12 6l5.5 5.5"/><path d="M5 3.5h14"/>',
  refund: '<path d="M4 9h11a5 5 0 010 10H9"/><path d="M8 5L4 9l4 4"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 01-8 0z"/><path d="M8 6H4.5a3 3 0 003.6 3.5M16 6h3.5a3 3 0 01-3.6 3.5M12 13v4M8.5 20.5h7M10 17h4"/>',
  sold: '<path d="M3.5 12.5l8-8h7v7l-8 8a1.4 1.4 0 01-2 0l-5-5a1.4 1.4 0 010-2z"/><circle cx="15" cy="8" r="1.3"/>',
};
export function icon(name, cls = '') {
  return `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
}

// ---------- identity colour: a hue 0-359. Older profiles stored a hex colour. ----------
export function hueOf(p) {
  if (Number.isFinite(p?.hue)) return ((Math.round(p.hue) % 360) + 360) % 360;
  const m = /^#?([0-9a-f]{6})$/i.exec(p?.color || '');
  if (!m) return 322;
  const n = parseInt(m[1], 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (!d) return 270;
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return Math.round((h * 60 + 360) % 360);
}
export const orbVars = (h) => `--a:hsl(${h} 96% 72%);--b:hsl(${(h + 38) % 360} 96% 77%);--c:hsl(${(h + 300) % 360} 88% 74%)`;
export const cardVars = (h) => `--a:hsl(${h} 100% 84%);--b:hsl(${(h + 32) % 360} 100% 86%);--c:hsl(${(h + 305) % 360} 92% 85%)`;
export const initial = (p) => esc(((p?.name || '?').trim()[0] || '?').toUpperCase());
export const orb = (p, size = 40, extra = '') => `<span class="orb s${size}${p?.picture ? ' pic' : ''}" style="${orbVars(hueOf(p))}" ${extra}><b>${initial(p)}</b>${p?.picture ? `<img class="av" src="${esc(p.picture)}" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async">` : ''}</span>`;
// Pictures that fail to load fall back to the initial.
document.addEventListener('error', (e) => { const t = e.target; if (t?.classList?.contains('av')) { t.closest('.orb')?.classList.remove('pic'); t.remove(); } else if (t?.classList?.contains('bnr')) { t.closest('.idcard')?.classList.remove('has-bnr'); t.remove(); } }, true);
export const siteHue = (host) => { let h = 0; for (const c of host) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
export const favicon = (host, cls = 'fav') => { const h = siteHue(host); const ch = (host.replace(/^www\./, '')[0] || '?'); return `<span class="${cls}" style="background:linear-gradient(135deg,hsl(${h} 80% 62%),hsl(${(h + 40) % 360} 85% 70%))">${esc(/\d/.test(ch) ? '#' : ch)}</span>`; };

// ---------- theme ----------
export function applyTheme(app, pref) {
  const p = pref || localStorage.getItem('pleb-theme') || 'dusk';
  localStorage.setItem('pleb-theme', p);
  const t = p === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dusk' : 'daylight') : p;
  app.dataset.theme = t;
  document.documentElement.classList.toggle('daylight', t === 'daylight');
  return t;
}

// ---------- ambient layers, toast, motes, ripple ----------
export function ambient(app) {
  addHTML(app, 'afterbegin', '<div class="aurora" aria-hidden="true"><i></i><i></i><i></i><i></i></div><div class="grain" aria-hidden="true"></div>');
  addHTML(app, 'beforeend', '<div class="toast" id="toast" role="status"></div><div class="motes" id="motes"></div>'
    + '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>'
    + '<linearGradient id="sg" x1="0" x2="1"><stop offset="0" stop-color="#ff6fc8"/><stop offset="1" stop-color="#b065ff"/></linearGradient>'
    + '<linearGradient id="sa" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#ff6fc8" stop-opacity=".28"/><stop offset="1" stop-color="#ff6fc8" stop-opacity="0"/></linearGradient>'
    + '<linearGradient id="okg" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#2fcf91"/><stop offset="1" stop-color="#4cc3ff"/></linearGradient></defs></svg>');
  if (reduceMotion()) return;
  app.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.btn, .round'); if (!b) return;
    const r = b.getBoundingClientRect(), s = Math.max(r.width, r.height) * 2.2;
    const rp = document.createElement('span'); rp.className = 'ripple';
    rp.style.cssText = `width:${s}px;height:${s}px;left:${e.clientX - r.left}px;top:${e.clientY - r.top}px`;
    b.appendChild(rp); setTimeout(() => rp.remove(), 900);
  });
  app.addEventListener('pointermove', (e) => {
    const r = app.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    const a = $('.aurora', app); a.style.transition = 'transform 2.4s cubic-bezier(.22,1,.36,1), opacity .8s'; a.style.transform = `translate(${x * -26}px, ${y * -26}px)`;
  });
}

let toastTimer;
export function toast(msg) {
  const t = $('#toast'); if (!t) return;
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2000);
}
export function motes(n = 18) {
  if (reduceMotion()) return;
  const box = $('#motes'); if (!box) return;
  const r = box.getBoundingClientRect();
  for (let i = 0; i < n; i++) {
    const m = document.createElement('i'); const a = Math.random() * Math.PI * 2, d = 60 + Math.random() * 140;
    m.style.left = `${r.width / 2}px`; m.style.top = `${r.height * 0.55}px`;
    m.style.setProperty('--dx', `${Math.cos(a) * d}px`); m.style.setProperty('--dy', `${Math.sin(a) * d - 60}px`);
    m.style.animationDelay = `${Math.random() * 0.3}s`;
    box.appendChild(m); setTimeout(() => m.remove(), 3000);
  }
}
export function shake(el) { if (!el) return; el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }
export function countUp(root) {
  $$('[data-count]', root).forEach((n) => {
    const to = +n.dataset.count, dur = reduceMotion() ? 0 : 1300, t0 = performance.now();
    const step = (t) => { const p = dur ? Math.min(1, (t - t0) / dur) : 1; n.textContent = fmt(Math.round(to * (1 - Math.pow(1 - p, 4)))); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
}
export function bindPeeks(root = document) {
  $$('.peek', root).forEach((b) => (b.onclick = () => {
    const i = b.parentElement.querySelector('input');
    const show = i.type === 'password'; i.type = show ? 'text' : 'password';
    setHTML(b, icon(show ? 'eyeOff' : 'eye')); b.setAttribute('aria-label', show ? 'Hide' : 'Show');
  }));
}
export const pwField = (id, ph, ac = 'current-password', extra = '') => `<div class="pw"><input class="input" id="${id}" type="password" placeholder="${esc(ph)}" autocomplete="${ac}" ${extra}><button type="button" class="peek" aria-label="Show">${icon('eye')}</button></div>`;

// segmented control with gliding knob
export function segSetup(seg, cb) {
  const knob = $('.knob', seg), btns = $$('button', seg);
  const place = () => { const b = btns.find((x) => x.classList.contains('on')) || btns[0]; knob.style.width = `${b.offsetWidth}px`; knob.style.transform = `translateX(${b.offsetLeft - 4}px)`; };
  // First placement is instant so the highlight never slides in from the left on redraws.
  knob.style.transition = 'none'; place();
  requestAnimationFrame(() => { place(); requestAnimationFrame(() => (knob.style.transition = '')); });
  btns.forEach((b) => b.addEventListener('click', () => { btns.forEach((x) => x.classList.toggle('on', x === b)); place(); cb(b.dataset.m); }));
}
// hue slider
export function hueSetup(el, h0, cb) {
  const k = $('.knob2', el);
  const set = (h) => { k.style.left = `${h / 360 * 100}%`; k.style.setProperty('--k', `hsl(${h} 95% 70%)`); el.setAttribute('aria-valuenow', h); };
  set(h0);
  let h = h0;
  const move = (e) => { const r = el.getBoundingClientRect(); h = Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * 359); set(h); cb(h); };
  el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); move(e); el.onpointermove = move; });
  el.addEventListener('pointerup', () => { el.onpointermove = null; });
  el.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); h = (h + (e.key === 'ArrowRight' ? 12 : 348)) % 360; set(h); cb(h); } });
}
// hold-to-confirm (pointer, or hold Enter/Space)
export function holdSetup(b, done, ms = 1000) {
  let raf = 0, t0 = 0, fired = false;
  const tick = (t) => { const p = Math.min(1, (t - t0) / ms); b.style.setProperty('--p', p); if (p < 1) raf = requestAnimationFrame(tick); else { fired = true; done(); } };
  const start = () => { if (raf) return; fired = false; t0 = performance.now(); raf = requestAnimationFrame(tick); };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; if (!fired) b.style.setProperty('--p', 0); };
  b.addEventListener('pointerdown', start);
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((e) => b.addEventListener(e, stop));
  b.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); start(); } });
  b.addEventListener('keyup', (e) => { if (e.key === 'Enter' || e.key === ' ') stop(); });
  b.addEventListener('click', () => { if (!fired) toast('Keep holding to always allow'); });
}

export function timeAgo(ts) {
  const s = Math.max(1, Math.floor(Date.now() / 1000 - ts));
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return new Date(ts * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  if (s < 86400 * 7) return new Date(ts * 1000).toLocaleDateString('en-GB', { weekday: 'short' });
  return new Date(ts * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
export async function copy(text, msg = 'Copied') { await navigator.clipboard.writeText(text); toast(msg); }

const KINDS = {
  0: 'update your profile', 1: 'post a note', 3: 'update who you follow', 4: 'send a private message',
  5: 'delete something', 6: 'repost', 7: 'react', 13: 'seal a private message', 14: 'send a chat message',
  16: 'send an order update', 17: 'send a payment receipt', 1059: 'gift-wrap a private message',
  1063: 'share a file', 9734: 'request a zap', 9735: 'send a zap receipt', 10000: 'update your mute list',
  10002: 'update your relay list', 22242: 'sign in to a relay', 24133: 'connect a remote app', 27235: 'sign in to a website',
  30000: 'update a people list', 30003: 'update your bookmarks', 30023: 'publish an article', 30078: 'save app data',
  30402: 'publish a product listing', 30405: 'publish a collection', 30406: 'publish a shipping option',
  31990: 'publish app info', 24242: 'upload a file',
  1617: 'send a git patch', 1618: 'open a pull request', 1619: 'update a pull request', 1621: 'open an issue',
  1630: 'mark as open', 1631: 'mark as merged', 1632: 'close it', 1633: 'mark as draft',
  30617: 'announce a git repository', 30618: 'publish repository state',
};
export function describe(item) {
  switch (item.method) {
    case 'getPublicKey': return { verb: 'know it\u2019s you', detail: 'Shares your public profile. It can\u2019t sign anything.' };
    case 'signEvent': { const k = item.event?.kind; return { verb: KINDS[k] || `sign a kind ${k} event`, detail: `Kind ${k}` }; }
    case 'nip04.encrypt': case 'nip44.encrypt': return { verb: 'send a private message', detail: `Only the other person can read it \u00b7 ${item.method.split('.')[0].toUpperCase()}` };
    case 'nip04.decrypt': case 'nip44.decrypt': return { verb: 'open a message sent to you', detail: `Lets this site read it \u00b7 ${item.method.split('.')[0].toUpperCase()}` };
    default: return { verb: item.method, detail: '' };
  }
}
export function permLabel(key) {
  if (key === 'getPublicKey') return 'Know it\u2019s you';
  if (key.startsWith('signEvent:')) { const k = Number(key.split(':')[1]); const v = KINDS[k]; return v ? v[0].toUpperCase() + v.slice(1) : `Sign kind ${k}`; }
  if (key.endsWith('.encrypt')) return key.startsWith('nip04') ? 'Send private messages (older format)' : 'Send private messages';
  if (key.endsWith('.decrypt')) return key.startsWith('nip04') ? 'Open messages sent to you (older format)' : 'Open messages sent to you';
  return key;
}
export const STRENGTH = [
  ['Too short', '#847b98', 8, 40], ['Gentle', '#e6a03a', 30, 40], ['Getting there', '#ff8f6b', 55, 18], ['Strong', '#ff3eb5', 80, 322], ['Excellent', '#21b37c', 100, 160],
];
