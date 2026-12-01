// NIP-44 v2 encryption, written from the spec for Plebeian Signer.
import { concat, te, td, b64encode, b64decode, randomBytes, equalBytes } from './bytes.js';
import { hkdfExtract, hkdfExpand, hmacSha256 } from './hash.js';
import { chacha20 } from './chacha20.js';
import { sharedX } from './secp256k1.js';

const SALT = te.encode('nip44-v2');

export function getConversationKey(secret, pubXOnly) {
  return hkdfExtract(SALT, sharedX(secret, pubXOnly));
}

async function messageKeys(convKey, nonce) {
  const k = await hkdfExpand(convKey, nonce, 76);
  return { chachaKey: k.subarray(0, 32), chachaNonce: k.subarray(32, 44), hmacKey: k.subarray(44, 76) };
}

export function calcPaddedLen(len) {
  if (len <= 32) return 32;
  const nextPower = 1 << (Math.floor(Math.log2(len - 1)) + 1);
  const chunk = nextPower <= 256 ? 32 : nextPower / 8;
  return chunk * (Math.floor((len - 1) / chunk) + 1);
}

function pad(plaintext) {
  const u = te.encode(plaintext);
  if (u.length < 1 || u.length > 65535) throw new Error('invalid plaintext length');
  const out = new Uint8Array(2 + calcPaddedLen(u.length));
  out[0] = u.length >> 8; out[1] = u.length & 0xff;
  out.set(u, 2);
  return out;
}

function unpad(padded) {
  const len = (padded[0] << 8) | padded[1];
  const body = padded.subarray(2, 2 + len);
  if (len < 1 || body.length !== len || padded.length !== 2 + calcPaddedLen(len)) throw new Error('invalid padding');
  return td.decode(body);
}

export async function encrypt(plaintext, convKey, nonce = randomBytes(32)) {
  const { chachaKey, chachaNonce, hmacKey } = await messageKeys(convKey, nonce);
  const ct = chacha20(chachaKey, chachaNonce, pad(plaintext));
  const mac = await hmacSha256(hmacKey, concat(nonce, ct));
  return b64encode(concat(new Uint8Array([2]), nonce, ct, mac));
}

export async function decrypt(payload, convKey) {
  if (typeof payload !== 'string' || !payload.length || payload[0] === '#') throw new Error('unknown encryption version');
  if (payload.length < 132 || payload.length > 87472) throw new Error('invalid payload size');
  const data = b64decode(payload);
  if (data.length < 99 || data.length > 65603) throw new Error('invalid data size');
  if (data[0] !== 2) throw new Error('unknown encryption version ' + data[0]);
  const nonce = data.subarray(1, 33);
  const ct = data.subarray(33, data.length - 32);
  const mac = data.subarray(data.length - 32);
  const { chachaKey, chachaNonce, hmacKey } = await messageKeys(convKey, nonce);
  const expected = await hmacSha256(hmacKey, concat(nonce, ct));
  if (!equalBytes(expected, mac)) throw new Error('invalid MAC');
  return unpad(chacha20(chachaKey, chachaNonce, ct));
}
