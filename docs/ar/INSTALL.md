# تثبيت بساطة

بساطة محتاجة حاجة واحدة بس:

Node.js 22.13 أو أحدث

مفيش `npm install` ومفيش build.

## 1) تحميل الكود

```
git clone https://github.com/digimindx/basata-cms.git
cd basata-cms
```

لو مفيش git: نزّل ملف zip من GitHub، أو استخدم المثبّت في ملف واحد:

```
node basata-installer.mjs my-site
```

## 2) تشغيل السيرفر

```
node server/index.js
```

على ويندوز اضغط مرتين على `start.bat`. على لينكس أو ماك:

```
./start.sh
```

أول مرة هتشوف في الترمنال عنوان صفحة التثبيت و**رمز التثبيت** (install token):

```
Not installed yet. Open  http://localhost:3000/install  in your browser.
Install token (the wizard asks for it once): 3f9a1c07be
```

## 3) معالج التثبيت (Install wizard)

افتح العنوان التالي في المتصفح:

```
http://localhost:3000/install
```

خمس خطوات:

1. الترحيب: المعالج يفحص السيرفر (نسخة Node وSQLite وإمكانية الكتابة في مجلد `data`). الصق رمز التثبيت. الرمز بيمنع أي حد غريب يلاقي السيرفر قبلك ويثبّت عليه موقع.
2. قاعدة البيانات: اختار SQLite (الافتراضي، ملف واحد ومحتاج مفيش تثبيت) أو PostgreSQL. اضغط "اختبار الاتصال". التفاصيل في [DATABASES.md](DATABASES.md).
3. الموقع: العنوان، الوصف، العنوان العام (مثلاً `https://example.com`)، اللغة، وهل تضيف محتوى تجريبي.
4. المدير: اسمك وإيميلك وكلمة مرور (12 حرف على الأقل ومش شائعة).
5. التثبيت: راجع واضغط تثبيت. المعالج بينشئ الجداول والموقع وحساب المدير، ويدخلك لوحة التحكم.

![خطوة الترحيب](../screenshots/wizard-1-welcome-ar.png)
![خطوة قاعدة البيانات](../screenshots/wizard-2-database.png)

بعد التثبيت صفحة `/install` بتتحول للرئيسية ومبتشتغلش تاني. لو عايز تثبّت من الأول: أوقف السيرفر وامسح مجلد `data` (ده بيمسح إعدادات الموقع والصور المرفوعة).

## 4) التثبيت اليدوي (من غير المعالج)

1. أنشئ الجداول من ملفات SQL:

```
sqlite3 data/basata.sqlite < sql/sqlite.sql
```

أو لـ PostgreSQL:

```
createdb basata
psql -d basata -f sql/postgres.sql
```

2. حدد قاعدة البيانات بمتغيرات البيئة:

```
BASATA_DB=sqlite BASATA_DB_FILE=basata.sqlite node server/index.js
```

```
BASATA_DB=postgres BASATA_DB_URL='postgres://basata:PASSWORD@localhost:5432/basata' node server/index.js
```

3. افتح `/install`. خطوة قاعدة البيانات هتتخطى، وتكمل بقية الخطوات.

## 5) متغيرات البيئة

الجدول الكامل في النسخة الإنجليزية: [INSTALL.md](../en/INSTALL.md). أهمها:

```
PORT            رقم المنفذ (الافتراضي 3000)
HOST            العنوان (الافتراضي 127.0.0.1، يعني الجهاز ده بس)
TRUST_PROXY     عدد الـ proxies قدام بساطة (1 لو Nginx)
BASATA_SITE_URL العنوان العام للموقع
BASATA_DB       sqlite أو postgres
BASATA_DB_URL   رابط PostgreSQL
```

## 6) نسيت كلمة المرور

أوقف بساطة ونفّذ:

```
node scripts/reset-password.js you@example.com
```

بيطبع كلمة مرور جديدة عشوائية.

## 7) الاختبارات

```
npm test
```
