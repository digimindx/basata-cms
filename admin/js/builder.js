// The page builder: a component library on the left, the page in the middle, the outline and attributes on the right.
// It edits one model in the browser and sends it to the server to generate a real theme folder.
import { h, useState, useEffect, Button, Input, Field, useToast, Toast, useLoad } from './ui.js';
import { t } from './i18n.js';
import { api } from './api.js';
import { MediaPicker } from './media.js';

const PAGES = ['front-page', 'page', 'single', 'archive', 'search', '404'];

/** A new empty model. */
const emptyModel = () => ({
  name: t('builderNewName'), slug: '', description: '', tokens: { accent: '#0b7a5b', dark: '#12222b', light: '#ffffff', text: '#222222', muted: '#6b7780', radius: 'md', font: 'system-ui, sans-serif' },
  pages: Object.fromEntries(PAGES.map((k) => [k, []])), header: [], footer: [],
});

/** Deep copy (the model is plain JSON). */
const clone = (v) => JSON.parse(JSON.stringify(v));

/** A short text for an element, used in the outline and on the canvas. */
function labelOf(el) {
  const p = el.props || {};
  if (p.text) return String(p.text).slice(0, 40);
  if (p.label) return p.label;
  if (p.items && p.items.length) return p.items.join(', ').slice(0, 40);
  return t('el_' + el.type) || el.type;
}

/**
 * One element drawn on the canvas (a rough preview, not the final page).
 * @param {{el:object, onPick:Function}} p Props.
 * @returns {object} React element.
 */
function ElementView({ el, onPick }) {
  const p = el.props || {};
    /** Select this element and stop the click from reaching the section. */
  const pick = (e) => { e.stopPropagation(); onPick(); };
    /** Wrap children in a clickable box that selects this element. */
  const box = (children, style = {}) => h('div', { className: 'bld-el bld-el-' + el.type, onClick: pick, style }, children);
  switch (el.type) {
    case 'heading': return box(h('div', { className: 'bld-h bld-h' + p.level, style: { textAlign: p.align } }, p.text || t('el_heading')));
    case 'text': case 'html_text': return box(h('div', { className: 'bld-p', style: { textAlign: p.align } }, p.text || t('el_text')));
    case 'badge': return box(h('span', { className: 'bld-badge' }, p.text || t('el_badge')));
    case 'button': return box(h('span', { className: 'bld-btn' }, p.label || t('el_button')));
    case 'image': return box(h('div', { className: 'bld-img' }, p.src ? h('img', { src: p.src, alt: p.alt || '' }) : t('el_image')));
    case 'divider': return box(h('hr', { className: 'bld-hr' }));
    case 'spacer': return box(h('div', { className: 'bld-spacer' }));
    case 'list': return box(h('ul', null, (p.items || []).map((i, k) => h('li', { key: k }, i))));
    case 'site_title': return box(h('div', { className: 'bld-h bld-h3' }, '{{ site.title }}'));
    case 'menu': return box(h('div', { className: 'bld-menu' }, 'Menu'));
    case 'search_form': return box(h('div', { className: 'bld-search' }, t('el_search_form')));
    case 'post_loop': return box(h('div', { className: 'bld-grid' }, Array.from({ length: Math.min(4, p.columns || 3) }, (_, k) => h('div', { key: k, className: 'bld-card' }, t('el_post_loop')))));
    case 'post_title': return box(h('div', { className: 'bld-h bld-h1' }, '{{ post.title }}'));
    case 'post_meta': return box(h('div', { className: 'bld-p bld-muted' }, '{{ post.date_text }}'));
    case 'post_image': return box(h('div', { className: 'bld-img' }, '{{ post.image }}'));
    case 'post_content': return box(h('div', { className: 'bld-p bld-muted' }, '{{ post.html }}'));
    case 'post_terms': return box(h('div', { className: 'bld-menu' }, '{{ post.categories }}'));
    case 'comments': return box(h('div', { className: 'bld-p bld-muted' }, t('el_comments')));
    default: return box(h('div', { className: 'bld-p' }, el.type));
  }
}

