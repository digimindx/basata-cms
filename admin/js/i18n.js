// Interface texts in Arabic and English. t("key") returns the text in the current language.
const TEXT = {
  ar: {
    mfaCode: 'رمز التحقق (6 أرقام أو رمز استرداد)', mfaTitle: 'تسجيل الدخول بخطوتين', mfaTurnOn: 'تفعيل', mfaTurnOff: 'إيقاف', mfaConfirm: 'تأكيد', mfaIsOn: 'التحقق بخطوتين مفعّل.', mfaScan: 'أضف المفتاح ده في تطبيق المصادقة (Google Authenticator أو Aegis أو غيره) كمفتاح يدوي، وبعدين اكتب الرمز:', mfaSaveCodes: 'احفظ رموز الاسترداد دي في مكان آمن. كل رمز يُستخدم مرة واحدة ولن تظهر مرة تانية:',
    showOnPage: 'تظهر في صفحة', noPage: '(بدون صفحة)', parentPage: 'الصفحة الأب', noParent: '(صفحة رئيسية)',
    app: 'بساطة', login: 'تسجيل الدخول', email: 'البريد الإلكتروني', password: 'كلمة المرور', logout: 'خروج', setup: 'إعداد الموقع لأول مرة',
    setupCode: 'كود الإعداد (يظهر في شاشة السيرفر)', yourName: 'اسمك', siteTitle: 'اسم الموقع', create: 'إنشاء', welcome: 'مرحباً',
    dashboard: 'الرئيسية', posts: 'المنشورات', pages: 'الصفحات', media: 'الوسائط', terms: 'التصنيفات والوسوم', comments: 'التعليقات', menu: 'القائمة',
    appearance: 'المظهر', plugins: 'الإضافات', users: 'المستخدمون', settings: 'الإعدادات', tools: 'أدوات', viewSite: 'عرض الموقع',
    addNew: 'إضافة جديد', title: 'العنوان', status: 'الحالة', date: 'التاريخ', author: 'الكاتب', actions: 'إجراءات', edit: 'تعديل', delete: 'حذف', restore: 'استرجاع',
    save: 'حفظ', saved: 'تم الحفظ', cancel: 'إلغاء', close: 'إغلاق', search: 'بحث', all: 'الكل', none: 'لا يوجد', loading: 'جارٍ التحميل...', error: 'حدث خطأ',
    draft: 'مسودة', pending: 'بانتظار المراجعة', published: 'منشور', scheduled: 'مجدول', trash: 'المحذوفات',
    publishAt: 'تاريخ النشر', slug: 'الرابط المختصر', excerpt: 'ملخص', categories: 'التصنيفات', tags: 'الوسوم', featuredImage: 'الصورة الرئيسية',
    chooseImage: 'اختر صورة', remove: 'إزالة', allowComments: 'السماح بالتعليقات', postPassword: 'كلمة مرور للمحتوى (اختياري)', seo: 'تحسين محركات البحث',
    seoTitle: 'عنوان SEO', seoDescription: 'وصف SEO', revisions: 'النسخ السابقة', addBlock: 'إضافة عنصر', moveUp: 'أعلى', moveDown: 'أسفل',
    paragraph: 'فقرة', heading: 'عنوان', image: 'صورة', gallery: 'معرض صور', video: 'فيديو', audio: 'صوت', quote: 'اقتباس', list: 'قائمة', button: 'زر', divider: 'فاصل', code: 'كود',
    text: 'النص', level: 'المستوى', cite: 'المصدر', ordered: 'مرقمة', oneItemPerLine: 'عنصر في كل سطر', buttonText: 'نص الزر', url: 'الرابط', youtubeOrFile: 'رابط يوتيوب أو اختر ملفاً',
    caption: 'تعليق على الصورة', alt: 'وصف الصورة (للقراءة الصوتية)', pick: 'اختيار', upload: 'رفع ملفات', uploading: 'جارٍ الرفع...', fileTitle: 'الاسم',
    inlineHelp: 'يمكنك استخدام **غامق** و *مائل* و [نص الرابط](https://...)', confirmDelete: 'هل أنت متأكد من الحذف؟', unsaved: 'عندك تغييرات غير محفوظة. تخرج؟',
    name: 'الاسم', description: 'الوصف', count: 'العدد', category: 'تصنيف', tag: 'وسم', approve: 'موافقة', spam: 'سبام', unapprove: 'إلغاء الموافقة', approved: 'موافق عليه',
    label: 'العنوان الظاهر', add: 'إضافة', activate: 'تفعيل', active: 'مفعّل', deactivate: 'إيقاف', theme: 'القالب', customize: 'تخصيص القالب',
    role: 'الصلاحية', admin: 'مدير', editor: 'محرر', authorRole: 'كاتب', contributor: 'مساهم', subscriber: 'مشترك', newPassword: 'كلمة مرور جديدة', currentPassword: 'كلمة المرور الحالية',
    changePassword: 'تغيير كلمة المرور', tagline: 'وصف الموقع', language: 'لغة الموقع', postsPerPage: 'عدد المنشورات في الصفحة', footerText: 'نص أسفل الموقع', siteUrl: 'عنوان الموقع (مثل https://example.com)',
    commentsEnabled: 'تفعيل التعليقات', commentsAutoApprove: 'قبول التعليقات تلقائياً', homePage: 'الصفحة الرئيسية', latestPosts: 'آخر المنشورات', maxUpload: 'أقصى حجم رفع (ميجا)',
    exportData: 'تصدير المحتوى (ملف JSON)', importData: 'استيراد من ملف تصدير', health: 'حالة النظام', activity: 'آخر النشاط', recent: 'آخر التعديلات',
    interfaceLang: 'English', preview: 'معاينة', view: 'عرض', nothing: 'لا شيء هنا بعد', imported: 'تم استيراد', items: 'عنصر', backupNote: 'الصور والفيديو محفوظة في مجلد data/uploads. انسخ المجلد data كاملاً للنسخ الاحتياطي.',
    pluginMessages: 'فتح لوحة الإضافة', previous: 'السابق', next: 'التالي', pageOf: 'صفحة', createdOk: 'تم الإنشاء', wrongCode: 'تحقق من البيانات', needSetup: 'لم يتم إعداد الموقع بعد',
    delPermanent: 'حذف نهائي', emptyTitle: '(بدون عنوان)', view_site: 'عرض الموقع', mediaHelp: 'الأنواع المسموحة: صور، فيديو، صوت، PDF', copyLink: 'نسخ الرابط', copied: 'تم النسخ',
    template: 'القالب', templateDefault: '(القالب الافتراضي)', customFields: 'حقول مخصصة', noCustomFields: 'القالب النشط مش فيه حقول مخصصة',
    advancedMode: 'الوضع المتقدم (كود على السيرفر)', advancedWarn: 'الوضع ده بيخلي الثيم يشغّل ملف theme.js على السيرفر. شغّله بس لو الثيم من مصدر بتثق فيه، لأنه يقدر يوصل لبيانات الموقع كلها.',
    advancedUnderstand: 'فاهم إن الثيم ده هيشغّل كود على السيرفر', advancedNeedsPassword: 'اكتب كلمة مرور حسابك لتأكيد التغيير',
    csp: 'سياسة أمان المحتوى', cspStrict: 'صارمة (موصى بها)', cspInline: 'تسمح بسكربتات داخل الصفحة (أقل أماناً)',
    cspHint: 'الصارمة بتمنع أي سكربت جوه الصفحة نفسها، وده الأأمن. اختر التانية بس لو الثيم محتاج سكربتات مكتوبة جوه القالب.',
    menuLocation: 'مكان القائمة', themeKindTpl: 'قوالب HTML', themeKindJs: 'ثيم كود قديم', serverCode: 'فيه كود سيرفر',
    builder: 'بناء قالب', builderNewName: 'قالب جديد', builderName: 'اسم القالب', builderOpen: 'افتح قالب محفوظ', builderPassword: 'كلمة مرورك للحفظ',
    builderSave: 'حفظ القالب', builderEmpty: 'اختار مكوّن من الشمال وابدأ الصفحة.', builderOutline: 'عناصر الصفحة', builderAttributes: 'خصائص العنصر',
    builderTheme: 'ألوان القالب', builderSlug: 'اسم المجلد (إنجليزي)', builderAccent: 'اللون الرئيسي', builderDark: 'اللون الداكن', builderFont: 'الخط',
    builderPickElement: 'اختار عنصر من الصفحة أو من الشجرة.', builderSection: 'قسم', builderSectionHint: 'القسم فيه أعمدة، وكل عمود فيه عناصر.',
    builderBackground: 'خلفية القسم', builderPadding: 'المساحة الداخلية', builderColumns: 'عدد الأعمدة', builderLimit: 'عدد العناصر',
    builderAlign: 'المحاذاة', builderSize: 'الحجم', builderImageUrl: 'رابط الصورة', builderPickImage: 'اختار صورة من المكتبة', undo: 'تراجع', redo: 'إعادة', deleted: 'تم الحذف',
    el_heading: 'عنوان', el_text: 'نص', el_image: 'صورة', el_button: 'زر', el_divider: 'فاصل', el_spacer: 'مسافة', el_list: 'قائمة', el_badge: 'شارة',
    el_site_title: 'اسم الموقع', el_menu: 'قائمة الموقع', el_search_form: 'بحث', el_post_loop: 'شبكة مقالات', el_post_title: 'عنوان المقال', el_post_meta: 'بيانات المقال',
    el_post_image: 'صورة المقال', el_post_content: 'نص المقال', el_post_terms: 'تصنيفات المقال', el_comments: 'تعليقات', el_html_text: 'نص منسق',
    bg_light: 'فاتح', bg_dark: 'غامق', bg_accent: 'باللون الرئيسي', bg_muted: 'رمادي فاتح', bg_none: 'بدون خلفية',
    align_start: 'البداية', align_center: 'الوسط', align_end: 'النهاية',
    'tpl_front-page': 'الرئيسية', tpl_page: 'صفحة', tpl_single: 'مقال', tpl_archive: 'قوائم', tpl_search: 'بحث', tpl_404: '404',
  },
  en: {
    mfaCode: 'Verification code (6 digits or recovery code)', mfaTitle: 'Two-step login', mfaTurnOn: 'Turn on', mfaTurnOff: 'Turn off', mfaConfirm: 'Confirm', mfaIsOn: 'Two-step login is on.', mfaScan: 'Add this key to your authenticator app (Google Authenticator, Aegis, etc.) as a manual key, then type the code:', mfaSaveCodes: 'Save these recovery codes somewhere safe. Each works once and they are not shown again:',
    showOnPage: 'Show on page', noPage: '(no page)', parentPage: 'Parent page', noParent: '(top-level page)',
    app: 'Basata', login: 'Log in', email: 'Email', password: 'Password', logout: 'Log out', setup: 'First-time site setup',
    setupCode: 'Setup code (printed in the server window)', yourName: 'Your name', siteTitle: 'Site title', create: 'Create', welcome: 'Welcome',
    dashboard: 'Dashboard', posts: 'Posts', pages: 'Pages', media: 'Media', terms: 'Categories & tags', comments: 'Comments', menu: 'Menu',
    appearance: 'Appearance', plugins: 'Plugins', users: 'Users', settings: 'Settings', tools: 'Tools', viewSite: 'View site',
    addNew: 'Add new', title: 'Title', status: 'Status', date: 'Date', author: 'Author', actions: 'Actions', edit: 'Edit', delete: 'Delete', restore: 'Restore',
    save: 'Save', saved: 'Saved', cancel: 'Cancel', close: 'Close', search: 'Search', all: 'All', none: 'None', loading: 'Loading...', error: 'Something went wrong',
    draft: 'Draft', pending: 'Pending review', published: 'Published', scheduled: 'Scheduled', trash: 'Trash',
    publishAt: 'Publish date', slug: 'Slug (URL)', excerpt: 'Excerpt', categories: 'Categories', tags: 'Tags', featuredImage: 'Featured image',
    chooseImage: 'Choose image', remove: 'Remove', allowComments: 'Allow comments', postPassword: 'Password for this content (optional)', seo: 'Search engine (SEO)',
    seoTitle: 'SEO title', seoDescription: 'SEO description', revisions: 'Revisions', addBlock: 'Add block', moveUp: 'Up', moveDown: 'Down',
    paragraph: 'Paragraph', heading: 'Heading', image: 'Image', gallery: 'Gallery', video: 'Video', audio: 'Audio', quote: 'Quote', list: 'List', button: 'Button', divider: 'Divider', code: 'Code',
    text: 'Text', level: 'Level', cite: 'Source', ordered: 'Numbered', oneItemPerLine: 'One item per line', buttonText: 'Button text', url: 'URL', youtubeOrFile: 'YouTube link or pick a file',
    caption: 'Caption', alt: 'Image description (for screen readers)', pick: 'Pick', upload: 'Upload files', uploading: 'Uploading...', fileTitle: 'Name',
    inlineHelp: 'You can use **bold**, *italic* and [link text](https://...)', confirmDelete: 'Are you sure you want to delete?', unsaved: 'You have unsaved changes. Leave?',
    name: 'Name', description: 'Description', count: 'Count', category: 'Category', tag: 'Tag', approve: 'Approve', spam: 'Spam', unapprove: 'Unapprove', approved: 'Approved',
    label: 'Label', add: 'Add', activate: 'Activate', active: 'Active', deactivate: 'Deactivate', theme: 'Theme', customize: 'Customize theme',
    role: 'Role', admin: 'Administrator', editor: 'Editor', authorRole: 'Author', contributor: 'Contributor', subscriber: 'Subscriber', newPassword: 'New password', currentPassword: 'Current password',
    changePassword: 'Change password', tagline: 'Tagline', language: 'Site language', postsPerPage: 'Posts per page', footerText: 'Footer text', siteUrl: 'Site address (like https://example.com)',
    commentsEnabled: 'Enable comments', commentsAutoApprove: 'Approve comments automatically', homePage: 'Front page', latestPosts: 'Latest posts', maxUpload: 'Max upload size (MB)',
    exportData: 'Export content (JSON file)', importData: 'Import from an export file', health: 'System health', activity: 'Recent activity', recent: 'Recently edited',
    interfaceLang: 'العربية', preview: 'Preview', view: 'View', nothing: 'Nothing here yet', imported: 'Imported', items: 'items', backupNote: 'Images and video live in data/uploads. Copy the whole data folder to back up.',
    pluginMessages: 'Open plugin page', previous: 'Previous', next: 'Next', pageOf: 'Page', createdOk: 'Created', wrongCode: 'Check the details', needSetup: 'The site is not set up yet',
    delPermanent: 'Delete permanently', emptyTitle: '(no title)', view_site: 'View site', mediaHelp: 'Allowed: images, video, audio, PDF', copyLink: 'Copy link', copied: 'Copied',
    template: 'Template', templateDefault: '(default template)', customFields: 'Custom fields', noCustomFields: 'The active theme has no custom fields',
    advancedMode: 'Advanced mode (runs code)', advancedWarn: 'This lets the theme run its theme.js file on your server. Turn it on only for a theme you trust: it can reach all of your site data.',
    advancedUnderstand: 'I understand this theme will run code on my server', advancedNeedsPassword: 'Type your account password to confirm',
    csp: 'Content security policy', cspStrict: 'Strict (recommended)', cspInline: 'Allow inline scripts (less safe)',
    cspHint: 'Strict blocks scripts written inside the page itself, which is the safest. Choose the other one only when the theme needs inline scripts in its templates.',
    menuLocation: 'Menu location', themeKindTpl: 'HTML templates', themeKindJs: 'Old code theme', serverCode: 'Has server code',
    builder: 'Theme builder', builderNewName: 'New theme', builderName: 'Theme name', builderOpen: 'Open a saved theme', builderPassword: 'Your password to save',
    builderSave: 'Save theme', builderEmpty: 'Pick a component on the left to start the page.', builderOutline: 'Page outline', builderAttributes: 'Element settings',
    builderTheme: 'Theme colors', builderSlug: 'Folder name (English)', builderAccent: 'Accent color', builderDark: 'Dark color', builderFont: 'Font',
    builderPickElement: 'Pick an element on the page or in the outline.', builderSection: 'Section', builderSectionHint: 'A section holds columns; each column holds elements.',
    builderBackground: 'Section background', builderPadding: 'Inner spacing', builderColumns: 'Columns', builderLimit: 'How many',
    builderAlign: 'Alignment', builderSize: 'Size', builderImageUrl: 'Image URL', builderPickImage: 'Choose from the media library', undo: 'Undo', redo: 'Redo', deleted: 'Deleted',
    el_heading: 'Heading', el_text: 'Text', el_image: 'Image', el_button: 'Button', el_divider: 'Divider', el_spacer: 'Spacer', el_list: 'List', el_badge: 'Badge',
    el_site_title: 'Site title', el_menu: 'Site menu', el_search_form: 'Search box', el_post_loop: 'Post grid', el_post_title: 'Post title', el_post_meta: 'Post details',
    el_post_image: 'Post image', el_post_content: 'Post content', el_post_terms: 'Post categories', el_comments: 'Comments', el_html_text: 'Rich text',
    bg_light: 'Light', bg_dark: 'Dark', bg_accent: 'Accent', bg_muted: 'Soft grey', bg_none: 'No background',
    align_start: 'Start', align_center: 'Center', align_end: 'End',
    'tpl_front-page': 'Home', tpl_page: 'Page', tpl_single: 'Post', tpl_archive: 'Lists', tpl_search: 'Search', tpl_404: '404',
  },
};

let lang = localStorage.getItem('basata-lang') || 'ar';

/**
 * Translate a key into the current interface language (falls back to the key itself).
 * @param {string} key Text key.
 * @returns {string} The text.
 */
export function t(key) {
  return TEXT[lang][key] ?? TEXT.en[key] ?? key;
}

/**
 * Current interface language.
 * @returns {string} "ar" or "en".
 */
export function getLang() {
  return lang;
}

/**
 * Switch the interface language, remember it, and set the page direction.
 * @param {string} l "ar" or "en".
 */
export function setLang(l) {
  lang = l === 'en' ? 'en' : 'ar';
  localStorage.setItem('basata-lang', lang);
  applyDir();
}

/** Set the html lang and dir attributes from the current language. */
export function applyDir() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}
