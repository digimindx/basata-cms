// Server-side hooks. They run only after the site owner turns on Advanced mode for this theme.
// data(ctx, data, basata): return extra values for the template.
// afterRender(html, ctx, basata): return the final HTML.

/**
 * Add the latest three post titles and a greeting to the template data.
 * @param {object} ctx Request context.
 * @param {object} data Values the template already has.
 * @param {object} basata The Basata theme API.
 * @returns {object} Extra values.
 */
export function data(ctx, data, basata) {
  return { latest: basata.posts({ limit: 3 }), greeting: 'Hello from ' + basata.site.title };
}

/**
 * Add a comment at the end of every page.
 * @param {string} html The rendered page.
 * @returns {string} The page.
 */
export function afterRender(html) {
  return html + '\n<!-- rendered by theme.js -->';
}

export default { data, afterRender };
