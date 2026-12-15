import { Prisma, type PrismaClient } from '@prisma/client';

export class VoucherTemplateSaveError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) {
    super(message);
  }
}
const invalid = (message: string): never => { throw new VoucherTemplateSaveError(400, 'INVALID_TEMPLATE', message); };
const tooLarge = (): never => { throw new VoucherTemplateSaveError(413, 'TEMPLATE_TOO_LARGE', 'حجم القالب يتجاوز سعة التخزين الحالية. قلّل حجم صورة الخلفية ثم أعد المحاولة.'); };

export function parseTemplateSave(raw: unknown, creating: boolean) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return invalid('بيانات القالب غير صالحة.');
  const body = raw as Record<string, unknown>;
  const {name, htmlTemplate, visualConfig, backgroundImage, isDefault, isActive, profileIds} = body;
  if ((creating || name !== undefined) && (typeof name !== 'string' || !name.trim() || name.trim().length > 191)) return invalid('أدخل اسم قالب صالحاً (حتى 191 حرفاً).');
  if ((creating || htmlTemplate !== undefined) && (typeof htmlTemplate !== 'string' || !htmlTemplate.trim())) return invalid('محتوى القالب مطلوب.');
  // MariaDB TEXT is limited to 65535 bytes, not characters. Do not silently truncate.
  if (typeof htmlTemplate === 'string' && Buffer.byteLength(htmlTemplate, 'utf8') > 65535) return tooLarge();
  if (visualConfig !== undefined && visualConfig !== null && (typeof visualConfig !== 'object' || Array.isArray(visualConfig))) return invalid('إعدادات تصميم القالب غير صالحة.');
  if (backgroundImage !== undefined && backgroundImage !== null && typeof backgroundImage !== 'string') return invalid('صورة الخلفية غير صالحة.');
  if (isDefault !== undefined && typeof isDefault !== 'boolean') return invalid('إعداد القالب الافتراضي غير صالح.');
  if (isActive !== undefined && typeof isActive !== 'boolean') return invalid('حالة القالب غير صالحة.');
  let ids: string[] | undefined;
  if (profileIds !== undefined) {
    if (!Array.isArray(profileIds) || profileIds.some(id => typeof id !== 'string' || !id.trim())) return invalid('معرّفات الباقات غير صالحة.');
    ids = [...new Set(profileIds as string[])];
  }
  return {
    data: {
      ...(typeof name === 'string' && {name: name.trim()}),
      ...(typeof htmlTemplate === 'string' && {htmlTemplate}),
      ...(visualConfig !== undefined && {visualConfig: visualConfig === null ? Prisma.DbNull : visualConfig as Prisma.InputJsonValue}),
      ...(backgroundImage !== undefined && {backgroundImage: backgroundImage as string | null}),
      ...(typeof isDefault === 'boolean' && {isDefault}),
      ...(typeof isActive === 'boolean' && {isActive}),
    },
    ids,
  };
}

export async function saveVoucherTemplate(db: Pick<PrismaClient, '$transaction'>, raw: unknown, id?: string) {
  const {data, ids} = parseTemplateSave(raw, id === undefined);
  return db.$transaction(async tx => {
    if (id !== undefined && !await tx.voucherTemplate.findUnique({where:{id},select:{id:true}})) {
      throw new VoucherTemplateSaveError(404, 'TEMPLATE_NOT_FOUND', 'القالب غير موجود.');
    }
    if (ids && ids.length && await tx.hotspotProfile.count({where:{id:{in:ids}}}) !== ids.length) {
      throw new VoucherTemplateSaveError(400, 'INVALID_PROFILES', 'إحدى الباقات المحددة غير موجودة. حدّث القائمة وأعد المحاولة.');
    }
    if (data.isDefault) await tx.voucherTemplate.updateMany({
      where:{isDefault:true, ...(id !== undefined && {id:{not:id}})}, data:{isDefault:false},
    });
    const template = id === undefined
      ? await tx.voucherTemplate.create({data:{...data,id:crypto.randomUUID(),name:data.name!,htmlTemplate:data.htmlTemplate!}})
      : await tx.voucherTemplate.update({where:{id},data});
    if (ids !== undefined) {
      if (id !== undefined) await tx.hotspotProfile.updateMany({where:{voucherTemplateId:template.id,id:{notIn:ids}},data:{voucherTemplateId:null}});
      if (ids.length) {
        const linked = await tx.hotspotProfile.updateMany({where:{id:{in:ids}},data:{voucherTemplateId:template.id}});
        if (linked.count !== ids.length) throw new VoucherTemplateSaveError(409, 'PROFILE_LINK_CONFLICT', 'تغيرت الباقات أثناء الحفظ. أعد المحاولة.');
      }
    }
    return tx.voucherTemplate.findUniqueOrThrow({where:{id:template.id},include:{profiles:{select:{id:true,name:true}}}});
  }, {isolationLevel: Prisma.TransactionIsolationLevel.Serializable});
}

export function voucherTemplateSaveFailure(error: unknown) {
  if (error instanceof VoucherTemplateSaveError) return {status:error.status,code:error.code,error:error.message};
  if (error instanceof SyntaxError) return {status:400,code:'INVALID_JSON',error:'بيانات الطلب غير صالحة.'};
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
  if (code === 'P2021' || code === 'P2022') return {status:503,code:'TEMPLATE_SCHEMA_MISMATCH',error:'مخطط قاعدة البيانات غير متوافق مع إصدار مصمم الكروت. يلزم فحص الخادم والترقية الآمنة.'};
  if (code === 'P2000') return {status:413,code:'TEMPLATE_TOO_LARGE',error:'إحدى قيم القالب تتجاوز سعة التخزين. راجع حجم الصورة واسم القالب.'};
  if (code === 'P2025') return {status:404,code:'TEMPLATE_NOT_FOUND',error:'القالب غير موجود.'};
  if (code === 'P2034' || code === 'P2002') return {status:409,code:'TEMPLATE_CONFLICT',error:'حدث تعارض أثناء الحفظ. حدّث القائمة ثم أعد المحاولة.'};
  return {status:500,code:'TEMPLATE_SAVE_FAILED',error:'تعذر حفظ القالب على الخادم. راجع سجل الخادم للتشخيص.'};
}
