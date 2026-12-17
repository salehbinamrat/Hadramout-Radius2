import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/server/db/client';
import { requirePermission } from '@/server/middleware/api-auth';
import { saveVoucherTemplate, voucherTemplateSaveFailure } from '@/lib/voucher-template-save';

// GET all templates (including linked profiles summary)
export async function GET(_request: NextRequest) {
  try {
    const authCheck = await requirePermission('vouchers.view');
    if (!authCheck.authorized) return authCheck.response;

    const templates = await prisma.voucherTemplate.findMany({
      include: {
        profiles: {
          select: { id: true, name: true },
        },
      },
      orderBy: [
        { isDefault: 'desc' },
        { createdAt: 'desc' },
      ],
    });

    return NextResponse.json(templates);
  } catch (error) {
    console.error('Get templates error:', error);
    return NextResponse.json(
      { error: 'تعذر جلب قوالب الكروت' },
      { status: 500 },
    );
  }
}

// POST create new template (supports visualConfig, backgroundImage, and profile linking)
export async function POST(request: NextRequest) {
  try {
    const authCheck = await requirePermission('hotspot.manage');
    if (!authCheck.authorized) return authCheck.response;

    const template = await saveVoucherTemplate(prisma, await request.json());
    return NextResponse.json(template, { status: 201 });
  } catch (error) {
    const failure = voucherTemplateSaveFailure(error);
    console.error('Create template error:', failure.code);
    return NextResponse.json({ error: failure.error, code: failure.code }, { status: failure.status });
  }
}