/**
 * The attributes of the selected element or section.
 * @param {{model:object, sel:object, patch:Function, patchSection:Function}} p Props.
 * @returns {object} React element.
 */
function Attributes({ model, sel, patch, patchSection, pickImage }) {
  if (!sel) return h('p', { className: 'muted' }, t('builderPickElement'));
  if (sel.el == null) {
    const s = model.pages[sel.page][sel.section];
    return h('div', null, h('strong', null, t('builderSection')),
      h(Field, { label: t('builderBackground') }, h('select', { value: s.variant, onChange: (e) => patchSection({ variant: e.target.value }) }, ['light', 'dark', 'accent', 'muted', 'none'].map((v) => h('option', { key: v, value: v }, t('bg_' + v))))),
      h(Field, { label: t('builderPadding') }, h('select', { value: s.pad, onChange: (e) => patchSection({ pad: e.target.value }) }, ['none', 'sm', 'md', 'lg'].map((v) => h('option', { key: v, value: v }, v)))),
      h('small', { className: 'muted' }, t('builderSectionHint')));
  }
  const el = model.pages[sel.page][sel.section].cols[sel.col].elements[sel.el];
  const p = el.props || {};
    /** Change the props of the selected element. */
  const up = (patchObj) => patch(patchObj);
  const props = [];
  if (['heading', 'text', 'html_text', 'badge'].includes(el.type)) props.push(h(Input, { key: 'text', label: t('text'), value: p.text || '', multiline: el.type !== 'heading', onChange: (v) => up({ text: v }) }));
  if (el.type === 'heading') props.push(h(Field, { key: 'level', label: t('level') }, h('select', { value: p.level || 2, onChange: (e) => up({ level: Number(e.target.value) }) }, [1, 2, 3].map((n) => h('option', { key: n, value: n }, 'H' + n)))));
  if (el.type === 'button') { props.push(h(Input, { key: 'label', label: t('buttonText'), value: p.label || '', onChange: (v) => up({ label: v }) })); props.push(h(Input, { key: 'href', label: t('url'), dir: 'ltr', value: p.href || '', onChange: (v) => up({ href: v }) })); }
  if (el.type === 'image') {
    props.push(h('div', { key: 'pick' }, p.src && h('img', { className: 'bld-thumb', src: p.src, alt: '' }),
      h('div', { className: 'bld-actions' },
        h(Button, { variant: 'primary', onClick: () => pickImage((m) => up({ src: m.url, mediaId: m.id, alt: p.alt || m.alt || m.title || '' })) }, t('builderPickImage')),
        p.src && h(Button, { variant: 'ghost', onClick: () => up({ src: '', mediaId: '' }) }, t('remove')))));
    props.push(h(Input, { key: 'src', label: t('builderImageUrl'), dir: 'ltr', value: p.src || '', onChange: (v) => up({ src: v, mediaId: '' }) }));
    props.push(h(Input, { key: 'alt', label: t('alt'), value: p.alt || '', onChange: (v) => up({ alt: v }) }));
    props.push(h(Input, { key: 'cap', label: t('caption'), value: p.text || '', onChange: (v) => up({ text: v }) }));
  }
  if (el.type === 'list') props.push(h(Input, { key: 'items', label: t('oneItemPerLine'), multiline: true, value: (p.items || []).join('\n'), onChange: (v) => up({ items: v.split('\n').map((x) => x.trim()).filter(Boolean) }) }));
  if (el.type === 'post_loop') {
    props.push(h(Field, { key: 'columns', label: t('builderColumns') }, h('select', { value: p.columns || 3, onChange: (e) => up({ columns: Number(e.target.value) }) }, [2, 3, 4].map((n) => h('option', { key: n, value: n }, n)))));
    props.push(h(Input, { key: 'limit', label: t('builderLimit'), type: 'number', value: p.limit || 3, onChange: (v) => up({ limit: Number(v) || 3 }) }));
  }
  if (['heading', 'text', 'button', 'badge'].includes(el.type)) props.push(h(Field, { key: 'align', label: t('builderAlign') }, h('select', { value: p.align || 'start', onChange: (e) => up({ align: e.target.value }) }, ['start', 'center', 'end'].map((v) => h('option', { key: v, value: v }, t('align_' + v))))));
  if (['heading', 'text', 'button'].includes(el.type)) props.push(h(Field, { key: 'size', label: t('builderSize') }, h('select', { value: p.size || 'md', onChange: (e) => up({ size: e.target.value }) }, ['sm', 'md', 'lg'].map((v) => h('option', { key: v, value: v }, v)))));
  return h('div', null, h('strong', null, t('el_' + el.type) || el.type), props);
}

