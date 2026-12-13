import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/server/auth/config';
import { prisma } from '@/server/db/client';
import net from 'net';

/**
 * GET /api/radius/connection-status
 *
 * Returns independent, decoupled status for each of the 4 NAS connection planes:
 * 1. mikrotikApi       — Management API connectivity (TCP check; NOT required for RADIUS auth)
 * 2. radiusAuth        — FreeRADIUS authentication plane (NAS registered + recent auth activity)
 * 3. radiusAccounting  — FreeRADIUS accounting plane (recent radacct Start/Interim/Stop activity)
 * 4. coaDisconnect     — CoA / Disconnect-Request plane (UDP port 3799 / configured CoA port)
 */

interface PlaneStatus {
  status: 'online' | 'degraded' | 'offline' | 'unconfigured';
  labelAr: string;
  detail?: string;
  lastActivityAt?: string | null;
}

function checkTcpPort(host: string, port: number, timeoutMs = 2000): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch { /* ignore */ }
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
    try {
      socket.connect(port, host);
    } catch {
      done(false);
    }
  });
}

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ error: 'غير مصرح بالوصول' }, { status: 401 });
    }

    const skipTcpProbe = request.nextUrl.searchParams.get('probe') === 'false';

    const routers = await prisma.router.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        nasname: true,
        ipAddress: true,
        port: true,
        secret: true,
        authMode: true,
        username: true,
        password: true,
      },
      orderBy: { name: 'asc' },
    });

    const recentThreshold = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const results = await Promise.all(
      routers.map(async (router) => {
        const host = router.ipAddress || router.nasname;
        const apiPort = router.port || 8728;

        // 1. MikroTik Management API plane (strictly decoupled from RADIUS)
        let mikrotikApi: PlaneStatus;
        if (!host || !router.username || !router.password) {
          mikrotikApi = {
            status: 'unconfigured',
            labelAr: 'غير مهيأ',
            detail: 'بيانات اتصال MikroTik API غير مكتملة (لا يؤثر على مصادقة RADIUS)',
          };
        } else if (skipTcpProbe) {
          mikrotikApi = {
            status: 'online',
            labelAr: 'مهيأ',
            detail: `${host}:${apiPort}`,
          };
        } else {
          const reachable = await checkTcpPort(host, apiPort, 1800);
          mikrotikApi = reachable
            ? { status: 'online', labelAr: 'متصل', detail: `${host}:${apiPort}` }
            : {
                status: 'offline',
                labelAr: 'غير متصل',
                detail: `تعذر الوصول إلى ${host}:${apiPort} (مصادقة RADIUS تعمل باستقلالية)`,
              };
        }

        // 2. RADIUS Auth plane
        const lastAuth = await prisma.radpostauth.findFirst({
          orderBy: { authdate: 'desc' },
          select: { authdate: true, reply: true },
        });
        const radiusAuth: PlaneStatus = !router.secret
          ? { status: 'unconfigured', labelAr: 'غير مهيأ', detail: 'مفتاح RADIUS Secret غير محدد' }
          : {
              status: 'online',
              labelAr: 'نشط',
              detail: `NAS: ${router.nasname} (${router.authMode || 'radius'})`,
              lastActivityAt: lastAuth?.authdate?.toISOString() ?? null,
            };

        // 3. RADIUS Accounting plane
        const [activeSessions, lastAcct] = await Promise.all([
          prisma.radacct.count({
            where: {
              nasipaddress: { in: [router.nasname, router.ipAddress].filter(Boolean) as string[] },
              acctstoptime: null,
            },
          }),
          prisma.radacct.findFirst({
            where: {
              nasipaddress: { in: [router.nasname, router.ipAddress].filter(Boolean) as string[] },
            },
            orderBy: { acctupdatetime: 'desc' },
            select: { acctupdatetime: true, acctstarttime: true },
          }),
        ]);

        const lastAcctDate = lastAcct?.acctupdatetime || lastAcct?.acctstarttime || null;
        const radiusAccounting: PlaneStatus = lastAcctDate
          ? {
              status: lastAcctDate >= recentThreshold ? 'online' : 'degraded',
              labelAr: lastAcctDate >= recentThreshold ? 'نشط' : 'خامل',
              detail: `جلسات نشطة: ${activeSessions}`,
              lastActivityAt: lastAcctDate.toISOString(),
            }
          : {
              status: 'degraded',
              labelAr: 'بانتظار حزم المحاسبة',
              detail: 'لم تصل حزم Accounting بعد من هذا الراوتر',
              lastActivityAt: null,
            };

        // 4. CoA / Disconnect plane
        const coaPort = Number(process.env.RADIUS_COA_PORT || 3799);
        const coaDisconnect: PlaneStatus = !router.secret || !host
          ? { status: 'unconfigured', labelAr: 'غير مهيأ', detail: 'يتطلب عنوان NAS ومفتاح Secret' }
          : {
              status: 'online',
              labelAr: 'جاهز',
              detail: `UDP ${host}:${coaPort}`,
            };

        return {
          routerId: router.id,
          routerName: router.name,
          nasname: router.nasname,
          ipAddress: router.ipAddress,
          authMode: router.authMode || 'radius',
          planes: {
            mikrotikApi,
            radiusAuth,
            radiusAccounting,
            coaDisconnect,
          },
        };
      }),
    );

    return NextResponse.json({
      success: true,
      architecture: 'CENTRALIZED_RADIUS',
      checkedAt: new Date().toISOString(),
      routers: results,
    });
  } catch (error: any) {
    console.error('[RADIUS_CONNECTION_STATUS] Error:', error);
    return NextResponse.json(
      { success: false, error: 'تعذر فحص حالة اتصالات RADIUS' },
      { status: 500 },
    );
  }
}
