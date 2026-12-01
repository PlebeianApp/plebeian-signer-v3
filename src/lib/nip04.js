// NIP-04 (legacy) encryption: AES-256-CBC via native WebCrypto, key = ECDH shared x.
import { te, td, b64encode, b64decode, randomBytes } from './bytes.js';
import { sharedX } from './secp256k1.js';

async function aesKey(secret, pub) {
  return crypto.subtle.importKey('raw', sharedX(secret, pub), { name: 'AES-CBC' }, false, ['encrypt', 'decrypt']);
}

export async function encrypt(secret, pub, text) {
  const iv = randomBytes(16);
  const key = await aesKey(secret, pub);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, key, te.encode(text)));
  return `${b64encode(ct)}?iv=${b64encode(iv)}`;
}

export async function decrypt(secret, pub, payload) {
  const [ctb64, ivb64] = String(payload).split('?iv=');
  if (!ctb64 || !ivb64) throw new Error('invalid nip04 payload');
  const key = await aesKey(secret, pub);
  const pt = await crypto.subtle.decrypt({ name: 'AES-CBC', iv: b64decode(ivb64) }, key, b64decode(ctb64));
  return td.decode(new Uint8Array(pt));
}
