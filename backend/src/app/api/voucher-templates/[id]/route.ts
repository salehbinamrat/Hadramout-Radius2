import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/server/db/client';
import { requirePermission } from '@/server/middleware/api-auth';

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
    const body = await request.json();
    const { name, htmlTemplate, visualConfig, backgroundImage, isDefault, isActive, profileIds } = body;

    if (isDefault) {
      await prisma.voucherTemplate.updateMany({
        where: { isDefault: true, id: { not: id } },
        data: { isDefault: false },
      });
    }

    await prisma.voucherTemplate.update({
      where: { id },
      data: {
        ...(name !== undefined && { name: String(name).trim() }),
        ...(htmlTemplate !== undefined && { htmlTemplate: String(htmlTemplate) }),
        ...(visualConfig !== undefined && { visualConfig }),
        ...(backgroundImage !== undefined && { backgroundImage }),
        ...(isDefault !== undefined && { isDefault: Boolean(isDefault) }),
        ...(isActive !== undefined && { isActive: Boolean(isActive) }),
      },
    });

    if (Array.isArray(profileIds)) {
      const validIds = profileIds.filter((x: unknown) => typeof x === 'string');
      await prisma.$transaction([
        prisma.hotspotProfile.updateMany({
          where: { voucherTemplateId: id, id: { notIn: validIds } },
          data: { voucherTemplateId: null },
        }),
        ...(validIds.length > 0
          ? [
              prisma.hotspotProfile.updateMany({
                where: { id: { in: validIds } },
                data: { voucherTemplateId: id },
              }),
            ]
          : []),
      ]);
    }

    const updated = await prisma.voucherTemplate.findUnique({
      where: { id },
      include: { profiles: { select: { id: true, name: true } } },
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error('Update template error:', error);
    if (error.code === 'P2025') {
      return NextResponse.json({ error: 'القالب غير موجود' }, { status: 404 });
    }
    return NextResponse.json({ error: 'تعذر تحديث القالب' }, { status: 500 });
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
