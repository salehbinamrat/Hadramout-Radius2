# دليل التثبيت الجديد على خادم Debian — حضرموت راديوس v1.1.0

## المتطلبات
- Debian 12 (Bookworm) أو أحدث، Node.js 20+، `pnpm`، MariaDB 10.11+، FreeRADIUS 3.2+، Nginx.

## خطوات التثبيت
1. فك ضغط الحزمة المصدرية `Hadramout-RADIUS-v1.1.0-improved-source.zip` والتحقق من بصمتها عبر `sha256sum -c SHA256SUMS.txt`.
2. إعداد ملفات البيئة `.env` لـ `backend` و`frontend` (دون رفعها إلى Git).
3. تثبيت التبعيات وبناء النظام:
   ```bash
   pnpm install --frozen-lockfile
   cd backend && npx prisma generate && npx prisma migrate deploy && pnpm build
   cd ../frontend && pnpm build
   ```
4. نسخ إعدادات FreeRADIUS من `backend/freeradius-config/sites-available/default` إلى `/etc/freeradius/3.0/sites-available/default` وإعادة تشغيل `freeradius`.
5. رفع قالب صفحة الدخول `deploy/mikrotik-hotspot-login/login.html` إلى مجلد `hotspot/` داخل MikroTik (RouterOS v6/v7).
6. مراجعة الدليل التشغيلي الكامل في `docs/HADRAMOUT-RADIUS-OPERATIONS-GUIDE.md`.
