# تشغيل بساطة على سيرفر (Nginx وTLS وإعدادات الأمان)

الفكرة: بساطة تسمع على `127.0.0.1` بس، وNginx قدامها بيستقبل الإنترنت ويتعامل مع HTTPS.

النسخة الإنجليزية فيها كل التفاصيل: [DEPLOYMENT.md](../en/DEPLOYMENT.md).

## 1) أساسيات السيرفر (Ubuntu أو Debian)

ثبّت Node.js 22.13 أو أحدث وNginx وcertbot، وأنشئ مستخدم عادي للتطبيق (مش root)، وحط الكود في:

```
/opt/basata/app
```

## 2) تشغيل بساطة كخدمة

```
sudo cp /opt/basata/app/deploy/basata.service /etc/systemd/system/basata.service
sudo nano /etc/systemd/system/basata.service
sudo systemctl daemon-reload
sudo systemctl enable --now basata
```

غيّر `BASATA_SITE_URL` لعنوانك الحقيقي. السطر `TRUST_PROXY=1` موجود. شوف اللوج (فيه رمز التثبيت أول مرة):

```
journalctl -u basata -f
```

## 2ب) متحطش مجلد التطبيق جوه مجلد الويب

متوجّهش Nginx ولا Apache ولا أي استضافة ثابتة على مجلد بساطة نفسه.
المجلد فيه `data/` (قاعدة البيانات والملفات المرفوعة و`secret.key`) و`server/` وملفات `.env` والنسخ الاحتياطية.
أي سيرفر ملفات ثابت على المجلد ده بيسلّمها للناس.

- قدّم الموقع من خلال عملية Node، وحط reverse proxy قبله. البروكسي بيكلم `http://127.0.0.1:3000` ومبيقراش ملفات من الديسك.
- المسارات العامة المقصودة هي `/uploads/` و`/theme/` بس، وبساطة بيقدمهم بنفسه بالهيدرز الصح. مش محتاج alias للمجلد.
- خلّي المجلد بره `/var/www` ومقروء لمستخدم الخدمة بس.
- متنقلش `data/` لمجلد عام، ومتحطهاش في git.

لو انت على استضافة مشتركة لازم فيها سيرفر ملفات ثابت، حط صفحة مؤقتة بس في مجلد الويب وشغّل بساطة على VPS صغير.

## 3) Nginx وHTTPS

```
sudo cp /opt/basata/app/deploy/basata-proxy.conf /etc/nginx/basata-proxy.conf
sudo cp /opt/basata/app/deploy/nginx.conf /etc/nginx/sites-available/basata
sudo nano /etc/nginx/sites-available/basata
```

استبدل `example.com` في كل مكان. خد الشهادة الأول:

```
sudo certbot certonly --nginx -d example.com -d www.example.com
sudo ln -s /etc/nginx/sites-available/basata /etc/nginx/sites-enabled/basata
sudo nginx -t
sudo systemctl reload nginx
```

بعدها افتح `https://example.com/install` وكمّل المعالج.

## 4) ليه TRUST_PROXY مهم

من غير الإعداد ده بساطة بتشوف كل الزوار كأنهم عنوان `127.0.0.1` (عنوان Nginx)، فحد الدخول (rate limit) هيتطبق على الكل مرة واحدة. وبالعكس، لو ضبطته غلط وبساطة مكشوفة مباشرة، أي حد يقدر يزوّر الهيدر `X-Forwarded-For`. القاعدة:

- Nginx قدام بساطة: `TRUST_PROXY=1`
- مفيش proxy: `TRUST_PROXY=0` (الافتراضي)

## 5) تحديد المعدل (Rate limiting)

بساطة فيها حد لمحاولات الدخول لكل عنوان IP. وNginx بيضيف طبقة تانية (`limit_req`) موجودة في `deploy/nginx.conf`.

## 6) الجدار الناري

```
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

متفتحش المنفذ 3000 للإنترنت.

## 7) Apache بدل Nginx

الملف الجاهز:

```
deploy/apache.conf
```

فعّل الوحدات:

```
sudo a2enmod proxy proxy_http headers ssl rewrite
```

ملحوظة: إعدادات Nginx وApache لسه ما اتجرّبتش على سيرفر حقيقي، اعمل `nginx -t` الأول.

## 8) التحديث

```
cd /opt/basata/app
git pull
sudo systemctl restart basata
```

خد نسخة احتياطية قبل أي تحديث.

## 9) اختبر من بره

- افتح الموقع من جهاز تاني على HTTPS.
- تأكد إن `http://` بيحوّل لـ `https://`.
- تأكد إن `http://SERVER-IP:3000` مبيفتحش.
