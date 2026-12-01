import { chromium } from 'playwright';
import http from 'node:http';
import { readFileSync, mkdirSync } from 'node:fs';
import { startRelay } from './relay.mjs';
const L = '/home/user/workspace/plebeian-signer/src/lib/';
const { generateSecretKey, getPublicKey } = await import(L + 'secp256k1.js');
const { bytesToHex, hexToBytes, randomBytes } = await import(L + 'bytes.js');
const { finalizeEvent, verifyEvent, eventId } = await import(L + 'event.js');
const nip44 = await import(L + 'nip44.js');

const EXT = '/home/user/workspace/plebeian-signer/dist/chrome';
const SHOTS = '/tmp/e2e/shots';
mkdirSync(SHOTS, { recursive: true });
const relay = startRelay(7777);
const { createHash } = await import('node:crypto');
const blobs = [];
http.createServer(async (req, res) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'PUT, GET, OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (req.method === 'PUT' && req.url === '/upload') {
    const chunks = []; for await (const c of req) chunks.push(c); const body = Buffer.concat(chunks);
    const hash = createHash('sha256').update(body).digest('hex');
    let ok = false;
    try {
      const ev = JSON.parse(Buffer.from(req.headers.authorization.replace(/^Nostr /, ''), 'base64').toString());
      ok = ev.kind === 24242 && (await verifyEvent(ev)) && ev.tags.some((t) => t[0] === 't' && t[1] === 'upload') && ev.tags.some((t) => t[0] === 'x' && t[1] === hash) && req.headers['x-sha-256'] === hash;
    } catch {}
    blobs.push({ hash, ok, body });
    if (!ok) { res.writeHead(401, { ...cors, 'X-Reason': 'bad auth' }); return res.end(); }
    res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ url: `http://127.0.0.1:7778/${hash}.jpg`, sha256: hash, size: body.length }));
  }
  const b = blobs.find((x) => req.url.startsWith(`/${x.hash}`));
  if (b) { res.writeHead(200, { ...cors, 'Content-Type': 'image/png' }); return res.end(b.body); }
  res.writeHead(404, cors); res.end();
}).listen(7778);
const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(readFileSync('/tmp/e2e/site/test.html')); }).listen(8088);

