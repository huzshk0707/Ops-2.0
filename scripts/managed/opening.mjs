// Operator-only. No browser route or database-owner session.
import { inflateRawSync, crc32 } from 'node:zlib';
import { realpathSync, statSync, readFileSync } from 'node:fs';
import { relative, isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual as equal } from 'node:util';
import { preview } from '../../src/finance/workbook.ts';
import { today, clean, integrity, normalize, totals } from '../../src/finance/register.ts';
import { isValidIsoDate } from '../../src/domain/v1Parity.ts';
import { execute, hash, connection } from './register.mjs';
import { native, requireOk, uuid } from './native.mjs';

// Bound actual expansion before handing any bytes to ExcelJS, including forged lengths.
export function bound(bytes) {
  const b = Buffer.from(bytes),
    end = b.length - 22;
  const u32 = (i) => b.readUInt32LE(i),
    u16 = (i) => b.readUInt16LE(i);
  requireOk(
    end >= 0 && b.length <= 4000000 && u32(end) === 0x06054b50 && u16(end + 20) === 0 && u32(end + 4) === 0,
  );
  const count = u16(end + 10),
    names = new Set(),
    start = u32(end + 16);
  requireOk(count > 0 && count < 256 && count === u16(end + 8) && start + u32(end + 12) === end);
  let pos = start,
    total = 0;
  for (let i = 0; i < count; i++) {
    requireOk(u32(pos) === 0x02014b50);
    const method = u16(pos + 10),
      packed = u32(pos + 20),
      size = u32(pos + 24),
      n = u16(pos + 28),
      offset = u32(pos + 42);
    const name = b.toString('utf8', pos + 46, pos + 46 + n);
    requireOk(
      !names.has(name) &&
        /^[a-z0-9_./[\]-]+$/i.test(name) &&
        !/^\/|\.\.|externalLinks|vba|embeddings|\.bin$/i.test(name),
    );
    names.add(name);
    total += size;
    requireOk(
      total <= 16000000 &&
        u32(offset) === 0x04034b50 &&
        u16(offset + 8) === method &&
        [0, 8].includes(method) &&
        !(u16(pos + 8) & 1) &&
        u16(offset + 6) === u16(pos + 8) &&
        u16(offset + 26) === n &&
        b.toString('utf8', offset + 30, offset + 30 + n) === name,
    );
    const begin = offset + 30 + n + u16(offset + 28);
    requireOk(begin + packed <= start);
    const raw = b.subarray(begin, begin + packed);
    const xml = method === 0 ? raw : inflateRawSync(raw, { maxOutputLength: size || 1 });
    requireOk(
      xml.length === size &&
        crc32(xml) === u32(pos + 16) &&
        !/<!(?:DOCTYPE|ENTITY)|TargetMode\s*=\s*["']External/i.test(xml.toString()),
    );
    pos += 46 + n + u16(pos + 30) + u16(pos + 32);
  }
  requireOk(pos === end);
}
function sortBook(b) {
  b.property.sort((a, b) => a.id.localeCompare(b.id));
  b.loan.sort((a, b) => a.id.localeCompare(b.id));
  b.links.sort((a, b) => a.property.localeCompare(b.property) || a.loan.localeCompare(b.loan));
  return b;
}

export async function prepare(session, manifest, original) {
  bound(original);
  const digest = hash(original);
  const { directory } = await session.snapshot();
  const {
    request,
    actor,
    propertyVersions,
    book,
    mapping = {},
    excluded = {},
    expectedRevision,
  } = JSON.parse(JSON.stringify(manifest));
  requireOk(
    uuid.test(request) &&
      actor === session.current().userId &&
      expectedRevision === 0 &&
      digest === manifest.digest &&
      book.version === 1 &&
      book.history.length === 0 &&
      book.property.length > 0 &&
      Object.keys(propertyVersions).length === book.property.length,
  );
  const only = (o, keys) => requireOk(Object.keys(o).every((k) => keys.includes(k)));
  only(book, ['property', 'loan', 'links', 'history', 'version']);
  for (const p of book.property) only(p, ['id', 'entity', 'values', 'proof']);
  for (const l of book.loan) only(l, ['id', 'entity', 'group', 'values', 'proof']);
  for (const x of book.links) only(x, ['property', 'loan', 'allocation', 'collateral', 'proof']);
  for (const x of Object.values(mapping)) only(x, ['property', 'loan']);
  integrity(book);
  // Local comparison only. The database enforces real opening rights independently.
  const access = {
    actor,
    active: true,
    portfolio: true,
    read: true,
    edit: true,
    expires: session.current().expiresAt,
  };
  const scan = await preview(original, book, directory, access, today(), mapping);
  const pair = (p, l) => JSON.stringify([p, l]);
  const remaining = new Set(book.links.map((l) => pair(l.property, l.loan)));
  for (const p of book.property) {
    requireOk(
      uuid.test(p.id) &&
        directory.properties.some((d) => d.id === p.id && d.landlordEntity === p.entity) &&
        typeof propertyVersions[p.id] === 'string' &&
        /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(\.\d{1,6})?(Z|[+-]\d\d(:?\d\d)?)$/.test(propertyVersions[p.id]),
    );
    if (!book.links.some((x) => x.property === p.id)) remaining.add(pair(p.id));
  }
  for (const l of book.loan) {
    requireOk(clean(l.id) === l.id && clean(l.group) === l.group);
    if (!book.links.some((x) => x.loan === l.id)) remaining.add(pair(undefined, l.id));
  }
  const sourceRows = [];
  for (const r of scan.rows) {
    const reason = excluded[r.number];
    if (reason || r.excluded) {
      requireOk(!mapping[r.number]);
      sourceRows.push({ row: r.number, excluded: reason ? clean(reason) : r.excluded });
      continue;
    }
    requireOk(
      !r.issue &&
        !r.changes.length &&
        r.resolved &&
        remaining.delete(pair(r.resolved.property, r.resolved.loan)),
    );
    sourceRows.push({ row: r.number, ...r.resolved, review: r.review });
  }
  requireOk(
    !remaining.size &&
      [...Object.keys(mapping), ...Object.keys(excluded)].every((n) =>
        scan.rows.some((r) => String(r.number) === n),
      ),
  );
  function evidence(p) {
    requireOk(isValidIsoDate(p.asOf) && p.asOf <= today());
    return { source: clean(p.source), reason: clean(p.reason), asOf: p.asOf, actor };
  }
  for (const l of book.links) {
    if (l.allocation !== undefined) requireOk(normalize('loan', 'balance', l.allocation) === l.allocation);
    requireOk(clean(l.collateral) === l.collateral);
    l.proof = evidence(l.proof);
  }
  for (const kind of ['property', 'loan'])
    for (const row of book[kind]) {
      const fields = sourceRows.filter((r) => r[kind] === row.id).flatMap((r) => r[kind + 'Fields']);
      const approved = {};
      for (const [key, value] of Object.entries(row.values)) {
        requireOk(fields.includes(key) && normalize(kind, key, value) === value);
        approved[key] = evidence(row.proof[key]);
      }
      row.proof = approved;
    }
  const plan = {
    expectedRevision,
    actor,
    request,
    digest,
    propertyVersions,
    book: sortBook(book),
    mapping,
    sourceRows,
  };
  return { plan, fingerprint: hash(JSON.stringify(plan)), totals: totals(book, access) };
}
export async function initialize(connect, session, manifest, bytes, approved, verifyOnly = false) {
  const original = Buffer.from(bytes);
  const { plan, fingerprint, totals } = await prepare(session, manifest, original);
  requireOk(fingerprint === approved);
  const run = (...args) => execute(connect, session, ...args);
  if (!verifyOnly) {
    requireOk((await run('initialize', JSON.stringify(plan), fingerprint, original)) === 1);
  }
  const saved = await run('receipt', plan.request);
  requireOk(
    saved?.revision === 1 &&
      saved.actor === plan.actor &&
      saved.digest === plan.digest &&
      saved.fingerprint === fingerprint,
  );
  const { book } = await run('verify');
  requireOk(equal(sortBook(book), saved.review.book));
  for (const row of [...book.property, ...book.loan])
    for (const p of Object.values(row.proof)) delete p.verified;
  for (const link of book.links) delete link.proof.verified;
  requireOk(equal(book, plan.book) && equal({ ...saved.review, book }, JSON.parse(JSON.stringify(plan))));
  return { revision: 1, fingerprint, totals, sourceRows: plan.sourceRows };
}
function privateFile(path, max) {
  const file = realpathSync(path),
    r = relative(realpathSync(new URL('../..', import.meta.url)), file),
    s = statSync(file);
  requireOk(
    (isAbsolute(r) || r.startsWith('..' + (process.platform === 'win32' ? '\\' : '/'))) &&
      s.isFile() &&
      s.size <= max,
  );
  return readFileSync(file);
}
async function main() {
  const [mode, manifestPath, xlsxPath, approved] = process.argv.slice(2);
  requireOk(['review', 'initialize', 'verify'].includes(mode));
  const env = process.env;
  const session = await native(env.OAKTOWN_NATIVE_PUBLIC_KEY)({
    email: env.OAKTOWN_NATIVE_EMAIL,
    password: env.OAKTOWN_NATIVE_PASSWORD,
  });
  try {
    const manifest = JSON.parse(privateFile(manifestPath, 4000000)),
      bytes = privateFile(xlsxPath, 4000000);
    const result =
      mode === 'review'
        ? await prepare(session, manifest, bytes)
        : await initialize(
            connection({ ops_opening: env.OAKTOWN_OPENING_PASSWORD }),
            session,
            manifest,
            bytes,
            approved,
            mode === 'verify',
          );
    console.log(JSON.stringify(result, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 2));
  } finally {
    await session.logout();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(() => {
    console.error('Opening unverified. Check the private review and use verify before any further action.');
    process.exitCode = 1;
  });
