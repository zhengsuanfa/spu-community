// 时间胶囊加密：PBKDF2-SHA256 派生密钥 + AES-256-GCM。
// 优先用浏览器自带的 WebCrypto；手机通过局域网 http 打开时没有 crypto.subtle（非安全上下文），
// 这时改用下面的纯 JS 实现。两条路径算法完全相同、结果逐字节一致（scripts/check-33.mjs 会交叉验证）。
// 全程在本机运行，不发任何网络请求。
import { openOf } from "./letter.js";

export const ITER = 310000; // PBKDF2 迭代次数（OWASP 2021 建议值，≥10 万）
const SALT = 16,
  IVLEN = 12,
  HEAD = 4; // 版本/编码 1 字节 + 配图 1 字节 + 开启日 2 字节

export function randomBytes(n) {
  const a = new Uint8Array(n);
  globalThis.crypto.getRandomValues(a);
  return a;
}
const subtle = () => globalThis.crypto?.subtle;

/* ---------------- SHA-256 / HMAC / PBKDF2（纯 JS） ---------------- */
const K = new Int32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const H0 = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
const W = new Int32Array(64);
// 对一个 64 字节块（16 个大端字）做压缩：out = compress(state, block)
function compress(st, blk, out) {
  for (let i = 0; i < 16; i++) W[i] = blk[i];
  for (let i = 16; i < 64; i++) {
    const a = W[i - 15],
      b = W[i - 2];
    const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
    const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
    W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
  }
  let a = st[0], b = st[1], c = st[2], d = st[3], e = st[4], f = st[5], g = st[6], h = st[7];
  for (let i = 0; i < 64; i++) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const t1 = (h + S1 + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
    h = g; g = f; f = e; e = (d + t1) | 0;
    d = c; c = b; b = a; a = (t1 + t2) | 0;
  }
  out[0] = (st[0] + a) | 0; out[1] = (st[1] + b) | 0; out[2] = (st[2] + c) | 0; out[3] = (st[3] + d) | 0;
  out[4] = (st[4] + e) | 0; out[5] = (st[5] + f) | 0; out[6] = (st[6] + g) | 0; out[7] = (st[7] + h) | 0;
  return out;
}
const words = (bytes) => {
  const w = new Int32Array(bytes.length >> 2);
  for (let i = 0; i < w.length; i++)
    w[i] = (bytes[i * 4] << 24) | (bytes[i * 4 + 1] << 16) | (bytes[i * 4 + 2] << 8) | bytes[i * 4 + 3];
  return w;
};
// 从 state 继续，哈希 msg（之前已处理 done 字节），返回最终摘要（8 个字）
function finish(state, done, msg) {
  const total = done + msg.length,
    padLen = ((msg.length + 9 + 63) >> 6) << 6,
    buf = new Uint8Array(padLen);
  buf.set(msg);
  buf[msg.length] = 0x80;
  const bits = total * 8;
  buf[padLen - 4] = bits >>> 24;
  buf[padLen - 3] = bits >>> 16;
  buf[padLen - 2] = bits >>> 8;
  buf[padLen - 1] = bits;
  let st = Int32Array.from(state);
  const w = words(buf);
  for (let i = 0; i < w.length; i += 16) st = compress(st, w.subarray(i, i + 16), new Int32Array(8));
  return st;
}
const toBytes = (w) => {
  const b = new Uint8Array(w.length * 4);
  for (let i = 0; i < w.length; i++) {
    b[i * 4] = w[i] >>> 24;
    b[i * 4 + 1] = w[i] >>> 16;
    b[i * 4 + 2] = w[i] >>> 8;
    b[i * 4 + 3] = w[i];
  }
  return b;
};
export function sha256(bytes) {
  return toBytes(finish(Int32Array.from(H0), 0, bytes));
}
// PBKDF2-HMAC-SHA256，只需要 32 字节输出（一个块）
export function pbkdf2Pure(pass, salt, iter) {
  let key = pass.length > 64 ? sha256(pass) : pass;
  const k = new Uint8Array(64);
  k.set(key);
  const ip = new Uint8Array(64),
    op = new Uint8Array(64);
  for (let i = 0; i < 64; i++) {
    ip[i] = k[i] ^ 0x36;
    op[i] = k[i] ^ 0x5c;
  }
  const iS = compress(Int32Array.from(H0), words(ip), new Int32Array(8)),
    oS = compress(Int32Array.from(H0), words(op), new Int32Array(8));
  const first = new Uint8Array(salt.length + 4);
  first.set(salt);
  first[salt.length + 3] = 1;
  let u = finish(oS, 64, toBytes(finish(iS, 64, first)));
  const t = Int32Array.from(u);
  // 之后每轮的消息都是 32 字节：预先填好补位，只替换前 8 个字
  const blk = new Int32Array(16);
  blk[8] = 0x80000000 | 0;
  blk[15] = (64 + 32) * 8;
  const tmp = new Int32Array(8);
  for (let n = 1; n < iter; n++) {
    blk.set(u, 0);
    compress(iS, blk, tmp);
    blk.set(tmp, 0);
    u = compress(oS, blk, new Int32Array(8));
    for (let j = 0; j < 8; j++) t[j] ^= u[j];
  }
  return toBytes(t);
}

