import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/server/db/client';
import { requirePermission } from '@/server/middleware/api-auth';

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

    const body = await request.json();
    const { name, htmlTemplate, visualConfig, backgroundImage, isDefault, isActive, profileIds } = body;

    if (!name || !htmlTemplate) {
      return NextResponse.json(
        { error: 'اسم القالب ومحتوى HTML مطلوبان' },
        { status: 400 },
      );
    }

    if (isDefault) {
      await prisma.voucherTemplate.updateMany({
        where: { isDefault: true },
        data: { isDefault: false },
      });
    }

    const template = await prisma.voucherTemplate.create({
      data: {
        id: crypto.randomUUID(),
        name: String(name).trim(),
        htmlTemplate: String(htmlTemplate),
        ...(visualConfig !== undefined && { visualConfig }),
        ...(backgroundImage !== undefined && { backgroundImage }),
        isDefault: Boolean(isDefault),
        isActive: isActive !== undefined ? Boolean(isActive) : true,
      },
    });

    if (Array.isArray(profileIds) && profileIds.length > 0) {
      await prisma.hotspotProfile.updateMany({
        where: { id: { in: profileIds.filter((x: unknown) => typeof x === 'string') } },
        data: { voucherTemplateId: template.id },
      });
    }

    const full = await prisma.voucherTemplate.findUnique({
      where: { id: template.id },
      include: { profiles: { select: { id: true, name: true } } },
    });

    return NextResponse.json(full || template, { status: 201 });
  } catch (error) {
    console.error('Create template error:', error);
    return NextResponse.json(
      { error: 'تعذر حفظ القالب على الخادم' },
      { status: 500 },
    );
  }
}
