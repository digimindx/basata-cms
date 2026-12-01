// The post/page editor: a list of simple blocks plus a settings sidebar.
import { h, useState, useEffect, Button, Input, Check, Field, useLoad, useToast, Toast, Badge, fmtDate, toLocalInput } from './ui.js';
import { t } from './i18n.js';
import { api } from './api.js';
import { MediaPicker } from './media.js';

const BLOCK_TYPES = ['paragraph', 'heading', 'image', 'gallery', 'video', 'audio', 'quote', 'list', 'button', 'divider', 'code'];

/**
 * A new empty block of the given type.
 * @param {string} type One of BLOCK_TYPES.
 * @returns {object} The block.
 */
export function newBlock(type) {
  switch (type) {
    case 'heading': return { type, level: 2, text: '' };
    case 'list': return { type, ordered: false, items: [] };
    case 'quote': return { type, text: '', cite: '' };
    case 'button': return { type, text: '', url: '' };
    case 'image': return { type, mediaId: '', alt: '', caption: '' };
    case 'gallery': return { type, mediaIds: [] };
    case 'video': return { type, mediaId: '', url: '' };
    case 'audio': return { type, mediaId: '' };
    case 'divider': return { type };
    default: return { type, text: '' };
  }
}

/**
 * Editor for one block, depending on its type.
 * @param {{b:object, set:(b:object)=>void, pick:(kind:string, multiple:boolean, cb:Function)=>void, mediaById:Record<string,object>}} p Props.
 * @returns {object} React element.
 */
function BlockBody({ b, set, pick, mediaById }) {
  /** Change some fields of this block. */
  const up = (patch) => set({ ...b, ...patch });
  /** Small image preview for a media id (nothing when unknown). */
  const preview = (id) => (mediaById[id] ? h('img', { src: mediaById[id].url, className: 'thumb', alt: '' }) : null);
  switch (b.type) {
    case 'paragraph': return h(Input, { value: b.text, multiline: true, rows: 4, onChange: (v) => up({ text: v }), placeholder: t('inlineHelp') });
    case 'heading': return h('div', { className: 'row' }, h('select', { value: b.level, onChange: (e) => up({ level: Number(e.target.value) }) }, [2, 3, 4].map((l) => h('option', { key: l, value: l }, 'H' + l))), h(Input, { value: b.text, onChange: (v) => up({ text: v }), placeholder: t('text') }));
    case 'quote': return h('div', null, h(Input, { value: b.text, multiline: true, onChange: (v) => up({ text: v }), placeholder: t('text') }), h(Input, { value: b.cite, onChange: (v) => up({ cite: v }), placeholder: t('cite') }));
    case 'code': return h(Input, { value: b.text, multiline: true, rows: 5, dir: 'ltr', onChange: (v) => up({ text: v }) });
    case 'list': return h('div', null, h(Check, { label: t('ordered'), checked: b.ordered, onChange: (v) => up({ ordered: v }) }), h(Input, { value: (b.items || []).join('\n'), multiline: true, rows: 4, onChange: (v) => up({ items: v.split('\n') }), placeholder: t('oneItemPerLine') }));
    case 'button': return h('div', { className: 'row' }, h(Input, { value: b.text, onChange: (v) => up({ text: v }), placeholder: t('buttonText') }), h(Input, { value: b.url, dir: 'ltr', onChange: (v) => up({ url: v }), placeholder: t('url') }));
    case 'divider': return h('hr');
    case 'image': return h('div', null,
      h('div', { className: 'row' }, preview(b.mediaId), h(Button, { onClick: () => pick('image', false, ([m]) => up({ mediaId: m.id, alt: b.alt || m.alt || '' })) }, t('chooseImage'))),
      h(Input, { value: b.alt, onChange: (v) => up({ alt: v }), placeholder: t('alt') }), h(Input, { value: b.caption, onChange: (v) => up({ caption: v }), placeholder: t('caption') }));
    case 'gallery': return h('div', null, h('div', { className: 'row wrap' }, (b.mediaIds || []).map((id) => preview(id))), h(Button, { onClick: () => pick('image', true, (items) => up({ mediaIds: items.map((m) => m.id) })) }, t('gallery')));
    case 'video': return h('div', null, h(Input, { value: b.url, dir: 'ltr', onChange: (v) => up({ url: v, mediaId: '' }), placeholder: t('youtubeOrFile') }), h(Button, { onClick: () => pick('video', false, ([m]) => up({ mediaId: m.id, url: '' })) }, b.mediaId ? '✔ ' + (mediaById[b.mediaId]?.title || '') : t('pick')));
    case 'audio': return h(Button, { onClick: () => pick('audio', false, ([m]) => up({ mediaId: m.id })) }, b.mediaId ? '✔ ' + (mediaById[b.mediaId]?.title || '') : t('pick'));
    default: return null;
  }
}