/* ---------------- AES-256 + GCM（纯 JS） ---------------- */
const SBOX = new Uint8Array(256);
{
  // 用 GF(2^8) 的生成元 3 推出乘法逆元，再做仿射变换
  let p = 1, q = 1;
  do {
    p = p ^ ((p << 1) & 0xff) ^ (p & 0x80 ? 0x1b : 0);
    q ^= q << 1;
    q ^= q << 2;
    q ^= q << 4;
    q &= 0xff;
    if (q & 0x80) q ^= 0x09;
    const x = q ^ ((q << 1) | (q >> 7)) ^ ((q << 2) | (q >> 6)) ^ ((q << 3) | (q >> 5)) ^ ((q << 4) | (q >> 4));
    SBOX[p] = (x ^ 0x63) & 0xff;
  } while (p !== 1);
  SBOX[0] = 0x63;
}
const xt = (b) => ((b << 1) ^ (b & 0x80 ? 0x1b : 0)) & 0xff;
function expandKey(key) {
  const nk = 8,
    rounds = 14,
    w = new Uint8Array(16 * (rounds + 1));
  w.set(key);
  let rcon = 1;
  for (let i = nk; i < 4 * (rounds + 1); i++) {
    let t = w.slice((i - 1) * 4, i * 4);
    if (i % nk === 0) {
      t = new Uint8Array([SBOX[t[1]] ^ rcon, SBOX[t[2]], SBOX[t[3]], SBOX[t[0]]]);
      rcon = xt(rcon);
    } else if (i % nk === 4) t = t.map((b) => SBOX[b]);
    for (let j = 0; j < 4; j++) w[i * 4 + j] = w[(i - nk) * 4 + j] ^ t[j];
  }
  return w;
}
function aesBlock(w, input) {
  const s = Uint8Array.from(input);
  for (let i = 0; i < 16; i++) s[i] ^= w[i];
  for (let r = 1; r <= 14; r++) {
    for (let i = 0; i < 16; i++) s[i] = SBOX[s[i]];
    // ShiftRows（列优先存放：s[行 + 4*列]）
    let t = s[1]; s[1] = s[5]; s[5] = s[9]; s[9] = s[13]; s[13] = t;
    t = s[2]; s[2] = s[10]; s[10] = t; t = s[6]; s[6] = s[14]; s[14] = t;
    t = s[15]; s[15] = s[11]; s[11] = s[7]; s[7] = s[3]; s[3] = t;
    if (r < 14)
      for (let c = 0; c < 16; c += 4) {
        const a0 = s[c], a1 = s[c + 1], a2 = s[c + 2], a3 = s[c + 3], all = a0 ^ a1 ^ a2 ^ a3;
        s[c] ^= all ^ xt(a0 ^ a1);
        s[c + 1] ^= all ^ xt(a1 ^ a2);
        s[c + 2] ^= all ^ xt(a2 ^ a3);
        s[c + 3] ^= all ^ xt(a3 ^ a0);
      }
    for (let i = 0; i < 16; i++) s[i] ^= w[r * 16 + i];
  }
  return s;
}
// GF(2^128) 乘法（GCM 约定），x、y 为 16 字节
function gmul(x, y) {
  let z0 = 0, z1 = 0, z2 = 0, z3 = 0;
  const yv = words(y);
  let v0 = yv[0], v1 = yv[1], v2 = yv[2], v3 = yv[3];
  for (let i = 0; i < 128; i++) {
    if ((x[i >> 3] >> (7 - (i & 7))) & 1) {
      z0 ^= v0; z1 ^= v1; z2 ^= v2; z3 ^= v3;
    }
    const lsb = v3 & 1;
    v3 = (v3 >>> 1) | (v2 << 31);
    v2 = (v2 >>> 1) | (v1 << 31);
    v1 = (v1 >>> 1) | (v0 << 31);
    v0 = v0 >>> 1;
    if (lsb) v0 ^= 0xe1000000;
  }
  return toBytes(new Int32Array([z0, z1, z2, z3]));
}
function ctr(w, j0, data) {
  const out = new Uint8Array(data.length),
    cb = Uint8Array.from(j0);
  for (let off = 0; off < data.length; off += 16) {
    for (let i = 15; i >= 12; i--) if (++cb[i] !== 256) break; else cb[i] = 0;
    const ks = aesBlock(w, cb);
    for (let i = 0; i < 16 && off + i < data.length; i++) out[off + i] = data[off + i] ^ ks[i];
  }
  return out;
}
function tag(w, j0, ct) {
  const h = aesBlock(w, new Uint8Array(16));
  let y = new Uint8Array(16);
  for (let off = 0; off < ct.length; off += 16) {
    const blk = new Uint8Array(16);
    blk.set(ct.subarray(off, off + 16));
    for (let i = 0; i < 16; i++) y[i] ^= blk[i];
    y = gmul(y, h);
  }
  const len = new Uint8Array(16),
    bits = ct.length * 8;
  len[12] = bits >>> 24;
  len[13] = bits >>> 16;
  len[14] = bits >>> 8;
  len[15] = bits;
  for (let i = 0; i < 16; i++) y[i] ^= len[i];
  y = gmul(y, h);
  const ek = aesBlock(w, j0);
  for (let i = 0; i < 16; i++) y[i] ^= ek[i];
  return y;
}
const j0Of = (iv) => {
  const j = new Uint8Array(16);
  j.set(iv);
  j[15] = 1;
  return j;
};
export function gcmEncryptPure(key, iv, data) {
  const w = expandKey(key),
    j0 = j0Of(iv),
    ct = ctr(w, j0, data),
    out = new Uint8Array(ct.length + 16);
  out.set(ct);
  out.set(tag(w, j0, ct), ct.length);
  return out;
}
export function gcmDecryptPure(key, iv, data) {
  if (data.length < 16) throw new Error("bad");
  const w = expandKey(key),
    j0 = j0Of(iv),
    ct = data.subarray(0, data.length - 16),
    t = tag(w, j0, ct);
  let diff = 0;
  for (let i = 0; i < 16; i++) diff |= t[i] ^ data[ct.length + i];
  if (diff) throw new Error("密码不对");
  return ctr(w, j0, ct);
}

