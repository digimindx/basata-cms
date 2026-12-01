// The install wizard (plain JavaScript, no libraries). Talks to /api/install/*.
const T = {
  ar: {
    title: 'تثبيت بساطة', sub: 'خمس خطوات بسيطة وموقعك يشتغل.', lang: 'English',
    s1: 'مرحباً', s2: 'قاعدة البيانات', s3: 'الموقع', s4: 'المدير', s5: 'التثبيت',
    req: 'فحص السيرفر', nodeOk: 'Node.js', sqliteOk: 'SQLite مدمج في Node', writable: 'مجلد البيانات قابل للكتابة', noSqlite: 'SQLite غير متاح في هذه النسخة من Node. اختر PostgreSQL أو حدّث Node.',
    token: 'رمز التثبيت', tokenHint: 'يظهر مرة واحدة في الشاشة (terminal) اللي شغّلت منها السيرفر. ده بيمنع أي حد غيرك من تثبيت الموقع.',
    dbTitle: 'اختر قاعدة البيانات', sqlite: 'SQLite (موصى به)', sqliteD: 'ملف واحد جوه مجلد data. مفيش سيرفر نثبّته. ممتاز لأغلب المواقع، حتى المواقع الكبيرة نسبياً.',
    pg: 'PostgreSQL', pgD: 'لو عندك سيرفر PostgreSQL جاهز، أو الموقع كبير وعايز نسخ احتياطي وإدارة احترافية.',
    file: 'اسم ملف القاعدة', host: 'السيرفر (host)', port: 'المنفذ (port)', dbname: 'اسم القاعدة', user: 'المستخدم', pass: 'كلمة المرور', ssl: 'التشفير (sslmode)',
    sslPrefer: 'prefer (يجرب التشفير)', sslDisable: 'disable (بدون تشفير)', sslRequire: 'require (تشفير إجباري)', sslFull: 'verify-full (تشفير وتحقق من الشهادة)',
    envDb: 'قاعدة البيانات اتحددت من متغيرات البيئة:', test: 'اختبر الاتصال', testing: 'جاري الاختبار...', connected: 'الاتصال شغال:', existing: 'القاعدة دي فيها موقع بساطة بالفعل. اختر قاعدة فاضية.',
    siteTitle: 'اسم الموقع', tagline: 'وصف قصير', siteUrl: 'عنوان الموقع على الإنترنت', siteUrlHint: 'مثال: https://example.com. بيُستخدم في الروابط وخريطة الموقع. تقدر تغيّره بعدين.', siteLang: 'لغة الموقع', sample: 'أضف محتوى تجريبي (منشور ترحيب وصفحة اتصل بنا)',
    adminName: 'اسمك', adminEmail: 'البريد الإلكتروني', adminPass: 'كلمة المرور', adminPass2: 'أعد كلمة المرور', passHint: 'اثنا عشر حرفاً على الأقل، ومن غير كلمات شائعة.',
    review: 'مراجعة قبل التثبيت', install: 'ثبّت الآن', installing: 'جاري التثبيت...', next: 'التالي', back: 'السابق',
    done: 'تم التثبيت', doneSub: 'موقعك جاهز. اتسجّل دخولك بالفعل.', openAdmin: 'افتح لوحة التحكم', openSite: 'افتح الموقع',
    keep: 'احتفظ بالنسخة الاحتياطية من مجلد data (فيه الإعدادات والرفع ومفتاح الجلسات).', mismatch: 'كلمتا المرور غير متطابقتين.', tooShort: 'كلمة المرور قصيرة.', fill: 'املأ الحقول المطلوبة.',
    rDb: 'قاعدة البيانات', rSite: 'الموقع', rAdmin: 'المدير', ar: 'العربية', en: 'English',
  },
  en: {
    title: 'Install Basata', sub: 'Five simple steps and your site is running.', lang: 'العربية',
    s1: 'Welcome', s2: 'Database', s3: 'Site', s4: 'Admin', s5: 'Install',
    req: 'Server check', nodeOk: 'Node.js', sqliteOk: 'SQLite built into Node', writable: 'Data folder is writable', noSqlite: 'SQLite is not available in this Node.js. Choose PostgreSQL or update Node.',
    token: 'Install token', tokenHint: 'Printed once in the terminal where you started the server. It stops anyone else from installing your site.',
    dbTitle: 'Choose a database', sqlite: 'SQLite (recommended)', sqliteD: 'One file inside the data folder. No server to install. Great for most sites, even fairly large ones.',
    pg: 'PostgreSQL', pgD: 'Use this if you already run a PostgreSQL server, or you want professional backups and administration.',
    file: 'Database file name', host: 'Server (host)', port: 'Port', dbname: 'Database name', user: 'User', pass: 'Password', ssl: 'Encryption (sslmode)',
    sslPrefer: 'prefer (try encryption)', sslDisable: 'disable (no encryption)', sslRequire: 'require (encryption required)', sslFull: 'verify-full (encryption and certificate check)',
    envDb: 'The database is set by environment variables:', test: 'Test connection', testing: 'Testing...', connected: 'Connected:', existing: 'This database already holds a Basata site. Choose an empty one.',
    siteTitle: 'Site title', tagline: 'Short tagline', siteUrl: 'Public address of the site', siteUrlHint: 'Example: https://example.com. Used for links and the sitemap. You can change it later.', siteLang: 'Site language', sample: 'Add sample content (a welcome post and a contact page)',
    adminName: 'Your name', adminEmail: 'Email', adminPass: 'Password', adminPass2: 'Repeat password', passHint: 'At least 12 characters, and not a common password.',
    review: 'Review before installing', install: 'Install now', installing: 'Installing...', next: 'Next', back: 'Back',
    done: 'Installed', doneSub: 'Your site is ready. You are already logged in.', openAdmin: 'Open the admin panel', openSite: 'Open the site',
    keep: 'Back up the data folder (it holds the settings, uploads and the session key).', mismatch: 'The two passwords do not match.', tooShort: 'The password is too short.', fill: 'Fill in the required fields.',
    rDb: 'Database', rSite: 'Site', rAdmin: 'Admin', ar: 'العربية', en: 'English',
  },
};
const state = { lang: (navigator.language || 'en').startsWith('ar') ? 'ar' : 'en', step: 1, status: null, token: '', db: { driver: 'sqlite', file: 'basata.sqlite', host: 'localhost', port: '5432', database: 'basata', user: 'basata', password: '', sslmode: 'prefer' }, site: { title: '', tagline: '', url: location.origin, language: '', sample: true }, admin: { name: '', email: '', password: '', password2: '' }, dbOk: false, msg: null, busy: false, result: null };
state.site.language = state.lang;
const root = document.getElementById('app');
/** Translate a key. @param {string} k Key. @returns {string} Text in the current language. */
const t = (k) => T[state.lang][k];

