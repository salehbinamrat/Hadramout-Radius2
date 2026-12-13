# تقرير الاستفادة من المرجعيات — حضرموت راديوس 2 — مرحلة الاستقلال والتثبيت

المرجع المعتمد: [المكتبة الهندسية المشتركة في Notion](https://app.notion.com/p/4237d0c3ee9881749acae6b0020daf3e). هذه الجولة تعتمد الأفكار الموثقة سابقًا، ولا تدعي إعادة تدقيق الشفرة أو تثبيت SHA أو الترخيص الحالي لكل مستودع خارجي. لم تُنقل شفرات خارجية أو تضف تبعيات جديدة. تحفظ بنية Next.js/TypeScript/Prisma/MariaDB/FreeRADIUS/Flutter الحالية، ولا تستبدلها ببنية مشروع Radius الآخر.

| المرجع | الاستفادة/حالة التطبيق في هذه المرحلة | دليل التنفيذ أو سبب التأجيل |
|---|---|---|
| SALFANET RADIUS — https://github.com/mikrotikscript/salfanet-radius | الحفاظ على البنية المتكاملة الحالية وحقوق المصدر | لم تتغير تقنيات المشروع أو معرفات الحزم؛ لم يعاد فحص upstream |
| ISPGrid — https://github.com/ispgrid/ispgrid | مبدأ عزل بوابة المشترك وفواتيره حسب الهوية الموثقة | check-isolation/route.ts، isolation-session.ts، radius2-isolation-privacy.test.mjs؛ الاختبار ليس مختبر فواتير أو معاملات مالية |
| OpenWISP RADIUS — https://github.com/openwisp/openwisp-radius | فصل مصادقة الحساب عن معرف الجهاز/عنوانه؛ حماية الوصول للبيانات | التحقق من الجلسة والمالك قبل الاستعلام، ورفض الجلسات غير الموثقة؛ نفس اختبار الخصوصية |
| Pikro — https://github.com/digino/pikro | توليد QR محلي وحماية بيانات الطباعة؛ اتساق عقد التصميم | isolation-template.service.ts، voucher-design-file.ts في الواجهتين، voucher-design-file.test.mjs؛ توليد QR الفعلي يحتاج تثبيت المكتبة وتشغيل الخادم |
| ToughRADIUS — https://github.com/talkincode/toughradius | عدم التراجع عن محاسبة RADIUS والعدادات | تشغيل اختبارات P0 السابقة؛ لم يعدل محرك المحاسبة في هذه الجولة |
| RuoYi Radius — https://gitee.com/panweilei/ruoyi-radius | فصل الهوية والصلاحيات؛ الحفاظ على دقة الرصيد | سياسة جلسة العزل واختبارات عدم التراجع السابقة؛ لم تستورد الشفرة أو تبدل قاعدة البيانات |
| NetFleet — https://github.com/ITConnectGE/netfleet | مبدأ عزل الصلاحيات والمصادر | منع القراءة دون مالك موثق؛ اختبار رفض مصدر التحديث القديم. لا تغيير موصلات الراوتر |
| MikroTik Manager — https://github.com/2GT-Media-Group-LLC/mikrotik-manager | مبدأ عدم خلط حالة الاتصال مع نجاح العملية | لا تغيير على الراوتر؛ مختبر API/CoA وv6/v7 مؤجل |
| RADIUSdesk — https://github.com/RADIUSdesk/rdcore | مرجع إدارة NAS والباقات المركزية | لم تضف ميزات إدارة جديدة؛ مراجعة لاحقة عند اختبار الشبكات المتعددة |
| PHPNuxBill — https://github.com/hotspotbilling/phpnuxbill | مرجع الفوترة والتجديد الذري | لم يغير منطق المبالغ/العملة أو المعاملات المالية؛ مراجعة تكامل قاعدة البيانات مطلوبة |
| daloRADIUS — https://github.com/lirantal/daloradius | مرجع المحاسبة والتقارير | لا تعديل للأرشفة؛ تبقى معلقة لأسباب السلامة |
| Mikhmon V3 — https://github.com/laksa19/mikhmonv3 | تجربة إدارة الكروت | الحفاظ على 3 أنماط دخول، مراجعة اختبار قديم كان يدمج اسم المستخدم فقط مع النمط المتطابق؛ لا نسخ لمسار QR الخارجي |
| WireSpot — https://github.com/Uszkido/wirespot | الطباعة وتجربة الهاتف | لا ادعاء بتنفيذ طباعة حرارية أو اختبار جهاز في هذه الجولة |
| HertzBeat — https://github.com/apache/hertzbeat | مؤشرات مراقبة الصحة | لا إضافة منصة مراقبة؛ مؤجل لفجوة محددة بعد اختبار النظام |
| Nightingale — https://github.com/ccfos/nightingale | إدارة التنبيهات | لا إضافة خدمة أو ادعاء قياس؛ مؤجل |
| Starlink Exporter — https://github.com/clarkzjw/starlink_exporter | مؤشرات الأطباق المحلية | المحافظة على وظائف Starlink، لا تعديل أو قياس جديد |

بقية مراجع المكتبة المشتركة تبقى مراجع مرشحة حسب الفجوة. لا تعتبر جميع المرجعيات مطبقة بمجرد إدراجها. التحقق المباشر من commit SHA والترخيص والملف المرجعي وإثبات الأداء أو التكامل شرط قبل إعادة استخدام أي شيفرة في مرحلة لاحقة.
