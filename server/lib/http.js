// Minimal HTTP toolkit: router, body readers, cookies, static files and security headers.
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { parseCookies } from './util.js';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
  '.pdf': 'application/pdf', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.svg': 'image/svg+xml',
  '.avif': 'image/avif', '.mjs': 'text/javascript; charset=utf-8', '.map': 'application/json; charset=utf-8',
};

/**
 * Look up a content type by file extension.
 * @param {string} file File name or path.
 * @returns {string} The MIME type (octet-stream when unknown).
 */
export function mimeFor(file) {
  return MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
}

/** An error that carries an HTTP status; thrown by handlers and turned into a response by the app. */
export class HttpError extends Error {
  /**
   * @param {number} status HTTP status code.
   * @param {string} message Message shown to the client.
   */
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/**
 * Read the whole request body into a Buffer, refusing bodies above a limit.
 * @param {import('node:http').IncomingMessage} req The request.
 * @param {number} limit Maximum bytes.
 * @returns {Promise<Buffer>} The body.
 */
export function readRaw(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new HttpError(413, 'Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

/**
 * Stream a request body to a temporary file instead of holding it in memory, refusing bodies above a limit.
 * The caller owns the file and must remove it.
 * @param {import('node:http').IncomingMessage} req The request.
 * @param {number} limit Maximum bytes.
 * @param {string} dir Folder for the temporary file.
 * @returns {Promise<{path:string, size:number}>} The temporary file and its size.
 */
export function receiveToFile(req, limit, dir) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length'] || 0);
    if (declared > limit) { req.resume(); reject(new HttpError(413, 'Request body too large')); return; }
    fs.mkdirSync(dir, { recursive: true });
    const tmp = path.join(dir, '.in-' + crypto.randomBytes(9).toString('hex'));
    const out = fs.createWriteStream(tmp, { mode: 0o600 });
    let size = 0;
    let done = false;
    /** Stop the upload, remove the part file and answer with an error. */
    const fail = (e) => {
      if (done) return;
      done = true;
      out.destroy();
      fs.rm(tmp, { force: true }, () => reject(e));
      req.destroy();
    };
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) fail(new HttpError(413, 'Request body too large'));
    });
    req.on('error', fail);
    out.on('error', fail);
    out.on('finish', () => { if (!done) { done = true; resolve({ path: tmp, size }); } });
    req.pipe(out);
  });
}

/** Routes requests by method and path pattern such as "/api/posts/:id". */
export class Router {
  /** Create an empty router. */
  constructor() {
    this.routes = [];
  }

  /**
   * Add a route.
   * @param {string} method HTTP method, or "*" for any.
   * @param {string} pattern Path with optional :params.
   * @param {Function} handler Async function(ctx).
   */
  add(method, pattern, handler) {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
    this.routes.push({ method, re, keys, handler });
  }

  /**
   * Find the handler for a request.
   * @param {string} method HTTP method.
   * @param {string} pathname Request path, already percent-decoded.
   * @returns {{handler:Function, params:Record<string,string>}|null} The match or null.
   */
  match(method, pathname) {
    for (const r of this.routes) {
      if (r.method !== '*' && r.method !== method) continue;
      const m = r.re.exec(pathname);
      if (!m) continue;
      const params = {};
      // The path arrives already decoded (CmsApp.handle decodes it once). Decoding again would turn
      // %252e into %2e and then into a dot, and would throw a URIError on a literal percent.
      r.keys.forEach((k, i) => { params[k] = m[i + 1]; });
      return { handler: r.handler, params };
    }
    return null;
  }
}

/**
 * Build the context object handlers receive: request data and reply helpers.
 * @param {import('node:http').IncomingMessage} req The request.
 * @param {import('node:http').ServerResponse} res The response.
 * @param {URL} url The parsed url.
 * @param {{trustProxy?:number}} [opt] trustProxy = how many reverse proxies in front; only then X-Forwarded-For and X-Forwarded-Proto are believed.
 * @returns {object} ctx with req, res, url, query, cookies, ip, https, json(), html(), text(), redirect(), setCookie(), body().
 */
