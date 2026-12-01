# إزاي تكتب إضافة (Plugin)

الإضافة بتضيف مميزات من غير ما تلمس كود بساطة: shortcodes، تعديل HTML المنشورات، التفاعل مع أحداث، صفحات عامة، وتخزين بيانات خاصة بيها.

مثال شغال في:

```
examples/plugin-hello-box/
```

وده متجرّب في `npm test` فمتأكد إنه مطابق للكود.

## 1) المجلد

الإضافة مجلد جوه `plugins/`. اسم المجلد هو المعرّف: حروف صغيرة وأرقام وشرطات.

```
plugins/hello-box/
  plugin.json
  index.js
```

الملف `plugin.json`:

```
{ "name": "Hello box", "description": "What it does.", "version": "1.0.0", "adminUrl": "/p/hello-box/report" }
```

الملف `index.js` لازم يصدّر دالة اسمها `activate(api)`:

```js
export function activate(api) {
  api.addShortcode('hello', (attrs) => `<div class="hello">Hello, ${attrs.name || 'world'}!</div>`);
}
```

## 2) جرّب المثال

```
cp -r examples/plugin-hello-box plugins/hello-box
```

أعد تشغيل بساطة (أو فعّلها من لوحة التحكم، الإضافات). اكتب في فقرة:

```
[hello name="Sara"]
```

الصفحة هتعرض `Hello, Sara!`.

## 3) كائن api

```
api.addShortcode(name, fn)            استبدال [name a="b"] بـ HTML
api.hooks.addFilter(name, fn, prio)   تعديل قيمة
api.hooks.addAction(name, fn, prio)   تشغيل كود عند حدث
api.addRoute(method, path, handler)   صفحة عامة على /p/<plugin>/<path>
api.db.all()                          مستنداتك أنت بس
api.db.insert(doc)                    حفظ مستند
api.db.remove(id)                     حذف مستند
api.getSetting(key, fallback)         قراءة إعداد الموقع
```

## 4) الأحداث (Hooks)

```
post.html        filter   تعديل HTML المنشور (لازم يكون synchronous)
head.html        filter   إضافة وسوم في head
post.saved       action   اتحفظ منشور
comment.created  action   زائر كتب تعليق
```

## 5) قواعد

- الإضافة بتشتغل بنفس صلاحيات السيرفر، فاستخدم إضافات تثق فيها بس.
- اعمل escape لأي نص جاي من الزوار قبل ما تحطه في HTML.
- التفاصيل الكاملة (كائن ctx والأمثلة): [PLUGINS.md](../en/PLUGINS.md).
