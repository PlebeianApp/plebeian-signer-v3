// Real interop: ngit (NIP-46 client) pairs with the built extension over a local relay.
// Run: NGIT=/path/to/ngit node test/ngit-interop.mjs
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startRelay } from './relay.mjs';

const NGIT = process.env.NGIT || 'ngit';
const EXT = new URL('../dist/chrome', import.meta.url).pathname;
const SHOTS = '/tmp/e2e/shots'; mkdirSync(SHOTS, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const relay = startRelay(7777);
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'ps-')), { headless: true, viewport: { width: 380, height: 600 }, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
const id = new URL(sw.url()).host;
await wait(800);
const pop = await ctx.newPage();
await pop.goto(`chrome-extension://${id}/popup.html`);
await pop.click('#go'); await pop.fill('#p1', 'purple otter eats tacos'); await pop.fill('#p2', 'purple otter eats tacos'); await pop.check('#ack'); await pop.click('#mk');
await pop.waitForSelector('#idf', { timeout: 20000 });
const ui = (action, payload = {}) => pop.evaluate(([a, p]) => chrome.runtime.sendMessage({ type: 'ui', action: a, payload: p }), [action, payload]);
await ui('saveSettings', { patch: { relays: ['ws://127.0.0.1:7777'], lookupRelays: [] } });
await pop.fill('#nm', 'Chiefmonkey'); await pop.click('#mkid'); await pop.waitForSelector('#deck', { timeout: 10000 });
const st = (await ui('state')).result; const me = st.profiles[0];

const home = mkdtempSync(join(tmpdir(), 'ngit-home-'));
const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), GIT_CONFIG_GLOBAL: join(home, '.gitconfig') };
const run = (args) => new Promise((res) => {
  const p = spawn(NGIT, args, { cwd: home, env }); let out = '';
  p.stdout.on('data', (d) => { out += d; p.emit('chunk'); }); p.stderr.on('data', (d) => { out += d; p.emit('chunk'); });
  p.on('close', (code) => res({ code, out })); res.proc = p; run.last = { p, get out() { return out; } };
});
const login = run(['account', 'login', '--nostrconnect', '--signer-relay', 'ws://127.0.0.1:7777', '--offline', '--secret-storage', 'file']);
let uri = null;
for (let i = 0; i < 100 && !uri; i++) { await wait(200); uri = /nostrconnect:\/\/\S+/.exec(run.last.out)?.[0]; }
console.log('ngit printed a nostrconnect link', !!uri);
await pop.click('[data-t="sites"]'); await pop.waitForSelector('#capp'); await pop.click('#capp'); await pop.waitForSelector('#cu');
await pop.fill('#cu', uri); await pop.click('#cgo');
await wait(2500); console.log('connect error:', await pop.textContent('#cerr').catch(() => '(sheet closed)'));
console.log('relay 24133 events:', relay.events.filter((e) => e.kind === 24133).map((e) => `${e.pubkey.slice(0, 8)}->${e.tags[0]?.[1]?.slice(0, 8)}`));
// ngit may ask for get_public_key (auto-allowed) or other requests; approve any prompt once.
ctx.on('page', async (p) => { if (!p.url().includes('prompt.html')) return; try { await p.waitForSelector('[data-d="once"]', { timeout: 8000 }); console.log('prompt:', (await p.textContent('.verb')).trim()); await p.click('[data-d="once"]'); } catch {} });
const t = setTimeout(() => run.last.p.kill(), 25000);
const res = await login; clearTimeout(t);
console.log('ngit output:\n' + res.out.split('\n').slice(-8).join('\n'));
const { npubEncode } = await import('../src/lib/bech32.js');
console.log('ngit logged in as the signer identity', res.code === 0 && res.out.includes(npubEncode(me.pubkey).slice(0, 20)), res.code);
await pop.waitForSelector('.appcard', { timeout: 5000 }).catch(() => {});
await wait(700); await pop.screenshot({ path: `${SHOTS}/30-ngit-connected.png` });
const who = await run(['account', 'whoami']).catch(() => ({ out: '' }));
console.log('whoami:', who.out.trim().split('\n').slice(0, 3).join(' | '));
await ctx.close(); relay.close(); process.exit(0);
