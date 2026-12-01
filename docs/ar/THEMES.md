# قوالب Template: الدليل الكامل

القالب (Theme) هنا عبارة عن مجلد ملفات HTML عادية.
بتحط فيها وسوم زي `{{ post.title }}` مكان المحتوى، وبساطة بتملاها.
مفيش PHP، ومفيش خطوة بناء (build)، ومفيش حاجة لازم تتثبت.

تقدر تجيب أي تصميم: Bootstrap أو Tailwind (CSS جاهز) أو CSS عادي أو ملفات ثابتة مُصدّرة من أي أداة تصميم أو أي مكتبة JavaScript.
نواة بساطة ما بتفترضش أي إطار CSS.

القوالب القديمة المكتوبة بدوال JavaScript لسه شغالة. شوف [قوالب JS](THEMES-JS.md).

أدلة مرتبطة: [مرجع Theme API](THEME-API.md) و[شرح قالب الهبوط خطوة بخطوة](LANDING-WALKTHROUGH.md) و[Bootstrap](BOOTSTRAP-THEME.md) و[Tailwind](TAILWIND-THEME.md).

## 1) المجلد

```
themes/mytheme/
  theme.json            الاسم والقوائم والقوالب والحقول المخصصة والإعدادات
  templates/
    index.html          مطلوب: الاحتياطي لكل حاجة
    front-page.html     الصفحة الرئيسية
    single.html         مقال واحد
    page.html           صفحة ثابتة
    archive.html        القوائم (تصنيفات ووسوم والرئيسية)
    search.html         نتائج البحث
    404.html            غير موجود
    partials/
      header.html       أجزاء بتعمل لها include
      footer.html
  assets/               css و js وصور وخطوط (بتتقدم للزوار)
  theme.js              اختياري، للوضع المتقدم بس (القسم 10)
```

القالب بيبقى من نوع Template لما يكون فيه مجلد `templates/`.

## 2) ابدأ في دقيقتين

```
mkdir -p themes/mytheme/templates themes/mytheme/assets
```

الملف `themes/mytheme/theme.json`:

```
{ "name": "My theme", "version": "1.0.0" }
```

الملف `themes/mytheme/templates/index.html`:

```
<!doctype html>
<html lang="{{ site.lang }}" dir="{{ site.dir }}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>{{ page_title }}</title>
  {{ head }}
</head>
<body>
  <h1>{{ site.title }}</h1>
  {% if post %}
    <h2>{{ post.title }}</h2>
    {{ post.html }}
  {% else %}
    {% for p in posts %}<h2><a href="{{ p.url }}">{{ p.title }}</a></h2>{% endfor %}
  {% endif %}
</body>
</html>
```

أعد تشغيل بساطة، افتح لوحة التحكم، المظهر، وفعّل القالب.

اطبع دايما `{{ head }}` جوه `<head>`.
فيه وسوم SEO والرابط الأساسي ومتغيرات CSS الخاصة بإعدادات القالب.

## 3) كل الوسوم

الوسوم بسيطة عن قصد. بتعرض بيانات، ومبتشغلش كود.

| الوسم | بيعمل إيه |
|---|---|
| `{{ path }}` | يطبع قيمة، ودايما بعد تأمين HTML. مثال `{{ post.title }}` |
| `{% include "partials/header.html" %}` | يدخل ملف قالب تاني (أقصى عمق 8) |
| `{% asset "css/main.css" %}` | يطبع رابط ملف من `assets/` مع رقم نسخة |
| `{% for item in list %}...{% else %}...{% endfor %}` | تكرار. جزء `else` يظهر لو القائمة فاضية |
| `{% if cond %}...{% elif cond %}...{% else %}...{% endif %}` | شروط |
| `{% query posts limit=8 as items %}` | يجيب مقالات وبعدها تعمل عليها for |

### طباعة القيم

`{{ post.title }}` بيطبع العنوان.
أي قيمة بتتأمّن: العلامة `<` بتتحول لـ `&lt;`.
القيم الوحيدة اللي بتتطبع HTML حقيقي هي اللي النظام نفسه علّمها آمنة:

```
post.html
head
comments_block
lock_form
menu_html.<name>
```

الحقل المخصص مستحيل يحقن HTML.

