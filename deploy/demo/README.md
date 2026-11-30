# النسخة التجريبية (Demo) من بيعلي

نسخة كاملة ومستقلة عن الإنتاج (قاعدة بياناتها، ملفاتها، ومفاتيحها)، معبّاة ببيانات جاهزة، وبتنعرض داخل
`iframe` من موقع واحد محدد. بترجع لحالتها الأصلية كل ليلة.

## الواجهات والحسابات

رمز التحقق لكل الحسابات هو الرمز الثابت اللي بتختاره عند التنصيب (`DEMO_OTP_CODE`، الافتراضي `123456`).

| الواجهة | Interface | الرابط | العرض | الدور / Role | الرقم |
|---|---|---|---|---|---|
| تطبيق بيعلي | be3li app | `https://be3li-app.app.kigofi.com` | جوال | مشتري / Buyer | `+962790000033` |
| | | | | بائع موثّق / Verified seller | `+962790000201` |
| تطبيق المندوب | Courier app | `https://be3li-courier.app.kigofi.com` | جوال | مندوب / Courier | `+962791112201` |
| الموقع | Website | `https://be3li-web.app.kigofi.com` | حاسوب | مشتري / Buyer | `+962790000033` |
| لوحة الإدارة | Admin panel | `https://be3li-admin.app.kigofi.com` | حاسوب | مشرف / Admin | `+962790000001` |
| الخادم | API | `https://be3li-api.app.kigofi.com` | — | — | — |

**الدخول بكبسة:** شاشة الدخول بكل واجهة بتعرض صندوق «حسابات تجريبية» فيه حسابات هاي الواجهة (مشرف باللوحة، مشتري وبائع
بالتطبيق والموقع، مندوب بتطبيق المندوب) مع الرمز؛ الزائر بيكبس على الحساب وبيدخل مباشرة بدون ما يكتب رقم ولا رمز.
إذا بدك توزّع الرمز بنفسك وما ينعرض، حط `DEMO_SHOW_ACCOUNTS=false` بـ `deploy/demo/.env` وأعد تشغيل الخادم (`docker compose up -d api`).

الروابط فوق على افتراض إن دومين موقع الأعمال (`DOMAIN` عنده) هو `app.kigofi.com`. الواجهات دايماً على
`be3li-<الاسم>.<دومين موقع الأعمال>`، والموقع الوحيد المسموح له يعرضها داخل إطار هو `https://<دومين موقع الأعمال>`.

## التشغيل

النسخة التجريبية بتشتغل **ورا Caddy تبع موقع الأعمال** (`allapp`) على نفس الخادم: ما فيها Caddy، وما بتنشر أي منفذ.
واجهاتها بتنضم للشبكة `showcase_edge` بأسماء حاويات ثابتة، و Caddy بيوصلها بالاسم:

| الدومين الفرعي | الحاوية : المنفذ |
|---|---|
| `be3li-app` | `be3li-demo-app:80` |
| `be3li-courier` | `be3li-demo-courier:80` |
| `be3li-web` | `be3li-demo-web:3000` |
| `be3li-admin` | `be3li-demo-admin:3001` |
| `be3li-api` | `be3li-demo-api:4000` |

**1.** موقع الأعمال منصّب وشغّال (هو اللي بينشئ الشبكة `showcase_edge`).

**2.** سجلات DNS من نوع A للأسماء الخمسة (`be3li-app` · `be3li-courier` · `be3li-web` · `be3li-admin` · `be3li-api`) تحت دومين موقع الأعمال، على IP الخادم.

**3.** نزّل المشروع وشغّل التنصيب كـ root:

```bash
git clone -b claude/affectionate-allen-f960y9 https://github.com/sd343434/be3li.git /root/be3li
```

```bash
bash /root/be3li/deploy/demo/install-demo.sh
```

