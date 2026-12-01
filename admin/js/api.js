// Talks to the server. Every change carries the X-Requested-With header the server requires.

/**
 * Send a request to /api and return the parsed JSON. Throws an Error with the server message on failure.
 * @param {string} method HTTP method.
 * @param {string} url Path starting with /api.
 * @param {object|File|null} [body] A JSON object, or a File for uploads.
 * @param {Record<string,string>} [headers] Extra headers.
 * @returns {Promise<any>} Parsed JSON response.
 */
export async function request(method, url, body, headers = {}) {
  const opt = { method, headers: { 'X-Requested-With': 'basata', ...headers }, credentials: 'same-origin' };
  if (body instanceof File) {
    opt.body = body;
  } else if (body !== undefined && body !== null) {
    opt.body = JSON.stringify(body);
    opt.headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, opt);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Error ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  /** GET helper. @param {string} u Url. @returns {Promise<any>} Data. */
  get: (u) => request('GET', u),
  /** POST helper. @param {string} u Url. @param {object} b Body. @returns {Promise<any>} Data. */
  post: (u, b = {}) => request('POST', u, b),
  /** PUT helper. @param {string} u Url. @param {object} b Body. @returns {Promise<any>} Data. */
  put: (u, b = {}) => request('PUT', u, b),
  /** DELETE helper. @param {string} u Url. @returns {Promise<any>} Data. */
  del: (u) => request('DELETE', u),
  /** Upload one file to the media library. @param {File} file The file. @returns {Promise<object>} The new media item. */
  upload: (file) => request('POST', '/api/media/upload', file, { 'X-Filename': encodeURIComponent(file.name), 'Content-Type': 'application/octet-stream' }),
};
