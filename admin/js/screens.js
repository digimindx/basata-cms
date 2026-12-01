// All admin screens except the editor and media library.
import { h, useState, useEffect, Button, Input, Check, Field, Badge, useLoad, useToast, Toast, fmtDate } from './ui.js';
import { t } from './i18n.js';
import { api } from './api.js';

/**
 * Login form. (First-time setup is done by the install wizard at /install.)
 * @param {{onDone:(user:object)=>void}} p Props.
 * @returns {object} React element.
 */
export function AuthScreen({ onDone }) {
  const [f, setF] = useState({ email: '', password: '', code: '' });
  const [needCode, setNeedCode] = useState(false);
  const [err, setErr] = useState('');
  /** Make a setter for one field of the form. */
  const u = (k) => (v) => setF({ ...f, [k]: v });
  /** Send the login form to the server. */
  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    try { const r = await api.post('/api/auth/login', f); onDone(r.user); } catch (x) { if (x.data?.mfaRequired) setNeedCode(true); setErr(x.message); }
  };
  return h('form', { className: 'auth', onSubmit: submit },
    h('h1', null, t('app')), h('h2', null, t('login')),
    h(Input, { label: t('email'), type: 'email', value: f.email, onChange: u('email'), dir: 'ltr', autoComplete: 'username' }),
    h(Input, { label: t('password'), type: 'password', value: f.password, onChange: u('password'), autoComplete: 'current-password' }),
    needCode && h(Input, { label: t('mfaCode'), value: f.code, onChange: u('code'), dir: 'ltr', autoComplete: 'one-time-code' }),
    err && h('p', { className: 'error-text' }, err),
    h(Button, { variant: 'primary', type: 'submit' }, t('login')));
}

/**
 * Dashboard: counters, recently edited items and activity.
 * @param {{user:object}} p Props.
 * @returns {object} React element.
 */
export function Dashboard({ user }) {
  const { data } = useLoad(() => api.get('/api/dashboard'));
  if (!data) return h('p', null, t('loading'));
  const c = data.counts;
  /** One counter box on the dashboard, linking to its screen. */
  const box = (label, n, href) => h('a', { className: 'stat', href }, h('b', null, n), h('span', null, label));
  return h('div', null, h('h2', null, `${t('welcome')} ${user.name}`),
    h('div', { className: 'stats' }, box(t('posts'), c.posts, '#/posts'), box(t('pages'), c.pages, '#/pages'), box(t('draft'), c.drafts, '#/posts'), box(t('media'), c.media, '#/media'), box(t('comments'), c.comments, '#/comments')),
    h('div', { className: 'two' },
      h('div', { className: 'panel' }, h('h3', null, t('recent')), data.recent.map((p) => h('div', { key: p.id, className: 'row between' }, h('a', { href: `#/${p.type === 'page' ? 'pages' : 'posts'}/${p.id}` }, p.title), h(Badge, { status: p.status }))), !data.recent.length && h('p', { className: 'muted' }, t('nothing'))),
      h('div', { className: 'panel' }, h('h3', null, t('activity')), data.activity.map((a) => h('div', { key: a.id }, h('small', { className: 'muted' }, fmtDate(a.createdAt) + ' '), `${a.userName || ''} ${a.text}`)), !data.activity.length && h('p', { className: 'muted' }, t('nothing')))));
}

/**
 * List of posts or pages with status tabs, search, paging and delete.
 * @param {{type:string, nav:(hash:string)=>void}} p Props.
 * @returns {object} React element.
 */