السكربت بياخد الدومين من `allapp/deploy/.env`، بيسأل عن رمز التحقق، بيولّد مفاتيح خاصة بالنسخة التجريبية
بـ `deploy/demo/.env`، بيبني الواجهات الخمس وبيعبّي البيانات (أول مرة 10–15 دقيقة)، وبعدها بينسخ
[`be3li.caddy`](be3li.caddy) إلى `/root/allapp/deploy/sites/` وبيعيد تشغيل Caddy. الخادم بده 4GB ذاكرة على الأقل للبناء.

إذا موقع الأعمال بمجلد غير `/root/allapp`: `ALLAPP_DIR=/المسار bash deploy/demo/install-demo.sh`، أو انسخ الملف بإيدك:

```bash
cp /root/be3li/deploy/demo/be3li.caddy /root/allapp/deploy/sites/be3li.caddy
```

```bash
docker compose -f /root/allapp/deploy/docker-compose.yml restart caddy
```

**4.** بموقع الأعمال (أو من لوحته ← «المعاينات الحيّة»):

```html
<iframe src="https://be3li-app.app.kigofi.com" width="400" height="820" allow="geolocation; camera"></iframe>
<iframe src="https://be3li-courier.app.kigofi.com" width="400" height="820" allow="geolocation; camera"></iframe>
<iframe src="https://be3li-web.app.kigofi.com" width="1280" height="800"></iframe>
<iframe src="https://be3li-admin.app.kigofi.com" width="1280" height="800"></iframe>
```

`allow="geolocation; camera"` لازمة للتطبيقين: المندوب بيشارك موقعه وبيصوّر إثبات التسليم، والبائع بيحدد موقع الاستلام.
بدونها التطبيق بيشتغل بس بيطلّع رسالة «ما قدرنا نحدد موقعك».

## شو مختلف عن الإنتاج

- **الدخول:** الأرقام التجريبية فقط، برمز ثابت، بدون أي رسالة. الحسابات والرمز معروضين على شاشة الدخول (`GET /auth/demo`). أي رقم ثاني بينرفض. ما في حد لعدد مرات الدخول
  (زوّار كثير على نفس الرقم).
- **العرض داخل iframe:** كل واجهة بتبعت `Content-Security-Policy: frame-ancestors <الموقع المسموح>`، وما في
  `X-Frame-Options`. المتصفح بيرفض يعرضها داخل أي موقع ثاني. تسجيل الدخول بيتخزّن بتخزين المتصفح (مش كوكيز)
  وبينبعت للخادم بترويسة، فبيشتغل داخل الـ iframe.
- **لا شي حقيقي بيطلع:** لا SMS، لا إشعارات هاتف، لا تخزين خارجي، والدفع بالبطاقة على البوابة الوهمية.
- **مقفول على المشرف التجريبي:** صفحة «الربط والخدمات» (حفظ وتجربة)، إيقاف أي مستخدم أو تغيير دوره، وتغيير
  بيانات كليك وتفعيل الدفع بالبطاقة. الأرقام التجريبية والرمز محددين بإعدادات الخادم وما بيتغيّروا من اللوحة.
- **إعادة الضبط:** كل ليلة الساعة 3:00 (توقيت عمّان) بتنمسح كل البيانات والملفات المرفوعة وبتتعبّى من جديد،
  والجلسات المفتوحة بتنتهي.

## أوامر

| بدك | الأمر (من `deploy/demo`) |
|---|---|
| إعادة ضبط هلأ | `docker compose exec seed node /app/demo-seed/reset.mjs now` |
| تشوف سجل التعبئة وإعادة الضبط | `docker compose logs seed` |
| تحدّث لآخر نسخة | `git -C ../.. pull && docker compose up -d --build` |
| تجهّز ملف الكود للبيع (zip) | `bash ../../scripts/package.sh` ← `dist/be3li-<النسخة>.zip` (مقفول بكود تفعيل إذا خادم التراخيص شغّال) |
| توقفها وتمسح بياناتها | `docker compose down -v` (واحذف `be3li.caddy` من `allapp/deploy/sites/`) |

تغيير الدومين أو الموقع المسموح له بعد التنصيب: عدّل `deploy/demo/.env` وأعد البناء (`up -d --build`)،
لأن العناوين بتدخل ببناء الواجهات.