/**
 * Make an element.
 * @param {string} tag Tag name.
 * @param {object} [attrs] Attributes; "on*" keys are event handlers, "text" sets textContent.
 * @param {...(Node|string)} kids Children.
 * @returns {HTMLElement} The element.
 */
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'text') e.textContent = v;
    else if (k === 'class') e.className = v;
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c);
  return e;
}

/** A labelled input bound to state[obj][key]. */
function field(label, obj, key, opt = {}) {
  const input = el(opt.select ? 'select' : 'input', { type: opt.type || 'text', class: opt.ltr ? 'ltr' : '', autocomplete: opt.auto || 'off', placeholder: opt.ph || '' });
  if (opt.select) for (const [v, l] of opt.select) input.append(el('option', { value: v, text: l }));
  input.value = state[obj][key];
  input.addEventListener('input', () => { state[obj][key] = input.value; if (obj === 'db') state.dbOk = false; });
  return el('div', {}, el('label', { text: label }), input, opt.hint ? el('p', { class: 'hint', text: opt.hint }) : null);
}

/**
 * Call the install API.
 * @param {string} path Url.
 * @param {object} [body] JSON body for POST.
 * @returns {Promise<object>} Parsed JSON; throws Error with the server message.
 */
async function api(path, body) {
  const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'basata' }, body: JSON.stringify(body) } : {});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Error ' + r.status);
  return j;
}

/** The database part of the request body. */
const dbBody = () => (state.db.driver === 'sqlite' ? { driver: 'sqlite', file: state.db.file } : { driver: 'postgres', host: state.db.host, port: state.db.port, database: state.db.database, user: state.db.user, password: state.db.password, sslmode: state.db.sslmode });

