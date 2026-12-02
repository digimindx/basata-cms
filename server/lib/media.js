// Upload checks: allowed file types, magic-byte verification, safe storage names.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/** True when the buffer has these bytes (hex text) at the offset. */
const starts = (buf, hex, offset = 0) => buf.length >= offset + hex.length / 2 && buf.subarray(offset, offset + hex.length / 2).toString('hex') === hex;

/** Allowed extensions: mime type, media kind and a check of the real file bytes. SVG and HTML are refused on purpose (they can carry scripts). */
export const ALLOWED = {
  '.jpg': { mime: 'image/jpeg', kind: 'image', check: (b) => starts(b, 'ffd8ff') },
  '.jpeg': { mime: 'image/jpeg', kind: 'image', check: (b) => starts(b, 'ffd8ff') },
  '.png': { mime: 'image/png', kind: 'image', check: (b) => starts(b, '89504e470d0a1a0a') },
  '.gif': { mime: 'image/gif', kind: 'image', check: (b) => starts(b, '47494638') },
  '.webp': { mime: 'image/webp', kind: 'image', check: (b) => starts(b, '52494646') && starts(b, '57454250', 8) },
  '.mp4': { mime: 'video/mp4', kind: 'video', check: (b) => starts(b, '66747970', 4) },
  '.webm': { mime: 'video/webm', kind: 'video', check: (b) => starts(b, '1a45dfa3') },
  '.mp3': { mime: 'audio/mpeg', kind: 'audio', check: (b) => starts(b, '494433') || starts(b, 'fffb') || starts(b, 'fff3') || starts(b, 'fff2') },
  '.ogg': { mime: 'audio/ogg', kind: 'audio', check: (b) => starts(b, '4f676753') },
  '.wav': { mime: 'audio/wav', kind: 'audio', check: (b) => starts(b, '52494646') && starts(b, '57415645', 8) },
  '.pdf': { mime: 'application/pdf', kind: 'document', check: (b) => starts(b, '25504446') },
};

/**
 * Validate a file that is already on disk (an upload streamed to a temporary file) and move it into place.
 * Only the first bytes are read for the type check, so a big file is never loaded into memory.
 * @param {string} tmpPath Temporary file written by the upload.
 * @param {string} originalName The name sent by the browser (only used for the extension and the title).
 * @param {string} dir Uploads folder.
 * @returns {{file:string, mime:string, kind:string, size:number, title:string}} Info to save in the media library.
 * @throws {Error} With a message when the type is not allowed or the bytes do not match the extension.
 */
export function saveUploadFile(tmpPath, originalName, dir) {
  const ext = path.extname(String(originalName || '')).toLowerCase();
  const rule = ALLOWED[ext];
  if (!rule) throw new Error('File type not allowed');
  const st = fs.statSync(tmpPath);
  if (!st.size) throw new Error('Empty file');
  const head = Buffer.alloc(Math.min(16, st.size));
  const fd = fs.openSync(tmpPath, 'r');
  try { fs.readSync(fd, head, 0, head.length, 0); } finally { fs.closeSync(fd); }
  if (!rule.check(head)) throw new Error('File content does not match its type');
  fs.mkdirSync(dir, { recursive: true });
  const file = crypto.randomBytes(9).toString('hex') + ext;
  try { fs.renameSync(tmpPath, path.join(dir, file)); } catch { fs.copyFileSync(tmpPath, path.join(dir, file)); fs.rmSync(tmpPath, { force: true }); }
  const title = path.basename(String(originalName), ext).replace(/[<>"']/g, '').slice(0, 120) || 'file';
  return { file, mime: rule.mime, kind: rule.kind, size: st.size, title };
}

/**
 * Validate an uploaded file and store it under a random name.
 * @param {Buffer} buffer The file bytes.
 * @param {string} originalName The name sent by the browser (only used for the extension and the title).
 * @param {string} dir Uploads folder.
 * @returns {{file:string, mime:string, kind:string, size:number, title:string}} Info to save in the media library.
 * @throws {Error} With a message when the type is not allowed or the bytes do not match the extension.
 */
export function saveUpload(buffer, originalName, dir) {
  const ext = path.extname(String(originalName || '')).toLowerCase();
  const rule = ALLOWED[ext];
  if (!rule) throw new Error('File type not allowed');
  if (!buffer.length) throw new Error('Empty file');
  if (!rule.check(buffer)) throw new Error('File content does not match its type');
  fs.mkdirSync(dir, { recursive: true });
  const file = crypto.randomBytes(9).toString('hex') + ext;
  fs.writeFileSync(path.join(dir, file), buffer);
  const title = path.basename(String(originalName), ext).replace(/[<>"']/g, '').slice(0, 120) || 'file';
  return { file, mime: rule.mime, kind: rule.kind, size: buffer.length, title };
}

/**
 * Delete a stored upload file; a missing file is ignored.
 * @param {string} dir Uploads folder.
 * @param {string} file Stored file name.
 */
export function deleteUpload(dir, file) {
  if (!/^[a-f0-9]+\.[a-z0-9]+$/.test(file)) return;
  try { fs.unlinkSync(path.join(dir, file)); } catch { /* already gone */ }
}
