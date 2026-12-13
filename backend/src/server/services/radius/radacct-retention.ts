import 'server-only';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/server/db/client';

/**
 * Historical usage reads and suspended destructive retention (radacct)
 * Hadramout RADIUS — P0 Accounting Integrity
 *
 * Historical aggregates are read together with live sessions; no accounting rows are deleted.
 */

export interface RadacctRetentionResult {
  retentionDays: number;
  archivedCount: number;
  deletedCount: number;
  batchesExecuted: number;
  dryRun: boolean;
  skippedReason?: string;
}

export interface ArchivedUserUsage {
  archivedInputBytes: bigint;
  archivedOutputBytes: bigint;
  archivedTotalBytes: bigint;
  archivedSessionTime: number;
}

export function resolveRetentionDays(envValue = process.env.RADACCT_RETENTION_DAYS): number {
  const parsed = Number(envValue);
  if (!Number.isFinite(parsed) || parsed < 30) return 90;
  return Math.min(Math.floor(parsed), 3650);
}

/**
 * Fetch persistent archived cumulative usage for a given username.
 * A missing table or failed query is an error, never zero usage.
 */
export async function getArchivedUsageForUser(username: string, db: Prisma.TransactionClient): Promise<ArchivedUserUsage> {
    const rows = await db.$queryRawUnsafe<
      Array<{
        archived_input_bytes: bigint | number | string | null;
        archived_output_bytes: bigint | number | string | null;
        archived_total_bytes: bigint | number | string | null;
        archived_session_time: number | string | null;
      }>
    >(
      `SELECT archived_input_bytes, archived_output_bytes, archived_total_bytes, archived_session_time
       FROM radacct_usage_archive
       WHERE username = ?
       LIMIT 1`,
      username,
    );

    if (!rows || rows.length === 0) {
      return {
        archivedInputBytes: 0n,
        archivedOutputBytes: 0n,
        archivedTotalBytes: 0n,
        archivedSessionTime: 0,
      };
    }

    const r = rows[0];
    return {
      archivedInputBytes: BigInt(r.archived_input_bytes ?? 0),
      archivedOutputBytes: BigInt(r.archived_output_bytes ?? 0),
      archivedTotalBytes: BigInt(r.archived_total_bytes ?? 0),
      archivedSessionTime: Number(r.archived_session_time ?? 0),
    };

}

/** One consistent snapshot: archive and live rows cannot straddle a retention commit. */
export async function readVoucherUsageSnapshot(username: string) {
  return prisma.$transaction(async (tx) => {
    const radacctRows = await tx.radacct.findMany({
      where: { username },
      select: { acctuniqueid: true, acctsessionid: true, acctinputoctets: true,
        acctoutputoctets: true, acctsessiontime: true, acctstoptime: true },
    });
    const archivedUsage = await getArchivedUsageForUser(username, tx);
    return { radacctRows, archivedUsage };
  }, { isolationLevel: 'RepeatableRead' });
}

/**
 * Destructive retention is suspended until a per-session archive and replay-safe
 * FreeRADIUS integration have been qualified. Existing aggregates remain readable.
 */
export async function pruneClosedRadacctHistory(options?: {
  retentionDays?: number; batchSize?: number; maxBatches?: number; dryRun?: boolean;
}): Promise<RadacctRetentionResult> {
  const retentionDays = options?.retentionDays ?? resolveRetentionDays();
  const dryRun = options?.dryRun ?? false;
  return { retentionDays, archivedCount: 0, deletedCount: 0, batchesExecuted: 0, dryRun,
    skippedReason: 'RETENTION_SUSPENDED_PENDING_REPLAY_SAFE_ARCHIVE' };
}
