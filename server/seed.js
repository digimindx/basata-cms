// First-run content: default settings, a menu and (optionally) a welcome post and a contact page.
import { slugify, nowIso } from './lib/util.js';

/**
 * Fill an empty store with the default settings and menu.
 * @param {import('./lib/store.js').Store} s The store.
 * @param {{title?:string, tagline?:string, language?:string, siteUrl?:string, sample?:boolean}} [o] Site title, tagline, language ("ar" or "en"), public address and whether to add sample content.
 */
export function seedSite(s, o = {}) {
  const ar = o.language !== 'en';
  s.setSettings({
    seeded: true, theme: 'classic', language: ar ? 'ar' : 'en', siteTitle: o.title || (ar ? 'موقعي' : 'My site'), tagline: o.tagline ?? (ar ? 'موقع جديد بنظام بساطة' : 'A new site on Basata'),
    siteUrl: o.siteUrl || '', postsPerPage: 10, commentsEnabled: true, activePlugins: ['reading-time', 'contact-form'],
  });
  s.setMenu('primary', ar ? [{ label: 'الرئيسية', url: '/' }, { label: 'اتصل بنا', url: '/contact' }] : [{ label: 'Home', url: '/' }, { label: 'Contact', url: '/contact' }]);
  if (o.sample === false) return;
  const now = nowIso();
  const base = { status: 'published', publishedAt: now, authorId: null, categoryIds: [], tagIds: [] };
  const post = ar ? { title: 'أهلاً بك في بساطة', blocks: [{ type: 'heading', level: 2, text: 'بداية جديدة' }, { type: 'paragraph', text: 'هذا أول منشور على موقعك. ادخل إلى **لوحة التحكم** من الرابط /admin لتعديله أو كتابة منشور جديد.' }] }
    : { title: 'Welcome to Basata', blocks: [{ type: 'heading', level: 2, text: 'A fresh start' }, { type: 'paragraph', text: 'This is the first post on your site. Open the **admin panel** at /admin to edit it or write a new one.' }] };
  s.insert('posts', { type: 'post', slug: slugify(post.title), commentsOpen: true, excerpt: '', ...base, ...post });
  s.insert('posts', { type: 'page', title: ar ? 'اتصل بنا' : 'Contact', slug: 'contact', commentsOpen: false, ...base,
    blocks: [{ type: 'paragraph', text: ar ? 'يسعدنا سماع رأيك. اترك رسالتك:' : 'We would love to hear from you. Leave a message:' }, { type: 'paragraph', text: '[contact_form]' }] });
}
