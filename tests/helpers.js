// Test helper: starts the app in memory and gives a tiny HTTP client that keeps cookies.
import { CmsApp } from '../server/app.js';
import { hashPassword } from '../server/lib/auth.js';

/**
 * Start a fresh app on a free port.
 * @returns {Promise<{app:CmsApp, base:string, client:()=>object, close:()=>Promise<void>}>} The running app.
 */
export async function start() {
  const app = await new CmsApp({ dataDir: null }).init();
  const port = await app.listen(0);
  const base = `http://127.0.0.1:${port}`;
  return { app, base, client: () => client(base), close: () => app.close() };
}

/**
 * A client with its own cookie jar.
 * @param {string} base Server address.
 * @returns {object} Client with req(), get(), post(), put(), del() and login().
 */
export function client(base) {
  const jar = {};
  const c = {
    jar,
    /** Send a request; returns {status, headers, text, json}. */
    async req(method, path, body, headers = {}) {
      const h = { 'X-Requested-With': 'basata', ...headers };
      if (Object.keys(jar).length) h.Cookie = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
      let payload = body;
      if (body && !(body instanceof Buffer) && typeof body === 'object') { payload = JSON.stringify(body); h['Content-Type'] = 'application/json'; }
      if (typeof body === 'string' && !h['Content-Type']) h['Content-Type'] = 'application/x-www-form-urlencoded';
      const res = await fetch(base + path, { method, headers: h, body: payload, redirect: 'manual' });
      for (const sc of res.headers.getSetCookie()) { const [kv] = sc.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1)); if (/Max-Age=0/.test(sc)) delete jar[kv.slice(0, i)]; }
      const buf = Buffer.from(await res.arrayBuffer());
      const text = buf.toString('utf8');
      let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
      return { status: res.status, headers: res.headers, text, json, buf };
    },
    get: (p, h) => c.req('GET', p, undefined, h),
    post: (p, b, h) => c.req('POST', p, b, h),
    put: (p, b, h) => c.req('PUT', p, b, h),
    del: (p) => c.req('DELETE', p),
    /** Log in with email and password. */
    login: (email, password) => c.post('/api/auth/login', { email, password }),
  };
  return c;
}

/**
 * Create an admin user and return a logged-in client.
 * @param {object} srv The result of start().
 * @returns {Promise<object>} Logged-in admin client.
 */
export async function setupAdmin(srv) {
  const c = srv.client();
  srv.app.store.insert('users', { name: 'Admin', email: 'admin@example.com', role: 'admin', passwordHash: hashPassword('horse-battery-77'), sv: 1 });
  const r = await c.login('admin@example.com', 'horse-battery-77');
  if (r.status !== 200) throw new Error('login failed ' + r.text);
  return c;
}

export const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082', 'hex');
