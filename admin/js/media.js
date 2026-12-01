// Media library screen and the picker used inside the editor.
import { h, useState, useRef, Button, Input, Modal, useLoad, useToast, Toast } from './ui.js';
import { t } from './i18n.js';
import { api } from './api.js';

/**
 * Thumbnail for one media item (image preview, or an icon for other kinds).
 * @param {{m:object}} p Props with the media item.
 * @returns {object} React element.
 */
function Thumb({ m }) {
  if (m.kind === 'image') return h('img', { src: m.url, alt: m.alt || '', loading: 'lazy' });
  return h('div', { className: 'thumb-icon' }, { video: '🎬', audio: '🎵', document: '📄' }[m.kind] || '📁');
}

/**
 * Upload button that sends several files one by one.
 * @param {{onDone:()=>void, flash:Function}} p Props: called after uploads, and a toast function.
 * @returns {object} React element.
 */
function Uploader({ onDone, flash }) {
  const [busy, setBusy] = useState(false);
  const input = useRef(null);
  /** Upload the chosen files one by one and show an error for each failure. */
  const go = async (files) => {
    setBusy(true);
    for (const f of files) {
      try { await api.upload(f); } catch (e) { flash(`${f.name}: ${e.message}`, true); }
    }
    setBusy(false);
    onDone();
  };
  return h('span', null,
    h('input', { ref: input, type: 'file', multiple: true, hidden: true, accept: 'image/*,video/mp4,video/webm,audio/*,application/pdf', onChange: (e) => { go([...e.target.files]); e.target.value = ''; } }),
    h(Button, { variant: 'primary', disabled: busy, onClick: () => input.current.click() }, busy ? t('uploading') : '⬆ ' + t('upload')));
}

/**
 * Dialog to pick one (or several) media items, with upload built in.
 * @param {{kind?:string, multiple?:boolean, onPick:(items:object[])=>void, onClose:()=>void}} p Props.
 * @returns {object} React element.
 */
export function MediaPicker({ kind, multiple, onPick, onClose }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState([]);
  const [toast, flash] = useToast();
  const { data, reload } = useLoad(() => api.get(`/api/media?${kind ? 'kind=' + kind + '&' : ''}q=${encodeURIComponent(q)}`), [q, kind]);
  /** Select a tile (when many files can be picked) or pick it right away. */
  const toggle = (m) => (multiple ? setSel((s) => (s.some((x) => x.id === m.id) ? s.filter((x) => x.id !== m.id) : [...s, m])) : onPick([m]));
  return h(Modal, { title: t('media'), onClose },
    h('div', { className: 'bar' }, h(Uploader, { onDone: reload, flash }), h(Input, { value: q, onChange: setQ, placeholder: t('search') })),
    h('div', { className: 'grid' }, (data || []).map((m) => h('button', { key: m.id, type: 'button', className: 'tile' + (sel.some((x) => x.id === m.id) ? ' selected' : ''), onClick: () => toggle(m), title: m.title }, h(Thumb, { m }), h('small', null, m.title)))),
    data && !data.length && h('p', { className: 'muted' }, t('nothing')),
    multiple && h('div', { className: 'bar' }, h(Button, { variant: 'primary', disabled: !sel.length, onClick: () => onPick(sel) }, `${t('pick')} (${sel.length})`)),
    h(Toast, { msg: toast }));
}

/**
 * The Media screen: grid of files, edit name and alt text, copy link, delete.
 * @returns {object} React element.
 */
export function MediaScreen() {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  const [toast, flash] = useToast();
  const { data, reload } = useLoad(() => api.get(`/api/media?q=${encodeURIComponent(q)}`), [q]);
  /** Save the name and description of the open media item. */
  const save = async () => { try { await api.put('/api/media/' + open.id, { title: open.title, alt: open.alt }); flash(t('saved')); setOpen(null); reload(); } catch (e) { flash(e.message, true); } };
  /** Delete the open media item after the user confirms. */
  const del = async () => { if (!confirm(t('confirmDelete'))) return; try { await api.del('/api/media/' + open.id); setOpen(null); reload(); } catch (e) { flash(e.message, true); } };
  return h('div', null,
    h('div', { className: 'bar' }, h(Uploader, { onDone: reload, flash }), h(Input, { value: q, onChange: setQ, placeholder: t('search') }), h('small', { className: 'muted' }, t('mediaHelp'))),
    h('div', { className: 'grid' }, (data || []).map((m) => h('button', { key: m.id, type: 'button', className: 'tile', onClick: () => setOpen({ ...m }) }, h(Thumb, { m }), h('small', null, m.title)))),
    data && !data.length && h('p', { className: 'muted' }, t('nothing')),
    open && h(Modal, { title: open.title, onClose: () => setOpen(null) },
      open.kind === 'image' && h('img', { src: open.url, className: 'preview', alt: open.alt || '' }),
      open.kind === 'video' && h('video', { src: open.url, controls: true, className: 'preview' }),
      open.kind === 'audio' && h('audio', { src: open.url, controls: true }),
      h(Input, { label: t('fileTitle'), value: open.title, onChange: (v) => setOpen({ ...open, title: v }) }),
      open.kind === 'image' && h(Input, { label: t('alt'), value: open.alt, onChange: (v) => setOpen({ ...open, alt: v }) }),
      h(Input, { label: t('url'), value: location.origin + open.url, onChange: () => {}, readOnly: true, dir: 'ltr' }),
      h('div', { className: 'bar' }, h(Button, { variant: 'primary', onClick: save }, t('save')), h(Button, { variant: 'danger', onClick: del }, t('delete')))),
    h(Toast, { msg: toast }));
}
