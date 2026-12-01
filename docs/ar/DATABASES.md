# قواعد البيانات في بساطة

بساطة بتدعم ثلاث طرق تخزين من غير أي مكتبة خارجية:

1. SQLite (الافتراضي): بتستخدم وحدة `node:sqlite` المدمجة في Node. ملف واحد، ومفيش حاجة تتثبت.
2. PostgreSQL: بساطة فيها عميل PostgreSQL مكتوب من الصفر (`server/lib/db/pgclient.js`) من غير مكتبات.
3. ملف JSON: للتوافق مع النسخة الأولى (`db.json`).

## إزاي التصميم شغال

بساطة بتحمّل كل المستندات في الذاكرة، والقراءة بتحصل من الذاكرة. كل تغيير بيتكتب فوراً في قاعدة البيانات. لو الكتابة فشلت بتتعاد.

حدود لازم تعرفها:

- كل البيانات لازم تتحمل في الـ RAM (مناسب لمواقع صغيرة ومتوسطة).
- عملية بساطة واحدة بس تستخدم قاعدة البيانات في نفس الوقت.

## الجداول

كل الجداول أسماؤها بتبدأ بـ `basata_`. الملفات الكاملة:

```
sql/sqlite.sql
sql/postgres.sql
```

## إعداد PostgreSQL

على سيرفر قاعدة البيانات:

```
sudo -u postgres createuser basata --pwprompt
sudo -u postgres createdb basata --owner basata
```

في المعالج اختار PostgreSQL واملأ الحقول، أو اكتب الرابط:

```
postgres://basata:PASSWORD@db.example.com:5432/basata?sslmode=require
```

قيم `sslmode`: `disable` و`prefer` (الافتراضي) و`require` و`verify-full`. استخدم `require` أو `verify-full` لو القاعدة على جهاز تاني.

طرق الدخول المدعومة: SCRAM-SHA-256 وmd5 وكلمة المرور العادية. غير مدعوم: شهادات العميل وGSSAPI وKerberos.

ملاحظة: اتجرّب SCRAM على PostgreSQL 16 فعلاً. مسارات TLS وmd5 مكتوبة لكن لسه ما اتجرّبتش.

## النقل بين طرق التخزين

```
node scripts/migrate-db.js --from json --to sqlite
node scripts/migrate-db.js --from sqlite --to postgres --to-url 'postgres://basata:PASSWORD@localhost:5432/basata' --switch
```

الهدف لازم يكون فاضي. من غير `--switch` السكربت بينسخ بس. أعد تشغيل بساطة بعد التحويل.

## النسخ الاحتياطي

SQLite:

```
sqlite3 data/basata.sqlite ".backup /backups/basata.sqlite"
```

PostgreSQL:

```
pg_dump -Fc basata > basata.dump
```

وانسخ دايماً:

```
data/uploads
data/secret.key
```
