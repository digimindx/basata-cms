// Tutorial plugin. Copy this folder to plugins/hello-box, then switch it on in Admin > Plugins.
import { esc } from '../../server/lib/util.js';

/**
 * Called once when the plugin is switched on.
 * @param {object} api The plugin api (hooks, addShortcode, addRoute, db, getSetting).
 * @returns {void}
 */
export function activate(api) {
  // 1) A shortcode: write [hello name="Sara"] inside a paragraph.
  api.addShortcode('hello', (attrs) => `<p class="hello-box">Hello, ${esc(attrs.name || 'friend')}!</p>`);

  // 2) A filter: change the HTML of every post before it is shown.
  api.hooks.addFilter('post.html', (html, post) => (post.type === 'post' ? `${html}\n<p class="hello-note">Thanks for reading.</p>` : html));

  // 3) An action: run code when something happens.
  api.hooks.addAction('comment.created', (post) => { console.log('New comment on', post.title); });

  // 4) A public route at /p/hello-box/visit that counts visits in the database.
  api.addRoute('GET', '/visit', (ctx) => {
    const row = api.db.all()[0];
    const next = (row ? row.count : 0) + 1;
    if (row) api.db.remove(row.id);
    api.db.insert({ count: next });
    ctx.json({ visits: next });
  });
}
