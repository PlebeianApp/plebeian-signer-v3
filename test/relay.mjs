import { WebSocketServer } from 'ws';
export function startRelay(port = 7777) {
  const events = [];
  const subs = new Set();
  const match = (f, e) => {
    if (f.ids && !f.ids.includes(e.id)) return false;
    if (f.kinds && !f.kinds.includes(e.kind)) return false;
    if (f.authors && !f.authors.includes(e.pubkey)) return false;
    if (f.since && e.created_at < f.since) return false;
    for (const k of Object.keys(f)) if (k[0] === '#') { const n = k.slice(1); if (!e.tags.some((t) => t[0] === n && f[k].includes(t[1]))) return false; }
    return true;
  };
  const wss = new WebSocketServer({ port });
  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m[0] === 'EVENT') { events.push(m[1]); ws.send(JSON.stringify(['OK', m[1].id, true, ''])); }
      if (m[0] === 'REQ') {
        const [, id, ...filters] = m;
        for (const e of events) if (filters.some((f) => match(f, e))) ws.send(JSON.stringify(['EVENT', id, e]));
        ws.send(JSON.stringify(['EOSE', id]));
      }
    });
  });
  return { events, add: (e) => events.push(e), close: () => wss.close() };
}