export function PostList({ type, nav }) {
  const [status, setStatus] = useState('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [toast, flash] = useToast();
  const base = type === 'page' ? 'pages' : 'posts';
  const { data, reload } = useLoad(() => api.get(`/api/posts?type=${type}&status=${status}&q=${encodeURIComponent(q)}&page=${page}`), [type, status, q, page]);
  /** Run an action, then reload the list; show the error when it fails. */
  const act = async (fn) => { try { await fn(); reload(); } catch (e) { flash(e.message, true); } };
  const tabs = ['all', 'published', 'draft', 'pending', 'scheduled', 'trash'];
  return h('div', null,
    h('div', { className: 'bar' }, h(Button, { variant: 'primary', onClick: () => nav(`#/${base}/new`) }, '+ ' + t('addNew')), h(Input, { value: q, onChange: (v) => { setQ(v); setPage(1); }, placeholder: t('search') })),
    h('div', { className: 'tabs' }, tabs.map((s) => h('button', { key: s, type: 'button', className: s === status ? 'on' : '', onClick: () => { setStatus(s); setPage(1); } }, t(s) + (data && s !== 'all' && data.counts[s] ? ` (${data.counts[s]})` : '')))),
    !data ? h('p', null, t('loading')) : h('div', { className: 'table-wrap' }, h('table', null,
      h('thead', null, h('tr', null, h('th', null, t('title')), h('th', null, t('author')), h('th', null, t('status')), h('th', null, t('date')), h('th', null, ''))),
      h('tbody', null, data.items.map((p) => h('tr', { key: p.id },
        h('td', null, h('a', { href: `#/${base}/${p.id}` }, p.title || t('emptyTitle')), p.hasPassword ? ' 🔒' : ''), h('td', null, p.authorName), h('td', null, h(Badge, { status: p.status })), h('td', null, fmtDate(p.publishAt || p.updatedAt || p.createdAt)),
        h('td', { className: 'nowrap' },
          p.status === 'trash' && h(Button, { variant: 'ghost', onClick: () => act(() => api.post(`/api/posts/${p.id}/restore`)) }, t('restore')),
          h(Button, { variant: 'ghost', onClick: () => confirm(t('confirmDelete')) && act(() => api.del('/api/posts/' + p.id)) }, p.status === 'trash' ? t('delPermanent') : t('delete'))))),
        !data.items.length && h('tr', null, h('td', { colSpan: 5, className: 'muted' }, t('nothing')))))),
    data && data.pages > 1 && h('div', { className: 'bar' }, h(Button, { disabled: page <= 1, onClick: () => setPage(page - 1) }, t('previous')), h('span', null, `${t('pageOf')} ${data.page}/${data.pages}`), h(Button, { disabled: page >= data.pages, onClick: () => setPage(page + 1) }, t('next'))),
    h(Toast, { msg: toast }));
}

/**
 * Categories and tags management.
 * @returns {object} React element.
 */
export function Terms() {
  const { data, reload } = useLoad(() => api.get('/api/terms'));
  const [form, setForm] = useState({ kind: 'category', name: '' });
  const [toast, flash] = useToast();
  /** Create the item from the form fields. */
  const add = async () => { try { await api.post('/api/terms', form); setForm({ ...form, name: '' }); reload(); } catch (e) { flash(e.message, true); } };
  /** Delete the item after the user confirms. */
  const del = async (id) => { if (confirm(t('confirmDelete'))) { await api.del('/api/terms/' + id); reload(); } };
  return h('div', null,
    h('div', { className: 'panel bar' }, h('select', { value: form.kind, onChange: (e) => setForm({ ...form, kind: e.target.value }) }, h('option', { value: 'category' }, t('category')), h('option', { value: 'tag' }, t('tag'))),
      h(Input, { value: form.name, onChange: (v) => setForm({ ...form, name: v }), placeholder: t('name') }), h(Button, { variant: 'primary', onClick: add, disabled: !form.name.trim() }, t('add'))),
    ['category', 'tag'].map((k) => h('div', { key: k, className: 'panel' }, h('h3', null, k === 'category' ? t('categories') : t('tags')),
      (data || []).filter((x) => x.kind === k).map((x) => h('div', { key: x.id, className: 'row between' }, h('span', null, x.name, ' ', h('small', { className: 'muted' }, `/${x.slug} (${x.count})`)), h(Button, { variant: 'ghost', onClick: () => del(x.id) }, t('delete')))),
      data && !data.some((x) => x.kind === k) && h('p', { className: 'muted' }, t('nothing')))),
    h(Toast, { msg: toast }));
}

/**
 * Comment moderation.
 * @returns {object} React element.
 */
export function Comments() {
  const [status, setStatus] = useState('pending');
  const { data, reload } = useLoad(() => api.get('/api/comments?status=' + status), [status]);
  /** Change one field of an item in the list. */
  const set = async (id, s) => { await api.put('/api/comments/' + id, { status: s }); reload(); };
  /** Delete the item after the user confirms. */
  const del = async (id) => { if (confirm(t('confirmDelete'))) { await api.del('/api/comments/' + id); reload(); } };
  return h('div', null,
    h('div', { className: 'tabs' }, ['pending', 'approved', 'spam'].map((s) => h('button', { key: s, type: 'button', className: s === status ? 'on' : '', onClick: () => setStatus(s) }, t(s === 'spam' ? 'spam' : s)))),
    (data || []).map((c) => h('div', { key: c.id, className: 'panel' }, h('div', { className: 'row between' }, h('strong', null, c.name, ' ', h('small', { className: 'muted' }, c.email)), h('small', null, fmtDate(c.createdAt))),
      h('p', { className: 'pre' }, c.text), h('small', { className: 'muted' }, c.postTitle),
      h('div', { className: 'bar' }, c.status !== 'approved' && h(Button, { variant: 'primary', onClick: () => set(c.id, 'approved') }, t('approve')), c.status === 'approved' && h(Button, { onClick: () => set(c.id, 'pending') }, t('unapprove')), c.status !== 'spam' && h(Button, { onClick: () => set(c.id, 'spam') }, t('spam')), h(Button, { variant: 'danger', onClick: () => del(c.id) }, t('delete'))))),
    data && !data.length && h('p', { className: 'muted' }, t('nothing')));
}

/**
 * Edit the main navigation menu.
 * @returns {object} React element.
 */
export function MenuScreen() {
  const [name, setName] = useState('primary');
  const info = useLoad(() => api.get('/api/theme-editor'));
  const { data } = useLoad(() => api.get('/api/menu?name=' + encodeURIComponent(name)), [name]);
  const pages = useLoad(() => api.get('/api/posts?type=page'));
  const [items, setItems] = useState(null);
  const [toast, flash] = useToast();
  useEffect(() => { if (data) setItems(data); }, [data]);
  if (!items) return h('p', null, t('loading'));
  const menus = (info.data && info.data.menus) || { primary: 'Primary' };
  /** Change one field of an item in the list. */
  const set = (i, patch) => setItems(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  /** Move item i up (d = -1) or down (d = 1). */
  const move = (i, d) => { const a = [...items]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; setItems(a); };
  /** Send the form values to the server and show a message. */
  const save = async () => { try { setItems(await api.put('/api/menu?name=' + encodeURIComponent(name), items)); flash(t('saved')); } catch (e) { flash(e.message, true); } };
  return h('div', { className: 'panel' },
    Object.keys(menus).length > 1 && h(Field, { label: t('menuLocation') }, h('select', { value: name, onChange: (e) => { setItems(null); setName(e.target.value); } }, Object.entries(menus).map(([k, v]) => h('option', { key: k, value: k }, v)))),
    items.map((it, i) => h('div', { key: i, className: 'row' }, h(Input, { value: it.label, onChange: (v) => set(i, { label: v }), placeholder: t('label') }), h(Input, { value: it.url, dir: 'ltr', onChange: (v) => set(i, { url: v }), placeholder: t('url') }),
      h(Button, { variant: 'ghost', onClick: () => move(i, -1) }, '▲'), h(Button, { variant: 'ghost', onClick: () => move(i, 1) }, '▼'), h(Button, { variant: 'ghost', onClick: () => setItems(items.filter((_, j) => j !== i)) }, '🗑'))),
    h('div', { className: 'bar' }, h(Button, { onClick: () => setItems([...items, { label: '', url: '/' }]) }, '+ ' + t('add')),
      h('select', { value: '', onChange: (e) => { const p = (pages.data?.items || []).find((x) => x.id === e.target.value); if (p) setItems([...items, { label: p.title, url: p.url || '/' + p.slug }]); } }, h('option', { value: '' }, `+ ${t('pages')}`), (pages.data?.items || []).map((p) => h('option', { key: p.id, value: p.id }, p.title))),
      h(Button, { variant: 'primary', onClick: save }, t('save'))),
    h(Toast, { msg: toast }));
}

/**
 * Pick the active theme and customize its colors and fonts.
 * @returns {object} React element.
 */
export function Appearance() {
  const { data, reload } = useLoad(() => api.get('/api/themes'));
  const [vals, setVals] = useState({});
  const [adv, setAdv] = useState({ ok: false, pw: '' });
  const [toast, flash] = useToast();
  useEffect(() => { if (data) setVals(data.saved[data.active] || {}); }, [data && data.active]);
  if (!data) return h('p', null, t('loading'));
  const active = data.themes.find((x) => x.id === data.active);
  /** Turn the advanced (server code) mode of the active theme on or off; needs the password. */
  const setAdvanced = async (enabled) => {
    if (enabled && !adv.ok) { flash(t('advancedUnderstand'), true); return; }
    try { await api.post('/api/themes/advanced', { id: active.id, enabled, understand: !!adv.ok, password: adv.pw }); setAdv({ ok: false, pw: '' }); flash(t('saved')); reload(); } catch (e) { flash(e.message, true); }
  };
  /** Choose the content security policy of the active theme. */
  const setCsp = async (mode) => { try { await api.post('/api/themes/csp', { id: active.id, mode }); flash(t('saved')); reload(); } catch (e) { flash(e.message, true); } };
  /** Switch the site to this theme. */
  const activate = async (id) => { await api.post('/api/themes/activate', { id }); reload(); };
  /** Send the form values to the server and show a message. */
  const save = async () => { try { await api.put('/api/themes/settings', { id: data.active, values: vals }); flash(t('saved')); reload(); } catch (e) { flash(e.message, true); } };
  return h('div', null,
    h('div', { className: 'cards' }, data.themes.map((th) => h('div', { key: th.id, className: 'panel' + (th.id === data.active ? ' active' : '') }, h('h3', null, th.name), h('p', { className: 'muted' }, th.description), th.parent && h('small', null, `↳ ${th.parent}`),
      h('div', { className: 'bar' }, th.id === data.active ? h('span', { className: 'badge published' }, t('active')) : h(Button, { variant: 'primary', onClick: () => activate(th.id) }, t('activate')))))),
    active && active.settings.length > 0 && h('div', { className: 'panel' }, h('h3', null, t('customize')),
      active.settings.map((s) => h(Field, { key: s.key, label: s.label }, s.type === 'color' ? h('input', { type: 'color', value: vals[s.key] || s.default, onChange: (e) => setVals({ ...vals, [s.key]: e.target.value }) })
        : s.type === 'select' ? h('select', { value: vals[s.key] || s.default, onChange: (e) => setVals({ ...vals, [s.key]: e.target.value }) }, s.options.map((o) => h('option', { key: o, value: o }, o)))
          : h('input', { value: vals[s.key] || s.default, onChange: (e) => setVals({ ...vals, [s.key]: e.target.value }) }))),
      h(Button, { variant: 'primary', onClick: save }, t('save'))),
    active && active.kind === 'templates' && h('div', { className: 'panel' }, h('h3', null, t('csp')), h('p', { className: 'muted' }, t('cspHint')),
      h('select', { value: active.csp === 'inline' ? 'inline' : 'strict', onChange: (e) => setCsp(e.target.value) }, h('option', { value: 'strict' }, t('cspStrict')), h('option', { value: 'inline' }, t('cspInline')))),
    active && active.kind === 'templates' && active.hasServerCode && h('div', { className: 'panel' }, h('h3', null, t('advancedMode')), h('p', { className: 'warn' }, '⚠ ' + t('advancedWarn')),
      h('span', { className: 'badge ' + (active.advanced ? 'pending' : 'published') }, active.advanced ? t('serverCode') : '—'),
      !active.advanced && h(Check, { label: t('advancedUnderstand'), checked: adv.ok, onChange: (v) => setAdv({ ...adv, ok: v }) }),
      h(Input, { label: t('advancedNeedsPassword'), type: 'password', value: adv.pw, autoComplete: 'current-password', onChange: (v) => setAdv({ ...adv, pw: v }) }),
      h(Button, { variant: active.advanced ? 'default' : 'primary', onClick: () => setAdvanced(!active.advanced) }, active.advanced ? t('deactivate') : t('activate'))),
    h(Toast, { msg: toast }));
}

/**
 * Turn plugins on and off.
 * @returns {object} React element.
 */
export function Plugins() {
  const { data, reload } = useLoad(() => api.get('/api/plugins'));
  const [toast, flash] = useToast();
  /** Turn the plugin on or off. */
  const toggle = async (p) => { try { await api.post(`/api/plugins/${p.id}/toggle`, { active: !p.active }); reload(); } catch (e) { flash(e.message, true); } };
  return h('div', null, (data || []).map((p) => h('div', { key: p.id, className: 'panel' }, h('h3', null, p.name, ' ', h('small', { className: 'muted' }, 'v' + p.version)), h('p', null, p.description),
    h('div', { className: 'bar' }, h(Button, { variant: p.active ? 'default' : 'primary', onClick: () => toggle(p) }, p.active ? t('deactivate') : t('activate')), p.active && p.adminUrl && h('a', { href: p.adminUrl, target: '_blank', rel: 'noopener' }, t('pluginMessages'))))),
    data && !data.length && h('p', { className: 'muted' }, t('nothing')), h(Toast, { msg: toast }));
}

/**
 * User management (add users, change role or password, delete).
 * @param {{user:object}} p Props with the current user.
 * @returns {object} React element.
 */
export function Users({ user }) {
  const { data, reload } = useLoad(() => api.get('/api/users'));
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'author' });
  const [toast, flash] = useToast();
  const roles = ['admin', 'editor', 'author', 'contributor', 'subscriber'];
  /** The translated name of a role. */
  const roleLabel = (r) => t(r === 'author' ? 'authorRole' : r);
  /** Create the item from the form fields. */
  const add = async () => { try { await api.post('/api/users', form); setForm({ name: '', email: '', password: '', role: 'author' }); reload(); flash(t('createdOk')); } catch (e) { flash(e.message, true); } };
  /** Change the role of a user. */
  const setRole = async (u, role) => { try { await api.put('/api/users/' + u.id, { role }); reload(); } catch (e) { flash(e.message, true); } };
  /** Ask for a new password and set it for the user (this logs the user out everywhere). */
  const setPass = async (u) => { const p = prompt(t('newPassword')); if (p) try { await api.put('/api/users/' + u.id, { password: p }); flash(t('saved')); } catch (e) { flash(e.message, true); } };
  /** Delete the item after the user confirms. */
  const del = async (u) => { if (confirm(t('confirmDelete'))) try { await api.del('/api/users/' + u.id); reload(); } catch (e) { flash(e.message, true); } };
  return h('div', null,
    h('div', { className: 'panel' }, h('div', { className: 'row wrap' }, h(Input, { value: form.name, onChange: (v) => setForm({ ...form, name: v }), placeholder: t('name') }), h(Input, { value: form.email, dir: 'ltr', onChange: (v) => setForm({ ...form, email: v }), placeholder: t('email') }),
      h(Input, { value: form.password, type: 'password', onChange: (v) => setForm({ ...form, password: v }), placeholder: t('password'), autoComplete: 'new-password' }),
      h('select', { value: form.role, onChange: (e) => setForm({ ...form, role: e.target.value }) }, roles.map((r) => h('option', { key: r, value: r }, roleLabel(r)))), h(Button, { variant: 'primary', onClick: add }, t('add')))),
    h('div', { className: 'table-wrap' }, h('table', null, h('thead', null, h('tr', null, h('th', null, t('name')), h('th', null, t('email')), h('th', null, t('role')), h('th', null, ''))),
      h('tbody', null, (data || []).map((u) => h('tr', { key: u.id }, h('td', null, u.name), h('td', { dir: 'ltr' }, u.email),
        h('td', null, h('select', { value: u.role, onChange: (e) => setRole(u, e.target.value) }, roles.map((r) => h('option', { key: r, value: r }, roleLabel(r))))),
        h('td', { className: 'nowrap' }, h(Button, { variant: 'ghost', onClick: () => setPass(u) }, t('changePassword')), u.id !== user.id && h(Button, { variant: 'ghost', onClick: () => del(u) }, t('delete')))))))), h(Toast, { msg: toast }));
}