/**
 * The page builder screen.
 * @param {{user:object, nav:Function}} p Props.
 * @returns {object} React element.
 */
export function Builder({ user }) {
  const info = useLoad(() => api.get('/api/builder'));
  const [model, setModel] = useState(null);
  const [slug, setSlug] = useState('');
  const [page, setPage] = useState('front-page');
  const [sel, setSel] = useState(null);
  const [past, setPast] = useState([]);
  const [future, setFuture] = useState([]);
  const [dirty, setDirty] = useState(false);
  const [device, setDevice] = useState('desktop');
  const [pw, setPw] = useState('');
  const [open, setOpen] = useState({});
  const [toast, flash] = useToast();
  const [picker, setPicker] = useState(null);

  useEffect(() => { if (!model) setModel(emptyModel()); }, [model]);
  if (!model) return h('p', null, t('loading'));

  /** Change the model and remember the previous state for undo. */
  const change = (next) => { setPast([...past.slice(-49), clone(model)]); setFuture([]); setModel(next); setDirty(true); };
  /** Undo the last change. */
  const undo = () => { if (!past.length) return; const prev = past[past.length - 1]; setPast(past.slice(0, -1)); setFuture([clone(model), ...future].slice(0, 50)); setModel(prev); setDirty(true); };
  /** Redo the change that was undone. */
  const redo = () => { if (!future.length) return; setModel(clone(future[0])); setFuture(future.slice(1)); setPast([...past, clone(model)]); setDirty(true); };
  const sections = model.pages[page] || [];
  /** Replace the section list of the current page. */
  const setSections = (list) => change({ ...model, pages: { ...model.pages, [page]: list } });
  /** Add a library section to the end of the page. */
  const add = (section) => { setSections([...sections, clone(section)]); setSel({ page, section: sections.length, col: null, el: null }); };
  /** Move a section up or down. */
  const moveSection = (i, d) => { const a = [...sections]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; setSections(a); setSel({ page, section: j, col: null, el: null }); };
  /** Duplicate a section. */
  const dupSection = (i) => { const a = [...sections]; a.splice(i + 1, 0, clone(sections[i])); setSections(a); };
  /** Delete a section. */
  const delSection = (i) => { setSections(sections.filter((_, j) => j !== i)); setSel(null); };
  /** Patch the selected section. */
  const patchSection = (patch) => { const a = clone(sections); Object.assign(a[sel.section], patch); setSections(a); };
  /** Patch the props of the selected element. */
  const patch = (patchObj) => { const a = clone(sections); const el = a[sel.section].cols[sel.col].elements[sel.el]; el.props = { ...el.props, ...patchObj }; setSections(a); };
  /** Move or delete the selected element. */
  const moveEl = (d) => { const a = clone(sections); const list = a[sel.section].cols[sel.col].elements; const j = sel.el + d; if (j < 0 || j >= list.length) return; [list[sel.el], list[j]] = [list[j], list[sel.el]]; setSections(a); setSel({ ...sel, el: j }); };
  /** Remove the selected element. */
  const delEl = () => { const a = clone(sections); a[sel.section].cols[sel.col].elements.splice(sel.el, 1); setSections(a); setSel({ page, section: sel.section, col: null, el: null }); };

  /** Save the model: writes the theme folder on the server. */
  const save = async () => {
    try {
      const r = await api.post('/api/builder/save', { model, password: pw });
      setSlug(r.slug); setDirty(false); setPw(''); flash(t('saved'));
      info.reload();
    } catch (e) { flash(e.message, true); }
  };
  /** Delete the saved theme. */
  const remove = async () => {
    if (!slug) return;
    try { await api.post('/api/builder/delete', { slug, password: pw }); setSlug(''); setPw(''); flash(t('deleted')); info.reload(); } catch (e) { flash(e.message, true); }
  };
  /** Load a saved model into the editor. */
  const load = async (s) => { try { const r = await api.get('/api/builder/model?slug=' + encodeURIComponent(s)); setModel(r.model); setSlug(s); setDirty(false); setSel(null); } catch (e) { flash(e.message, true); } };
  const built = (info.data && info.data.themes) || [];
  const groups = (info.data && info.data.library) || [];

  return h('div', { className: 'bld' },
    h('div', { className: 'bld-top' },
      h('input', { className: 'bld-name', value: model.name, onChange: (e) => { setModel({ ...model, name: e.target.value }); setDirty(true); }, 'aria-label': t('builderName') }),
      built.length > 0 && h('select', { value: slug, onChange: (e) => e.target.value && load(e.target.value), 'aria-label': t('builderOpen') }, h('option', { value: '' }, t('builderOpen')), built.map((b) => h('option', { key: b.slug, value: b.slug }, b.name))),
      h('span', { className: 'bld-spacer-h' }),
      h(Button, { variant: 'ghost', onClick: undo, title: t('undo') }, '↶'), h(Button, { variant: 'ghost', onClick: redo, title: t('redo') }, '↷'),
      ['desktop', 'tablet', 'phone'].map((d) => h(Button, { key: d, variant: device === d ? 'primary' : 'ghost', onClick: () => setDevice(d), title: d }, d === 'desktop' ? '🖥' : d === 'tablet' ? '▭' : '📱')),
      h(Input, { type: 'password', value: pw, placeholder: t('builderPassword'), onChange: setPw, autoComplete: 'current-password' }),
      h(Button, { variant: 'primary', onClick: save }, t('builderSave')),
      slug && h('a', { className: 'bld-link', href: '/theme-preview/' + slug + '/', target: '_blank', rel: 'noopener' }, t('preview')),
      slug && h(Button, { variant: 'ghost', onClick: remove }, t('delete'))),

    h('div', { className: 'bld-body' },
      h('aside', { className: 'bld-lib' },
        groups.map((g) => h('div', { key: g.id, className: 'bld-group' },
          h('button', { className: 'bld-group-head', onClick: () => setOpen({ ...open, [g.id]: !open[g.id] }) }, (open[g.id] ? '▾ ' : '▸ ') + g.label),
          open[g.id] && h('div', null, g.items.map((it) => h('button', { key: it.id, className: 'bld-item', title: it.about, onClick: () => add(it.section) }, it.label)))))),
      h('div', { className: 'bld-canvas-wrap' },
        h('div', { className: 'bld-pages' }, PAGES.map((k) => h('button', { key: k, className: 'bld-tab' + (k === page ? ' on' : ''), onClick: () => { setPage(k); setSel(null); } }, t('tpl_' + k)))),
        h('div', { className: 'bld-canvas bld-' + device },
          sections.length === 0 && h('p', { className: 'muted bld-empty' }, t('builderEmpty')),
          sections.map((s, i) => h('section', { key: i, className: 'bld-sec bld-bg-' + s.variant + (sel && sel.section === i && sel.el == null ? ' sel' : ''), onClick: () => setSel({ page, section: i, col: null, el: null }) },
            h('div', { className: 'bld-sec-bar' }, h('span', null, s.label || t('builderSection')),
              h('span', null, h(Button, { variant: 'ghost', onClick: (e) => { e.stopPropagation(); moveSection(i, -1); } }, '▲'), h(Button, { variant: 'ghost', onClick: (e) => { e.stopPropagation(); moveSection(i, 1); } }, '▼'), h(Button, { variant: 'ghost', onClick: (e) => { e.stopPropagation(); dupSection(i); } }, '⧉'), h(Button, { variant: 'ghost', onClick: (e) => { e.stopPropagation(); delSection(i); } }, '🗑'))),
            h('div', { className: 'bld-cols bld-cols-' + s.cols.length }, s.cols.map((c, ci) => h('div', { key: ci, className: 'bld-col' }, c.elements.map((el, ei) => h(ElementView, { key: ei, el, onPick: () => setSel({ page, section: i, col: ci, el: ei }) })))))))),
      h('aside', { className: 'bld-side' },
        h('div', { className: 'bld-panel' }, h('strong', null, t('builderOutline')),
          h('div', { className: 'bld-tree' }, sections.map((s, i) => h('div', { key: i },
            h('button', { className: 'bld-node' + (sel && sel.section === i && sel.el == null ? ' on' : ''), onClick: () => setSel({ page, section: i, col: null, el: null }) }, '▤ ' + (s.label || t('builderSection'))),
            s.cols.map((c, ci) => c.elements.map((el, ei) => h('button', { key: ci + '-' + ei, className: 'bld-node bld-node-el' + (sel && sel.section === i && sel.el === ei ? ' on' : ''), onClick: () => setSel({ page, section: i, col: ci, el: ei }) }, '· ' + (t('el_' + el.type) || el.type) + ': ' + labelOf(el)))))))),
        h('div', { className: 'bld-panel' }, h('strong', null, t('builderAttributes')),
          sel && sel.el != null && h('div', { className: 'bld-actions' }, h(Button, { variant: 'ghost', onClick: () => moveEl(-1) }, '▲'), h(Button, { variant: 'ghost', onClick: () => moveEl(1) }, '▼'), h(Button, { variant: 'ghost', onClick: delEl }, '🗑')),
          h(Attributes, { model, sel, patch, patchSection, pickImage: (cb) => setPicker({ cb }) })),
        h('div', { className: 'bld-panel' }, h('strong', null, t('builderTheme')),
          h(Field, { label: t('builderSlug') }, h('input', { dir: 'ltr', value: model.slug || '', placeholder: 'my-theme', onChange: (e) => { setModel({ ...model, slug: e.target.value }); setDirty(true); } })),
          h(Field, { label: t('builderAccent') }, h('input', { type: 'color', value: model.tokens.accent, onChange: (e) => { setModel({ ...model, tokens: { ...model.tokens, accent: e.target.value } }); setDirty(true); } })),
          h(Field, { label: t('builderDark') }, h('input', { type: 'color', value: model.tokens.dark, onChange: (e) => { setModel({ ...model, tokens: { ...model.tokens, dark: e.target.value } }); setDirty(true); } })),
          h(Field, { label: t('builderFont') }, h('select', { value: model.tokens.font, onChange: (e) => { setModel({ ...model, tokens: { ...model.tokens, font: e.target.value } }); setDirty(true); } }, ['system-ui, sans-serif', 'Georgia, serif', 'Tahoma, sans-serif'].map((f) => h('option', { key: f, value: f }, f)))),
          dirty && h('small', { className: 'muted' }, t('unsaved')))))),
    picker && h(MediaPicker, { kind: 'image', multiple: false, onClose: () => setPicker(null), onPick: ([m]) => { picker.cb(m); setPicker(null); } }),
    h(Toast, { msg: toast }));
}
