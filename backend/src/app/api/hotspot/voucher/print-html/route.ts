import { NextRequest, NextResponse } from 'next/server';
import { requirePermission } from '@/server/middleware/api-auth';
import { printVoucherHtml } from '@/server/services/voucher-print.service';

export async function POST(request: NextRequest) {
  const auth = await requirePermission('vouchers.view');
  if (!auth.authorized) return auth.response;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'طلب غير صالح' }, { status: 400 });
  return printVoucherHtml(body);
}
