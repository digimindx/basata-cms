// Passwords, signed login cookies, roles and login rate limiting. Uses only node:crypto.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { safeEqual } from './util.js';

/** What each role is allowed to do. "admin" can do everything. */
export const ROLES = {
  admin: ['manage_options', 'manage_users', 'manage_themes', 'manage_plugins', 'manage_terms', 'moderate_comments', 'edit_posts', 'publish_posts', 'edit_others_posts', 'delete_others_posts', 'upload_files', 'manage_media', 'read'],
  editor: ['manage_terms', 'moderate_comments', 'edit_posts', 'publish_posts', 'edit_others_posts', 'delete_others_posts', 'upload_files', 'manage_media', 'read'],
  author: ['edit_posts', 'publish_posts', 'upload_files', 'read'],
  contributor: ['edit_posts', 'read'],
  subscriber: ['read'],
};

/**
 * Check if a user may do something.
 * @param {{role:string}|null} user The logged-in user, or null.
 * @param {string} cap Capability name from ROLES.
 * @returns {boolean} True when allowed.
 */
export function can(user, cap) {
  return !!user && (ROLES[user.role] || []).includes(cap);
}

/** Password hashing cost. N is the CPU/memory cost; 2^15 uses about 32 MB and roughly 80 ms per hash. */
export const SCRYPT = { N: 1 << 15, r: 8, p: 1, keylen: 64, maxmem: 128 * 1024 * 1024 };

/** A hash of a random password at the current cost, used so a missing account takes the same time as a real one. */
let dummy = '';
/** A hash made at the current cost for a made-up password, so a missing account takes as long as a real one. */
export const dummyHash = () => { if (!dummy) dummy = hashPassword(crypto.randomBytes(16).toString('hex')); return dummy; };

/** Hash with explicit parameters, so old hashes stay verifiable when the cost changes. */
const scrypt = (password, salt, o) => crypto.scryptSync(String(password), salt, o.keylen, { N: o.N, r: o.r, p: o.p, maxmem: o.maxmem });

