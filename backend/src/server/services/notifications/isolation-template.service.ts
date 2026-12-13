import 'server-only';
import QRCode from 'qrcode';
import { prisma } from '@/server/db/client';

export type IsolationTemplateType = 'whatsapp' | 'email' | 'html_page';

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** 0812-3456 7890 / +62 812... -> 6281234567890, for wa.me links. */
export function phoneForWaLink(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('0')) return '62' + digits.slice(1);
  return digits;
}

/**
 * The template Settings > Isolir selected for this channel. Falls back to the
 * oldest active template of that type when none is selected (or the selected
 * one was deleted/deactivated), so a customer is never left without a notice.
 */
export async function pickIsolationTemplate(type: IsolationTemplateType, selectedId?: string | null) {
  if (selectedId) {
    const selected = await prisma.isolationTemplate.findFirst({ where: { id: selectedId, type, isActive: true } });
    if (selected) return selected;
  }
  return prisma.isolationTemplate.findFirst({ where: { type, isActive: true }, orderBy: { createdAt: 'asc' } });
}

export interface IsolationVarsInput {
  user: {
    username: string; name: string | null; phone: string | null; customerId: string | null;
    address: string | null; expiredAt: Date | string | null;
    profileName?: string | null; areaName?: string | null;
  };
  company: {
    name: string | null; phone: string | null; email: string | null; baseUrl: string | null;
    isolationRateLimit: string | null;
  } | null;
  paymentLink: string;
  totalUnpaid: number;
}

/** Every placeholder an isolation template can use (WhatsApp, email and landing page). */
export async function buildIsolationVars({ user, company, paymentLink, totalUnpaid }: IsolationVarsInput): Promise<Record<string, string>> {
  const baseUrl = (company?.baseUrl || '').replace(/\/+$/, '');
  const fmtDate = (d: Date | string | null) =>
    d ? new Date(d).toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }) : '-';
  // Generate locally; on failure keep the payment link available, not an external QR fallback.
  let qrCodeImage = '';
  try { if (paymentLink) qrCodeImage = await QRCode.toDataURL(paymentLink, { width: 200, margin: 2 }); } catch { /* optional QR */ }
  return {
    customerName: user.name || user.username,
    customerId: user.customerId || '-',
    username: user.username,
    phoneNumber: user.phone || '-',
    profileName: user.profileName || '-',
    area: user.areaName || '-',
    address: user.address || '-',
    expiredDate: fmtDate(user.expiredAt),
    gracePeriodEnd: '-',
    totalUnpaid: totalUnpaid > 0 ? new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(totalUnpaid) : '-',
    rateLimit: company?.isolationRateLimit || '-',
    paymentLink,
    qrCode: paymentLink,
    qrCodeImage,
    companyName: company?.name || '',
    companyPhone: company?.phone || '',
    companyWhatsapp: company?.phone || '',
    companyPhoneClean: phoneForWaLink(company?.phone || ''),
    companyEmail: company?.email || '',
    companyWebsite: baseUrl,
  };
}

/** Unknown placeholders are dropped rather than sent as raw {{name}}. */
export function renderIsolationTemplate(tpl: string, vars: Record<string, string>, escape: boolean): string {
  return tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, k: string) => {
    const v = vars[k] ?? '';
    return escape ? escapeHtml(v) : v;
  });
}
