// window.nostr (NIP-07) provided by Plebeian Signer.
(() => {
  const waiting = new Map();
  let n = 0;
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.__plebSigner !== 'res') return;
    const w = waiting.get(e.data.id);
    if (!w) return;
    waiting.delete(e.data.id);
    e.data.ok ? w.resolve(e.data.result) : w.reject(new Error(e.data.error || 'Rejected'));
  });
  const call = (method, params) => new Promise((resolve, reject) => {
    const id = `${Date.now().toString(36)}-${(n++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    waiting.set(id, { resolve, reject });
    window.postMessage({ __plebSigner: 'req', id, method, params }, '*');
  });
  const nostr = {
    getPublicKey: () => call('getPublicKey', {}),
    signEvent: (event) => call('signEvent', { event }),
    getRelays: () => call('getRelays', {}),
    nip04: {
      encrypt: (pubkey, plaintext) => call('nip04.encrypt', { pubkey, plaintext }),
      decrypt: (pubkey, ciphertext) => call('nip04.decrypt', { pubkey, ciphertext }),
    },
    nip44: {
      encrypt: (pubkey, plaintext) => call('nip44.encrypt', { pubkey, plaintext }),
      decrypt: (pubkey, ciphertext) => call('nip44.decrypt', { pubkey, ciphertext }),
    },
  };
  Object.defineProperty(nostr, 'name', { value: 'Plebeian Signer' });
  try {
    Object.defineProperty(window, 'nostr', { value: nostr, configurable: true, writable: true });
  } catch {
    window.nostr = nostr;
  }
  window.dispatchEvent(new Event('nostr:ready'));
})();