/**
 * Hash a password with scrypt and a random salt.
 * @param {string} password The plain password.
 * @returns {string} A string "scrypt$N$r$p$salt$hash" safe to store.
 */
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = scrypt(password, salt, SCRYPT).toString('hex');
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt}$${hash}`;
}

/**
 * Does this stored hash use the current cost? Hashes made by an older version should be replaced at the next login.
 * @param {string} stored The value made by hashPassword.
 * @returns {boolean} True when the hash should be recomputed.
 */
export function needsRehash(stored) {
  const p = String(stored || '').split('$');
  return p.length !== 6 || Number(p[1]) !== SCRYPT.N || Number(p[2]) !== SCRYPT.r || Number(p[3]) !== SCRYPT.p;
}

/**
 * Check a password against a stored hash.
 * @param {string} password The plain password typed by the user.
 * @param {string} stored The value made by hashPassword.
 * @returns {boolean} True when it matches.
 */
export function verifyPassword(password, stored) {
  const p = String(stored || '').split('$');
  if (p[0] !== 'scrypt') return false;
  // Old format "scrypt$salt$hash" used the Node defaults; new format carries N, r and p.
  const legacy = p.length === 3;
  const salt = legacy ? p[1] : p[4];
  const hash = legacy ? p[2] : p[5];
  if (!salt || !hash) return false;
  const o = legacy ? { N: 16384, r: 8, p: 1, keylen: 64, maxmem: 64 * 1024 * 1024 } : { N: Number(p[1]), r: Number(p[2]), p: Number(p[3]), keylen: 64, maxmem: SCRYPT.maxmem };
  if (!o.N || !o.r || !o.p) return false;
  let test;
  try { test = scrypt(password, salt, o).toString('hex'); } catch { return false; }
  return safeEqual(test, hash);
}

/**
 * Load the secret key used to sign cookies, creating the key file on first run.
 * @param {string|null} dir Data folder, or null to make a throwaway key (tests).
 * @returns {string} The secret as hex text.
 */
export function loadSecret(dir) {
  if (!dir) return crypto.randomBytes(32).toString('hex');
  const file = path.join(dir, 'secret.key');
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  fs.mkdirSync(dir, { recursive: true });
  const s = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(file, s, { mode: 0o600 });
  return s;
}

/**
 * Sign a small object into a token "payload.signature".
 * @param {object} payload Data to put in the token.
 * @param {string} secret The signing secret.
 * @returns {string} The token.
 */
export function signToken(payload, secret) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

/**
 * Check a token and return its payload.
 * @param {string} token The token from signToken.
 * @param {string} secret The signing secret.
 * @returns {object|null} The payload, or null when forged, broken or expired (payload.exp in ms).
 */
export function verifyToken(token, secret) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig) return null;
  const expect = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  if (!safeEqual(sig, expect)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (p.exp && p.exp < Date.now()) return null;
    return p;
  } catch {
    return null;
  }
}

/** Remembers failed attempts per key (for example per IP) and blocks after too many. */
export class RateLimiter {
  /**
   * @param {number} max Allowed attempts inside the window.
   * @param {number} windowMs Window length in milliseconds.
   */
  constructor(max, windowMs) {
    this.max = max;
    this.windowMs = windowMs;
    this.hits = new Map();
    const t = setInterval(() => this.sweep(), 60 * 1000);
    if (t.unref) t.unref();
  }

  /** Drop keys whose attempts are all older than the window, so memory does not grow. */
  sweep() {
    const now = Date.now();
    for (const [k, list] of this.hits) if (!list.some((x) => now - x < this.windowMs)) this.hits.delete(k);
  }

  /**
   * Count one attempt.
   * @param {string} key Who is trying (IP address or email).
   * @returns {boolean} True when the attempt is still allowed, false when blocked.
   */
  hit(key) {
    const now = Date.now();
    const list = (this.hits.get(key) || []).filter((t) => now - t < this.windowMs);
    list.push(now);
    this.hits.set(key, list);
    return list.length <= this.max;
  }

  /**
   * Forget a key, for example after a successful login.
   * @param {string} key Who to forget.
   */
  reset(key) {
    this.hits.delete(key);
  }
}

export const MIN_PASSWORD = 12;
const COMMON_BASES = ['password', 'passw0rd', 'qwerty', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'admin', 'administrator', 'welcome', 'letmein', 'iloveyou', 'changeme', 'basata', 'abc', 'abcdefgh', 'monkey', 'dragon', 'football', 'baseball', 'master', 'login', 'princess', 'sunshine', 'trustno', 'secret', 'default', 'test', 'testing', 'guest', 'root', 'cms', 'wordpress', 'egypt', 'cairo', 'mohamed', 'ahmed', 'allahakbar', 'bismillah'];

/**
 * Check a new password against the policy: 12+ characters, not a common password, not built from the email or name.
 * @param {string} pw The new password.
 * @param {{email?:string,name?:string}} [who] The account owner (their email and name may not appear in it).
 * @returns {string|null} A message when the password is refused, otherwise null.
 */
export function checkPassword(pw, who = {}) {
  if (typeof pw !== 'string' || pw.length < MIN_PASSWORD) return `The password needs at least ${MIN_PASSWORD} characters`;
  if (pw.length > 200) return 'The password is too long';
  const low = pw.toLowerCase();
  if (new Set(low).size < 5) return 'The password is too simple (too few different characters)';
  const letters = low.replace(/[^a-z]/g, '');
  const stripped = low.replace(/[^a-z0-9]/g, '');
  if (/^[0-9]+$/.test(stripped) && (/^(0123456789|1234567890|9876543210)/.test(stripped) || new Set(stripped).size < 6)) return 'The password is too common';
  for (const w of COMMON_BASES) {
    if (letters === w || stripped === w || (letters.startsWith(w) && letters.length - w.length <= 3 && stripped.length <= w.length + 6) || low.replace(/[^a-z0-9]/g, '').replace(/[0-9]+$/, '') === w) return 'The password is too common';
  }
  const local = String(who.email || '').split('@')[0].toLowerCase();
  if (local.length >= 4 && low.includes(local)) return 'The password must not contain your email name';
  const name = String(who.name || '').toLowerCase().replace(/\s+/g, '');
  if (name.length >= 4 && low.includes(name)) return 'The password must not contain your name';
  return null;
}

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/**
 * Encode bytes as base32 (the format authenticator apps expect).
 * @param {Buffer} buf Bytes.
 * @returns {string} Base32 text.
 */
export function base32Encode(buf) {
  let bits = 0; let val = 0; let out = '';
  for (const b of buf) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}

/**
 * Decode base32 text to bytes.
 * @param {string} text Base32 text.
 * @returns {Buffer} Bytes.
 */
export function base32Decode(text) {
  let bits = 0; let val = 0; const out = [];
  for (const ch of String(text).toUpperCase().replace(/[^A-Z2-7]/g, '')) { val = (val << 5) | B32.indexOf(ch); bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}

/**
 * The 6-digit one-time code for a secret and a 30-second step (RFC 6238, SHA-1).
 * @param {string} secret Base32 secret.
 * @param {number} step Time step number (seconds since 1970 divided by 30).
 * @returns {string} Six digits.
 */
export function totpCode(secret, step) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', base32Decode(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1000000).padStart(6, '0');
}

/**
 * Check a code from the authenticator app. Accepts the previous, current and next step (clock drift).
 * @param {string} secret Base32 secret.
 * @param {string} code What the user typed.
 * @param {number} [lastStep] The last step already used; it and older steps are refused (no code reuse).
 * @param {number} [now] Time in ms (for tests).
 * @returns {number|null} The accepted step, or null when the code is wrong or was already used.
 */
export function verifyTotp(secret, code, lastStep = 0, now = Date.now()) {
  const c = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return null;
  const cur = Math.floor(now / 30000);
  for (const d of [0, -1, 1]) {
    const step = cur + d;
    if (step > lastStep && safeEqual(totpCode(secret, step), c)) return step;
  }
  return null;
}

/**
 * A new random base32 secret for an authenticator app.
 * @returns {string} 32 characters of base32.
 */
export function newTotpSecret() {
  return base32Encode(crypto.randomBytes(20));
}

/**
 * Encrypt a short secret with the site key (AES-256-GCM), so a copy of the database alone does not reveal it.
 * @param {string} text Plain text.
 * @param {string} key The site secret.
 * @returns {string} iv.tag.data in base64url.
 */
export function sealText(text, key) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', crypto.createHash('sha256').update('seal:' + key).digest(), iv);
  const data = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString('base64url')).join('.');
}

/**
 * Decrypt text made by sealText.
 * @param {string} sealed The sealed text.
 * @param {string} key The site secret.
 * @returns {string|null} Plain text, or null when it was changed or the key is wrong.
 */
export function openText(sealed, key) {
  try {
    const [iv, tag, data] = String(sealed).split('.').map((x) => Buffer.from(x, 'base64url'));
    const d = crypto.createDecipheriv('aes-256-gcm', crypto.createHash('sha256').update('seal:' + key).digest(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(data), d.final()]).toString('utf8');
  } catch { return null; }
}
