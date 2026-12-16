// Disposable Debian CI only: real candidate REST hooks and MariaDB, not wire-level RADIUS.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';

assert.equal(process.env.GITHUB_ACTIONS, 'true');
assert.equal(process.env.DATABASE_URL, 'mysql://fixture:fixture@127.0.0.1:3306/hadramout_runtime');
const { PrismaClient } = createRequire(import.meta.url)('@prisma/client');
const prisma = new PrismaClient();
const suffix = randomBytes(6).toString('hex');
const legacy = 'ci-legacy-zero-' + suffix;
const finite = 'ci-finite-minute-' + suffix;
const ids = [legacy, finite];
const host = 'http://127.0.0.1:3001';
const loopback = '127.0.0.1';

async function request(hook, payload, status) {
  const reply = await fetch(host + '/api/radius/' + hook, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-real-ip': loopback },
    body: JSON.stringify(payload),
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(reply.status, status, hook + ' HTTP status');
  return status === 204 ? null : reply.json();
}
const authorize = username => request('authorize', { username, nasIp: loopback }, 200);
const stop = username => request('accounting', { username, nasIp: loopback, statusType: 'Stop' }, 204);
const card = id => prisma.hotspotVoucher.findUniqueOrThrow({
  where: { id }, select: { status: true, profile: { select: { usageDuration: true } } },
});
try {
  for (const [id, usageDuration] of [[legacy, 0], [finite, 1]]) {
    await prisma.hotspotProfile.create({ data: {
      id, name: id, costPrice: 0, sellingPrice: 0, speed: '',
      validityUnit: 'DAYS', validityValue: 3, usageDuration, usageDurationUnit: 'MINUTES',
    } });
    await prisma.hotspotVoucher.create({ data: {
      id, code: id, profileId: id, status: 'ACTIVE', voucherType: 'same',
    } });
    // Persist the rows SQL accounting would already have written before the REST hook.
    await prisma.radacct.create({ data: {
      username: id, acctsessionid: id, acctuniqueid: id, nasipaddress: loopback,
      framedipaddress: '127.0.0.2', calledstationid: '', callingstationid: '',
      acctterminatecause: 'User-Request', acctstoptime: new Date(),
      acctsessiontime: 30, acctinputoctets: 1024n, acctoutputoctets: 2048n,
    } });
    await prisma.radacctUsageArchive.create({ data: { username: id, archivedSessionTime: 29 } });
  }
  const full = await authorize(legacy);
  assert.equal(full['control:Cleartext-Password'], legacy);
  assert.ok(!Object.hasOwn(full, 'reply:Session-Timeout'));
  assert.ok(!Object.hasOwn(full, 'control:Auth-Type'));
  const lastSecond = await authorize(finite);
  assert.equal(lastSecond['control:Cleartext-Password'], finite);
  assert.equal(lastSecond['reply:Session-Timeout'], '1');

  await prisma.radacctUsageArchive.updateMany({
    where: { username: { in: ids } }, data: { archivedSessionTime: 30 },
  });
  for (const id of ids) await stop(id);
  await stop(legacy); // An accounting retry must not expire an unlimited card.
  assert.deepEqual(await card(legacy), { status: 'ACTIVE', profile: { usageDuration: 0 } });
  assert.deepEqual(await card(finite), { status: 'EXPIRED', profile: { usageDuration: 1 } });
  assert.equal((await authorize(legacy))['control:Cleartext-Password'], legacy);
  assert.equal((await authorize(finite))['control:Auth-Type'], 'Reject');
  assert.equal(await prisma.radacct.count({ where: { username: { in: ids } } }), 2);
  assert.equal(await prisma.radacctUsageArchive.count({ where: { username: { in: ids } } }), 2);
  console.log('PASS: real MariaDB and REST hooks: persisted zero stays unlimited; finite usage expires at the exact combined live/archive boundary.');
} finally {
  try {
    await prisma.$transaction([
      prisma.radpostauth.deleteMany({ where: { username: { in: ids } } }),
      prisma.radacct.deleteMany({ where: { username: { in: ids } } }),
      prisma.radacctUsageArchive.deleteMany({ where: { username: { in: ids } } }),
      prisma.hotspotVoucher.deleteMany({ where: { id: { in: ids } } }),
      prisma.hotspotProfile.deleteMany({ where: { id: { in: ids } } }),
    ]);
  } finally { await prisma.$disconnect(); }
}
