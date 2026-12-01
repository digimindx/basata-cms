# قوالب Tailwind (CSS مبني)

بساطة بتقدم ملفات ثابتة، فبتستخدم Tailwind بالطريقة العادية: تبني ملف CSS وتحطه في `assets/css/` وتكتب أصناف Tailwind في القوالب.
مفيش كود Tailwind بيشتغل على السيرفر. وبساطة مش محتاجة حزم Node لده.

الحالة: الدليل ده بيوصف بناء Tailwind القياسي. ماتجرّبش بناء Tailwind جوه اختبارات بساطة، والاختبارات بتتأكد بس إن أي ملف CSS مبني بيتقدم بالنوع وهيدرات الكاش الصح.

## 1) أنشئ القالب

```
mkdir -p themes/tw/templates/partials themes/tw/assets/css themes/tw/src
echo '{ "name": "Tailwind theme" }' > themes/tw/theme.json
```

## 2) ابني الـCSS (على جهازك مش على السيرفر)

استخدم Tailwind standalone CLI (ملف تنفيذي واحد من tailwindcss.com من غير npm) أو npm على جهازك.
ملف الدخل `themes/tw/src/input.css`:

```
@import "tailwindcss";
@source "../templates";
```

البناء:

```
./tailwindcss -i themes/tw/src/input.css -o themes/tw/assets/css/app.css --minify
```

السطر `@source "../templates"` بيقول لـTailwind يفحص ملفات القوالب لأسماء الأصناف.
نسخة v3 القديمة بتستخدم `tailwind.config.js` فيه `content: ["./templates/**/*.html"]`. راجع وثائق Tailwind للنسخة اللي نزلتها.

أعد البناء كل ما تضيف أصناف جديدة. وقت التطوير أضف `--watch`.

## 3) استخدمه في القوالب

```
<link rel="stylesheet" href="{% asset "css/app.css" %}">
...
<article class="mx-auto max-w-2xl p-6">
  <h1 class="text-3xl font-bold">{{ post.title }}</h1>
  <div class="prose">{{ post.html }}</div>
</article>
```

وسوم بساطة وأصناف Tailwind مبيتعارضوش. أسماء الأصناف نص عادي في الملف فـTailwind بيلاقيها.
متبنيش اسم صنف بوسم (`class="text-{{ theme.size }}"`): Tailwind مش هيشوف الاسم النهائي. اكتب أسماء الأصناف كاملة.

## 4) من اليمين لليسار

Tailwind فيه أدوات منطقية: `ms-4` و`me-4` و`ps-4` و`text-start`. استخدمها بدل `ml-4` و`text-left`.
بساطة بتضبط `dir="rtl"` على `<html>` للمواقع العربية. وتقدر تستخدم كمان المتغير `rtl:` مثل `rtl:space-x-reverse`.

## 5) القوائم

```
<nav class="flex gap-4">
  {% for item in menu.primary %}<a class="hover:underline{% if item.current %} font-bold{% endif %}" href="{{ item.url }}">{{ item.label }}</a>{% endfor %}
</nav>
```

أو `{{ menu_html.primary }}` وتنسق `.menu` في input.css بـ`@apply`.

## 6) الإنتاج

ارفع الملف المبني `assets/css/app.css` بس. مجلد `src/` والـCLI مش محتاجينهم على السيرفر. سيب الملف مضغوط (minified).
