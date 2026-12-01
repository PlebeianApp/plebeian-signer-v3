// Run: node test/crypto.test.mjs   (Node 20+, uses built-in WebCrypto)
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { hexToBytes, bytesToHex } from '../src/lib/bytes.js';
import { schnorrSign, schnorrVerify, getPublicKey, generateSecretKey } from '../src/lib/secp256k1.js';
import * as nip44 from '../src/lib/nip44.js';
import * as nip04 from '../src/lib/nip04.js';
import { chacha20 } from '../src/lib/chacha20.js';
import { npubEncode, nsecEncode, decodeKey } from '../src/lib/bech32.js';
import { finalizeEvent, verifyEvent } from '../src/lib/event.js';

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) pass++; else { fail++; console.error('FAIL', name); } };
const here = new URL('.', import.meta.url);

// BIP-340
const rows = readFileSync(new URL('bip340.csv', here), 'utf8').trim().split(/\r?\n/).slice(1);
for (const row of rows) {
  const [idx, sk, pk, aux, msg, sig, result] = row.split(',');
  const m = hexToBytes(msg);
  if (sk) {
    ok(bytesToHex(getPublicKey(hexToBytes(sk))) === pk.toLowerCase(), `bip340 pubkey ${idx}`);
    const s = await schnorrSign(m, hexToBytes(sk), hexToBytes(aux));
    ok(bytesToHex(s) === sig.toLowerCase(), `bip340 sign ${idx}`);
  }
  let pkb; try { pkb = hexToBytes(pk); } catch { pkb = new Uint8Array(0); }
  ok((await schnorrVerify(hexToBytes(sig), m, pkb)) === (result === 'TRUE'), `bip340 verify ${idx}`);
}

// ChaCha20 RFC 8439 section 2.4.2
{
  const key = hexToBytes('000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f');
  const nonce = hexToBytes('000000000000004a00000000');
  const pt = new TextEncoder().encode("Ladies and Gentlemen of the class of '99: If I could offer you only one tip for the future, sunscreen would be it.");
  const ct = bytesToHex(chacha20(key, nonce, pt, 1));
  ok(ct.startsWith('6e2e359a2568f98041ba0728dd0d6981e97e7aec1d4360c20a27afccfd9fae0b'), 'chacha20 rfc8439');
}

// NIP-44 official vectors
const v = JSON.parse(readFileSync(new URL('nip44.vectors.json', here), 'utf8')).v2;
for (const t of v.valid.get_conversation_key) {
  ok(bytesToHex(await nip44.getConversationKey(hexToBytes(t.sec1), hexToBytes(t.pub2))) === t.conversation_key, 'nip44 convkey');
}
for (const [len, exp] of v.valid.calc_padded_len) ok(nip44.calcPaddedLen(len) === exp, `nip44 pad ${len}`);
for (const t of v.valid.encrypt_decrypt) {
  const ck = await nip44.getConversationKey(hexToBytes(t.sec1), getPublicKey(hexToBytes(t.sec2)));
  ok(bytesToHex(ck) === t.conversation_key, 'nip44 ed convkey');
  ok((await nip44.encrypt(t.plaintext, ck, hexToBytes(t.nonce))) === t.payload, 'nip44 encrypt');
  ok((await nip44.decrypt(t.payload, ck)) === t.plaintext, 'nip44 decrypt');
}
for (const t of v.valid.encrypt_decrypt_long_msg) {
  const pt = t.pattern.repeat(t.repeat);
  const payload = await nip44.encrypt(pt, hexToBytes(t.conversation_key), hexToBytes(t.nonce));
  ok(createHash('sha256').update(payload).digest('hex') === t.payload_sha256, 'nip44 long');
}
for (const t of v.invalid.decrypt) {
  let threw = false;
  try { await nip44.decrypt(t.payload, hexToBytes(t.conversation_key)); } catch { threw = true; }
  ok(threw, `nip44 invalid decrypt: ${t.note}`);
}
for (const t of v.invalid.get_conversation_key) {
  let threw = false;
  try { await nip44.getConversationKey(hexToBytes(t.sec1), hexToBytes(t.pub2)); } catch { threw = true; }
  ok(threw, `nip44 invalid convkey: ${t.note}`);
}

// NIP-04 round trip
{
  const a = generateSecretKey(), b = generateSecretKey();
  const c = await nip04.encrypt(a, getPublicKey(b), 'hello plebs ⚡');
  ok((await nip04.decrypt(b, getPublicKey(a), c)) === 'hello plebs ⚡', 'nip04 roundtrip');
}

// NIP-19 example
ok(npubEncode('7e7e9c42a91bfef19fa929e5fda1b72e0ebc1a4c1141673e2794234d86addf4e') === 'npub10elfcs4fr0l0r8af98jlmgdh9c8tcxjvz9qkw038js35mp4dma8qzvjptg', 'npub');
ok(nsecEncode('67dea2ed018072d675f5415ecfaed7d2597555e202d85b3d65ea4e58d2d92ffa') === 'nsec1vl029mgpspedva04g90vltkh6fvh240zqtv9k0t9af8935ke9laqsnlfe5', 'nsec');
ok(decodeKey('nsec1vl029mgpspedva04g90vltkh6fvh240zqtv9k0t9af8935ke9laqsnlfe5', 'nsec') === '67dea2ed018072d675f5415ecfaed7d2597555e202d85b3d65ea4e58d2d92ffa', 'nsec decode');

// Event signing
{
  const sk = generateSecretKey();
  const ev = await finalizeEvent({ kind: 1, content: 'gm', tags: [['t', 'plebeian']] }, sk);
  ok(await verifyEvent(ev), 'event verify');
  ok(!(await verifyEvent({ ...ev, content: 'gn' })), 'event tamper');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
