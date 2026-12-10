// Bridges the page's window.nostr calls to the extension. Runs in the isolated world.
(() => {
  const ext = globalThis.browser ?? globalThis.chrome;
  if (!ext?.runtime?.id) return;
  // Each bridge stamps the page. After the extension is updated or reloaded, the old bridge in an
  // already-open tab loses its connection; it stays quiet if a newer bridge has taken over,
  // otherwise it tells the site to reload instead of failing with a cryptic error.
  const token = Math.random().toString(36).slice(2);
  document.documentElement.setAttribute('data-pleb-signer', token);
  const alive = () => { try { return !!ext.runtime?.id; } catch { return false; } };

  const s = document.createElement('script');
  s.src = ext.runtime.getURL('inpage.js');
  s.onload = () => s.remove();
  (document.head || document.documentElement).appendChild(s);

  // Plebeian node pairing: once you sign in to a site with this signer, ask that same site whether
  // it is a Plebeian node (its public /api/config). If it is, the signer listens to its relays, so
  // your alerts match the node's own. Nothing is sent to the site, and other sites are never asked.
  let paired = false;
  async function pairNode() {
    if (paired || !/^https?:$/.test(location.protocol)) return;
    paired = true;
    try {
      const r = await fetch('/api/config', { credentials: 'omit', cache: 'no-store', headers: { accept: 'application/json' } });
      if (!r.ok || !/json/.test(r.headers.get('content-type') || '')) return;
      const c = await r.json();
      if (c?.schemaVersion !== 'public-config-v1') return;
      ext.runtime.sendMessage({ type: 'node', config: {
        name: c.displayName || c.name, siteUrl: c.siteUrl, appRelay: c.appRelay, publicRelays: c.publicRelays,
        appPublicKey: c.appPublicKey,
      } }).catch(() => {});
    } catch {}
  }

  const target = location.origin && location.origin !== 'null' ? location.origin : '*';
  window.addEventListener('message', async (e) => {
    if (e.source !== window || !e.data || e.data.__plebSigner !== 'req') return;
    const { id, method, params } = e.data;
    let reply;
    if (!alive()) {
      if (document.documentElement.getAttribute('data-pleb-signer') !== token) return;
      reply = { ok: false, error: 'Plebeian Signer was updated. Please reload this page and try again.' };
    } else {
      try {
        reply = await ext.runtime.sendMessage({ type: 'nip07', method, params });
      } catch (err) {
        reply = { ok: false, error: alive() ? (err?.message || 'Extension unavailable') : 'Plebeian Signer was updated. Please reload this page and try again.' };
      }
    }
    window.postMessage({ __plebSigner: 'res', id, ...(reply || { ok: false, error: 'No response' }) }, target);
    if (method === 'getPublicKey' && reply?.ok) pairNode();
  });
})();
