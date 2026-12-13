import 'server-only';
import { NextResponse } from 'next/server';
import { prisma } from '@/server/db/client';
import { renderVoucherTemplate, getPrintableHtml } from '@/lib/utils/templateRenderer';
import QRCode from 'qrcode';
import { escapeHtml, fillVisualVoucher, chooseVoucherTemplate } from '@/lib/voucher-print-policy';
import { formatQuotaBytes } from '@/lib/radius-quota';


/** Server-side print rendering, scoped to the caller's agent ID when present. */
export async function printVoucherHtml(body: any, agentId?: string) {
  try {
    const codes: string[] = Array.isArray(body.codes)
      ? [...new Set<string>(body.codes.filter((c: unknown): c is string => typeof c === 'string' && c.length > 0 && c.length <= 255))]
      : [];
    const paper: string = ['a4', '58', '80'].includes(body.paper) ? body.paper : 'a4';
    if (!codes.length || codes.length > 500) {
      return NextResponse.json({ error: 'اختر من 1 إلى 500 كرت للطباعة في الطلب الواحد' }, { status: 400 });
    }

    const vouchers = await prisma.hotspotVoucher.findMany({
      where: { code: { in: codes }, ...(agentId ? { agentId } : {}) },
      include: {
        profile: {
          include: {
            voucherTemplate: true,
          },
        },
        router: true,
      },
    });
    if (vouchers.length !== codes.length) {
      return NextResponse.json({ error: 'لم يتم العثور على الكروت المطلوبة' }, { status: 404 });
    }

    const order = new Map(codes.map((c, i) => [c, i]));
    vouchers.sort((a, b) => (order.get(a.code) ?? 0) - (order.get(b.code) ?? 0));

    // Resolve each card independently: explicit override > its profile > fallback.
    const explicit = body.templateId ? await prisma.voucherTemplate.findFirst({
      where: { id: String(body.templateId), isActive: true },
    }) : null;
    if (body.templateId && !explicit) {
      return NextResponse.json({ error: 'القالب المحدد غير متاح' }, { status: 404 });
    }
    const fallback = explicit ? null : (await prisma.voucherTemplate.findFirst({
      where: { isActive: true, isDefault: true }, orderBy: { id: 'asc' },
    })) ?? (await prisma.voucherTemplate.findFirst({ where: { isActive: true }, orderBy: { createdAt: 'desc' } }));
    const company = await prisma.company.findFirst({ select: { name: true } });
    const unitAr: Record<string, string> = { MINUTES: 'دقيقة', HOURS: 'ساعة', DAYS: 'يوم', MONTHS: 'شهر' };
    const parts: string[] = [];
    const usedTemplates = new Map<string, { id: string; name: string }>();
    for (const [idx, v] of vouchers.entries()) {
      const template = chooseVoucherTemplate(explicit, v.profile.voucherTemplate, fallback);
      if (!template) return NextResponse.json({ error: 'لا يوجد قالب نشط لإحدى الباقات' }, { status: 404 });
      usedTemplates.set(template.id, { id: template.id, name: template.name });
      const networkName = v.router?.name || company?.name || 'حضرموت راديوس';
      const isUserOnly = ['username_only', 'username-only'].includes(String(v.voucherType || '').toLowerCase());
      const passwordDisplay = isUserOnly ? '' : (v.password || v.code);
      if (template.htmlTemplate.includes('class="hr-voucher-card"')) {
        const qrData = isUserOnly ? v.code : `${v.code}:${passwordDisplay}`;
        // Local QR generation; credentials never leave this server.
        const qrImage = template.htmlTemplate.includes('{{qr}}')
          ? `<img src="${await QRCode.toDataURL(qrData, { width: 240, margin: 2, errorCorrectionLevel: 'M' })}" alt="QR" style="width:100%;height:100%;object-fit:contain;" />` : '';
        parts.push(fillVisualVoucher(template.htmlTemplate, {
          username: v.code, password: passwordDisplay, profile: v.profile.name,
          price: String(v.profile.sellingPrice), quota: formatQuotaBytes(v.profile.usageQuota),
          duration: v.profile.usageDuration ? `${v.profile.usageDuration} ${unitAr[v.profile.usageDurationUnit] || v.profile.usageDurationUnit}` : 'غير محدود',
          validity: `${v.profile.validityValue} ${unitAr[v.profile.validityUnit] || v.profile.validityUnit}`,
          serial: `${v.batchCode || 'HR'}-${String(idx + 1).padStart(4, '0')}`, network: networkName,
        }, qrImage));
      } else {
        parts.push(renderVoucherTemplate(template.htmlTemplate, [{
          code: escapeHtml(v.code), secret: escapeHtml(passwordDisplay), total: v.profile.sellingPrice,
          profile: { name: escapeHtml(v.profile.name), validityValue: v.profile.validityValue,
            validityUnit: v.profile.validityUnit, usageQuota: v.profile.usageQuota == null ? null : Number(v.profile.usageQuota),
            usageDuration: v.profile.usageDuration ?? undefined },
          router: v.router ? { name: escapeHtml(v.router.name), shortname: escapeHtml((v.router as { shortname?: string }).shortname || '') } : undefined,
        }], { currencyCode: 'YER', companyName: escapeHtml(networkName) }));
      }
    }
    const rendered = parts.join('\n');

    let html = getPrintableHtml(rendered).replace('<head>', `<head>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">`);
    if (paper !== 'a4') {
      const mm = paper === '58' ? 58 : 80;
      html = html.replace(
        '</head>',
        `<style>
  @page { size: ${mm}mm auto; margin: 0; }
  html, body { width: ${mm}mm !important; height: auto !important; margin: 0 !important; padding: 0 !important; }
  .voucher-container { display: block !important; min-height: 0 !important; width: ${mm}mm !important; }
  .voucher-container > * { page-break-after: always; break-after: page; }
</style>
</head>`,
      );
    }

    return NextResponse.json({
      success: true,
      html,
      template: usedTemplates.size === 1 ? [...usedTemplates.values()][0] : null,
      templates: [...usedTemplates.values()],
      count: vouchers.length,
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[Voucher print-html] error:', error);
    return NextResponse.json({ error: 'تعذر تجهيز صفحة الطباعة' }, { status: 500 });
  }
}
