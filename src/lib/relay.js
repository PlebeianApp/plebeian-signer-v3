// Minimal one-shot relay query: open, REQ, collect until EOSE or timeout, close.

export function queryRelay(url, filters, { timeoutMs = 8000 } = {}) {
  return new Promise((resolve) => {
    const events = [];
    let ws;
    let done = false;
    const subId = 'ps' + Math.random().toString(36).slice(2, 10);
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { ws && ws.readyState === 1 && ws.send(JSON.stringify(['CLOSE', subId])); } catch {}
      try { ws && ws.close(); } catch {}
      resolve(events);
    };
    const timer = setTimeout(finish, timeoutMs);
    try { ws = new WebSocket(url); } catch { return finish(); }
    ws.onopen = () => ws.send(JSON.stringify(['REQ', subId, ...filters]));
    ws.onerror = finish;
    ws.onclose = finish;
    ws.onmessage = (m) => {
      let msg;
      try { msg = JSON.parse(m.data); } catch { return; }
      if (msg[0] === 'EVENT' && msg[1] === subId && msg[2]) events.push(msg[2]);
      else if ((msg[0] === 'EOSE' || msg[0] === 'CLOSED') && msg[1] === subId) finish();
    };
  });
}

export async function queryRelays(urls, filters, opts) {
  const results = await Promise.all(urls.map((u) => queryRelay(u, filters, opts)));
  const byId = new Map();
  for (const list of results) for (const ev of list) if (ev && ev.id && !byId.has(ev.id)) byId.set(ev.id, ev);
  return [...byId.values()];
}

// Publish one event; resolves true when the relay answers OK true, false on error or timeout.
export function publishRelay(url, event, { timeoutMs = 8000 } = {}) {
  return new Promise((resolve) => {
    let ws, done = false;
    const finish = (ok) => { if (done) return; done = true; clearTimeout(timer); try { ws && ws.close(); } catch {} resolve(ok); };
    const timer = setTimeout(() => finish(false), timeoutMs);
    try { ws = new WebSocket(url); } catch { return finish(false); }
    ws.onopen = () => ws.send(JSON.stringify(['EVENT', event]));
    ws.onerror = () => finish(false);
    ws.onclose = () => finish(false);
    ws.onmessage = (m) => {
      let msg; try { msg = JSON.parse(m.data); } catch { return; }
      if (msg[0] === 'OK' && msg[1] === event.id) finish(!!msg[2]);
    };
  });
}

export async function publishRelays(urls, event, opts) {
  const res = await Promise.all(urls.map((u) => publishRelay(u, event, opts)));
  return res.filter(Boolean).length;
}