/* ---------------- 对外接口 ---------------- */
const te = new TextEncoder();
export async function deriveKey(pin, salt, { pure = false } = {}) {
  const s = subtle();
  if (s && !pure) {
    const base = await s.importKey("raw", te.encode(pin), "PBKDF2", false, ["deriveBits"]);
    return new Uint8Array(
      await s.deriveBits({ name: "PBKDF2", salt, iterations: ITER, hash: "SHA-256" }, base, 256),
    );
  }
  // 让出主线程一帧，好让“正在解锁…”先画出来
  await new Promise((r) => setTimeout(r, 30));
  return pbkdf2Pure(te.encode(pin), salt, ITER);
}
async function encrypt(raw, iv, data, pure) {
  const s = subtle();
  if (s && !pure) {
    const k = await s.importKey("raw", raw, "AES-GCM", false, ["encrypt"]);
    return new Uint8Array(await s.encrypt({ name: "AES-GCM", iv }, k, data));
  }
  return gcmEncryptPure(raw, iv, data);
}
async function decrypt(raw, iv, data, pure) {
  const s = subtle();
  if (s && !pure) {
    const k = await s.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
    try {
      return new Uint8Array(await s.decrypt({ name: "AES-GCM", iv }, k, data));
    } catch {
      throw new Error("密码不对");
    }
  }
  return gcmDecryptPure(raw, iv, data);
}

// 文字编码：中文用 UTF-16（每字 2 字节）比 UTF-8（3 字节）省，取两者较短的
export function packText(text) {
  const u8 = te.encode(text);
  if (u8.length <= text.length * 2) return [0, u8];
  const u16 = new Uint8Array(text.length * 2);
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    u16[i * 2] = c & 0xff;
    u16[i * 2 + 1] = c >> 8;
  }
  return [1, u16];
}
export function unpackText(enc, bytes) {
  if (!enc) return new TextDecoder().decode(bytes);
  let s = "";
  for (let i = 0; i + 1 < bytes.length; i += 2) s += String.fromCharCode(bytes[i] | (bytes[i + 1] << 8));
  return s;
}

const DAY0 = Date.UTC(2000, 0, 1);
export const toDays = (iso) => Math.round((Date.parse(iso + "T00:00:00Z") - DAY0) / 864e5);
export const fromDays = (d) => new Date(DAY0 + d * 864e5).toISOString().slice(0, 10);

