// Small helpers shared across the server. No third-party code.
import crypto from 'node:crypto';

/**
 * Create a short random id (url-safe) with an optional prefix.
 * @param {string} [prefix] Text put in front of the id, for example "p_".
 * @returns {string} A random id such as "p_k3j9x0abcd".
 */
export function newId(prefix = '') {
  return prefix + crypto.randomBytes(7).toString('base64url');
}

/**
 * Current time as an ISO 8601 string.
 * @returns {string} The current UTC time.
 */
export function nowIso() {
  return new Date().toISOString();
}

/**
 * Turn any title (Arabic or English) into a url-safe slug. Letters and digits of any
 * language are kept, everything else becomes a dash.
 * @param {string} text The title to convert.
 * @returns {string} The slug, never empty ("item" if nothing is left).
 */
export function slugify(text) {
  const s = String(text || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // Arabic diacritics and tatweel
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return s || 'item';
}

/**
 * Make a slug unique among existing slugs by adding -2, -3 and so on.
 * @param {string} base The wanted slug.
 * @param {(slug:string)=>boolean} exists Returns true when the slug is taken.
 * @returns {string} A free slug.
 */
export function uniqueSlug(base, exists) {
  let slug = base;
  let n = 2;
  while (exists(slug)) slug = `${base}-${n++}`;
  return slug;
}

/**
 * Escape text for safe placement inside HTML text or attribute values.
 * @param {*} value Any value; it is turned into a string.
 * @returns {string} The escaped string.
 */
export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Accept only safe link targets: http, https, mailto, tel, or a relative path.
 * Anything else (javascript:, data:) is replaced by "#".
 * @param {string} url The url to check.
 * @returns {string} The same url when safe, otherwise "#".
 */
export function safeUrl(url) {
  const u = String(url || '').trim();
  if (/^(https?:|mailto:|tel:)/i.test(u)) return u;
  if (/^(\/(?!\/)|#|\?)/.test(u)) return u;
  return '#';
}

/**
 * Constant-time string comparison, to avoid timing leaks on secrets.
 * @param {string} a First string.
 * @param {string} b Second string.
 * @returns {boolean} True when both strings are equal.
 */
export function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/**
 * Parse a Cookie header into an object.
 * @param {string} header The raw Cookie header.
 * @returns {Record<string,string>} Cookie names and values.
 */
export function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    let v = part.slice(i + 1).trim();
    try { v = decodeURIComponent(v); } catch { /* keep the raw value: a broken cookie must never crash the server */ }
    out[part.slice(0, i).trim()] = v;
  }
  return out;
}

/**
 * Cut a list into one page.
 * @param {Array} items The full list.
 * @param {number} page 1-based page number.
 * @param {number} perPage Items per page.
 * @returns {{items:Array,page:number,pages:number,total:number}} The page and paging info.
 */
export function paginate(items, page, perPage) {
  const total = items.length;
  const pages = Math.max(1, Math.ceil(total / perPage));
  const p = Math.min(Math.max(parseInt(page, 10) || 1, 1), pages);
  return { items: items.slice((p - 1) * perPage, p * perPage), page: p, pages, total };
}

/**
 * Remove inline markup characters and cut text to a length, for excerpts and meta descriptions.
 * @param {string} text Source text.
 * @param {number} [max] Maximum characters.
 * @returns {string} Plain short text, with an ellipsis when cut.
 */
export function excerpt(text, max = 160) {
  const t = String(text || '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`#>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t;
}

/**
 * Estimate reading time in minutes (200 words per minute, minimum 1).
 * @param {string} text Plain text.
 * @returns {number} Minutes.
 */
export function readingMinutes(text) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

/**
 * Format a date for display in the site language.
 * @param {string} iso ISO date string.
 * @param {string} [lang] "ar" or "en".
 * @returns {string} A human date such as "30 November 2026".
 */
export function formatDate(iso, lang = 'en') {
  try {
    return new Date(iso).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-GB', { year: 'numeric', month: 'long', day: 'numeric' });
  } catch {
    return String(iso || '');
  }
}

/**
 * Check that a value is a plain non-empty string within a length limit.
 * @param {*} v The value.
 * @param {number} max Maximum length.
 * @returns {boolean} True when valid.
 */
export function okString(v, max) {
  return typeof v === 'string' && v.trim().length > 0 && v.length <= max;
}

/**
 * Basic email format check.
 * @param {string} v Candidate email.
 * @returns {boolean} True when it looks like an email.
 */
export function isEmail(v) {
  return typeof v === 'string' && v.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}