القيمة الناقصة بتطبع فراغ.
المسارات بتقرأ خصائص الكائن نفسه بس، و`__proto__` و`constructor` و`prototype` ممنوعين.

### التكرار

```
{% for p in posts %}
  {{ loop.index }}. <a href="{{ p.url }}">{{ p.title }}</a>
{% else %}
  لسه مفيش حاجة.
{% endfor %}
```

جوه الحلقة: `loop.index` (يبدأ من 1) و`loop.first` و`loop.last` و`loop.length`.

### الشروط

العوامل: `not` و`==` و`!=` و`and` و`or`. القيمة تعتبر صح لما تكون مش فاضية.

```
{% if post.has_image and not post.locked %}<img src="{{ post.image }}" alt="{{ post.image_alt }}">{% endif %}
{% if site.lang == "ar" %}...{% elif site.lang == "en" %}...{% else %}...{% endif %}
```

### الاستعلام query

```
{% query posts category=news limit=3 exclude=post.id as latest %}
{% for p in latest %}{{ p.title }}{% endfor %}
```

| النوع | المعاملات |
|---|---|
| `posts` | `limit` (أقصى 100 والافتراضي 10) و`category` و`tag` (slug) و`page` (المقالات المربوطة بصفحة) و`exclude` (رقم مقال) |
| `pages` | `limit` و`parent` (slug أو رقم الصفحة الأب) |

بيرجع المحتوى العام بس.

### الحدود والأخطاء

عمق include 8، و200,000 خطوة، و5 ميجا للناتج، و100 عنصر للاستعلام.
لو فيه غلطة بتظهر رسالة واضحة فيها الملف والسطر (`partials/header.html:12`).
المدير والمحرر يشوفوا التفاصيل في الصفحة. الزائر يشوف رسالة عامة قصيرة.

## 4) القيم المتاحة في كل قالب

| الاسم | المعنى |
|---|---|
| `site.title` و`site.tagline` و`site.url` و`site.lang` و`site.dir` و`site.year` و`site.footer_text` | بيانات الموقع. `dir` يا `rtl` يا `ltr` |
| `page_title` | نص `<title>` |
| `head` | كتلة SEO والإعدادات. اطبعها جوه `<head>` |
| `menu.<name>` | عناصر القائمة. كل عنصر: `label` و`url` و`current` و`has_children` و`children` |
| `menu_html.<name>` | نفس القائمة كـ HTML جاهز (`ul.menu > li > a` والعنصر الحالي عليه class اسمه `current`) |
| `theme.<key>` | قيم إعدادات القالب |
| `query` | نص البحث |
| `request.path` | المسار الحالي |
| `user.logged_in` | صح لو الزائر مسجل دخول |

### المقال أو الصفحة (`post` أو `page`، نفس الكائن)

```
id title slug url date date_text author excerpt html image image_alt has_image
categories tags (name, slug, url) minutes template field.<key> parent on_page locked is_page
```

في `single.html` كمان: `comments_block` (قائمة التعليقات والنموذج، بيرسمهم النظام) و`comments` و`comments_open`.
في `page.html` كمان: `posts` (المقالات المربوطة بالصفحة) و`children` (الصفحات الفرعية) و`pager`.
المحتوى المقفول: لما `post.locked` تبقى صح، اطبع `{{ lock_form }}` بدل `post.html`.

### القوائم (`archive` و`front-page` و`search`)

```
heading posts pager term is_home is_search
pager: show page pages has_prev has_next prev next
```

## 5) أنهي قالب يتستخدم: التسلسل

بساطة بتختار أول ملف موجود من فوق لتحت. `index.html` دايما آخر احتياطي.

| الطلب | الترتيب |
|---|---|
| الرئيسية | `front-page` ثم `home` ثم `archive` ثم `index` |
| الرئيسية مضبوطة على صفحة | `front-page` ثم `page-template-<id>` ثم `page-<slug>` ثم `page` ثم `singular` ثم `index` |
| صفحة ثابتة | `page-template-<id>` ثم `page-<slug>` ثم `page` ثم `singular` ثم `index` |
| مقال | `single-template-<id>` ثم `single-<slug of attached page>` ثم `single` ثم `singular` ثم `index` |
| تصنيف | `category-<slug>` ثم `category` ثم `archive` ثم `index` |
| وسم | `tag-<slug>` ثم `tag` ثم `archive` ثم `index` |
| بحث | `search` ثم `archive` ثم `index` |
| 404 | `404` ثم `index` |

