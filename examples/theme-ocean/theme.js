// Child theme: only the functions we want to change. Everything else comes from the parent (Classic).
import { esc } from '../../server/lib/util.js';

/**
 * The "page not found" content, replaced for this theme.
 * @param {object} d Data: site.
 * @returns {string} HTML.
 */
function notFound(d) {
  return `<div class="notfound"><h1>404</h1><p>${esc(d.site.title)}: this page sailed away.</p><p><a href="/">Home</a></p></div>`;
}

export default { notFound };