// 封装：[版本|编码][配图][开启日(2)][盐 16][IV 12][密文+GCM 标签 16]
export async function seal(text, pin, { cover = 0, open, pure = false, salt, iv } = {}) {
  salt = salt || randomBytes(SALT);
  iv = iv || randomBytes(IVLEN);
  const [enc, data] = packText(text);
  const key = await deriveKey(pin, salt, { pure });
  const ct = await encrypt(key, iv, data, pure);
  const d = toDays(open || openOf()),
    out = new Uint8Array(HEAD + SALT + IVLEN + ct.length);
  out.set([0x10 | enc, cover, d >> 8, d & 0xff]);
  out.set(salt, HEAD);
  out.set(iv, HEAD + SALT);
  out.set(ct, HEAD + SALT + IVLEN);
  return out;
}
export function parse(bytes) {
  if (!bytes || bytes.length < HEAD + SALT + IVLEN + 16 || bytes[0] >> 4 !== 1) return null;
  return {
    enc: bytes[0] & 1,
    cover: bytes[1],
    open: fromDays((bytes[2] << 8) | bytes[3]),
    salt: bytes.subarray(HEAD, HEAD + SALT),
    iv: bytes.subarray(HEAD + SALT, HEAD + SALT + IVLEN),
    ct: bytes.subarray(HEAD + SALT + IVLEN),
  };
}
export async function unseal(bytes, pin, { pure = false } = {}) {
  const p = parse(bytes);
  if (!p) throw new Error("卡片链接不完整");
  const key = await deriveKey(pin, p.salt, { pure });
  return unpackText(p.enc, await decrypt(key, p.iv, p.ct, pure));
}

/* ---------------- base64url ---------------- */
export function b64u(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function unb64u(str) {
  try {
    const s = atob(String(str).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(s, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/* ---------------- 信 + 配图一起封存：同一个开启密码，只派生一次密钥 ----------------
   信的载荷格式不变（写进 NFC 卡的就是它）；配图单独一段密文：[0x30][IV 12][密文+标签]，
   用信载荷里的盐派生的同一把密钥、另一个随机 IV 加密，只存在本机，不进 NFC 卡。 */
const ART_V = 0x30;
export async function sealCapsule(text, pin, { cover = 0, open, art = null, pure = false } = {}) {
  const salt = randomBytes(SALT),
    iv = randomBytes(IVLEN);
  const [enc, data] = packText(text);
  const key = await deriveKey(pin, salt, { pure });
  const ct = await encrypt(key, iv, data, pure);
  const d = toDays(open || openOf()),
    payload = new Uint8Array(HEAD + SALT + IVLEN + ct.length);
  payload.set([0x10 | enc, cover, d >> 8, d & 0xff]);
  payload.set(salt, HEAD);
  payload.set(iv, HEAD + SALT);
  payload.set(ct, HEAD + SALT + IVLEN);
  let artOut = null;
  if (art) {
    const iv2 = randomBytes(IVLEN);
    const ct2 = await encrypt(key, iv2, art, pure);
    artOut = new Uint8Array(1 + IVLEN + ct2.length);
    artOut[0] = ART_V;
    artOut.set(iv2, 1);
    artOut.set(ct2, 1 + IVLEN);
  }
  return { payload, art: artOut };
}
/** 解开信（和配图，如果有）。密码错时抛错，不会解出半截内容 */
export async function unsealCapsule(payload, art, pin, { pure = false } = {}) {
  const p = parse(payload);
  if (!p) throw new Error("卡片链接不完整");
  const key = await deriveKey(pin, p.salt, { pure });
  const text = unpackText(p.enc, await decrypt(key, p.iv, p.ct, pure));
  let img = null;
  if (art && art.length > 1 + IVLEN + 16 && art[0] === ART_V) {
    try {
      img = await decrypt(key, art.subarray(1, 1 + IVLEN), art.subarray(1 + IVLEN), pure);
    } catch {
      img = null;
    }
  }
  return { text, art: img };
}
/** 配图明文：[元数据长度 2][元数据 JSON][JPEG 字节] */
export function packArt(jpeg, meta = {}) {
  const m = te.encode(JSON.stringify(meta)),
    out = new Uint8Array(2 + m.length + jpeg.length);
  out.set([m.length >> 8, m.length & 255]);
  out.set(m, 2);
  out.set(jpeg, 2 + m.length);
  return out;
}
export function unpackArt(bytes) {
  if (!bytes || bytes.length < 3) return null;
  const n = (bytes[0] << 8) | bytes[1];
  let meta = {};
  try {
    meta = JSON.parse(new TextDecoder().decode(bytes.subarray(2, 2 + n)));
  } catch {}
  return { meta, jpeg: bytes.subarray(2 + n) };
}
export function dataUrlBytes(url) {
  const s = atob(String(url).split(",")[1] || "");
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
export function bytesDataUrl(bytes, type = "image/jpeg") {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return `data:${type};base64,` + btoa(s);
}