الـ`<id>` هو القالب اللي المحرر اختاره في خانة "القالب" (القسم 6).
القالب الابن (`"parent": "other"`) يقدر يغيّر أي ملف، والملفات الناقصة بتيجي من الأب.

## 6) theme.json: القوالب والحقول والقوائم والإعدادات

```
{
  "name": "My theme",
  "version": "1.0.0",
  "parent": "classic",
  "menus": { "primary": "Main menu", "footer": "Footer menu" },
  "templates": [
    { "id": "landing", "label": "Landing page", "for": "page" }
  ],
  "fields": [
    { "key": "hero_title", "label": "Hero title", "type": "text", "for": "page", "templates": ["landing"] },
    { "key": "price", "label": "Price", "type": "text", "for": "post" }
  ],
  "settings": [
    { "key": "accent", "label": "Accent", "type": "color", "default": "#0b7a5b", "css": "--accent" }
  ]
}
```

### القوالب (templates)

كل عنصر بيضيف اختيار في خانة "القالب" في المحرر. `for` يا `page` يا `post`.
اختيار `landing` لصفحة بيستخدم `templates/page-template-landing.html`.
وللمقال: `templates/single-template-landing.html`.

### الحقول المخصصة (fields)

بتضيف خانات إدخال في الشريط الجانبي للمحرر. الأنواع:

```
text  textarea  url  number  image
```

- النوع `image` بيخزن عنصر من مكتبة الوسائط. في القالب `{{ page.field.hero_image }}` هو رابط الصورة جاهز.
- النوع `url` بيقبل `http(s):` و`mailto:` و`tel:` و`/path` و`#anchor` بس. أي حاجة تانية (زي `javascript:`) بتبقى فاضية.
- `templates` (اختياري) بيظهر الحقل بس لما يتختار واحد من القوالب دي.
- المفاتيح بحروف `a-z 0-9 _` لحد 40 حرف. القيم نص عادي لحد 2000 حرف، و80 حقل للعنصر.

كل حقل معلن موجود في القالب وفاضي لو ماتملاش، فـ`{% if page.field.hero_title %}` آمنة.

### القوائم (menus)

`menus` بتحدد أماكن القوائم. في لوحة التحكم، القائمة، فيه اختيار للمكان.
اطبع قائمة بـ`{% for item in menu.footer %}` أو `{{ menu_html.footer }}`.
القائمة `primary` بتاخد قوائم منسدلة تلقائي من الصفحات الفرعية.

### الإعدادات (settings)

زي الأول: `color` و`select` و`text`. كل واحد بيتحول لمتغير CSS اسمه من `css` على `:root`، وتستخدمه `var(--accent)`، وتقدر تقراه كمان `{{ theme.accent }}`.

## 6b) النماذج اللي النظام بيرسمها بنفسه

قائمة التعليقات ونموذج التعليق ونموذج كلمة المرور بيعملهم نظام بساطة مش القالب.
معاهم أصناف خاصة بيهم:

```
cms-comments  cms-comment-list  cms-form  cms-field  cms-input  cms-button  cms-notice
```

وفيه ملف تنسيق صغير على `/cms.css` وكل صفحة بتربطه من `{{ head }}`.
بيرثوا خط ولون القالب ومش محتاجين أي شغل منك.
تقدر تغيّر شكلهم بتعديل أصناف `cms-` في الـCSS بتاعك.
اطبعهم بـ`{{ comments_block }}` (في `single.html`) و`{{ lock_form }}` (للمحتوى المحمي).

## 7) الأصول assets وأي إطار تصميم

كل حاجة في `assets/` بتتقدم على `/theme/<theme-id>/assets/...`.
استخدم `{% asset "css/main.css" %}` عشان تجيب الرابط الصح.

- الأنواع المسموحة: css و js و mjs و json و png و jpg و gif و webp و avif و svg و ico و woff و woff2 و ttf و otf و mp4 و webm و mp3 و ogg و txt و map.
- لكل نوع `Content-Type` صح. الملفات اللي في رابطها `?v=` بتتخزن سنة (`immutable`)، فلما تغيّر الملف رقم النسخة بيتغير لوحده.
- `templates/` و`theme.json` و`theme.js` عمرهم ما بيتقدموا.
- السكربتات والأنماط لازم تيجي من سيرفرك (السياسة الصارمة)، فحط المكتبات في `assets/` بدل رابط CDN. شوف القسم 9 للخيارات التانية.

