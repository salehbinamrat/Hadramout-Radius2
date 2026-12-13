# حضرموت راديوس 2 — Hadramout Radius2

نظام متكامل لإدارة شبكات الإنترنت والهوتسبوت وPPPoE والمحاسبة وFreeRADIUS وMikroTik وStarlink، مبني على بنية `pnpm` Monorepo (واجهة Next.js + خادم API مستقل + FreeRADIUS + خدمة واتساب + تطبيقات Flutter).

> **الإصدار الحالي:** `1.1.0`  
> **المنطقة الزمنية الافتراضية:** `Asia/Aden` (`+03:00`)  
> **العملة والهوية:** العربية (RTL) مع دعم الريال اليمني (`YER`) وخريطة افتراضية لمنطقة السويري، حضرموت (`15.979722, 49.020000`).

> **مستودع مستقل:** https://github.com/salehbinamrat/Hadramout-Radius2.git  
> **حالة القبول:** مرشح تطويري — لا `server-approved`، ولا تثبيت أو ترقية إنتاجية قبل اجتياز فحوص GitHub والمختبر. لا تغيّر `origin` لخادم المشروع القديم إلى هذا المستودع. يلزم خادم/مختبر مستقل؛ مسارات الخدمة الداخلية القديمة محفوظة للتوافق ولا تسمح بتثبيت النسختين معًا على المضيف نفسه.
> **دليل المرحلة:** [التقرير](RADIUS2_DEVELOPMENT_REPORT_AR.md) · [المرجعيات](RADIUS2_REFERENCE_REPORT_AR.md).

## أبرز المميزات
- **مركزية RADIUS الكاملة:** إدارة الكروت والمصادقة والأرصدة بدقة 64-bit (`Gigawords`) وحاجز برمجي صارم يمنع نسخ كروت وضع `RADIUS` إلى مستخدمي MikroTik المحليين.
- **محاسبة متكررة (Idempotent) وفصل فوري عبر CoA:** حماية من تكرار حزم المحاسبة وتأخرها مع دعم الأرصدة الكبيرة (>150 GiB) وتفريق مدة الاستخدام الفعلية عن الصلاحية التقويمية.
- **إدارة أجهزة Starlink (`SL1`/`SL2a`):** تشخيص رسمي عبر `grpcurl` و`device.proto` مع التحقق من معرّف UT ومنع SSRF.
- **نظام تحديث آمن من لوحة التحكم:** نسخ احتياطي لـ MariaDB، تحقق من التوافق، فحص صحة Nginx بصيغة fail-closed، وتراجع تلقائي عند الفشل.
- **أمان محصّن:** مصادقة وكلاء Fail-Closed، حماية ضد تزوير `X-Forwarded-For`، محدد معدل محدود بالذاكرة، وسياسة CORS صريحة.
- **واجهة منظّفة بدون خيارات الألياف الضوئية:** مخصصة لبيئة شبكات الهوتسبوت وMikroTik وStarlink.

## التشغيل والتثبيت (Debian 12 / 13)
1. ضبط متغيرات البيئة في `backend/.env` و`frontend/.env` (بما فيها `ALLOWED_ORIGINS` و`NEXTAUTH_SECRET` و`DATABASE_URL`).
2. تثبيت الاعتماديات وبناء الحزم عبر `pnpm install --frozen-lockfile && pnpm build`.
3. تشغيل التثبيت أو التحديث الآمن عبر أدوات `frontend/vps-install/` ومراجعة `docs/SAFE-SERVER-UPDATE.md` و`docs/HADRAMOUT-AUDIT-AND-CHANGES-AR.md`.

## الاختبارات السريعة
```bash
node --test backend/tests/p0-hardening-suite.test.mjs
node --test mobile/scripts/server-config.test.mjs
```
