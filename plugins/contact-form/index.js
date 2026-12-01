// Example plugin: a shortcode, a public route that receives the form, and a private page for admins.
import { esc, okString, isEmail, formatDate } from '../../server/lib/util.js';
import { RateLimiter } from '../../server/lib/auth.js';
import { readRaw } from '../../server/lib/http.js';

/**
 * Called once when the plugin is switched on.
 * @param {object} api The plugin api (hooks, addShortcode, addRoute, db, getSetting).
 * @returns {void}
 */
export function activate(api) {
  const limiter = new RateLimiter(5, 10 * 60 * 1000);
  /** True when the site language is Arabic. */
  const ar = () => api.getSetting('language', 'ar') === 'ar';

  api.addShortcode('contact_form', () => `<form class="cms-form cms-contact contact-form" method="post" action="/p/contact-form/send">
<div class="cms-hp" aria-hidden="true"><input name="website" tabindex="-1" autocomplete="off"></div>
<div class="cms-field"><label for="cf-name">${ar() ? 'الاسم' : 'Name'}</label><input id="cf-name" class="cms-input" name="name" required maxlength="80" autocomplete="name"></div>
<div class="cms-field"><label for="cf-email">${ar() ? 'البريد الإلكتروني' : 'Email'}</label><input id="cf-email" class="cms-input" name="email" type="email" required autocomplete="email"></div>
<div class="cms-field"><label for="cf-message">${ar() ? 'الرسالة' : 'Message'}</label><textarea id="cf-message" class="cms-input" name="message" rows="5" required maxlength="3000"></textarea></div>
<div class="cms-actions"><button type="submit" class="cms-button">${ar() ? 'إرسال' : 'Send'}</button></div></form>`)

  api.addRoute('POST', '/send', async (ctx) => {
    const f = Object.fromEntries(new URLSearchParams((await readRaw(ctx.req, 32 * 1024)).toString('utf8')));
    /** Send a small thank-you or error page. */
    const page = (m) => ctx.html(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:system-ui;text-align:center;padding:3em" dir="${ar() ? 'rtl' : 'ltr'}"><p>${esc(m)}</p><p><a href="/">${ar() ? 'الرئيسية' : 'Home'}</a></p>`);
    if (f.website) return page(ar() ? 'تم الإرسال.' : 'Sent.'); // bots fill the hidden field
    if (!limiter.hit(ctx.ip)) return page(ar() ? 'محاولات كثيرة. حاول لاحقاً.' : 'Too many tries. Please wait.');
    if (!okString(f.name, 80) || !isEmail(f.email) || !okString(f.message, 3000)) return page(ar() ? 'تأكد من البيانات.' : 'Please check your details.');
    api.db.insert({ name: f.name.trim(), email: f.email.trim(), message: f.message.trim() });
    page(ar() ? 'شكراً، وصلتنا رسالتك.' : 'Thanks, we got your message.');
  });

  api.addRoute('GET', '/messages', async (ctx) => {
    if (!ctx.user || !['admin', 'editor'].includes(ctx.user.role)) return ctx.text('Forbidden', 'text/plain', 403);
    const rows = api.db.all().slice().reverse().map((m) => `<tr><td>${esc(formatDate(m.createdAt, 'en'))}</td><td>${esc(m.name)}</td><td>${esc(m.email)}</td><td style="white-space:pre-wrap">${esc(m.message)}</td></tr>`).join('');
    ctx.html(`<!doctype html><meta charset="utf-8"><body style="font-family:system-ui;padding:1em"><h2>Messages</h2><table border="1" cellpadding="6" style="border-collapse:collapse"><tr><th>Date</th><th>Name</th><th>Email</th><th>Message</th></tr>${rows || '<tr><td colspan=4>None yet</td></tr>'}</table>`);
  });
}
