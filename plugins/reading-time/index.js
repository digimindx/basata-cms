// Example plugin: a filter that changes the HTML of every post.
import { blocksToText } from '../../server/lib/markup.js';
import { readingMinutes } from '../../server/lib/util.js';

/**
 * Called once when the plugin is switched on.
 * @param {object} api The plugin api (hooks, addShortcode, addRoute, db, getSetting).
 * @returns {void}
 */
export function activate(api) {
  api.hooks.addFilter('post.html', (html, post) => {
    if (post.type !== 'post') return html;
    const min = readingMinutes(blocksToText(post.blocks));
    const ar = api.getSetting('language', 'ar') === 'ar';
    return `<p class="reading-time">${ar ? `وقت القراءة: ${min} دقيقة` : `Reading time: ${min} min`}</p>\n${html}`;
  });
}