/**
 * Site settings and the password change form for the current user.
 * @param {{user:object}} p Props with the current user.
 * @returns {object} React element.
 */
export function Settings({ user }) {
  const { data } = useLoad(() => api.get('/api/settings'));
  const pages = useLoad(() => api.get('/api/posts?type=page'));
  const [s, setS] = useState(null);
  const [pw, setPw] = useState({ current: '', next: '' });
  const [mfaOn, setMfaOn] = useState(!!user.mfa);
  const [mfa, setMfa] = useState({ password: '', code: '', setup: null, codes: null });
  const [toast, flash] = useToast();
  useEffect(() => { if (data) setS(data); }, [data]);
  if (!s) return h('p', null, t('loading'));
  const isAdmin = user.role === 'admin';
  /** Make a setter for one field of the form. */
  const u = (k) => (v) => setS({ ...s, [k]: v });
  /** Send the form values to the server and show a message. */
  const save = async () => { try { await api.put('/api/settings', s); flash(t('saved')); } catch (e) { flash(e.message, true); } };
  /** Change the password of the current user. */
  const changePw = async () => { try { await api.post('/api/auth/password', pw); setPw({ current: '', next: '' }); flash(t('saved')); } catch (e) { flash(e.message, true); } };
  /** Start two-step login setup (needs the password). */
  const mfaStart = async () => { try { const r = await api.post('/api/auth/mfa/setup', { password: mfa.password }); setMfa({ ...mfa, setup: r, password: '' }); } catch (e) { flash(e.message, true); } };
  /** Confirm the setup with a code from the app. */
  const mfaConfirm = async () => { try { const r = await api.post('/api/auth/mfa/enable', { code: mfa.code }); setMfaOn(true); setMfa({ password: '', code: '', setup: null, codes: r.recoveryCodes }); } catch (e) { flash(e.message, true); } };
  /** Turn two-step login off (needs password and a code). */
  const mfaOff = async () => { try { await api.post('/api/auth/mfa/disable', { password: mfa.password, code: mfa.code }); setMfaOn(false); setMfa({ password: '', code: '', setup: null, codes: null }); flash(t('saved')); } catch (e) { flash(e.message, true); } };
  return h('div', null,
    isAdmin && h('div', { className: 'panel' },
      h(Input, { label: t('siteTitle'), value: s.siteTitle, onChange: u('siteTitle') }), h(Input, { label: t('tagline'), value: s.tagline, onChange: u('tagline') }),
      h(Field, { label: t('language') }, h('select', { value: s.language, onChange: (e) => u('language')(e.target.value) }, h('option', { value: 'ar' }, 'العربية'), h('option', { value: 'en' }, 'English'))),
      h(Field, { label: t('homePage') }, h('select', { value: s.homePageId || '', onChange: (e) => u('homePageId')(e.target.value) }, h('option', { value: '' }, t('latestPosts')), (pages.data?.items || []).map((p) => h('option', { key: p.id, value: p.id }, p.title)))),
      h(Input, { label: t('postsPerPage'), type: 'number', value: s.postsPerPage, onChange: u('postsPerPage') }), h(Input, { label: t('maxUpload'), type: 'number', value: s.maxUploadMB, onChange: u('maxUploadMB') }),
      h(Input, { label: t('siteUrl'), value: s.siteUrl, dir: 'ltr', onChange: u('siteUrl') }), h(Input, { label: t('footerText'), value: s.footerText, onChange: u('footerText') }),
      h(Check, { label: t('commentsEnabled'), checked: s.commentsEnabled, onChange: u('commentsEnabled') }), h(Check, { label: t('commentsAutoApprove'), checked: s.commentsAutoApprove, onChange: u('commentsAutoApprove') }),
      h('div', { className: 'bar' }, h(Button, { variant: 'primary', onClick: save }, t('save')))),
    h('div', { className: 'panel' }, h('h3', null, t('changePassword')), h(Input, { label: t('currentPassword'), type: 'password', value: pw.current, onChange: (v) => setPw({ ...pw, current: v }), autoComplete: 'current-password' }),
      h(Input, { label: t('newPassword'), type: 'password', value: pw.next, onChange: (v) => setPw({ ...pw, next: v }), autoComplete: 'new-password' }), h(Button, { variant: 'primary', onClick: changePw }, t('save'))),
    h('div', { className: 'panel' }, h('h3', null, t('mfaTitle')),
      mfa.codes && h('div', null, h('p', null, t('mfaSaveCodes')), h('pre', { dir: 'ltr' }, mfa.codes.join('\n'))),
      !mfaOn && !mfa.setup && h('div', null, h(Input, { label: t('currentPassword'), type: 'password', value: mfa.password, onChange: (v) => setMfa({ ...mfa, password: v }), autoComplete: 'current-password' }), h(Button, { variant: 'primary', onClick: mfaStart }, t('mfaTurnOn'))),
      !mfaOn && mfa.setup && h('div', null, h('p', null, t('mfaScan')), h('pre', { dir: 'ltr' }, mfa.setup.secret), h('small', { dir: 'ltr' }, mfa.setup.uri),
        h(Input, { label: t('mfaCode'), value: mfa.code, onChange: (v) => setMfa({ ...mfa, code: v }), dir: 'ltr', autoComplete: 'one-time-code' }), h(Button, { variant: 'primary', onClick: mfaConfirm }, t('mfaConfirm'))),
      mfaOn && h('div', null, h('p', null, t('mfaIsOn')), h(Input, { label: t('currentPassword'), type: 'password', value: mfa.password, onChange: (v) => setMfa({ ...mfa, password: v }), autoComplete: 'current-password' }),
        h(Input, { label: t('mfaCode'), value: mfa.code, onChange: (v) => setMfa({ ...mfa, code: v }), dir: 'ltr', autoComplete: 'one-time-code' }), h(Button, { onClick: mfaOff }, t('mfaTurnOff')))),
    h(Toast, { msg: toast }));
}

