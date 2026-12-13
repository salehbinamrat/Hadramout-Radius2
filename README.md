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

## سجل تغييرات Radius2

يقتصر الملخص على إصدارات المشروع المستقل. محفوظات المشروع السابق تبقى في [CHANGELOG.md](CHANGELOG.md)، ولا تمثل اعتمادًا للإنتاج.

<!-- AUTO-CHANGELOG:START -->

### [Unreleased] — P0 stabilization candidate

- تشديد ملكية الحسابات المركزية والمحلية، وتعطيل المزامنة والحذف غير الموثوقين.
- قراءة الأرصدة والأرشيف بشكل متسق، تعليق حذف سجلات المحاسبة، وتحديد NAS والجلسة لطلب الفصل.
- إغلاق واجهة حالة الكرت غير المصرح بها، QR محلي وقوالب لكل باقة، وإصلاح مراجع الألياف المفقودة.
- إضافة اختبارات الانحدار وتحسين فحص CI. حالة الاختبارات والقيود في STABILIZATION_REPORT_AR.md.

### [1.1.0] - 2026-12-13

### الإصلاحات الحرجة (P0 — مركزية RADIUS والمصادقة والأرصدة والمحاسبة)
- **مركزية RADIUS الكاملة ومنع نسخ الكروت إلى MikroTik**:
  - إنشاء السياسة المركزية الموحدة `evaluateCentralAccountWritePolicy` في `backend/src/lib/mikrotik-voucher-guard.ts` وتطبيقها في `hotspot-voucher.service.ts` و`arp-hotspot.service.ts` و`ppp-secret.service.ts` (منع `/ip/hotspot/user` و`/ppp/secret` وUser Manager لأي حساب RADIUS أو غير محدد الملكية).
  - إزالة جميع استدعاءات `syncVoucherToAssignedRouter` من مسارات إنشاء الكروت الخمسة: لوحة الإدارة (`hotspot.service.ts`)، الوكلاء (`agent/generate-voucher/route.ts`)، استيراد CSV (`hotspot/voucher/bulk/route.ts`)، الدفع الإلكتروني (`order-settlement.service.ts`)، وإعادة المزامنة (`hotspot/voucher/resync/route.ts`).
  - فصل تشخيص اتصالات MikroTik API وRADIUS Auth وAccounting وCoA عبر `backend/src/app/api/radius/connection-status/route.ts` وواجهة `RadiusConnectionStatusPanel.tsx`.
- **المصادقة Fail-Closed وأنماط الدخول الثلاثة**:
  - تعديل `backend/src/app/api/radius/authorize/route.ts` و`backend/freeradius-config/sites-available/default` (`fail = reject`) لمنع إرجاع `HTTP 204` عند الأخطاء أو فقدان اسم المستخدم.
  - إصلاح `voucher-creation-mode.ts` و`voucher-login-policy.ts` ومخططات Zod (`features/hotspot/schemas.ts` و`features/agents/schemas.ts`) و`hotspot.service.ts` و`hotspot-sync.service.ts` و`bulk/route.ts` لحفظ ودعم الأنماط الثلاثة فعليًا (`username_only`، `same`، `different`) دون تحويل `username-only` إلى `same` ودون فرض كلمة مرور غير معلنة.
  - إضافة قالب صفحة دخول MikroTik RouterOS v6/v7 (`deploy/mikrotik-hotspot-login/login.html`).
- **الأرصدة 64-bit والأرشفة قبل حذف `radacct` وCoA**:
  - تعزيز `backend/src/lib/radius-quota.ts` لحسابات `BigInt` الدقيقة حتى `1 TB+`، وحراسة منع تحوّل الكرت المحدود إلى غير محدود عند تلف الحصة، ودعم السرعات المفتوحة.
  - إضافة جدول `radacct_usage_archive` مع ترحيل إضافي غير مدمر (`20261213_p0_central_radius_and_templates/migration.sql`) وتحديث `radacct-retention.ts` للترحيل الذري قبل الحذف وربطه بـ `authorize` و`accounting`.
  - تحصين `coa.service.ts` باستخدام `execFile` بدل استدعاء الصدفة مع إعادة محاولة مضبوطة.
- **الأمان وتسجيل الخروج**:
  - تصحيح ترتيب معاملات `extractPortalToken('customer', request.headers)` في `backend/src/app/api/customer/auth/logout/route.ts` وتوحيد `rate-limit.ts` على `extractTrustedClientIp`.

### التطويرات والتعريب وإزالة الألياف (P1–P2)
- **مصمم الكروت وربط القوالب بالباقات**: إضافة `visualConfig` و`backgroundImage` و`hotspotProfile.voucherTemplateId` وربطها بالطباعة الجماعية `print-html/route.ts` والمحرر المرئي `VoucherVisualEditor.tsx`.
- **التحديث اليدوي الآمن**: التحقق من منظومة `ServerUpdatePanel.tsx` و`changelog/route.ts` و`updater.sh` وتحديث `update-source.ts` لقبول حزم `hadramout-*.apk` و`salfanet-*.apk`.
- **إزالة الألياف الضوئية بالكامل**: حذف 18 مسار API و4 صفحات إدارية و5 مجلدات مكونات ومهام جدولة (`olt_poll`, `acs_alert`, `cron/acs-alert`) وقوائم ONT من تطبيقات Flutter دون حذف الجداول التاريخية.
- **تطبيق المشترك والهوية والتعريب**: إضافة `api/customer/voucher-status/route.ts` و`voucher_status_service.dart`، وتوحيد الإصدار `1.1.0`، وإحداثيات السويري بحضرموت (`15.979722, 49.020000`)، و`arabic-digits.ts`.

### الاختبارات المنفذة
- تنفيذ 29 اختبارًا آليًا عبر `node --test` (بما فيها حزمة الاختبارات السلوكية الجديدة `p0-behavioral-radius-and-vouchers.test.mjs`): **29/29 ناجحة**، مع توثيق الاختبارات الميدانية غير المنفذة في `TEST_RESULTS.md`.

<!-- AUTO-CHANGELOG:END -->
