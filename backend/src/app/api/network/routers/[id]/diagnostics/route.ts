import { NextRequest, NextResponse } from 'next/server';
import net from 'node:net';
import { requirePermission } from '@/server/middleware/api-auth';
import { prisma } from '@/server/db/client';
import { evaluateNasDiagnostics, type ProbeOutcome } from '@/lib/nas-diagnostics';

/**
 * Independent NAS Diagnostics Endpoint
 * Hadramout RADIUS — Section 11 (Strict API vs RADIUS Separation)
 *
 * Probes MikroTik API TCP reachability independently from FreeRADIUS accounting
 * recency so API connectivity is never misreported as RADIUS connectivity.
 */

function probeTcpPort(host: string, port: number, timeoutMs = 3000): Promise<ProbeOutcome> {
  const startedAt = Date.now();
  const checkedAt = new Date().toISOString();

  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;

    const finish = (outcome: ProbeOutcome) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(outcome);
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => {
      finish({ ok: true, latencyMs: Date.now() - startedAt, checkedAt, error: null });
    });
    socket.once('timeout', () => {
      finish({ ok: false, latencyMs: null, checkedAt, error: `انتهت مهلة الاتصال بالمنفذ ${port}` });
    });
    socket.once('error', (err) => {
      finish({ ok: false, latencyMs: null, checkedAt, error: err.message });
    });

    socket.connect(port, host);
  });
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requirePermission('routers.view');
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  const router = await prisma.router.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      nasname: true,
      ipAddress: true,
      port: true,
      authMode: true,
      isActive: true,
    },
  });

  if (!router) {
    return NextResponse.json({ error: 'الراوتر غير موجود' }, { status: 404 });
  }

  const host = router.ipAddress || router.nasname;
  const apiPort = router.port || 8728;

  const [apiProbe, lastAcct] = await Promise.all([
    host
      ? probeTcpPort(host, apiPort, 3000)
      : Promise.resolve<ProbeOutcome>({
          ok: false,
          latencyMs: null,
          checkedAt: new Date().toISOString(),
          error: 'عنوان IP للراوتر غير مضبوط',
        }),
    prisma.radacct.findFirst({
      where: { nasipaddress: router.nasname },
      orderBy: { acctupdatetime: 'desc' },
      select: { acctupdatetime: true, acctstarttime: true },
    }),
  ]);

  const lastAccountingPacketAt = lastAcct?.acctupdatetime || lastAcct?.acctstarttime || null;

  const snapshot = evaluateNasDiagnostics({
    routerId: router.id,
    routerName: router.name,
    authMode: router.authMode,
    apiProbe,
    // RADIUS Auth requires explicit radtest execution; never inferred from API TCP success
    radiusAuthProbe: null,
    lastAccountingPacketAt,
  });

  return NextResponse.json({ success: true, data: { ...snapshot,
    api: { ...snapshot.api, state: apiProbe.ok ? 'untested' : 'disconnected',
      tcpReachable: apiProbe.ok, lastSuccessAt: null, authenticationVerified: false },
    radiusAccounting: { ...snapshot.radiusAccounting, evidence: 'stored-packet-history' },
    coa: { state: 'untested', error: null },
    overallSummaryAr: apiProbe.ok ? 'منفذ API قابل للوصول فقط؛ لم تُختبر مصادقة API أو RADIUS أو CoA.' : 'تعذر الوصول إلى منفذ API؛ لم تُختبر مصادقة RADIUS أو CoA.'
  } });
}
