// Plebeian Signer approval window: one request at a time, calm and clear.
import { ext, send, esc, $, $$, icon, orb, shake, describe, shortNpub, toast, applyTheme, ambient, favicon, pwField, bindPeeks, holdSetup, motes } from './common.js';

const app = $('#app');
applyTheme(app);
app.innerHTML = '<div class="bar"><span class="mark glass strong"><img src="icons/logo.svg" alt=""></span><div class="title"><b>Plebeian Signer</b><span class="status" id="sub">Permission request</span></div><span class="queue" id="q"></span></div><div class="pwrap" id="wrap"></div><div class="pfoot" id="foot"></div>';
ambient(app);
send('state').then((s) => applyTheme(app, s.settings.theme || 'dusk')).catch(() => {});

let data = { locked: true, items: [] };
let busy = false, handled = 0;
const hostOf = (o) => { try { return new URL(o).host; } catch { return o; } };

async function load() { data = await send('promptList'); render(); }

function render() {
  const wrap = $('#wrap'), item = data.items[0];
  $('#q').textContent = data.items.length > 1 ? `1 of ${data.items.length}` : '';
  if (!item) return done();
  const host = item.app ? `${item.app.name || 'App'} \u00b7 app` : hostOf(item.origin), d = describe(item), ev = item.event, p = item.identity;
  const needUnlock = item.needsSecret && data.locked;
  const full = ev ? JSON.stringify({ kind: ev.kind, content: ev.content, tags: ev.tags, created_at: ev.created_at }, null, 2) : '';
  const tags = ev?.tags?.length || 0;
  const verb = d.verb.replace(/^(\S+)\s?/, (m, w) => `${esc(w)} <em>`) + '</em>';
  wrap.innerHTML = `<div class="req enter">
    <div class="row"><span class="site-pill glass">${favicon(host)}${esc(host)}</span></div>
    ${needUnlock ? `
      <div class="verb">Unlock to review <em>${data.items.length === 1 ? 'this request' : `${data.items.length} requests`}</em></div>
      <p class="lead" style="margin:0">${esc(host)} wants to ${esc(d.verb)}. Nothing is signed until you unlock and approve.</p>
      <form id="uf" style="margin-top:16px">${pwField('pp', 'Passphrase')}<div class="err" id="err"></div>
        <div class="actions"><button type="button" class="btn" data-d="reject">Decline</button><button class="btn primary" id="ub" type="submit">${icon('unlock')}Unlock</button></div></form>` : `
      <div class="verb">Wants to ${verb}</div>
      ${ev ? "" : `<div class="detail">${esc(d.detail)}</div>`}
      ${ev ? `<div class="content glass">${ev.content ? `<pre>${esc(ev.content.length > 800 ? `${ev.content.slice(0, 800)}\u2026` : ev.content)}</pre>` : '<span class="muted small">No text content</span>'}
        <div class="kv"><span>Kind ${esc(ev.kind)}</span><span>${tags} ${tags === 1 ? 'tag' : 'tags'}</span></div>
        <details><summary>See the full event</summary><pre>${esc(full)}</pre></details></div>` : ''}
      ${item.peer ? `<div class="peer">With <span class="mono">${esc(shortNpub(item.peer))}</span></div>` : ''}
      ${p ? `<div class="as glass">${orb(p, 32)}<div class="grow" style="min-width:0"><div style="font-weight:700;font-size:13px">${item.method === 'getPublicKey' ? 'Sharing' : 'Signing as'} ${esc(p.name)}</div><div class="small muted mono">${esc(shortNpub(p.pubkey))}</div></div></div>` : ''}
`}
  </div>`;
  // The decision buttons live in a pinned footer, outside the scrolling request, so a long event can
  // never push them off the bottom of the window.
  const foot = $('#foot');
  foot.innerHTML = needUnlock ? '' : `<div class="actions"><button class="btn" data-d="reject">Decline</button><button class="btn primary" data-d="once">Allow once</button>
      <button class="btn wide hold" data-d="always"><span class="fill"></span><span>${icon('shield')}Hold to always allow</span></button></div>
    <div class="foot-row"><button class="never" data-d="never">Always block on ${esc(item.app?.name || host)}</button><span class="kbd">Esc to decline</span></div>`;
  bindPeeks(wrap);
  $$('[data-d]', app).forEach((b) => {
    if (b.dataset.d === 'always') holdSetup(b, () => decide(item, 'always'), 1000);
    else b.onclick = () => decide(item, b.dataset.d);
  });
  const uf = $('#uf', wrap);
  if (uf) {
    setTimeout(() => $('#pp')?.focus(), 200);
    uf.onsubmit = async (e) => {
      e.preventDefault();
      const b = $('#ub'); b.disabled = true; b.innerHTML = `${icon('refresh', 'spin')}Unlocking\u2026`;
      try { await send('unlock', { passphrase: $('#pp').value }); await load(); }
      catch { $('#err').textContent = 'That passphrase didn\u2019t open the vault.'; shake($('#pp')); b.disabled = false; b.innerHTML = `${icon('unlock')}Unlock`; }
    };
  }
}

function done() {
  $('#foot').innerHTML = '';
  $('#sub').textContent = 'All caught up';
  $('#wrap').innerHTML = `<div class="req" style="text-align:center"><div class="done-mark"><svg viewBox="0 0 92 92"><circle cx="46" cy="46" r="42"/><path d="M28 47l12 12 24-26"/></svg></div>
    <div class="verb" style="margin-top:0">All caught up</div><p class="lead">${handled ? `${handled} ${handled === 1 ? 'request' : 'requests'} handled.` : 'Nothing is waiting for you.'}</p></div>`;
  if (handled) motes(14);
  setTimeout(() => window.close(), 1100);
}

async function decide(item, decision) {
  if (busy) return;
  busy = true;
  try {
    await send('promptDecide', { id: item.id, decision });
    handled++;
    if (decision === 'always') toast(`Always allowed on ${item.app?.name || hostOf(item.origin)}`);
    if (decision === 'never') toast(`Blocked on ${item.app?.name || hostOf(item.origin)}`);
    $('.req')?.classList.add('decided');
    await new Promise((r) => setTimeout(r, 320));
    await load();
  } catch (e) {
    toast(e.message === 'locked' ? 'Vault locked. Unlock first.' : e.message);
    if (e.message === 'locked') await load();
  } finally { busy = false; }
}

ext.runtime.onMessage.addListener((msg) => { if (msg?.type === 'prompt:changed' && !busy) load(); });
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && data.items[0]) decide(data.items[0], 'reject'); });
load();