الأدلة: [Bootstrap](BOOTSTRAP-THEME.md) و[Tailwind](TAILWIND-THEME.md).
CSS عادي: اربط ملفك بـ`{% asset %}`.
تصدير من أداة تصميم: انسخ ملفات CSS وJS والصور والخطوط في `assets/`، وغيّر اسم ملف HTML لقالب، وبدّل النصوص بالوسوم (شوف دليل Bootstrap، خطوة "Export to template"، والخطوات نفسها لأي تصدير).

## 8) أكتر من قائمة

اعلنها في `theme.json` (`menus`).
صاحب الموقع بيملا كل واحدة من لوحة التحكم، القائمة، ويختار المكان من فوق.
في القالب استخدم `menu.<name>`.

## 9) نموذج الأمان

1. القوالب بدون منطق. مبتقدرش تقرا ملفات ولا تشغل كود ولا توصل للشبكة.
2. كل قيمة مطبوعة بتتأمّن. HTML الخام هو اللي النظام عامله بس.
3. سياسة أمان محتوى (CSP) صارمة افتراضيا: سكربتات من سيرفرك بس، ومفيش سكربت داخل الصفحة. كتل `<script>` الداخلية مبتشتغلش.
4. اختياري لكل قالب: لوحة التحكم، المظهر، "سياسة أمان المحتوى"، واختار السماح بالسكربتات الداخلية. ده بيضعف الحماية من XSS لأن سكربت محقون ممكن يشتغل. استخدمه لو محتاجه بس.
5. ملفات القالب بتتقدم من `assets/` بس، بقائمة أنواع مسموحة ومن غير حيل المسارات.

## 10) الوضع المتقدم: ملف theme.js على السيرفر

بعض القوالب محتاجة كود حقيقي على السيرفر (بيانات مخصصة أو استدعاء API أو معالجة بعد الرسم). بساطة بتسمح بده كخيار لصاحب الموقع.

- متقفل افتراضيا. ملف `theme.js` في قالب Template ما بيتحملش أصلا لحد ما المدير يفعّله.
- لوحة التحكم، المظهر فيها "الوضع المتقدم (كود على السيرفر)" وتحذير إن القالب هيشغّل كود على السيرفر. التفعيل محتاج كلمة مرور المدير وخانة تأكيد، وبيتسجل.
- المدير بس يقدر يفعّله، لكل قالب لوحده.

الملف `theme.js` بيصدّر دالتين اختياريتين:

```
export default {
  data(ctx, data, basata) { return { latest: basata.posts({ limit: 3 }) }; },
  afterRender(html, ctx, basata) { return html; },
};
```

`data` بتضيف قيم للقالب. `afterRender` تقدر تغيّر الـHTML النهائي. الاتنين بيستلموا [كائن basata](THEME-API.md).

حدود بصراحة: ده مش sandbox حقيقي.
الكود بيشتغل بنفس صلاحيات سيرفر بساطة وممكن يقرا ملفات ويوصل للشبكة.
`node:vm` مش حاجز أمان، وبساطة مش بتدّعي غير كده.
فعّله لقوالب انت كتبتها أو راجعتها كلها.
فيه مثال شغال في `examples/theme-advanced/`.

## 11) حل المشاكل

| المشكلة | الحل |
|---|---|
| صفحة "Template error" | افتحها وانت مسجل كمدير: بتورّي الملف والسطر |
| وسم بيطبع زي ما هو | راجع إملاء الوسم وإغلاق `{% endif %}` أو `{% endfor %}` |
| ملف التنسيق مش بيتحمل | استخدم `{% asset %}` وتأكد إن الملف في `assets/` وامتداده مسموح |
| سكربت داخلي مش شغال | السياسة الصارمة. انقله لملف في `assets/` أو غيّر السياسة (القسم 9) |
| خانة الحقل مش ظاهرة في المحرر | الحقل لازم يتعلن في `theme.json` والقالب يكون مفعّل، وراجع `for` و`templates` |