/** Test the database connection. */
async function testDb() {
  state.busy = true; state.msg = { k: 'warn', text: t('testing') }; draw();
  try {
    const r = await api('/api/install/check-db', { token: state.token, db: dbBody() });
    state.dbOk = !r.existing;
    state.msg = r.existing ? { k: 'err', text: t('existing') } : { k: 'ok', text: `${t('connected')} ${r.version}` };
  } catch (e) { state.dbOk = false; state.msg = { k: 'err', text: e.message }; }
  state.busy = false; draw();
}

/** Run the installation. */
async function runInstall() {
  state.busy = true; state.msg = { k: 'warn', text: t('installing') }; draw();
  try {
    await api('/api/install/run', { token: state.token, db: dbBody(), site: state.site, admin: { name: state.admin.name, email: state.admin.email, password: state.admin.password } });
    state.result = true; state.msg = null;
  } catch (e) { state.msg = { k: 'err', text: e.message }; }
  state.busy = false; draw();
}

/** Check the current step and move on, or show what is missing. @param {number} dir 1 for next, -1 for back. */
function go(dir) {
  state.msg = null;
  if (dir > 0) {
    const s = state;
    if (s.step === 1 && (!s.token.trim() || !s.status.requirements.nodeOk || !s.status.requirements.writable)) { s.msg = { k: 'err', text: t('fill') }; return draw(); }
    if (s.step === 2 && !s.status.envDb && !s.dbOk) { s.msg = { k: 'err', text: t('test') }; return draw(); }
    if (s.step === 3 && !s.site.title.trim()) { s.msg = { k: 'err', text: t('fill') }; return draw(); }
    if (s.step === 4) {
      if (!s.admin.name.trim() || !/^\S+@\S+\.\S+$/.test(s.admin.email)) { s.msg = { k: 'err', text: t('fill') }; return draw(); }
      if (s.admin.password.length < (s.status.minPassword || 12)) { s.msg = { k: 'err', text: t('tooShort') }; return draw(); }
      if (s.admin.password !== s.admin.password2) { s.msg = { k: 'err', text: t('mismatch') }; return draw(); }
    }
  }
  state.step += dir; draw();
}

