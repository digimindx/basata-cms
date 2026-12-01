// Content rules: publishing state, revisions, cleaning post input and building API views.
import { slugify, uniqueSlug, excerpt, nowIso } from './lib/util.js';
import { sanitizeBlocks, blocksToText } from './lib/markup.js';
import { hashPassword } from './lib/auth.js';

/** Page slugs that clash with built-in routes. */
export const RESERVED_SLUGS = ['admin', 'api', 'uploads', 'theme', 'post', 'category', 'tag', 'search', 'feed.xml', 'sitemap.xml', 'robots.txt', 'comment', 'unlock', 'p'];
export const STATUSES = ['draft', 'pending', 'published', 'scheduled', 'trash'];

/**
 * Is this post visible to the public right now? Scheduled posts become visible when their time passes.
 * @param {object} post The post or page.
 * @param {number} [now] Time in ms (for tests).
 * @returns {boolean} True when public.
 */
export function isPublic(post, now = Date.now()) {
  if (post.status === 'published') return true;
  return post.status === 'scheduled' && !!post.publishAt && new Date(post.publishAt).getTime() <= now;
}

/**
 * The date a post shows publicly (publish date, else creation date).
 * @param {object} post The post.
 * @returns {string} ISO date.
 */
export function postDate(post) {
  return post.publishAt || post.publishedAt || post.createdAt;
}

/**
 * Public posts or pages, newest first.
 * @param {import('./lib/store.js').Store} store The database.
 * @param {{type?:string, termId?:string, q?:string}} [opt] Filter by type, category/tag id, or search text.
 * @returns {object[]} Matching posts.
 */
export function publicPosts(store, opt = {}) {
  const type = opt.type || 'post';
  const q = (opt.q || '').trim().toLowerCase();
  return store.all('posts')
    .filter((p) => p.type === type && isPublic(p))
    .filter((p) => !opt.termId || (p.categoryIds || []).includes(opt.termId) || (p.tagIds || []).includes(opt.termId))
    .filter((p) => !q || `${p.title} ${p.passwordHash ? '' : blocksToText(p.blocks)}`.toLowerCase().includes(q))
    .sort((a, b) => new Date(postDate(b)) - new Date(postDate(a)));
}

/**
 * Public url path of a post or page. A child page lives under its parent: /parent/child.
 * @param {import('./lib/store.js').Store} store The database.
 * @param {object} post The post or page.
 * @returns {string} Path starting with a slash.
 */
export function postPath(store, post) {
  if (post.type !== 'page') return `/post/${post.slug}`;
  const parent = post.parentId ? store.get('posts', post.parentId) : null;
  return parent && parent.type === 'page' ? `/${parent.slug}/${post.slug}` : `/${post.slug}`;
}

/**
 * Public posts attached to a page, newest first.
 * @param {import('./lib/store.js').Store} store The database.
 * @param {string} pageId The page id.
 * @returns {object[]} Posts.
 */
export function postsOfPage(store, pageId) {
  return publicPosts(store).filter((p) => p.pageId === pageId);
}

/**
 * Copy the current content of a post into its revision list (keeps the last 20).
 * @param {object} post The post before it is changed.
 * @param {string} userId Who is changing it.
 */
export function pushRevision(post, userId) {
  post.revisions = post.revisions || [];
  post.revisions.push({ title: post.title, blocks: post.blocks, excerpt: post.excerpt, at: nowIso(), by: userId });
  if (post.revisions.length > 20) post.revisions.splice(0, post.revisions.length - 20);
}

/**
 * Validate and clean the data sent from the editor. Returns only fields that may be stored.
 * @param {object} input Untrusted request body.
 * @param {import('./lib/store.js').Store} store The database (used to check terms and media ids).
 * @param {{id:string, role:string}} user The author making the change.
 * @param {object|null} existing The post being edited, or null for a new one.
 * @returns {object} Clean fields (title, blocks, status, slug...).
 * @throws {Error} When the title is missing or the status is invalid.
 */