const ctx = await chromium.launchPersistentContext('/tmp/e2e/profile-' + Date.now(), {
  headless: true, viewport: { width: 380, height: 600 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
});
let [sw] = ctx.serviceWorkers();
if (!sw) sw = await ctx.waitForEvent('serviceworker');
const id = new URL(sw.url()).host;
console.log('ext id', id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const hold = async (p, sel) => { const b = await p.locator(sel).boundingBox(); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.down(); await wait(1300); await p.mouse.up(); };
const shot = async (p, name) => { await wait(700); await p.screenshot({ path: `${SHOTS}/${name}.png` }); console.log('shot', name); };

// onboarding (install opened a tab; use our own page)
await wait(800);
const pop = await ctx.newPage();
await pop.setViewportSize({ width: 380, height: 600 });
await pop.goto(`chrome-extension://${id}/popup.html`);
await shot(pop, '01-welcome');
await pop.click('#go');
await pop.fill('#p1', 'purple otter eats tacos');
await pop.fill('#p2', 'purple otter eats tacos');
await pop.check('#ack');
await shot(pop, '02-passphrase');
await pop.click('#mk');
await pop.waitForSelector('#idf', { timeout: 20000 });
const ui = (action, payload = {}) => pop.evaluate(([a, p]) => chrome.runtime.sendMessage({ type: 'ui', action: a, payload: p }), [action, payload]);
console.log(await ui('saveSettings', { patch: { relays: ['ws://127.0.0.1:7777'], lookupRelays: [], blossomServers: ['http://127.0.0.1:7778'] } }));
await pop.fill('#nm', 'My Shop');
await shot(pop, '03-first-identity');
await pop.click('#mkid');
await pop.waitForSelector('#deck', { timeout: 10000 });
await shot(pop, '04-keys');
// second identity via import
const buyer2 = generateSecretKey();
relay.add(await finalizeEvent({ kind: 0, created_at: Math.floor(Date.now() / 1000), tags: [], content: JSON.stringify({ name: 'buyer2', about: 'hi', picture: 'https://example.com/b2.jpg' }) }, buyer2));
const r2 = await ui('addIdentity', { name: 'Personal', color: '#18b9fe', nsec: bytesToHex(buyer2) });
console.log('import', r2.ok, r2.result?.pubkey === bytesToHex(getPublicKey(buyer2)));
const st = (await ui('state')).result;
const shop = st.profiles.find((p) => p.name === 'My Shop');
const personal = st.profiles.find((p) => p.name === 'Personal');
console.log('import picked up picture', personal.picture === 'https://example.com/b2.jpg', personal.nostrName);
const jpg = readFileSync('/home/user/workspace/plebeian-signer/src/icons/icon-128.png').toString('base64');
const up = await ui('uploadPicture', { id: shop.id, data: jpg, mime: 'image/png', publish: true });
console.log('upload', up.ok, up.result?.server, up.result?.published, blobs.at(-1)?.ok);
const k0 = relay.events.filter((e) => e.kind === 0 && e.pubkey === shop.pubkey).at(-1);
console.log('kind0 published', !!k0 && JSON.parse(k0.content).picture === up.result?.picture, k0 && JSON.parse(k0.content).name);
await ui('setPicture', { id: personal.id, url: 'https://example.com/b2-new.jpg', publish: true });
console.log('http link rejected', (await ui('setPicture', { id: personal.id, url: 'http://evil.example/x.jpg' })).ok === false);
const k0b = relay.events.filter((e) => e.kind === 0 && e.pubkey === personal.pubkey).at(-1);
const c0b = JSON.parse(k0b.content);
console.log('kind0 merge keeps fields', c0b.about === 'hi' && c0b.name === 'buyer2' && c0b.picture === 'https://example.com/b2-new.jpg');
await ui('setActive', { id: shop.id });
console.log('first poll', await ui('checkNow'));

// ---- fake Plebeian market traffic on the local relay ----
const now = Math.floor(Date.now() / 1000);
const buyer = generateSecretKey(); const buyerPk = bytesToHex(getPublicKey(buyer));
const seller2 = generateSecretKey(); const seller2Pk = bytesToHex(getPublicKey(seller2));
const shopSk = null; // secret lives in the extension
relay.add(await finalizeEvent({ kind: 0, content: JSON.stringify({ name: 'satoshi_fan' }), tags: [], created_at: now - 100 }, buyer));
relay.add(await finalizeEvent({ kind: 0, content: JSON.stringify({ display_name: 'Cornish Pottery' }), tags: [], created_at: now - 100 }, seller2));
// shop's product listing - signed by shop key is impossible here; use a listing referenced by seller2 instead for the gift wrap
relay.add(await finalizeEvent({ kind: 30402, content: '', tags: [['d', 'mug'], ['title', 'Hand-thrown Bitcoin Mug']], created_at: now - 1000 }, seller2));
const orderId = crypto.randomUUID();
relay.add(await finalizeEvent({ kind: 16, content: 'Order created', created_at: now - 50, tags: [['p', shop.pubkey], ['subject', 'order-info'], ['type', '1'], ['order', orderId], ['amount', '21000'], ['item', `30402:${seller2Pk}:mug`, '2']] }, buyer));
relay.add(await finalizeEvent({ kind: 17, content: 'paid', created_at: now - 40, tags: [['p', shop.pubkey], ['subject', 'order-receipt'], ['order', orderId], ['amount', '21000']] }, buyer));
relay.add(await finalizeEvent({ kind: 14, content: 'Hiya! Could you gift-wrap the mugs? It is for my nan.', created_at: now - 30, tags: [['p', shop.pubkey], ['subject', 'order-info'], ['order', orderId]] }, buyer));
relay.add(await finalizeEvent({ kind: 16, content: 'Shipped', created_at: now - 20, tags: [['p', personal.pubkey], ['subject', 'shipping-info'], ['type', '4'], ['order', 'abc123def'], ['status', 'shipped'], ['tracking', 'RM123456789GB']] }, seller2));
// gift-wrapped private order for the shop (NIP-59)
{
  const rumor = { pubkey: buyerPk, created_at: now - 10, kind: 16, content: 'Order created', tags: [['p', shop.pubkey], ['subject', 'order-info'], ['type', '1'], ['order', crypto.randomUUID()], ['amount', '5000'], ['item', `30402:${seller2Pk}:mug`, '1']] };
  rumor.id = await eventId(rumor);
  const sealContent = await nip44.encrypt(JSON.stringify(rumor), await nip44.getConversationKey(buyer, hexToBytes(shop.pubkey)));
  const seal = await finalizeEvent({ kind: 13, content: sealContent, tags: [], created_at: now - 3600 }, buyer);
  const eph = generateSecretKey();
  const wrapContent = await nip44.encrypt(JSON.stringify(seal), await nip44.getConversationKey(eph, hexToBytes(shop.pubkey)));
  relay.add(await finalizeEvent({ kind: 1059, content: wrapContent, tags: [['p', shop.pubkey]], created_at: now - 7200 }, eph));
}
console.log('second poll', await ui('checkNow'));
await pop.reload();
await pop.waitForSelector('#deck');
await shot(pop, '05-keys-badge');
await pop.click('[data-t="alerts"]');
await pop.waitForSelector('.alert');
await shot(pop, '06-alerts');
// filter clicks must not redraw the summary or replay entrance animations
await pop.evaluate(() => { window.__sum = document.querySelector('.summary'); window.__seg = document.querySelector('#aseg'); });
const knobX = () => pop.evaluate(() => getComputedStyle(document.querySelector('#aseg .knob')).transform);
const kA = await knobX();
await pop.click('#aseg [data-m="orders"]');
await wait(80);
const mid = await pop.evaluate(() => ({ same: window.__sum === document.querySelector('.summary') && window.__seg === document.querySelector('#aseg'), anims: document.getAnimations().filter((a) => a.animationName === 'rise' && a.playState === 'running').length, count: document.querySelector('.summary [data-count]').textContent }));
await wait(700);
const kB = await knobX();
const after = await pop.evaluate(() => ({ same: window.__sum === document.querySelector('.summary'), cats: [...document.querySelectorAll('#alist .alert')].length, anims: document.getAnimations().filter((a) => a.animationName === 'rise' && a.playState === 'running').length }));
console.log('filter smooth', mid.same && after.same && mid.anims === 0 && after.anims === 0 && kA !== kB, JSON.stringify({ mid, after, kA, kB }));
await pop.click('#aseg [data-m="all"]'); await wait(700);
const feed = (await ui('feed')).result;
console.log('feed', feed.map((f) => `${f.category}|${f.title}|${f.body}|${f.url}`));

// ---- read marks shared with the node (Reckless ADR-0073) ----
{
  const RM = await import(L + 'readmarks.js');
  const ship = feed.find((f) => f.identityId === personal.id && f.category === 'shipping');
  const ckP = await nip44.getConversationKey(buyer2, hexToBytes(personal.pubkey));
  // The node (Reckless) read the buyer's purchases up to just after the shipping update.
  relay.add(await finalizeEvent(RM.template(await nip44.encrypt(RM.encode({ purchases: ship.ts + 1 }), ckP), now), buyer2));
  const before = (await ui('feed')).result.filter((f) => !f.read).length;
  await ui('checkNow');
  const after = (await ui('feed')).result;
  console.log('node read mark clears signer alert', !!ship && after.find((f) => f.id === ship.id).read === true, before - after.filter((f) => !f.read).length === 1);
  // Reading in the signer publishes the merged marks for that key, encrypted.
  const msg = after.find((f) => f.identityId === shop.id && f.category === 'messages' && !f.read);
  await ui('markRead', { ids: [msg.id] });
  let blob = null;
  for (let i = 0; i < 30 && !blob; i++) { await wait(200); blob = relay.events.find((e) => e.kind === 30078 && e.pubkey === shop.pubkey); }
  console.log('signer read publishes encrypted blob', !!blob && JSON.stringify(blob.tags) === '[["d","plebeian:read-marks"]]' && !blob.content.includes('messages') && await verifyEvent(blob));
  // The personal key's blob was not re-published: the signer raised nothing there.
  console.log('no needless publish', relay.events.filter((e) => e.kind === 30078 && e.pubkey === personal.pubkey).length === 1);
}

// ---- NIP-07 from a website ----
const site = await ctx.newPage();
await site.goto('http://127.0.0.1:8088/test.html');
await site.waitForFunction(() => !!window.nostr);
const pkP = site.evaluate(() => window.nostr.getPublicKey());
const prompt1 = await ctx.waitForEvent('page', { predicate: (p) => p.url().includes('prompt.html') });
await prompt1.setViewportSize({ width: 400, height: 640 });
await prompt1.waitForSelector('[data-d="always"]');
await shot(prompt1, '07-prompt-pubkey');
await hold(prompt1, '[data-d="always"]');
console.log('getPublicKey ok', (await pkP) === shop.pubkey);
const pk2 = await site.evaluate(() => window.nostr.getPublicKey());
console.log('second getPublicKey without prompt', pk2 === shop.pubkey);

const sigP = site.evaluate(() => window.nostr.signEvent({ kind: 1, content: 'gm plebs! Just listed a new Bitcoin mug \u2615 ' + JSON.stringify({ auction: '1440:24dcfc3b8d5d924426704b45df4aa7cedcc7fb710852c15e3a9ae91e93957e6:npc-tpd7py-sgpney', amount: 6, wallet: '03124dd01a02ec1b3a4c4aad53d8f9e7ab65db3f08285cbf111da9584aaee609af', proofs: Array(6).fill('cashuAeyJ0b2tlbiI6W3sicHJvb2ZzIjpbXX1dfQ') }), tags: [['t', 'plebeian'], ['a', '1440:x:y']], created_at: Math.floor(Date.now() / 1000) }));
const prompt2 = await ctx.waitForEvent('page', { predicate: (p) => p.url().includes('prompt.html') });
await prompt2.setViewportSize({ width: 400, height: 640 });
await prompt2.waitForSelector('[data-d="once"]');
await shot(prompt2, '08-prompt-sign');
// A short window (Linux title bars eat height) with a long event: the decision buttons must stay on screen.
{
  const inView = async (h) => { await prompt2.setViewportSize({ width: 400, height: h }); await wait(300); return prompt2.evaluate((vh) => ['always', 'once', 'reject', 'never'].every((d) => { const r = document.querySelector(`[data-d="${d}"]`).getBoundingClientRect(); return r.top >= 0 && r.bottom <= vh; }), h); };
  console.log('prompt buttons on screen at 640/560/480', await inView(640), await inView(560), await inView(480));
  await prompt2.evaluate(() => { const d = document.querySelector('.req details'); if (d) d.open = true; });
  console.log('prompt buttons on screen with full event open', await inView(560));
  await shot(prompt2, '08b-prompt-sign-short');
  await prompt2.setViewportSize({ width: 400, height: 640 });
}
await prompt2.click('[data-d="once"]');
const signed = await sigP;
console.log('signEvent valid', await verifyEvent(signed), signed.pubkey === shop.pubkey);

// nip44 / nip04 burst with always (queue test)
const encP = site.evaluate((pk) => Promise.all([window.nostr.nip44.encrypt(pk, 'secret one'), window.nostr.nip44.encrypt(pk, 'secret two'), window.nostr.nip44.encrypt(pk, 'secret three')]), buyerPk);
const prompt3 = await ctx.waitForEvent('page', { predicate: (p) => p.url().includes('prompt.html') });
await prompt3.setViewportSize({ width: 400, height: 640 });
await prompt3.waitForSelector('[data-d="always"]');
await shot(prompt3, '09-prompt-queue');
await hold(prompt3, '[data-d="always"]');
const cts = await encP;
const ck = await nip44.getConversationKey(buyer, hexToBytes(shop.pubkey));
console.log('nip44 decrypt by buyer', await Promise.all(cts.map((c) => nip44.decrypt(c, ck))));
const c4 = await nip44.encrypt('reply from buyer', ck);
// decrypt needs a separate permission -> reject it to test rejection
const decP = site.evaluate(([pk, c]) => window.nostr.nip44.decrypt(pk, c).then((x) => 'ok:' + x, (e) => 'err:' + e.message), [buyerPk, c4]);
const prompt4 = await ctx.waitForEvent('page', { predicate: (p) => p.url().includes('prompt.html') });
await prompt4.waitForSelector('[data-d="reject"]');
await prompt4.click('[data-d="reject"]');
console.log('reject result', await decP);

// sites tab
await pop.bringToFront();
await pop.click('[data-t="sites"]');
await pop.waitForSelector('.site');
await shot(pop, '10-sites');
await pop.click('[data-t="settings"]');
await shot(pop, '11-settings');
await pop.click('[data-t="keys"]');
await pop.click(`[data-edit="${shop.id}"]`);
await shot(pop, '12-manage');
await pop.click('#show');
await pop.fill('#gp', 'purple otter eats tacos');
await pop.click('#pg button.block');
await pop.waitForSelector('.secret');
await shot(pop, '13-reveal');
await pop.reload();
await pop.waitForSelector('#add');
await pop.click('#add');
await shot(pop, '14-add-sheet');

// ---- Connect an app (NIP-46): a simulated ngit on the local relay ----
{
  const { WebSocket: WS } = await import('ws');
  const client = (name) => {
    const sk = generateSecretKey(), pk = bytesToHex(getPublicKey(sk));
    const ws = new WS('ws://127.0.0.1:7777'), got = [], waiters = [];
    let signer = null;
    ws.on('message', async (raw) => {
      const m = JSON.parse(raw); if (m[0] !== 'EVENT') return;
      try {
        const body = JSON.parse(await nip44.decrypt(m[2].content, await nip44.getConversationKey(sk, hexToBytes(m[2].pubkey))));
        got.push({ ...body, from: m[2].pubkey }); waiters.splice(0).forEach((f) => f());
      } catch {}
    });
    const opened = new Promise((r) => ws.on('open', () => { ws.send(JSON.stringify(['REQ', 'c', { kinds: [24133], '#p': [pk] }])); r(); }));
    const waitFor = async (pred, ms = 15000) => { const t0 = Date.now(); for (;;) { const hit = got.find(pred); if (hit) return hit; if (Date.now() - t0 > ms) return null; await new Promise((r) => { waiters.push(r); setTimeout(r, 300); }); } };
    const call = async (method, params = [], ms) => {
      const id = bytesToHex(randomBytes(6));
      const content = await nip44.encrypt(JSON.stringify({ id, method, params }), await nip44.getConversationKey(sk, hexToBytes(signer)));
      const ev = await finalizeEvent({ kind: 24133, created_at: Math.floor(Date.now() / 1000), tags: [['p', signer]], content }, sk);
      ws.send(JSON.stringify(['EVENT', ev]));
      return waitFor((r) => r.id === id, ms);
    };
    return { sk, pk, ws, opened, waitFor, call, setSigner: (s) => (signer = s), get signer() { return signer; } };
  };

  const c = client('ngit'); await c.opened;
  const uri = `nostrconnect://${c.pk}?relay=${encodeURIComponent('ws://127.0.0.1:7777')}&secret=s3cr3t&name=ngit&perms=sign_event:1621`;
  await pop.bringToFront(); await pop.reload(); await pop.waitForSelector('[data-t="sites"]');
  await pop.click('[data-t="sites"]'); await pop.waitForSelector('#capp');
  await shot(pop, '20-apps-empty');
  await pop.click('#capp'); await pop.waitForSelector('#cu');
  await pop.fill('#cu', uri);
  await shot(pop, '21-connect-sheet');
  await pop.click('#cgo');
  const hello = await c.waitFor((r) => r.result === 's3cr3t');
  console.log('nostrconnect answered with the secret', !!hello);
  c.setSigner(hello?.from);
  await pop.waitForSelector('.appcard', { timeout: 8000 });
  await shot(pop, '22-app-connected');
  console.log('app card shows ngit', (await pop.textContent('.appcard')).includes('ngit'));
  console.log('fresh connection key, not the identity key', hello?.from !== shop.pubkey && hello?.from !== personal.pubkey);
  const gp = await c.call('get_public_key');
  const st2 = (await ui('state')).result; const activePk = st2.profiles.find((p) => p.id === st2.activeId).pubkey;
  console.log('get_public_key without a prompt', gp?.result === activePk);
  console.log('ping', (await c.call('ping'))?.result === 'pong');
  console.log('unknown method errors', !!(await c.call('sign_schnorr', ['00']))?.error);

  const sigQ = c.call('sign_event', [JSON.stringify({ kind: 1621, content: 'The bunker link should expire', tags: [['a', '30617:x:plebeian-signer-v3'], ['subject', 'Bunker expiry']], created_at: Math.floor(Date.now() / 1000) })], 30000);
  const pr = await ctx.waitForEvent('page', { predicate: (p) => p.url().includes('prompt.html') });
  await pr.setViewportSize({ width: 400, height: 640 });
  await pr.waitForSelector('[data-d="once"]');
  const pill = await pr.textContent('.site-pill'), verb = await pr.textContent('.verb');
  console.log('prompt names the app', pill.includes('ngit') && pill.includes('app'), JSON.stringify(pill));
  console.log('prompt reads the git kind', /issue/.test(verb), JSON.stringify(verb));
  await shot(pr, '23-app-prompt');
  await pr.click('[data-d="once"]');
  const sr = await sigQ;
  let sev = null; try { sev = JSON.parse(sr?.result); } catch {}
  console.log('sign_event valid and from the identity', !!sev && await verifyEvent(sev) && sev.pubkey === activePk && sev.kind === 1621);

  // Requests from someone else to the same connection key are ignored.
  const stranger = client('x'); await stranger.opened; stranger.setSigner(c.signer);
  console.log('stranger ignored', (await stranger.call('ping', [], 3000)) === null);
  stranger.ws.close();

  const lo = await c.call('logout');
  console.log('logout acks', lo?.result === 'ack');
  await wait(800);
  console.log('logout removes the app', (await ui('apps')).result.length === 0);
  console.log('logout removes its permissions', !Object.keys((await ui('perms')).result).some((o) => o.startsWith('app:')));
  c.ws.close();

  // bunker:// link, copied into the app
  const b = client('ngit-bunker'); await b.opened;
  await pop.reload(); await pop.waitForSelector('[data-t="sites"]'); await pop.click('[data-t="sites"]'); await pop.waitForSelector('#capp');
  await pop.click('#capp'); await pop.waitForSelector('#bgo'); await pop.click('#bgo');
  await pop.waitForSelector('#bl');
  await shot(pop, '24-bunker-link');
  const link = await pop.inputValue('#bl');
  const u = new URL(link.replace('bunker://', 'http://'));
  const bpk = u.host, bsecret = u.searchParams.get('secret');
  console.log('bunker link has relay and secret', u.searchParams.get('relay') === 'ws://127.0.0.1:7777' && bsecret?.length === 24);
  b.setSigner(bpk);
  console.log('wrong secret ignored', (await b.call('connect', [bpk, 'nope'], 3000)) === null);
  const ack = await b.call('connect', [bpk, bsecret, '', JSON.stringify({ name: 'ngit' })]);
  console.log('bunker connect acks', ack?.result === 'ack');
  await pop.waitForSelector('.appcard', { timeout: 8000 });
  console.log('bunker app listed with its name', (await pop.textContent('.appcard')).includes('ngit'));
  console.log('bunker get_public_key', (await b.call('get_public_key'))?.result === activePk);
  const reuse = client('late'); await reuse.opened; reuse.setSigner(bpk);
  console.log('bunker secret works once', (await reuse.call('connect', [bpk, bsecret], 3000)) === null);
  reuse.ws.close();
  await shot(pop, '25-bunker-connected');
  await pop.click('[data-unapp]'); await wait(900);
  console.log('disconnect removes it', (await ui('apps')).result.length === 0 && !(await pop.$('.appcard')));
  console.log('after disconnect requests are ignored', (await b.call('ping', [], 3000)) === null);
  b.ws.close();
}

// lock + locked signing request
await ui('lock');
await pop.reload();
await pop.fill('#pp', 'wrong one');
await pop.click('#ub');
await wait(300);
await shot(pop, '15-unlock-wrong');
const lockedSig = site.evaluate(() => window.nostr.signEvent({ kind: 1, content: 'signed after unlocking', tags: [] }));
const prompt5 = await ctx.waitForEvent('page', { predicate: (p) => p.url().includes('prompt.html') });
await prompt5.setViewportSize({ width: 400, height: 640 });
await prompt5.waitForSelector('#pp');
await shot(prompt5, '16-prompt-locked');
await prompt5.fill('#pp', 'purple otter eats tacos');
await prompt5.click('#ub');
await prompt5.waitForSelector('[data-d="once"]');
await prompt5.click('[data-d="once"]');
console.log('locked->unlocked sign valid', await verifyEvent(await lockedSig));

// popup errors?
await ctx.close(); relay.close(); srv.close();
console.log('DONE');