/** Draw the whole page for the current step. */
function draw() {
  document.documentElement.lang = state.lang;
  document.documentElement.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
  document.title = t('title');
  const s = state;
  const steps = el('ul', { class: 'steps' }, [1, 2, 3, 4, 5].map((n) => el('li', { class: n < s.step ? 'done' : n === s.step ? 'on' : '', title: t('s' + n) })));
  const kids = [el('button', { class: 'lang', onclick: () => { s.lang = s.lang === 'ar' ? 'en' : 'ar'; draw(); }, text: t('lang') }), el('h1', { text: 'Basata - ' + (s.lang === 'ar' ? 'بساطة' : 'Install') }), el('p', { class: 'sub', text: t('sub') })];
  if (s.result) {
    kids.push(el('h2', { text: t('done') }), el('p', { text: t('doneSub') }), el('p', { class: 'hint', text: t('keep') }),
      el('div', { class: 'btns' }, el('button', { onclick: () => { location.href = '/'; }, text: t('openSite') }), el('button', { class: 'primary', onclick: () => { location.href = '/admin/'; }, text: t('openAdmin') })));
    root.replaceChildren(...kids); return;
  }
  kids.push(steps, el('h2', { text: t('s' + s.step) }));
  if (s.step === 1) {
    const r = s.status.requirements;
    kids.push(el('p', { class: 'hint', text: t('req') }), el('ul', { class: 'req' },
      el('li', { class: r.nodeOk ? '' : 'bad', text: `${t('nodeOk')} ${r.node}` }),
      el('li', { class: r.sqlite ? '' : 'bad', text: t('sqliteOk') }),
      el('li', { class: r.writable ? '' : 'bad', text: `${t('writable')}: ${r.dataDir}` })));
    if (!r.sqlite) kids.push(el('div', { class: 'msg warn', text: t('noSqlite') }));
    kids.push(field(t('token'), 'self', 'token', { ltr: true, hint: t('tokenHint') }));
  }
  if (s.step === 2) {
    if (s.status.envDb) kids.push(el('div', { class: 'msg ok' }, t('envDb') + ' ', el('code', { text: s.status.envDb })));
    else {
      const pick = (d, title, desc) => el('label', { class: 'choice' + (s.db.driver === d ? ' sel' : '') }, el('b', { text: title }), el('span', { class: 'hint', text: desc }),
        el('input', { type: 'radio', name: 'drv', checked: s.db.driver === d, hidden: true, onchange: () => { s.db.driver = d; s.dbOk = false; s.msg = null; draw(); } }));
      kids.push(pick('sqlite', t('sqlite'), t('sqliteD')), pick('postgres', t('pg'), t('pgD')));
      if (s.db.driver === 'sqlite') kids.push(field(t('file'), 'db', 'file', { ltr: true }));
      else kids.push(el('div', { class: 'row' }, field(t('host'), 'db', 'host', { ltr: true }), field(t('port'), 'db', 'port', { ltr: true })), field(t('dbname'), 'db', 'database', { ltr: true }),
        el('div', { class: 'row' }, field(t('user'), 'db', 'user', { ltr: true }), field(t('pass'), 'db', 'password', { type: 'password', ltr: true, auto: 'new-password' })),
        field(t('ssl'), 'db', 'sslmode', { select: [['prefer', t('sslPrefer')], ['disable', t('sslDisable')], ['require', t('sslRequire')], ['verify-full', t('sslFull')]] }));
      kids.push(el('div', { class: 'btns' }, el('button', { disabled: s.busy, onclick: testDb, text: t('test') }), el('span')));
    }
  }
  if (s.step === 3) kids.push(field(t('siteTitle'), 'site', 'title'), field(t('tagline'), 'site', 'tagline'), field(t('siteUrl'), 'site', 'url', { ltr: true, hint: t('siteUrlHint') }),
    field(t('siteLang'), 'site', 'language', { select: [['ar', t('ar')], ['en', t('en')]] }),
    el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: s.site.sample, onchange: (e) => { s.site.sample = e.target.checked; } }), t('sample')));
  if (s.step === 4) kids.push(field(t('adminName'), 'admin', 'name', { auto: 'name' }), field(t('adminEmail'), 'admin', 'email', { type: 'email', ltr: true, auto: 'username' }),
    field(t('adminPass'), 'admin', 'password', { type: 'password', ltr: true, auto: 'new-password', hint: t('passHint') }), field(t('adminPass2'), 'admin', 'password2', { type: 'password', ltr: true, auto: 'new-password' }));
  if (s.step === 5) {
    const dbText = s.status.envDb || (s.db.driver === 'sqlite' ? `SQLite: data/${s.db.file}` : `PostgreSQL: ${s.db.user}@${s.db.host}:${s.db.port}/${s.db.database}`);
    kids.push(el('p', { class: 'hint', text: t('review') }), el('dl', {}, el('dt', { text: t('rDb') }), el('dd', { class: 'ltr', text: dbText }),
      el('dt', { text: t('rSite') }), el('dd', { text: s.site.title }), el('dd', { class: 'ltr', text: s.site.url || '-' }),
      el('dt', { text: t('rAdmin') }), el('dd', { text: s.admin.name }), el('dd', { class: 'ltr', text: s.admin.email })));
  }
  if (s.msg) kids.push(el('div', { class: 'msg ' + s.msg.k, text: s.msg.text }));
  kids.push(el('div', { class: 'btns' }, s.step > 1 ? el('button', { disabled: s.busy, onclick: () => go(-1), text: t('back') }) : el('span'),
    s.step < 5 ? el('button', { class: 'primary', disabled: s.busy, onclick: () => go(1), text: t('next') }) : el('button', { class: 'primary', disabled: s.busy, onclick: runInstall, text: t('install') })));
  root.replaceChildren(...kids);
}

// field() reads state[obj][key]; "self" means the top-level state (used for the token).
Object.defineProperty(state, 'self', { get: () => state });
try {
  state.status = await api('/api/install/status');
  if (state.status.installed) location.href = '/'; else draw();
} catch (e) { root.textContent = e.message; }
