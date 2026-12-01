# شرح بناء قالب الهبوط خطوة بخطوة

الهدف: قالب فيه قسم hero وتلات أعمدة وفاصل وصورة بعرض الصفحة وأربع صور دائرية وشبكة منتجات.
النسخة الجاهزة في `themes/landing/`. اتبع الخطوات وقارن.

محتاج: بساطة شغالة وحساب مدير ومحرر نصوص.

## الخطوة 1: أنشئ المجلدات

```
mkdir -p themes/mylanding/templates/partials themes/mylanding/assets/css themes/mylanding/assets/js
```

## الخطوة 2: theme.json

اعلن قالبين والحقول وقائمتين. ده اللي بيحط الخانات في المحرر.

```
{
  "name": "My landing",
  "menus": { "primary": "Main menu", "footer": "Footer menu" },
  "templates": [
    { "id": "landing", "label": "Landing page", "for": "page" },
    { "id": "products", "label": "Products grid", "for": "page" }
  ],
  "fields": [
    { "key": "hero_title", "label": "Hero title", "type": "text", "for": "page", "templates": ["landing"] },
    { "key": "hero_text", "label": "Hero text", "type": "textarea", "for": "page", "templates": ["landing"] },
    { "key": "hero_image", "label": "Hero image", "type": "image", "for": "page", "templates": ["landing"] },
    { "key": "col1_title", "label": "Column 1 title", "type": "text", "for": "page", "templates": ["landing"] },
    { "key": "col1_text", "label": "Column 1 text", "type": "textarea", "for": "page", "templates": ["landing"] },
    { "key": "price", "label": "Price", "type": "text", "for": "post" },
    { "key": "buy_url", "label": "Buy link", "type": "url", "for": "post" }
  ]
}
```

كرر نفس الشكل للحقول `col2_*` و`col3_*` و`wide_image` و`circle1_image` و`circle1_title` لحد `circle4_*` (القائمة كاملة في `themes/landing/theme.json`).

## الخطوة 3: header و footer

الملف `templates/partials/header.html` بيفتح الـHTML ويحمّل الـCSS ويرسم القائمة.
والملف `templates/partials/footer.html` بيقفله.
انسخهم من `themes/landing/templates/partials/`.

الأسطر المهمة:

```
<title>{{ page_title }}</title>
{{ head }}
<link rel="stylesheet" href="{% asset "css/main.css" %}">
...
{% for item in menu.primary %}<a href="{{ item.url }}">{{ item.label }}</a>{% endfor %}
```

## الخطوة 4: قالب صفحة الهبوط

أنشئ `templates/page-template-landing.html`. الاسم مهم: `page-template-` وبعده id القالب من `theme.json`.

```
{% include "partials/header.html" %}
<section class="hero"{% if page.field.hero_image %} style="background-image:url('{{ page.field.hero_image }}')"{% endif %}>
  <div class="wrap">
    <h1>{% if page.field.hero_title %}{{ page.field.hero_title }}{% else %}{{ page.title }}{% endif %}</h1>
    <p>{{ page.field.hero_text }}</p>
  </div>
</section>
<section class="wrap cols">
  <div><h2>{{ page.field.col1_title }}</h2><p>{{ page.field.col1_text }}</p></div>
  <div><h2>{{ page.field.col2_title }}</h2><p>{{ page.field.col2_text }}</p></div>
  <div><h2>{{ page.field.col3_title }}</h2><p>{{ page.field.col3_text }}</p></div>
</section>
<hr class="divider">
{% if page.field.wide_image %}<img class="wide" src="{{ page.field.wide_image }}" alt="">{% endif %}
<section class="wrap circles">
  <figure><img src="{{ page.field.circle1_image }}" alt=""><figcaption>{{ page.field.circle1_title }}</figcaption></figure>
  ...three more...
</section>
{% include "partials/footer.html" %}
```

## الخطوة 5: شبكة المنتجات

الملف `templates/page-template-products.html` بيعمل query للمقالات ويطبع كل واحد مع حقل السعر:

```
{% query posts limit=12 as items %}
<div class="grid">
{% for p in items %}
  <article class="card">
    {% if p.has_image %}<img src="{{ p.image }}" alt="{{ p.image_alt }}">{% endif %}
    <h2><a href="{{ p.url }}">{{ p.title }}</a></h2>
    {% if p.field.price %}<p class="price">{{ p.field.price }}</p>{% endif %}
    {% if p.field.buy_url %}<a class="btn" href="{{ p.field.buy_url }}">Buy</a>{% endif %}
  </article>
{% else %}<p>No products yet.</p>{% endfor %}
</div>
```

عشان تعرض تصنيف واحد بس استخدم:

```
{% query posts category=products limit=12 as items %}
```

## الخطوة 6: باقي القوالب

أضف `front-page.html` (آخر المقالات) و`single.html` و`page.html` و`archive.html` و`search.html` و`404.html`.
كل واحد بيعمل include للـheader والـfooter.
لو سبت واحد، `index.html` هو اللي بيتستخدم، فلازم على الأقل `index.html`.

## الخطوة 7: الـCSS

حط التنسيق في `assets/css/main.css`.
النموذج بيستخدم CSS grid: `grid-template-columns: repeat(3, 1fr)` للأعمدة، و`border-radius: 50%` للدوائر، وmedia query عند 720px بتحوّل الأعمدة لعمود واحد على الموبايل.
استخدم الخصائص المنطقية (`margin-inline-start`) عشان العربي من اليمين لليسار يشتغل.

## الخطوة 8: استخدمه

1. أعد تشغيل بساطة، لوحة التحكم، المظهر، فعّل "My landing".
2. الصفحات، إضافة صفحة. في الشريط الجانبي اختار القالب "Landing page".
3. املا الحقول المخصصة. اختار الصور من مكتبة الوسائط لحقول الصور.
4. احفظ وشوف الصفحة.
5. أضف صفحة تانية بقالب "Products grid". أضف مقالات واملا السعر ورابط الشراء.
6. لوحة التحكم، القائمة: اختار المكان (القائمة الرئيسية أو قائمة الفوتر) وأضف الروابط.

## الخطوة 9: اختبر

- عرض الموبايل: صغّر نافذة المتصفح. الأعمدة بتترص تحت بعض والقائمة بتتجمع.
- العربي: خلي لغة الموقع عربي. كل حاجة بتتقلب لليمين.
- اختبار التأمين: اكتب `<b>test</b>` في حقل. بيظهر نص مش خط عريض.
