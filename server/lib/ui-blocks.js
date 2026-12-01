// HTML for the pieces the CMS draws itself inside theme pages: the comment list and form, and the password form.
// The markup is self-contained (classes starting with cms-) so every theme looks right without its own CSS.
import { esc } from './util.js';

/**
 * The comment list and the comment form.
 * @param {{lang:string, postId:string, comments:object[], commentsOpen:boolean, sent?:string}} d Data.
 * @returns {string} HTML for the whole comments section, or an empty string when there is nothing to show.
 */
export function commentsHtml(d) {
  const ar = d.lang === 'ar';
  const notes = { ok: ar ? 'تم نشر تعليقك.' : 'Your comment was posted.', pending: ar ? 'شكراً. تعليقك ينتظر المراجعة.' : 'Thanks. Your comment is waiting for review.', invalid: ar ? 'تأكد من الاسم والتعليق.' : 'Please check name and comment.', slow: ar ? 'محاولات كثيرة، انتظر قليلاً.' : 'Too many attempts, wait a bit.' };
  const comments = d.comments || [];
  if (!d.commentsOpen && !comments.length) return '';
  const list = comments.length ? `<ol class="cms-comment-list">${comments.map((c) => `<li class="cms-comment"><div class="cms-comment-meta"><strong class="cms-comment-name">${esc(c.name)}</strong><span class="cms-comment-date">${esc(c.dateText || c.date_text || '')}</span></div><p class="cms-comment-text">${esc(c.text).replace(/\n/g, '<br>')}</p></li>`).join('')}</ol>` : '';
  /** Element id for one field of this form. */
  const id = (s) => 'cms-c-' + String(d.postId || '').replace(/[^a-zA-Z0-9_-]/g, '') + '-' + s;
  const form = d.commentsOpen ? `<form method="post" action="/comment" class="cms-form cms-comment-form">
<input type="hidden" name="postId" value="${esc(d.postId)}">
<div class="cms-hp" aria-hidden="true"><input name="website" tabindex="-1" autocomplete="off"></div>
<div class="cms-field"><label for="${id('name')}">${ar ? 'الاسم' : 'Name'}</label><input id="${id('name')}" class="cms-input" name="name" required maxlength="80" autocomplete="name"></div>
<div class="cms-field"><label for="${id('email')}">${ar ? 'البريد الإلكتروني (اختياري)' : 'Email (optional)'}</label><input id="${id('email')}" class="cms-input" name="email" type="email" autocomplete="email"></div>
<div class="cms-field"><label for="${id('text')}">${ar ? 'تعليقك' : 'Comment'}</label><textarea id="${id('text')}" class="cms-input" name="text" required maxlength="3000" rows="5"></textarea></div>
<div class="cms-actions"><button type="submit" class="cms-button">${ar ? 'إرسال' : 'Send'}</button></div>
</form>` : '';
  const note = d.sent && notes[d.sent] ? `<p class="cms-notice" role="status">${notes[d.sent]}</p>` : '';
  return `<section id="comments" class="cms-comments"><h3 class="cms-comments-title">${ar ? 'التعليقات' : 'Comments'}</h3>${note}${list}${form}</section>`;
}

/**
 * The password form for protected content.
 * @param {{id:string}} post The post or page.
 * @param {string} lang Site language.
 * @returns {string} HTML form.
 */
export function lockHtml(post, lang) {
  const ar = lang === 'ar';
  const id = 'cms-lock-' + String(post.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
  return `<form class="cms-form cms-lock" method="post" action="/unlock/${esc(post.id)}"><p class="cms-lock-text">${ar ? 'هذا المحتوى محمي بكلمة مرور.' : 'This content is password protected.'}</p><div class="cms-field"><label for="${id}">${ar ? 'كلمة المرور' : 'Password'}</label><input id="${id}" class="cms-input" type="password" name="password" required autocomplete="current-password"></div><div class="cms-actions"><button type="submit" class="cms-button">${ar ? 'فتح' : 'Open'}</button></div></form>`;
}