export function makeCtx(req, res, url, opt = {}) {
  const headers = {};
  const cookiesOut = [];
  const n = opt.trustProxy || 0;
  /** The header value written by the nearest trusted proxy (the n-th entry from the right). */
  const hop = (name) => { const l = String(req.headers[name] || '').split(',').map((x) => x.trim()).filter(Boolean); return l.length >= n ? l[l.length - n] : ''; };
  const ip = (n && hop('x-forwarded-for')) || req.socket.remoteAddress || '';
  const https = !!req.socket.encrypted || (n > 0 && hop('x-forwarded-proto').toLowerCase() === 'https');
  const ctx = {
    req, res, url, params: {}, user: null,
    query: Object.fromEntries(url.searchParams),
    cookies: parseCookies(req.headers.cookie),
    ip, https,
    status: 200,
    /** Set a response header. @param {string} k Name. @param {string} v Value. */
    header(k, v) { headers[k] = v; },
    /** Queue a Set-Cookie header. @param {string} name Cookie name. @param {string} value Value. @param {object} [opt] {maxAge, httpOnly, path}. */
    setCookie(name, value, opt = {}) {
      const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${opt.path || '/'}`, 'SameSite=Strict'];
      if (opt.httpOnly !== false) parts.push('HttpOnly');
      if (opt.maxAge != null) parts.push(`Max-Age=${opt.maxAge}`);
      if (opt.secure || ctx.https) parts.push('Secure');
      cookiesOut.push(parts.join('; '));
    },
    /** Send raw data. @param {number} status Status code. @param {string} type Content type. @param {string|Buffer} body The body. */
    send(status, type, body) {
      const h = { 'Content-Type': type, ...headers };
      if (cookiesOut.length) h['Set-Cookie'] = cookiesOut;
      res.writeHead(status, h);
      res.end(req.method === 'HEAD' ? undefined : body);
    },
    /** Send JSON. @param {*} data Any JSON value. @param {number} [status] Status code. */
    json(data, status = 200) { ctx.send(status, 'application/json; charset=utf-8', JSON.stringify(data)); },
    /** Send HTML. @param {string} body The page. @param {number} [status] Status code. */
    html(body, status = 200) { ctx.send(status, 'text/html; charset=utf-8', body); },
    /** Send plain text or XML. @param {string} body The text. @param {string} [type] Content type. @param {number} [status] Status. */
    text(body, type = 'text/plain; charset=utf-8', status = 200) { ctx.send(status, type, body); },
    /** Redirect. @param {string} to Target path. @param {number} [status] 302 or 303. */
    redirect(to, status = 303) { ctx.header('Location', to); ctx.send(status, 'text/plain', ''); },
    /** Read and parse a JSON body (max 2 MB). @returns {Promise<object>} The parsed object. */
    async body() {
      const raw = await readRaw(req, 2 * 1024 * 1024);
      if (!raw.length) return {};
      try { return JSON.parse(raw.toString('utf8')); } catch { throw new HttpError(400, 'Invalid JSON'); }
    },
    /** Read a small HTML form body (application/x-www-form-urlencoded). @returns {Promise<Record<string,string>>} Fields. */
    async form() {
      const raw = await readRaw(req, 64 * 1024);
      return Object.fromEntries(new URLSearchParams(raw.toString('utf8')));
    },
  };
  return ctx;
}

/**
 * Serve a file from a folder, blocking any path that escapes the folder. Supports Range requests (video seeking).
 * @param {object} ctx The request context.
 * @param {string} root The folder to serve from.
 * @param {string} rel Path inside the folder.
 * @param {{cache?:string, extraHeaders?:Record<string,string>}} [opt] Cache-Control value and headers.
 * @returns {boolean} True when a file was sent, false when not found.
 */
export function serveFile(ctx, root, rel, opt = {}) {
  const base = path.resolve(root);
  const full = path.resolve(base, '.' + path.sep + rel);
  if (!full.startsWith(base + path.sep)) return false;
  // Resolve links too: a symlink inside the folder must not reach a file outside it.
  let realRoot;
  let real;
  try { realRoot = fs.realpathSync(base); real = fs.realpathSync(full); } catch { return false; }
  if (!real.startsWith(realRoot + path.sep)) return false;
  let st;
  try { st = fs.statSync(real); } catch { return false; }
  if (!st.isFile()) return false;
  const type = mimeFor(full);
  const head = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': opt.cache || 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff', ...(opt.extraHeaders || {}) };
  const range = /^bytes=(\d*)-(\d*)$/.exec(ctx.req.headers.range || '');
  if (range) {
    let start = range[1] === '' ? Math.max(0, st.size - Number(range[2])) : Number(range[1]);
    let end = range[1] === '' || range[2] === '' ? st.size - 1 : Math.min(Number(range[2]), st.size - 1);
    if (start > end || start >= st.size) { ctx.res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); ctx.res.end(); return true; }
    ctx.res.writeHead(206, { ...head, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': end - start + 1 });
    fs.createReadStream(real, { start, end }).pipe(ctx.res);
    return true;
  }
  ctx.res.writeHead(200, { ...head, 'Content-Length': st.size });
  if (ctx.req.method === 'HEAD') ctx.res.end(); else fs.createReadStream(real).pipe(ctx.res);
  return true;
}

/**
 * Security headers applied to every response.
 * @param {import('node:http').ServerResponse} res The response.
 * @param {boolean} isAdmin True for admin pages, which get a stricter policy.
 * @param {boolean} [https] True when the visitor is on HTTPS, which adds the Strict-Transport-Security header.
 */
export function securityHeaders(res, isAdmin, https = false) {
  if (https) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy', isAdmin
    ? "default-src 'self'; img-src 'self' data:; media-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-src https://www.youtube-nocookie.com; object-src 'none'; base-uri 'none'; form-action 'self'"
    : "default-src 'self'; img-src 'self' data: https:; media-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-src https://www.youtube-nocookie.com; object-src 'none'; base-uri 'self'; form-action 'self'");
}
