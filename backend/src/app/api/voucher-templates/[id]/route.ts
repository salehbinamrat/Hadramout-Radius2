import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/server/db/client';
import { requirePermission } from '@/server/middleware/api-auth';
import { saveVoucherTemplate, voucherTemplateSaveFailure } from '@/lib/voucher-template-save';

// GET single template
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const authCheck = await requirePermission('vouchers.view');
    if (!authCheck.authorized) return authCheck.response;

    const { id } = await context.params;
    const template = await prisma.voucherTemplate.findUnique({
      where: { id },
      include: { profiles: { select: { id: true, name: true } } },
    });

    if (!template) {
      return NextResponse.json({ error: 'القالب غير موجود' }, { status: 404 });
    }

    return NextResponse.json(template);
  } catch (error) {
    console.error('Get template error:', error);
    return NextResponse.json({ error: 'تعذر جلب القالب' }, { status: 500 });
  }
}

// PUT update template (supports visualConfig, backgroundImage, default toggle, and profile links)
export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const authCheck = await requirePermission('hotspot.manage');
    if (!authCheck.authorized) return authCheck.response;

    const { id } = await context.params;
    const updated = await saveVoucherTemplate(prisma, await request.json(), id);
    return NextResponse.json(updated);
  } catch (error) {
    const failure = voucherTemplateSaveFailure(error);
    console.error('Update template error:', failure.code);
    return NextResponse.json({ error: failure.error, code: failure.code }, { status: failure.status });
  }
}

// DELETE template (checks linked profiles first; requires ?force=true to unlink & delete)
export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const authCheck = await requirePermission('vouchers.delete');
    if (!authCheck.authorized) return authCheck.response;

    const { id } = await context.params;
    const force = request.nextUrl.searchParams.get('force') === 'true';

    const linkedProfiles = await prisma.hotspotProfile.findMany({
      where: { voucherTemplateId: id },
      select: { id: true, name: true },
    });

    if (linkedProfiles.length > 0 && !force) {
      return NextResponse.json(
        {
          error: `لا يمكن حذف القالب لأنه مرتبط بـ ${linkedProfiles.length} باقة (${linkedProfiles.map((p) => p.name).join('، ')}). أعد ربط الباقات أو أكد الحذف.`,
          linkedProfiles,
        },
        { status: 409 },
      );
    }

    if (linkedProfiles.length > 0 && force) {
      await prisma.hotspotProfile.updateMany({
        where: { voucherTemplateId: id },
        data: { voucherTemplateId: null },
      });
    }

    await prisma.voucherTemplate.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Delete template error:', error);
    if (error.code === 'P2025') {
      return NextResponse.json({ error: 'القالب غير موجود' }, { status: 404 });
    }
    return NextResponse.json({ error: 'تعذر حذف القالب' }, { status: 500 });
  }
}
