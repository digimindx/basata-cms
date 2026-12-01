# إزاي تكتب قالب (Theme)

هذا الأسلوب القديم (دوال JavaScript). للقوالب الجديدة شوف THEMES.md.

القالب بيتحكم في شكل الموقع العام. مثال شغال في:

```
examples/theme-ocean/
```

## 1) المجلد

```
themes/ocean/
  theme.json
  style.css
  theme.js      (اختياري)
```

## 2) القالب الابن (الطريقة السهلة)

القالب ممكن يحدد `parent` فيرث كل حاجة منه ويغيّر اللي عايزه بس. Midnight وOcean أبناء Classic.

```
cp -r examples/theme-ocean themes/ocean
```

أعد التشغيل، وافتح لوحة التحكم، المظهر، واختار Ocean.

الملف `theme.json`:

```
{
  "name": "Ocean",
  "description": "Short text.",
  "version": "1.0.0",
  "parent": "classic",
  "settings": [
    { "key": "accent", "label": "Accent color", "type": "color", "default": "#0b6fa4", "css": "--accent" }
  ]
}
```

## 3) الإعدادات (صندوق التخصيص)

كل إعداد بيظهر في المظهر ثم تخصيص القالب. بساطة بتحوّل القيمة لمتغير CSS على `:root` باسم الحقل `css`. الأنواع:

```
color   لون hex زي #1a7f64
select  قيمة من options
text    من غير ; { } < >
```

استخدمها في `style.css`:

```
color: var(--accent);
```

## 4) دوال العرض (theme.js)

تقدر تغيّر HTML أي صفحة بدالة في `theme.js` (مثلاً صفحة 404). اللي مش معرّفه يتورّث من القالب الأب.

### القائمة والقوائم المنسدلة

في `layout` العنصر `c.nav` قائمة من `{label, url, children?}`. لو عنصر القائمة بيشاور على صفحة ليها صفحات فرعية منشورة، بيتضاف `children` (قائمة من `{label, url}`). القالب اللي يتجاهل `children` يفضل شغال (بيعرض رابط الأب بس). القالب Classic بيعرض قائمة منسدلة بالـ classes: `.has-sub` و`.sub`. استخدم `url` دايماً ومتبنيش الروابط من `slug` (الصفحة الفرعية رابطها `/parent/child`).

دالة `page(d)` بتستلم كمان `posts` (المنشورات المربوطة بالصفحة) و`pager` و`children` (الصفحات الفرعية).

## 5) قواعد

- كل نص جاي من المحتوى لازم يتعمله escape.
- متحطش سكربتات خارجية من غير سبب.
- التفاصيل الكاملة والقالب الكامل من غير أب: [THEMES.md](../en/THEMES.md).