/**
 * The editor screen for one post or page (id "new" creates one).
 * @param {{id:string, type:string, user:object, nav:(hash:string)=>void}} p Props.
 * @returns {object} React element.
 */
export function PostEditor({ id, type, user, nav }) {
  const isNew = id === 'new';
  const [post, setPost] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [picker, setPicker] = useState(null);
  const [toast, flash] = useToast();
  const terms = useLoad(() => api.get('/api/terms'));
  const pageOpts = useLoad(() => api.get('/api/page-options'));
  const themeInfo = useLoad(() => api.get('/api/theme-editor'));
  const media = useLoad(() => api.get('/api/media'), [picker]);
  const canPublish = ['admin', 'editor', 'author'].includes(user.role);

  useEffect(() => {
    if (isNew) { setPost({ type, title: '', blocks: [newBlock('paragraph')], status: 'draft', excerpt: '', categoryIds: [], tagIds: [], pageId: null, parentId: null, commentsOpen: true, slug: '', seoTitle: '', seoDescription: '', revisions: [] }); return; }
    api.get('/api/posts/' + id).then(setPost, (e) => flash(e.message, true));
  }, [id]);
  useEffect(() => {
    /** Ask the browser to warn before the page is closed with unsaved changes. */
    const warn = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  if (!post) return h('p', null, t('loading'));
  /** Change fields of the post and mark the editor as having unsaved changes. */
  const set = (patch) => { setPost({ ...post, ...patch }); setDirty(true); };
  const mediaById = Object.fromEntries((media.data || []).map((m) => [m.id, m]));
  /** Replace the block at position i. */
  const setBlock = (i, b) => set({ blocks: post.blocks.map((x, j) => (j === i ? b : x)) });
  /** Move block i up (d = -1) or down (d = 1). */
  const move = (i, d) => { const a = [...post.blocks]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; set({ blocks: a }); };
  /** Add a category or tag id to the post, or remove it when already there. */
  const toggleTerm = (key, tid) => set({ [key]: post[key].includes(tid) ? post[key].filter((x) => x !== tid) : [...post[key], tid] });

  /** Save the post (create or update), optionally with a new status, then show a message. */
  const save = async (status) => {
    const body = { ...post, ...(status ? { status } : {}), publishAt: post.publishAt || null };
    if (body.status === 'scheduled' && !body.publishAt) { flash(t('publishAt'), true); return; }
    if (!body.password) delete body.password;
    try {
      const saved = isNew ? await api.post('/api/posts', body) : await api.put('/api/posts/' + id, body);
      setPost(saved); setDirty(false); flash(t('saved'));
      if (isNew) nav(`#/${saved.type === 'page' ? 'pages' : 'posts'}/${saved.id}`);
    } catch (e) { flash(e.message, true); }
  };
  /** Restore an older revision (n is its index) and reload the post. */
  const restoreRev = async (n) => { try { setPost(await api.post(`/api/posts/${id}/revisions/${n}/restore`)); flash(t('saved')); } catch (e) { flash(e.message, true); } };
  const url = post.url || (post.type === 'page' ? `/${post.slug}` : `/post/${post.slug}`);
  /** Open the media picker for one kind of file and remember what to do with the choice. */
  const pickFn = (kind, multiple, cb) => setPicker({ kind, multiple, cb });
  const featured = mediaById[post.featuredMediaId];
  const tplList = ((themeInfo.data && themeInfo.data.templates) || []).filter((x) => x.for === 'any' || x.for === post.type);
  const fieldDefs = ((themeInfo.data && themeInfo.data.fields) || []).filter((f) => f.for === post.type && (!f.templates.length || f.templates.includes(post.template || '')));
  /** Change one custom field value. */
  const setField = (key, v) => set({ fields: { ...(post.fields || {}), [key]: v } });
  const catList = (terms.data || []).filter((x) => x.kind === 'category');
  const tagList = (terms.data || []).filter((x) => x.kind === 'tag');

  return h('div', { className: 'editor' },
    h('div', { className: 'editor-main' },
      h('input', { className: 'title-input', value: post.title, placeholder: t('title'), onChange: (e) => set({ title: e.target.value }) }),
      post.blocks.map((b, i) => h('div', { className: 'block', key: i },
        h('div', { className: 'block-head' }, h('strong', null, t(b.type)),
          h('span', null, h(Button, { variant: 'ghost', onClick: () => move(i, -1), title: t('moveUp') }, '▲'), h(Button, { variant: 'ghost', onClick: () => move(i, 1), title: t('moveDown') }, '▼'),
            h(Button, { variant: 'ghost', onClick: () => set({ blocks: post.blocks.filter((_, j) => j !== i) }), title: t('delete') }, '🗑'))),
        h(BlockBody, { b, set: (nb) => setBlock(i, nb), pick: pickFn, mediaById }))),
      h('div', { className: 'add-blocks' }, h('span', null, t('addBlock') + ':'), BLOCK_TYPES.map((bt) => h(Button, { key: bt, onClick: () => set({ blocks: [...post.blocks, newBlock(bt)] }) }, '+ ' + t(bt))))),
    h('aside', { className: 'editor-side' },
      h('div', { className: 'panel' },
        h(Field, { label: t('status') }, h('select', { value: post.status, onChange: (e) => set({ status: e.target.value }) },
          ['draft', 'pending', ...(canPublish ? ['published', 'scheduled'] : []), 'trash'].map((s) => h('option', { key: s, value: s }, t(s))))),
        post.status === 'scheduled' && h(Field, { label: t('publishAt') }, h('input', { type: 'datetime-local', value: toLocalInput(post.publishAt), onChange: (e) => set({ publishAt: e.target.value ? new Date(e.target.value).toISOString() : null }) })),
        h('div', { className: 'bar' },
          h(Button, { variant: 'primary', onClick: () => save() }, t('save')),
          canPublish && post.status !== 'published' && h(Button, { onClick: () => save(post.status === 'scheduled' ? 'scheduled' : 'published') }, post.status === 'scheduled' ? t('scheduled') : t('published'))),
        !isNew && post.slug && h('a', { href: url + (post.status === 'published' ? '' : '?preview=1'), target: '_blank', rel: 'noopener' }, post.status === 'published' ? t('view') : t('preview'))),
      h('div', { className: 'panel' }, h(Input, { label: t('slug'), value: post.slug, dir: 'ltr', onChange: (v) => set({ slug: v }) }), h(Input, { label: t('excerpt'), value: post.excerpt, multiline: true, onChange: (v) => set({ excerpt: v }) })),
      tplList.length > 0 && h('div', { className: 'panel' }, h(Field, { label: t('template') },
        h('select', { value: post.template || '', onChange: (e) => set({ template: e.target.value }) }, h('option', { value: '' }, t('templateDefault')), tplList.map((x) => h('option', { key: x.id, value: x.id }, x.label))))),
      fieldDefs.length > 0 && h('div', { className: 'panel' }, h('strong', null, t('customFields')), fieldDefs.map((f) => {
        const v = (post.fields || {})[f.key] || '';
        if (f.type === 'image') return h('div', { key: f.key }, h('small', null, f.label), mediaById[v] && h('img', { src: mediaById[v].url, className: 'thumb', alt: '' }),
          h('div', { className: 'bar' }, h(Button, { onClick: () => pickFn('image', false, ([m]) => setField(f.key, m.id)) }, t('chooseImage')), v && h(Button, { variant: 'ghost', onClick: () => setField(f.key, '') }, t('remove'))));
        return h(Input, { key: f.key, label: f.label, value: v, multiline: f.type === 'textarea', dir: f.type === 'url' ? 'ltr' : undefined, onChange: (x) => setField(f.key, x) });
      })),
      post.type === 'post' && h('div', { className: 'panel' }, h(Field, { label: t('showOnPage') },
        h('select', { value: post.pageId || '', onChange: (e) => set({ pageId: e.target.value || null }) }, h('option', { value: '' }, t('noPage')),
          (pageOpts.data || []).map((p) => h('option', { key: p.id, value: p.id }, (p.parentId ? '— ' : '') + p.title))))),
      post.type === 'page' && h('div', { className: 'panel' }, h(Field, { label: t('parentPage') },
        h('select', { value: post.parentId || '', onChange: (e) => set({ parentId: e.target.value || null }) }, h('option', { value: '' }, t('noParent')),
          (pageOpts.data || []).filter((p) => !p.parentId && p.id !== post.id).map((p) => h('option', { key: p.id, value: p.id }, p.title))))),
      post.type === 'post' && h('div', { className: 'panel' },
        h('strong', null, t('categories')), catList.map((c) => h(Check, { key: c.id, label: c.name, checked: post.categoryIds.includes(c.id), onChange: () => toggleTerm('categoryIds', c.id) })),
        h('strong', null, t('tags')), tagList.map((c) => h(Check, { key: c.id, label: c.name, checked: post.tagIds.includes(c.id), onChange: () => toggleTerm('tagIds', c.id) }))),
      h('div', { className: 'panel' }, h('strong', null, t('featuredImage')), featured && h('img', { src: featured.url, className: 'thumb', alt: '' }),
        h('div', { className: 'bar' }, h(Button, { onClick: () => pickFn('image', false, ([m]) => set({ featuredMediaId: m.id })) }, t('chooseImage')), post.featuredMediaId && h(Button, { variant: 'ghost', onClick: () => set({ featuredMediaId: null }) }, t('remove')))),
      h('div', { className: 'panel' },
        post.type === 'post' && h(Check, { label: t('allowComments'), checked: post.commentsOpen, onChange: (v) => set({ commentsOpen: v }) }),
        h(Input, { label: t('postPassword'), type: 'password', value: post.password || '', onChange: (v) => set({ password: v }), autoComplete: 'new-password', hint: post.hasPassword ? '🔒' : '' })),
      h('div', { className: 'panel' }, h('strong', null, t('seo')), h(Input, { label: t('seoTitle'), value: post.seoTitle, onChange: (v) => set({ seoTitle: v }) }), h(Input, { label: t('seoDescription'), value: post.seoDescription, multiline: true, onChange: (v) => set({ seoDescription: v }) })),
      !isNew && (post.revisions || []).length > 0 && h('div', { className: 'panel' }, h('strong', null, t('revisions')),
        post.revisions.slice().reverse().slice(0, 8).map((r) => h('div', { key: r.index, className: 'row between' }, h('small', null, fmtDate(r.at)), h(Button, { variant: 'ghost', onClick: () => restoreRev(r.index) }, t('restore')))))),
    picker && h(MediaPicker, { kind: picker.kind, multiple: picker.multiple, onClose: () => setPicker(null), onPick: (items) => { picker.cb(items); setPicker(null); } }),
    h(Toast, { msg: toast }));
}
