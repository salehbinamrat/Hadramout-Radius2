# دليل الترقية الآمنة للنسخ المثبتة — حضرموت راديوس v1.1.0

## الترقية من لوحة الإدارة (المسار المعتمد)
1. افتح لوحة الإدارة ← **النظام ← التحديثات** (`ServerUpdatePanel`).
2. تحقق من تطابق `commit` (40 خانة) وبصمة `SHA-256` (64 خانة) مع الإصدار المعتمد في قناة `server-approved`.
3. اضغط **تحديث الآن** ثم أكد العملية؛ سيقوم `/usr/local/sbin/hadramout-update-request` تلقائيًا بتنفيذ المراحل السبع: `preflight` ← `verify` ← `stage` ← `backup` ← `switch` ← `health` ← `rollback` عند الفشل.

## الترقية اليدوية عبر SSH
1. أنشئ نسخة احتياطية كاملة لقاعدة البيانات (`mysqldump --single-transaction`) ومجلد الرفوعات والقوالب قبل أي خطوة.
2. نفّذ `frontend/vps-install/updater.sh --commit <40-hex> --sha256 <64-hex>` أو استبدل الكود في مجلد معزول ثم شغّل `npx prisma migrate deploy` (الترحيل `20261213_p0_central_radius_and_templates` إضافي وغير مدمر ولا يحذف أي بيانات).
3. تحقق من صحة الخدمات (`/api/health` و`/api/radius/connection-status`) قبل فتح الخدمة.
