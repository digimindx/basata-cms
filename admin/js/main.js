// App shell: checks the login, shows the sidebar, and switches screens by the #/hash in the address bar.
import { h, useState, useEffect } from './ui.js';
import { t, getLang, setLang, applyDir } from './i18n.js';
import { api } from './api.js';
import { AuthScreen, Dashboard, PostList, Terms, Comments, MenuScreen, Appearance, Plugins, Users, Settings, Tools } from './screens.js';
import { PostEditor } from './editor.js';
import { MediaScreen } from './media.js';
import { Builder } from './builder.js';

const NAV = [
  ['dashboard', '#/', '🏠', null], ['posts', '#/posts', '📝', 'edit_posts'], ['pages', '#/pages', '📄', 'edit_others_posts'], ['media', '#/media', '🖼', 'upload_files'], ['terms', '#/terms', '🏷', 'manage_terms'],
  ['comments', '#/comments', '💬', 'moderate_comments'], ['menu', '#/menu', '☰', 'manage_options'], ['appearance', '#/appearance', '🎨', 'manage_themes'], ['builder', '#/builder', '🧱', 'manage_themes'], ['plugins', '#/plugins', '🧩', 'manage_plugins'],
  ['users', '#/users', '👥', 'manage_users'], ['settings', '#/settings', '⚙', null], ['tools', '#/tools', '🛠', 'manage_options'],
];

/**
 * Hook: the current route, from the part of the url after "#".
 * @returns {[string[], (hash:string)=>void]} Route segments and a function to go to another hash.
 */
function useRoute() {
  /** Read the route segments from the url hash, for example "#/posts/abc" gives ["posts","abc"]. */
  const parse = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const [route, setRoute] = useState(parse());
  useEffect(() => {
    /** Update the route state when the hash changes. */
    const on = () => setRoute(parse());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return [route, (hash) => { location.hash = hash; }];
}

/**
 * Pick the screen for a route.
 * @param {{route:string[], user:object, caps:string[], nav:Function}} p Props.
 * @returns {object} React element.
 */
function Screen({ route, user, caps, nav }) {
  const [page, id] = route;
  /** True when the user has the capability, or when no capability is needed. */
  const ok = (c) => !c || caps.includes(c);
  switch (page || 'dashboard') {
    case 'dashboard': return h(Dashboard, { user });
    case 'posts': return !ok('edit_posts') ? null : id ? h(PostEditor, { key: id, id, type: 'post', user, nav }) : h(PostList, { type: 'post', nav });
    case 'pages': return !ok('edit_others_posts') ? null : id ? h(PostEditor, { key: id, id, type: 'page', user, nav }) : h(PostList, { type: 'page', nav });
    case 'media': return ok('upload_files') ? h(MediaScreen) : null;
    case 'terms': return ok('manage_terms') ? h(Terms) : null;
    case 'comments': return ok('moderate_comments') ? h(Comments) : null;
    case 'menu': return ok('manage_options') ? h(MenuScreen) : null;
    case 'appearance': return ok('manage_themes') ? h(Appearance) : null;
    case 'builder': return ok('manage_themes') ? h(Builder, { user }) : null;
    case 'plugins': return ok('manage_plugins') ? h(Plugins) : null;
    case 'users': return ok('manage_users') ? h(Users, { user }) : null;
    case 'settings': return h(Settings, { user });
    case 'tools': return ok('manage_options') ? h(Tools) : null;
    default: return h('p', null, '404');
  }
}

/**
 * The root component.
 * @returns {object} React element.
 */
function App() {
  const [auth, setAuth] = useState({ state: 'loading' });
  const [route, nav] = useRoute();
  const [, force] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  /** Ask the server who is logged in. Shows the login screen when nobody is. */
  const load = async () => {
    try { const me = await api.get('/api/auth/me'); setAuth({ state: 'in', user: me.user, caps: me.caps }); } catch {
      setAuth({ state: 'out' });
    }
  };
  useEffect(() => { load(); }, []);
  useEffect(() => setMenuOpen(false), [route.join('/')]);
  if (auth.state === 'loading') return h('p', { className: 'center' }, t('loading'));
  if (auth.state === 'out') return h(AuthScreen, { onDone: load });
  const cur = route[0] || 'dashboard';
  /** Log out on the server and show the login screen. */
  const logout = async () => { await api.post('/api/auth/logout'); setAuth({ state: 'out' }); };
  return h('div', { className: 'shell' },
    h('header', { className: 'topbar' }, h('button', { className: 'btn ghost burger', onClick: () => setMenuOpen(!menuOpen), 'aria-label': 'menu' }, '☰'), h('strong', null, t('app')),
      h('span', { className: 'grow' }), h('a', { href: '/', target: '_blank', rel: 'noopener' }, t('viewSite')),
      h('button', { className: 'btn ghost', onClick: () => { setLang(getLang() === 'ar' ? 'en' : 'ar'); force((x) => x + 1); } }, t('interfaceLang')),
      h('span', { className: 'muted' }, auth.user.name), h('button', { className: 'btn ghost', onClick: logout }, t('logout'))),
    h('div', { className: 'body' },
      h('nav', { className: 'side' + (menuOpen ? ' open' : '') }, NAV.filter(([, , , cap]) => !cap || auth.caps.includes(cap)).map(([key, href, icon]) => h('a', { key, href, className: cur === key || (key === 'dashboard' && !route[0]) ? 'on' : '' }, h('span', null, icon), ' ', t(key)))),
      h('main', null, h('h1', null, t(cur)), h(Screen, { route, user: auth.user, caps: auth.caps, nav }))));
}

applyDir();
ReactDOM.createRoot(document.getElementById('root')).render(h(App));
