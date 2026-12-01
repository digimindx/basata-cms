# واجهة بساطة للقوالب (Theme API)

كاتب القالب بيتعلم سطح واحد صغير. وموجود بشكلين بنفس الأسماء:

1. وسوم وقيم في القوالب بدون منطق (`{{ site.title }}` و`{{ menu_html.primary }}` و`{% query posts ... %}`).
2. الكائن `basata`، بيتبعت لدوال `theme.js` في الوضع المتقدم (`basata.site.title` و`basata.renderMenu("primary")` و`basata.posts({...})`).

القوالب هي الأساس وكفاية لأغلب القوالب.
الكائن `basata` للقوالب في [الوضع المتقدم](THEMES.md) اللي محتاجة كود.

## المرجع

| المطلوب | في القالب | في `theme.js` |
|---|---|---|
| اسم الموقع والوصف واللغة والاتجاه والسنة | `{{ site.title }}` `{{ site.tagline }}` `{{ site.lang }}` `{{ site.dir }}` `{{ site.year }}` | `basata.site.title` ... |
| عنوان تبويب المتصفح | `{{ page_title }}` | `basata.pageTitle` |
| الصفحة أو المقال الحالي | `{{ post.title }}` أو `{{ page.title }}` | `basata.page` (فاضي في القوائم) |
| إعدادات القالب (ألوان وخطوط) | `{{ theme.accent }}` | `basata.settings.accent` |
| المسار الحالي | `{{ request.path }}` | `basata.path` |
| عناصر القائمة | `{% for i in menu.primary %}` | `basata.menu("primary")` |
| القائمة كـ HTML بـ classes بتاعتك | `{{ menu_html.primary }}` (الأصناف `menu` و`current`) | `basata.renderMenu("primary", { ulClass, liClass, aClass, currentClass, subClass })` |
| كذا مقال | `{% query posts limit=6 category=news as items %}` | `basata.posts({ limit: 6, category: "news" })` |
| كذا صفحة | `{% query pages parent=shop as items %}` | `basata.pages({ parent: "shop" })` |
| مقال واحد بالرقم أو slug | استخدم `query` بفلاتر | `basata.getPost("about")` |
| حقل مخصص | `{{ page.field.hero_title }}` | `basata.field(post, "hero_title")` |
| صورة المقال | `{{ post.image }}` | `post.image` |
| رابط ملف في assets | `{% asset "css/main.css" %}` | `basata.asset("css/main.css")` |
| رابط مقال | `{{ post.url }}` | `basata.url("about")` |
| تأمين نص | تلقائي | `basata.escape(text)` |
| HTML خام انت بنيته | مش ممكن (عن قصد) | `basata.html(markup)` |

صورة الـhero أو الهبوط حقل مخصص عادي من نوع `image` بتعلنه في `theme.json` (شوف [الشرح خطوة بخطوة](LANDING-WALKTHROUGH.md)).
القالب هو اللي يختار الأسماء. بساطة مش بتخمّن يعني إيه "hero".

## قواعد الكائن

- للقراءة بس. مبيكتبش محتوى ولا بيغيّر إعدادات ولا بيوصل لبيانات مستخدمين تانيين.
- بيانات عامة بس. المسودات والمحذوفات والمحتوى المحمي بكلمة مرور مبيرجعوش من `getPost` و`posts` و`pages`.
- الحدود: 100 عنصر كحد أقصى في النداء.
- الكائن مجمّد. عناصر القائمة والمقالات نسخ.
- `basata.html()` بيرجع HTML بيتطبع خام. مرر ليه HTML بنيته من أجزاء مؤمّنة بـ`basata.escape` بس.

## مثال في theme.js

```
export default {
  data(ctx, data, basata) {
    const news = basata.posts({ limit: 3, category: 'news' });
    return {
      news_count: news.length,
      news,
      nav: basata.renderMenu('primary', { ulClass: 'navbar-nav', liClass: 'nav-item', aClass: 'nav-link', currentClass: 'active' }),
    };
  },
};
```

في القالب: `{{ nav }}` و`{% for n in news %}{{ n.title }}{% endfor %}`.

هنا `renderMenu` بترجع HTML آمن، فـ`{{ nav }}` بيطبعها كـ HTML.
ده الطريق الوحيد اللي القالب المتقدم يطبع بيه HTML خام: من خلال الواجهة.

## المفاضلات بصراحة

1. سطح واحد سهل التعلم والتوثيق، بس بيقدم اللي بساطة قررت تعرضه بس. أي بيانات ناقصة محتاجة تحديث في النظام أو قالب في الوضع المتقدم بمنطقه الخاص.
2. نفس الأسماء في الشكلين بتخلي الشروحات بسيطة. بعض النداءات (`getPost`) موجودة في شكل الكائن بس، لأن القوالب بدون منطق مفيهاش استدعاء دوال.
3. الكائن للراحة مش حاجز أمان. في الوضع المتقدم كود القالب بيشتغل بصلاحيات السيرفر وممكن يتخطى الكائن. فعّله لكود بتثق فيه بس.
4. HTML الخام ممكن عن طريق `basata.html()` بس. سيبناه بره القوالب عشان محرر المحتوى ميقدرش يحقن HTML من حقل.