/**
 * Tools: system health, export and import.
 * @returns {object} React element.
 */
export function Tools() {
  const { data } = useLoad(() => api.get('/api/tools/health'));
  const [toast, flash] = useToast();
  /** Read the chosen export file and import it. */
  const imp = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try { const r = await api.post('/api/tools/import', JSON.parse(await f.text())); flash(`${t('imported')} ${r.added} ${t('items')}`); } catch (x) { flash(x.message, true); }
    e.target.value = '';
  };
  return h('div', null,
    h('div', { className: 'panel' }, h('h3', null, t('exportData')), h('a', { className: 'btn primary', href: '/api/tools/export', download: true }, '⬇ JSON'), h('p', { className: 'muted' }, t('backupNote'))),
    h('div', { className: 'panel' }, h('h3', null, t('importData')), h('input', { type: 'file', accept: '.json,application/json', onChange: imp })),
    h('div', { className: 'panel' }, h('h3', null, t('health')), data ? h('table', null, h('tbody', null, Object.entries(data).map(([k, v]) => h('tr', { key: k }, h('td', null, k), h('td', { dir: 'ltr' }, Array.isArray(v) ? v.join(', ') || '-' : String(v)))))) : h('p', null, t('loading'))),
    h(Toast, { msg: toast }));
}
