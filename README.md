# بيعلي — be3li

منصة بيع وشراء: تطبيق موبايل، موقع ويب، لوحة إدارة، وتطبيق «توصيل بيعلي» للمندوبين.
المرجع الأساسي هو وثيقة المنتج، والتنفيذ ماشي بالمراحل المذكورة فيها (القسم 10).

## وين وصلنا

**المرحلة 1 — الأساس: خالصة.** الـ monorepo، الهوية (`packages/ui`)، قاعدة البيانات،
تسجيل الدخول بـ OTP، والأدوار والصلاحيات. باقي المراحل (2–10) لسا ما بلّشت.

## البنية

| المسار | شو فيه |
| --- | --- |
| `apps/api` | الخادم: NestJS + Prisma + PostgreSQL |
| `apps/mobile` | تطبيق بيعلي (مشتري + بائع): Expo / React Native |
| `apps/courier` | تطبيق توصيل بيعلي للمندوبين: Expo / React Native |
| `apps/web` | الموقع: Next.js |
| `apps/admin` | لوحة الإدارة: Next.js |
| `packages/ui` | ألوان وخطوط الهوية (design tokens) والشعار |
| `packages/shared` | الأنواع المشتركة، عميل الـ API، النصوص (عربي/إنجليزي) |
| `packages/mobile-kit` | الكود المشترك بين تطبيقي الموبايل |
| `packages/web-kit` | الكود المشترك بين الموقع ولوحة الإدارة |

## التشغيل

المطلوب: Node 20+، pnpm 10، و PostgreSQL 16 (أو Docker).

```bash
pnpm install
docker compose up -d                      # قاعدة البيانات
cp apps/api/.env.example apps/api/.env    # وحط رقمك بـ ADMIN_PHONES عشان تصير مشرف
pnpm db:migrate
pnpm db:seed
pnpm dev:api                              # http://localhost:4000
```

وبنوافذ ثانية، اللي بدك تشغّله:

```bash
pnpm dev:web      # الموقع        http://localhost:3000
pnpm dev:admin    # لوحة الإدارة   http://localhost:3001
pnpm dev:mobile   # تطبيق بيعلي (Expo)
pnpm dev:courier  # تطبيق المندوبين (Expo)
```

بوضع التطوير ما في رسائل SMS حقيقية: رمز التحقق بيظهر على شاشة الدخول وبالـ log تبع الخادم.

## الاختبارات

```bash
pnpm test        # كل الاختبارات (اختبارات الخادم بتحتاج قاعدة be3li_test)
pnpm typecheck
```

## قواعد مهمة

- الخادم هو اللي بيفرض الصلاحيات، مش التطبيق: كل المسارات بتحتاج تسجيل دخول إلا المعلّم
  عليها `@Public()`، و `@Roles()` و `@ApprovedSeller()` بيحددوا مين بيدخل.
- حساب المندوب بتنشئه الإدارة فقط، ولوحة الإدارة بتدخّل المشرفين فقط.
- خلفية الشاشات بيضاء (`color.screen`)، والكريمي للبطاقات. النص على البرتقالي دائماً بلون الحبر.
- أي نص بالواجهة لازم ينضاف بالعربي والإنجليزي في `packages/shared/src/i18n.ts`.
