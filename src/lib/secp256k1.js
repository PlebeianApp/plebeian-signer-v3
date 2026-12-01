// secp256k1 + BIP-340 Schnorr, written from the specifications for Plebeian Signer.
// Uses native BigInt. Verified against the official BIP-340 test vectors (see /test).
import { bytesToBigInt, bigIntToBytes, concat, randomBytes, bytesToHex, hexToBytes } from './bytes.js';
import { taggedHash } from './hash.js';

export const P = 0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn;
export const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const GX = 0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n;
const GY = 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n;

const mod = (a, m = P) => { const r = a % m; return r >= 0n ? r : r + m; };

function invert(a, m = P) {
  a = mod(a, m);
  if (a === 0n) throw new Error('no inverse');
  let [r0, r1] = [m, a];
  let [t0, t1] = [0n, 1n];
  while (r1 !== 0n) {
    const q = r0 / r1;
    [r0, r1] = [r1, r0 - q * r1];
    [t0, t1] = [t1, t0 - q * t1];
  }
  return mod(t0, m);
}

function powMod(b, e, m = P) {
  let r = 1n;
  b = mod(b, m);
  while (e > 0n) {
    if (e & 1n) r = (r * b) % m;
    b = (b * b) % m;
    e >>= 1n;
  }
  return r;
}

// Jacobian points {x, y, z}; z === 0n is the point at infinity.
const INF = { x: 1n, y: 1n, z: 0n };
const G = { x: GX, y: GY, z: 1n };

function dbl(p) {
  if (p.z === 0n || p.y === 0n) return INF;
  const A = mod(p.x * p.x);
  const B = mod(p.y * p.y);
  const C = mod(B * B);
  const D = mod(2n * (mod((p.x + B) ** 2n) - A - C));
  const E = mod(3n * A);
  const F = mod(E * E);
  const x3 = mod(F - 2n * D);
  const y3 = mod(E * (D - x3) - 8n * C);
  const z3 = mod(2n * p.y * p.z);
  return { x: x3, y: y3, z: z3 };
}

function add(p, q) {
  if (p.z === 0n) return q;
  if (q.z === 0n) return p;
  const z1z1 = mod(p.z * p.z);
  const z2z2 = mod(q.z * q.z);
  const u1 = mod(p.x * z2z2);
  const u2 = mod(q.x * z1z1);
  const s1 = mod(p.y * q.z * z2z2);
  const s2 = mod(q.y * p.z * z1z1);
  if (u1 === u2) return s1 === s2 ? dbl(p) : INF;
  const h = mod(u2 - u1);
  const i = mod((2n * h) ** 2n);
  const j = mod(h * i);
  const r = mod(2n * (s2 - s1));
  const v = mod(u1 * i);
  const x3 = mod(r * r - j - 2n * v);
  const y3 = mod(r * (v - x3) - 2n * s1 * j);
  const z3 = mod((mod((p.z + q.z) ** 2n) - z1z1 - z2z2) * h);
  return { x: x3, y: y3, z: z3 };
}

// Montgomery ladder: same sequence of operations for every bit.
function mul(k, p) {
  let r0 = INF;
  let r1 = p;
  for (let i = 255; i >= 0; i--) {
    if ((k >> BigInt(i)) & 1n) { r0 = add(r0, r1); r1 = dbl(r1); }
    else { r1 = add(r0, r1); r0 = dbl(r0); }
  }
  return r0;
}

function toAffine(p) {
  if (p.z === 0n) return null;
  const zi = invert(p.z);
  const zi2 = mod(zi * zi);
  return { x: mod(p.x * zi2), y: mod(p.y * zi2 * zi) };
}

function liftX(x) {
  if (x >= P) throw new Error('x out of range');
  const c = mod(x ** 3n + 7n);
  const y = powMod(c, (P + 1n) / 4n);
  if (mod(y * y) !== c) throw new Error('not on curve');
  return { x, y: (y & 1n) === 0n ? y : P - y, z: 1n };
}

function toScalar(bytes) {
  const d = bytesToBigInt(bytes);
  if (d <= 0n || d >= N) throw new Error('invalid secret key');
  return d;
}

export function isValidSecretKey(hex) {
  try { toScalar(hexToBytes(hex)); return hex.length === 64; } catch { return false; }
}

export function isValidPublicKey(hex) {
  try { if (hex.length !== 64) return false; liftX(bytesToBigInt(hexToBytes(hex))); return true; } catch { return false; }
}

export function generateSecretKey() {
  for (;;) {
    const b = randomBytes(32);
    const d = bytesToBigInt(b);
    if (d > 0n && d < N) return b;
  }
}

// x-only public key (32 bytes)
export function getPublicKey(secret) {
  const a = toAffine(mul(toScalar(secret), G));
  return bigIntToBytes(a.x);
}

export async function schnorrSign(msg, secret, aux = randomBytes(32)) {
  const d0 = toScalar(secret);
  const Pt = toAffine(mul(d0, G));
  const d = (Pt.y & 1n) === 0n ? d0 : N - d0;
  const px = bigIntToBytes(Pt.x);
  const auxHash = await taggedHash('BIP0340/aux', aux);
  const t = bigIntToBytes(d ^ bytesToBigInt(auxHash));
  const k0 = mod(bytesToBigInt(await taggedHash('BIP0340/nonce', t, px, msg)), N);
  if (k0 === 0n) throw new Error('bad nonce');
  const R = toAffine(mul(k0, G));
  const k = (R.y & 1n) === 0n ? k0 : N - k0;
  const rx = bigIntToBytes(R.x);
  const e = mod(bytesToBigInt(await taggedHash('BIP0340/challenge', rx, px, msg)), N);
  const sig = concat(rx, bigIntToBytes(mod(k + e * d, N)));
  if (!(await schnorrVerify(sig, msg, px))) throw new Error('signature self-check failed');
  return sig;
}

export async function schnorrVerify(sig, msg, pub) {
  try {
    if (sig.length !== 64 || pub.length !== 32) return false;
    const Pp = liftX(bytesToBigInt(pub));
    const r = bytesToBigInt(sig.subarray(0, 32));
    const s = bytesToBigInt(sig.subarray(32));
    if (r >= P || s >= N) return false;
    const e = mod(bytesToBigInt(await taggedHash('BIP0340/challenge', sig.subarray(0, 32), pub, msg)), N);
    const R = toAffine(add(mul(s, G), mul(N - e, Pp)));
    if (!R || (R.y & 1n) !== 0n || R.x !== r) return false;
    return true;
  } catch {
    return false;
  }
}

// ECDH: x coordinate of secret * (even-y lift of x-only pubkey). Used by NIP-04 and NIP-44.
export function sharedX(secret, pubXOnly) {
  const pt = toAffine(mul(toScalar(secret), liftX(bytesToBigInt(pubXOnly))));
  return bigIntToBytes(pt.x);
}

export const _hex = { bytesToHex, hexToBytes };
