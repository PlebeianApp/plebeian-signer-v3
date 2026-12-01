import { WebSocketServer } from 'ws';
export function startRelay(port = 7777) {
  const events = [];
  const subs = new Map(); // ws -> Map(subId -> filters)
  const match = (f, e) => {
    if (f.ids && !f.ids.includes(e.id)) return false;
    if (f.kinds && !f.kinds.includes(e.kind)) return false;
    if (f.authors && !f.authors.includes(e.pubkey)) return false;
    if (f.since && e.created_at < f.since) return false;
    for (const k of Object.keys(f)) if (k[0] === '#') { const n = k.slice(1); if (!e.tags.some((t) => t[0] === n && f[k].includes(t[1]))) return false; }
    return true;
  };
  const broadcast = (e) => {
    for (const [ws, m] of subs) for (const [id, filters] of m) if (filters.some((f) => match(f, e))) { try { ws.send(JSON.stringify(['EVENT', id, e])); } catch {} }
  };
  const wss = new WebSocketServer({ port });
  wss.on('connection', (ws) => {
    subs.set(ws, new Map());
    ws.on('close', () => subs.delete(ws));
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m[0] === 'EVENT') { events.push(m[1]); ws.send(JSON.stringify(['OK', m[1].id, true, ''])); broadcast(m[1]); }
      if (m[0] === 'REQ') {
        const [, id, ...filters] = m;
        subs.get(ws)?.set(id, filters);
        for (const e of events) if (filters.some((f) => match(f, e))) ws.send(JSON.stringify(['EVENT', id, e]));
        ws.send(JSON.stringify(['EOSE', id]));
      }
      if (m[0] === 'CLOSE') subs.get(ws)?.delete(m[1]);
    });
  });
  return { events, add: (e) => { events.push(e); broadcast(e); }, close: () => wss.close() };
}
