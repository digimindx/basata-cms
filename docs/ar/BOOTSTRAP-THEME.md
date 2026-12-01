# قوالب Bootstrap وتصديرات أدوات التصميم

بساطة مش معتمدة على أي إطار CSS. Bootstrap مجرد ملفات ثابتة.
فيه نموذج شغال في `themes/bootstrap-starter/`.

## الاختيار أ: استخدم النموذج

1. أعد تشغيل بساطة، لوحة التحكم، المظهر، فعّل "Bootstrap Starter".
2. انسخ المجلد عشان تبدأ قالبك:

```
cp -r themes/bootstrap-starter themes/mysite
```

وبعدها غيّر الاسم في `theme.json`.

فيه ملفات Bootstrap 5.3.3 في `assets/` (رخصة MIT، شوف `LICENSES-THIRD-PARTY.md`)، وnavbar بقوائم منسدلة من `menu.primary`، وكروت للقوائم، ونسخة RTL بتتختار تلقائي لما الموقع عربي:

```
{% if site.dir == "rtl" %}<link rel="stylesheet" href="{% asset "css/bootstrap.rtl.min.css" %}">{% else %}<link rel="stylesheet" href="{% asset "css/bootstrap.min.css" %}">{% endif %}
```

## الاختيار ب: ابدأ من Bootstrap أو تصميم مُصدَّر بتاعك

بيشتغل بنفس الطريقة مع Bootstrap Studio وتصدير Webflow وأدوات Figma إلى HTML وقالب HTML مشتري وصفحات مكتوبة بإيدك. الخطوات:

### 1) Export to template

1. صدّر تصميمك كملفات ثابتة (HTML و css/ و js/ و img/ و fonts/).
2. أنشئ مجلد القالب:

```
mkdir -p themes/mysite/templates/partials themes/mysite/assets
echo '{ "name": "My site" }' > themes/mysite/theme.json
```

3. انسخ مجلدات `css/` و`js/` و`img/` و`fonts/` المُصدّرة جوه `themes/mysite/assets/`.
4. انسخ الصفحة الرئيسية المُصدّرة إلى `themes/mysite/templates/index.html`.

### 2) صلّح روابط الملفات

غيّر كل رابط ملف لوسم asset. قبل:

```
<link rel="stylesheet" href="css/bootstrap.min.css">
<script src="js/bootstrap.bundle.min.js"></script>
<img src="img/logo.png">
```

بعد:

```
<link rel="stylesheet" href="{% asset "css/bootstrap.min.css" %}">
<script src="{% asset "js/bootstrap.bundle.min.js" %}"></script>
<img src="{% asset "img/logo.png" %}">
```

الخطوط المستخدمة جوه الـCSS (`url(../fonts/x.woff2)`) بتفضل شغالة لأن المجلدات النسبية تحت `assets/` زي ما هي.

### 3) بدّل أماكن المحتوى بوسوم

| في التصدير | بدّله بـ |
|---|---|
| نص عنوان الصفحة في `<title>` | `{{ page_title }}` |
| قبل `</head>` | `{{ head }}` |
| اسم الموقع في الـnavbar | `{{ site.title }}` |
| قائمة الروابط | `{% for item in menu.primary %}<li><a href="{{ item.url }}">{{ item.label }}</a></li>{% endfor %}` |
| عنوان المقال | `{{ post.title }}` |
| نص المقال | `{{ post.html }}` |
| التاريخ | `{{ post.date_text }}` |
| الصورة الرئيسية | `<img src="{{ post.image }}" alt="{{ post.image_alt }}">` |
| كروت متكررة | لف كارت واحد بـ`{% for p in posts %}...{% endfor %}` واستخدم `{{ p.title }}` و`{{ p.url }}` و`{{ p.excerpt }}` |

### 4) قسّمه لملفات

انقل الجزء العلوي (لحد الـnavbar) إلى `partials/header.html` والجزء السفلي إلى `partials/footer.html`.
في كل قالب صفحة ابدأ بـ`{% include "partials/header.html" %}` وخلّصه بـ include الفوتر.
أنشئ `single.html` (مقال) و`page.html` و`archive.html`. شوف [دليل القوالب](THEMES.md) القسم 5 للأسماء.

### 5) اختبر

فعّل القالب. افتح الرئيسية ومقال وصفحة وبحث ورابط غير موجود. جرّب عرض الموبايل.

## سكربتات Bootstrap وسياسة الأمان

القوائم المنسدلة والـcollapse في Bootstrap بتشتغل مع السياسة الصارمة لأنها بتستخدم خصائص `data-bs-*` وملف سكربت من `assets/`.
المحجوب بس هو كتل `<script>` الداخلية. انقلها لملف أو اسمح بالسكربتات الداخلية للقالب (شوف [دليل القوالب](THEMES.md) القسم 9).

متربطش Bootstrap من CDN: الأنماط والسكربتات الخارجية محجوبة افتراضيا، والتضمين بيمنع طرف تالت يشوف زوارك.

## تحديث Bootstrap

نزّل `bootstrap.min.css` و`bootstrap.bundle.min.js` الجداد من getbootstrap.com واستبدل الملفات في `assets/`. رقم `?v=` بيتغير لوحده.
