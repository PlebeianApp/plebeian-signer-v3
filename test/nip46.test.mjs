// Run: node test/nip46.test.mjs
import * as N from '../src/lib/nip46.js';
let pass = 0, fail = 0;
const ok = (c, n) => { if (c) pass++; else { fail++; console.error('FAIL', n); } };
const throws = (f, n) => { try { f(); ok(false, n); } catch { ok(true, n); } };
const pk = 'ab'.repeat(32);

const l = N.parseLink(`nostrconnect://${pk.toUpperCase()}?relay=wss%3A%2F%2Frelay.damus.io%2F&relay=wss://nos.lol&relay=wss://nos.lol&relay=http://bad&secret=s3cr3t&perms=sign_event%3A1621,nip44_encrypt&name=ngit&url=https://ngit.dev`);
ok(l.type === 'nostrconnect' && l.pubkey === pk, 'parse pubkey lowercased');
ok(JSON.stringify(l.relays) === '["wss://relay.damus.io","wss://nos.lol"]', 'relays cleaned and deduped');
ok(l.secret === 's3cr3t' && l.name === 'ngit' && l.url === 'https://ngit.dev/' && l.perms.length === 2, 'secret, name, url, perms');
throws(() => N.parseLink(`nostrconnect://${pk}?relay=wss://a.b`), 'nostrconnect needs a secret');
throws(() => N.parseLink(`nostrconnect://${pk}?secret=x`), 'needs a relay');
throws(() => N.parseLink(`nostrconnect://${pk}?relay=ws://evil.com&secret=x`), 'plain ws only for localhost');
throws(() => N.parseLink('nostrconnect://npub1xyz?relay=wss://a.b&secret=x'), 'needs hex pubkey');
throws(() => N.parseLink('https://example.com'), 'other schemes rejected');
ok(N.parseLink(`nostrconnect://${pk}?relay=wss://a.b&secret=x&url=javascript:alert(1)`).url === '', 'non-http url dropped');
ok(N.parseLink(`bunker://${pk}?relay=wss://a.b`).type === 'bunker', 'bunker parses without secret');
ok(N.parseLink(`nostrconnect://${pk}?relay=wss://a.b&secret=x&name=${encodeURIComponent('a\u0000b'.repeat(40))}`).name.length === 60, 'name sanitised and capped');
ok(N.parseLink(`nostrconnect://${pk}?${Array.from({ length: 9 }, (_, i) => `relay=wss://r${i}.io`).join('&')}&secret=x`).relays.length === 5, 'at most 5 relays');

const ng = N.parseLink(`nostrconnect://${pk}?metadata={"name":"ngit"}&relay=ws://127.0.0.1:7777&secret=abc`);
ok(ng.name === 'ngit' && ng.relays[0] === 'ws://127.0.0.1:7777' && ng.secret === 'abc', 'ngit-style metadata link');
const b = N.bunkerLink(pk, ['wss://a.b', 'wss://c.d/x'], 'sec');
ok(b === `bunker://${pk}?relay=wss%3A%2F%2Fa.b&relay=wss%3A%2F%2Fc.d%2Fx&secret=sec`, 'bunker link');
const rb = N.parseLink(b); ok(rb.secret === 'sec' && rb.relays[1] === 'wss://c.d/x', 'bunker link round-trips');

ok(N.clientMeta('{"name":"ngit","url":"https://ngit.dev"}').name === 'ngit' && N.clientMeta('nope').name === '', 'client meta');
ok(N.readRequest('{"id":"1","method":"ping","params":[]}').method === 'ping', 'read request');
ok(N.readRequest('{"id":7,"method":"x","params":[{"a":1}]}').params[0] === '{"a":1}', 'non-string params stringified');
ok(N.readRequest('{"method":"ping"}') === null && N.readRequest('junk') === null && N.readRequest('null') === null, 'bad requests dropped');

ok(N.mapRequest('ping', []).local === 'pong', 'ping');
ok(N.mapRequest('switch_relays', []).local === null, 'switch_relays null');
ok(N.mapRequest('logout', []).logout === true, 'logout');
ok(N.mapRequest('get_public_key', []).nip07 === 'getPublicKey', 'get_public_key');
const se = N.mapRequest('sign_event', [JSON.stringify({ kind: 1621, content: 'bug', tags: [['a', 'x'], 'bad'], created_at: 123, pubkey: 'ignored', id: 'ignored' })]);
ok(se.nip07 === 'signEvent' && se.params.event.kind === 1621 && se.params.event.tags.length === 1 && se.params.event.created_at === 123 && !('pubkey' in se.params.event), 'sign_event cleaned');
throws(() => N.mapRequest('sign_event', ['{"kind":"1"}']), 'sign_event kind must be int');
throws(() => N.mapRequest('sign_event', ['oops']), 'sign_event needs json');
const enc = N.mapRequest('nip44_encrypt', [pk, 'hi']);
ok(enc.nip07 === 'nip44.encrypt' && enc.params.plaintext === 'hi' && enc.params.pubkey === pk, 'nip44_encrypt');
ok(N.mapRequest('nip04_decrypt', [pk, 'c?iv=x']).params.ciphertext === 'c?iv=x', 'nip04_decrypt');
throws(() => N.mapRequest('nip44_encrypt', ['nope', 'hi']), 'encrypt needs pubkey');
throws(() => N.mapRequest('sign_schnorr', []), 'unknown methods error');
ok(N.mapRequest('get_relays', []).relays === true, 'get_relays');
ok(N.resultString('signEvent', { id: 'x' }) === '{"id":"x"}' && N.resultString('getPublicKey', pk) === pk, 'result string');
ok(N.isNip04('abc?iv=def') && !N.isNip04('AgAbc=='), 'nip04 detection');

console.log(`nip46: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