export function cleanPostInput(input, store, user, existing) {
  const out = {};
  if ('title' in input || !existing) {
    const t = String(input.title || '').trim().slice(0, 200);
    if (!t) throw new Error('Title is required');
    out.title = t;
  }
  if ('blocks' in input) out.blocks = sanitizeBlocks(input.blocks);
  if ('excerpt' in input) out.excerpt = String(input.excerpt || '').slice(0, 500);
  if ('seoTitle' in input) out.seoTitle = String(input.seoTitle || '').slice(0, 120);
  if ('seoDescription' in input) out.seoDescription = String(input.seoDescription || '').slice(0, 300);
  if ('commentsOpen' in input) out.commentsOpen = !!input.commentsOpen;
  if ('featuredMediaId' in input) out.featuredMediaId = store.get('media', input.featuredMediaId) ? input.featuredMediaId : null;
  /** Keep only the ids that exist as terms of the given kind. */
  const ids = (list, kind) => (Array.isArray(list) ? list : []).filter((id) => store.find('terms', (t) => t.id === id && t.kind === kind));
  if ('categoryIds' in input) out.categoryIds = ids(input.categoryIds, 'category');
  if ('tagIds' in input) out.tagIds = ids(input.tagIds, 'tag');
  if ('template' in input) out.template = /^[a-z0-9-]{1,40}$/.test(String(input.template || '')) ? String(input.template) : '';
  if ('fields' in input) {
    const f = {};
    if (input.fields && typeof input.fields === 'object' && !Array.isArray(input.fields)) {
      for (const [k, v] of Object.entries(input.fields).slice(0, 80)) {
        if (/^[a-z0-9_]{1,40}$/.test(k) && (typeof v === 'string' || typeof v === 'number')) f[k] = String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, 2000);
      }
    }
    out.fields = f;
  }
  if ('password' in input) out.passwordHash = input.password ? hashPassword(String(input.password)) : null;
  if ('status' in input) {
    if (!STATUSES.includes(input.status)) throw new Error('Invalid status');
    out.status = input.status;
    // Contributors cannot publish; their posts wait for review.
    if (['published', 'scheduled'].includes(out.status) && user.role === 'contributor') out.status = 'pending';
  }
  if ('publishAt' in input) {
    const d = input.publishAt ? new Date(input.publishAt) : null;
    if (d && isNaN(d)) throw new Error('Invalid publish date');
    out.publishAt = d ? d.toISOString() : null;
  }
  if (out.status === 'scheduled' && !(out.publishAt || existing?.publishAt)) throw new Error('Scheduled posts need a publish date');
  if (out.status === 'published' && !(existing?.publishedAt)) out.publishedAt = nowIso();
  const type = existing?.type || (input.type === 'page' ? 'page' : 'post');
  if (!existing) out.type = type;
  if ('pageId' in input && type === 'post') {
    if (input.pageId && !store.find('posts', (p) => p.id === input.pageId && p.type === 'page')) throw new Error('Page not found');
    out.pageId = input.pageId || null;
  }
  if ('parentId' in input && type === 'page') {
    const pid = input.parentId || null;
    if (pid) {
      const parent = store.get('posts', pid);
      if (!parent || parent.type !== 'page') throw new Error('Parent page not found');
      if (existing && pid === existing.id) throw new Error('A page cannot be its own parent');
      if (parent.parentId) throw new Error('Only two levels are allowed: the parent is already a child page');
      if (existing && store.all('posts').some((p) => p.type === 'page' && p.parentId === existing.id)) throw new Error('This page has child pages, so it cannot become a child');
    }
    out.parentId = pid;
  }
  if ('slug' in input || !existing) {
    if (RESERVED_SLUGS.includes(slugify(input.slug || out.title || existing?.title)) && type === 'page') throw new Error('This slug is reserved');
    const base = slugify(input.slug || out.title || existing?.title);
    out.slug = uniqueSlug(base, (s) => store.all('posts').some((p) => p.type === type && p.slug === s && p.id !== existing?.id));
  }
  return out;
}

/**
 * Build the JSON shape the admin panel and public REST API receive for a post.
 * @param {import('./lib/store.js').Store} store The database.
 * @param {object} post The stored post.
 * @param {boolean} [full] Include blocks and revisions (editor) or not (lists).
 * @returns {object} The view.
 */
export function postView(store, post, full = false) {
  const author = store.get('users', post.authorId);
  const view = {
    id: post.id, type: post.type, title: post.title, slug: post.slug, status: post.status, excerpt: post.excerpt || '',
    publishAt: post.publishAt || null, publishedAt: post.publishedAt || null, createdAt: post.createdAt, updatedAt: post.updatedAt || null,
    authorId: post.authorId, authorName: author?.name || '',
    template: post.template || '', fields: post.fields || {}, pageId: post.pageId || null, parentId: post.parentId || null, url: postPath(store, post),
    categoryIds: post.categoryIds || [], tagIds: post.tagIds || [], featuredMediaId: post.featuredMediaId || null,
    commentsOpen: post.commentsOpen !== false, hasPassword: !!post.passwordHash,
    summary: excerpt(post.excerpt || blocksToText(post.blocks), 140),
  };
  if (full) {
    view.blocks = post.blocks || [];
    view.seoTitle = post.seoTitle || '';
    view.seoDescription = post.seoDescription || '';
    view.revisions = (post.revisions || []).map((r, i) => ({ index: i, title: r.title, at: r.at, by: r.by }));
  }
  return view;
}
