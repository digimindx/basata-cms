// A small PostgreSQL client written from scratch on node:net and node:tls (no npm packages).
// Supports password login (cleartext, md5 and SCRAM-SHA-256), TLS, simple queries and parameterised queries.
import net from 'node:net';
import tls from 'node:tls';
import crypto from 'node:crypto';

/**
 * Split a postgres:// url into connection settings.
 * @param {string} url For example postgres://user:pass@host:5432/dbname?sslmode=require
 * @returns {{host:string, port:number, user:string, password:string, database:string, sslmode:string}} Settings.
 */
export function parsePgUrl(url) {
  let u;
  try { u = new URL(url); } catch { throw new Error('Invalid PostgreSQL url. Expected postgres://user:password@host:5432/database'); }
  if (!/^postgres(ql)?:$/.test(u.protocol)) throw new Error('The url must start with postgres:// or postgresql://');
  const database = decodeURIComponent(u.pathname.replace(/^\//, ''));
  if (!database) throw new Error('The url must include a database name');
  const sslmode = u.searchParams.get('sslmode') || 'prefer';
  if (!['disable', 'prefer', 'require', 'verify-full'].includes(sslmode)) throw new Error('sslmode must be disable, prefer, require or verify-full');
  return { host: u.hostname || 'localhost', port: Number(u.port) || 5432, user: decodeURIComponent(u.username || 'postgres'), password: decodeURIComponent(u.password || ''), database, sslmode };
}

/** Build one protocol message: a type byte, a 4-byte length (including itself), then the body. */
function msg(type, body) {
  const b = Buffer.isBuffer(body) ? body : Buffer.alloc(0);
  const out = Buffer.alloc((type ? 1 : 0) + 4 + b.length);
  let o = 0;
  if (type) out[o++] = type.charCodeAt(0);
  out.writeInt32BE(4 + b.length, o);
  b.copy(out, o + 4);
  return out;
}

/** Join a list of strings into a buffer of NUL-terminated C strings. */
function cstrings(...parts) {
  return Buffer.concat(parts.map((p) => Buffer.concat([Buffer.from(String(p), 'utf8'), Buffer.from([0])])));
}

/** HMAC-SHA-256 helper. */
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();

/** A single PostgreSQL connection. Queries run one at a time, in the order they were asked. */
export class PgClient {
  /**
   * @param {string} url The connection url (see parsePgUrl).
   */
  constructor(url) {
    this.cfg = parsePgUrl(url);
    this.socket = null;
    this.buf = Buffer.alloc(0);
    this.waiter = null;
    this.queue = Promise.resolve();
    this.serverVersion = '';
    this.closed = true;
  }

  /** Open the socket, upgrade to TLS when wanted, and log in. @returns {Promise<void>} */
  async connect() {
    const { host, port, sslmode } = this.cfg;
    let sock = await new Promise((resolve, reject) => {
      const s = net.connect({ host, port });
      s.once('connect', () => resolve(s));
      s.once('error', reject);
    });
    sock.setNoDelay(true);
    if (sslmode !== 'disable') {
      sock.write(msg(null, Buffer.from([0x04, 0xd2, 0x16, 0x2f])));
      const answer = await new Promise((resolve, reject) => { sock.once('data', resolve); sock.once('error', reject); });
      if (answer[0] === 0x53) {
        sock = await new Promise((resolve, reject) => {
          const t = tls.connect({ socket: sock, servername: net.isIP(host) ? undefined : host, rejectUnauthorized: sslmode === 'verify-full' });
          t.once('secureConnect', () => resolve(t));
          t.once('error', reject);
        });
      } else if (sslmode !== 'prefer') {
        sock.destroy();
        throw new Error('The server does not support TLS but sslmode requires it');
      }
    }
    this.socket = sock;
    this.closed = false;
    this.buf = Buffer.alloc(0);
    sock.on('data', (d) => { this.buf = Buffer.concat([this.buf, d]); this._wake(); });
    sock.on('error', (e) => { this.closed = true; this.failure = e; this._wake(); });
    sock.on('close', () => { this.closed = true; this._wake(); });
    sock.write(msg(null, Buffer.concat([Buffer.from([0, 3, 0, 0]), cstrings('user', this.cfg.user, 'database', this.cfg.database, 'client_encoding', 'UTF8', 'application_name', 'basata-cms'), Buffer.from([0])])));
    await this._login();
  }

  /** Wake the reader that waits for more bytes. */
  _wake() {
    if (this.waiter) { const w = this.waiter; this.waiter = null; w(); }
  }

  /**
   * Read the next complete message from the server.
   * @returns {Promise<{type:string, body:Buffer}>} Message type letter and body.
   */
  async _next() {
    for (;;) {
      if (this.buf.length >= 5) {
        const len = this.buf.readInt32BE(1);
        if (this.buf.length >= 1 + len) {
          const m = { type: String.fromCharCode(this.buf[0]), body: this.buf.subarray(5, 1 + len) };
          this.buf = this.buf.subarray(1 + len);
          return m;
        }
      }
      if (this.closed) throw this.failure || new Error('PostgreSQL connection closed');
      await new Promise((r) => { this.waiter = r; });
    }
  }

  /** Turn an ErrorResponse body into an Error. @param {Buffer} body The message body. @returns {Error} The error. */
  _error(body) {
    const f = {};
    let i = 0;
    while (i < body.length && body[i] !== 0) {
      const code = String.fromCharCode(body[i]);
      const end = body.indexOf(0, i + 1);
      f[code] = body.toString('utf8', i + 1, end);
      i = end + 1;
    }
    const e = new Error(f.M || 'PostgreSQL error');
    e.code = f.C;
    e.detail = f.D;
    return e;
  }

  /** Run the authentication exchange until the server is ready for queries. @returns {Promise<void>} */
  async _login() {
    const { user, password } = this.cfg;
    let scram = null;
    for (;;) {
      const m = await this._next();
      if (m.type === 'E') { const e = this._error(m.body); this.socket.destroy(); throw e; }
      if (m.type === 'S') {
        const k = m.body.toString('utf8', 0, m.body.indexOf(0));
        if (k === 'server_version') this.serverVersion = m.body.toString('utf8', k.length + 1, m.body.length - 1);
      } else if (m.type === 'Z') return;
      else if (m.type === 'R') {
        const kind = m.body.readInt32BE(0);
        if (kind === 0) continue;
        if (kind === 3) this.socket.write(msg('p', cstrings(password)));
        else if (kind === 5) {
          const inner = crypto.createHash('md5').update(password + user).digest('hex');
          this.socket.write(msg('p', cstrings('md5' + crypto.createHash('md5').update(Buffer.concat([Buffer.from(inner), m.body.subarray(4, 8)])).digest('hex'))));
        } else if (kind === 10) {
          const nonce = crypto.randomBytes(18).toString('base64');
          scram = { nonce, firstBare: `n=*,r=${nonce}` };
          const first = Buffer.from(`n,,${scram.firstBare}`);
          const len = Buffer.alloc(4); len.writeInt32BE(first.length);
          this.socket.write(msg('p', Buffer.concat([cstrings('SCRAM-SHA-256'), len, first])));
        } else if (kind === 11) {
          const serverFirst = m.body.toString('utf8', 4);
          const p = Object.fromEntries(serverFirst.split(',').map((x) => [x[0], x.slice(2)]));
          if (!p.r.startsWith(scram.nonce)) throw new Error('SCRAM: bad server nonce');
          const salted = crypto.pbkdf2Sync(password, Buffer.from(p.s, 'base64'), Number(p.i), 32, 'sha256');
          const clientKey = hmac(salted, 'Client Key');
          const finalNoProof = `c=biws,r=${p.r}`;
          const authMessage = `${scram.firstBare},${serverFirst},${finalNoProof}`;
          const sig = hmac(crypto.createHash('sha256').update(clientKey).digest(), authMessage);
          const proof = Buffer.from(clientKey.map((b, i) => b ^ sig[i])).toString('base64');
          scram.expected = hmac(hmac(salted, 'Server Key'), authMessage).toString('base64');
          this.socket.write(msg('p', Buffer.from(`${finalNoProof},p=${proof}`)));
        } else if (kind === 12) {
          const v = m.body.toString('utf8', 4);
          if (v !== `v=${scram.expected}`) throw new Error('SCRAM: the server signature did not match');
        } else throw new Error('Unsupported PostgreSQL authentication method (code ' + kind + ')');
      }
    }
  }

  /**
   * Run one query. Without params the simple protocol is used (several statements allowed, no rows returned).
   * With params the extended protocol is used and rows are returned as objects of strings.
   * @param {string} sql The statement.
   * @param {Array} [params] Values for $1, $2, ... (null stays NULL).
   * @returns {Promise<Array<Record<string,string|null>>>} Result rows.
   */
  query(sql, params) {
    /** Run this query after the previous one finished. */
    const run = () => this._query(sql, params);
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => {});
    return p;
  }

  /** Do the work of query(). @param {string} sql Statement. @param {Array} [params] Values. @returns {Promise<Array<object>>} Rows. */
  async _query(sql, params) {
    if (this.closed) await this.connect();
    if (!params) this.socket.write(msg('Q', cstrings(sql)));
    else {
      const n = Buffer.alloc(2); n.writeInt16BE(0);
      const parse = msg('P', Buffer.concat([cstrings('', sql), n]));
      const vals = params.map((v) => {
        if (v == null) { const x = Buffer.alloc(4); x.writeInt32BE(-1); return x; }
        const s = Buffer.from(String(v), 'utf8'); const x = Buffer.alloc(4); x.writeInt32BE(s.length); return Buffer.concat([x, s]);
      });
      const head = Buffer.alloc(2); head.writeInt16BE(0);
      const cnt = Buffer.alloc(2); cnt.writeInt16BE(params.length);
      const tail = Buffer.alloc(2); tail.writeInt16BE(0);
      const bind = msg('B', Buffer.concat([cstrings('', ''), head, cnt, ...vals, tail]));
      const exec = msg('E', Buffer.concat([cstrings(''), Buffer.alloc(4)]));
      this.socket.write(Buffer.concat([parse, bind, msg('D', cstrings('P')).subarray(0), exec, msg('S')]));
    }
    const rows = [];
    let names = [];
    let error = null;
    for (;;) {
      const m = await this._next();
      if (m.type === 'E') error = this._error(m.body);
      else if (m.type === 'T') {
        const count = m.body.readInt16BE(0);
        names = [];
        let o = 2;
        for (let i = 0; i < count; i++) { const end = m.body.indexOf(0, o); names.push(m.body.toString('utf8', o, end)); o = end + 1 + 18; }
      } else if (m.type === 'D') {
        const count = m.body.readInt16BE(0);
        const row = {};
        let o = 2;
        for (let i = 0; i < count; i++) {
          const len = m.body.readInt32BE(o); o += 4;
          if (len < 0) row[names[i]] = null; else { row[names[i]] = m.body.toString('utf8', o, o + len); o += len; }
        }
        rows.push(row);
      } else if (m.type === 'Z') break;
    }
    if (error) throw error;
    return rows;
  }

  /** Close the connection politely. @returns {Promise<void>} */
  async close() {
    await this.queue;
    if (this.socket && !this.closed) { this.socket.write(msg('X')); this.socket.end(); }
    this.closed = true;
  }
}
