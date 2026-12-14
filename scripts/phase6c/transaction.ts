// Isolated server contract. Pass a dedicated transaction connection and a verified native session.
// This module has no entry point, client credentials, browser import or access to remote hosts.
import { createHash } from 'node:crypto';
import {
  apply,
  authorize,
  check,
  integrity,
  normalize,
  today,
  clean,
  type Book,
  type Review,
  type Item,
} from '../../src/finance/register';
import { isValidIsoDate } from '../../src/domain/v1Parity';
import { exportLatest, preview } from '../../src/finance/workbook';
import type { Directory } from '../../src/notices/directory';

type Connection = { query(sql: string, args?: unknown[]): Promise<{ rows: any[] }> };
type Identity = { actor: string; sessionId: string; expires: number; native: boolean };
const hash = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');

type Query = (sql: string, params?: unknown[]) => Promise<any[]>;
async function transaction<T>(
  db: Connection,
  identity: Identity,
  action: 'edit' | 'export' | 'initialize',
  execute: (query: Query, access: import('../../src/finance/register').Access) => Promise<T>,
) {
  const { actor, sessionId, expires } = identity;
  check(identity.native && expires > Date.now(), 'Native session required.');
  await db.query('begin');
  try {
    const query = async (sql: string, params?: unknown[]) => (await db.query(sql, params)).rows;
    const [gate] = await query('select enabled from ops_finance.gate for update');
    const [g] = await query(
      `select g.*,least(g.expires,s.not_after) deadline from ops_finance.permissions g
 join public.staff_memberships m on m.user_id=g.actor and m.is_active and m.role in ('viewer','editor','admin')
 join auth.sessions s on s.user_id=g.actor and s.id=$2
 where g.actor=$1 and to_jsonb(s)->>'oauth_client_id' is null
 and case when $3='export' then g.can_export and g.portfolio
   else g.can_review and m.role in ('editor','admin')
     and ($3='edit' or ($3='initialize' and g.can_initialize and g.portfolio)) end for share`,
      [actor, sessionId, action],
    );
    const opening = action === 'initialize';
    check(gate?.enabled === !opening && g, 'Financial review disabled.');
    const access = {
      actor,
      active: true,
      read: true,
      edit: action !== 'export',
      export: g.can_export,
      portfolio: g.portfolio,
      properties: g.property_ids,
      groups: g.loan_groups,
      expires: Math.min(expires, g.deadline.getTime()),
    };
    authorize(access, action === 'export' ? 'export' : 'edit');
    const result = await execute(query, access);
    authorize(access, action === 'export' ? 'export' : 'edit');
    await db.query('commit');
    return result;
  } catch (error) {
    await db.query('rollback');
    throw error;
  }
}

async function approved(query: Query) {
  const [head] = await query('select max(revision) as version from ops_finance.receipts');
  const properties =
    await query(`select a.property_id id,a.entity,v.landlord_entity,v.street_address,v.unit,s.facts as values,s.proof
 from ops_finance.assets a join public.properties v on v.id=a.property_id
 left join lateral(select facts,proof from ops_finance.snapshot where property_id=a.property_id order by revision desc limit 1)s on true for share of v`);
  check(
    properties.every((p) => p.entity === p.landlord_entity && p.values),
    'Unresolved property identity.',
  );
  const book: Book = {
    version: head.version,
    history: [],
    property: properties as Item[],
    loan: await query(`select f.loan_id id,f.entity,f.group_id as "group",s.facts as values,s.proof from ops_finance.facilities f
 left join lateral(select facts,proof from ops_finance.snapshot where loan_id=f.loan_id order by revision desc limit 1)s on true`),
    links: await query(`select property_id property,loan_id loan,collateral,proof,allocation::text from
 (select distinct on(property_id,loan_id) * from ops_finance.collateral order by property_id,loan_id,revision desc)x where active`),
  };
  book.links.forEach((l) => {
    if (l.allocation == null) delete l.allocation;
  });

  const directory: Directory = {
    properties: properties.map((p) => ({
      id: p.id,
      streetAddress: p.street_address,
      landlordEntity: p.entity,
      unit: p.unit,
      city: null,
      state: null,
      postalCode: null,
    })),
    units: [],
  };

  check(book.version && book.loan.every((l) => l.values), 'Incomplete schedule.');
  return { book, directory };
}
export function approvedExport(db: Connection, identity: Identity, expectedVersion: number) {
  return transaction(db, identity, 'export', async (query, access) => {
    const { book, directory } = await approved(query);
    check(book.version === expectedVersion, 'Stale preview. Review the latest version.');
    return exportLatest(book, directory, access);
  });
}
export async function commit(
  db: Connection,
  identity: Identity,
  review: Review,
  upload?: { bytes: Uint8Array; asOf: string },
) {
  const actor = identity.actor;
  const fingerprint = hash(JSON.stringify([review, upload?.asOf]));
  return transaction(db, identity, 'edit', async (query, access) => {
    const digest = upload ? hash(upload.bytes) : undefined;
    check(digest === review.digest, 'Source mismatch.');
    const [prior] = await query(
      'select revision,fingerprint from ops_finance.receipts where actor=$1 and request_ref=$2',
      [actor, review.request],
    );
    if (prior) {
      check(prior.fingerprint === fingerprint, 'Request conflict.');

      return { revision: prior.revision, replayed: true };
    }
    const { book, directory } = await approved(query);
    if (upload) {
      const scan = await preview(upload.bytes, book, directory, access, upload.asOf, review.mapping);
      const selected = new Set(review.changes.map((c) => JSON.stringify(c)));
      for (const row of scan.rows) {
        const keys = row.changes.map((c) => JSON.stringify(c));
        if (keys.some((k) => selected.has(k)))
          for (const k of keys) check(selected.delete(k), 'Review the entire source row.');
      }
      check(!selected.size, 'Review does not match the workbook.');
    }
    const next = apply(book, access, review),
      receipt = next.history[0];
    await db.query(
      `insert into ops_finance.receipts(revision,actor,request_ref,fingerprint,review,digest,original)
 values($1,$2,$3,$4,$5,$6,$7)`,
      [next.version, actor, review.request, fingerprint, receipt, digest, upload?.bytes],
    );
    for (const kind of ['property', 'loan'] as const) {
      for (const row of next[kind].filter((r) =>
        review.changes.some((c) => c.kind === kind && c.id === r.id),
      )) {
        await db.query(
          'insert into ops_finance.snapshot(revision,property_id,loan_id,facts,proof) values($1,$2,$3,$4,$5)',
          [
            next.version,
            kind === 'property' ? row.id : null,
            kind === 'loan' ? row.id : null,
            row.values,
            row.proof,
          ],
        );
      }
    }
    return { revision: next.version, replayed: false };
  });
}

// Rehearsal only. An offline reviewer binds the canonical crosswalk, evidence and
// exact source to a single opening request. There is no browser or managed route.
type Opening = {
  request: string;
  expectedRevision: 0;
  actor: string;
  digest: string;
  propertyVersions: Record<string, string>;
  book: Book;
};

export async function rehearseOpening(
  db: Connection,
  identity: Identity,
  plan: Opening,
  original: Uint8Array,
  reviewedFingerprint: string,
) {
  const opening = structuredClone(plan);
  const bytes = new Uint8Array(original);
  const fingerprint = hash(JSON.stringify(opening));
  const { request, actor, book, digest, propertyVersions } = opening;
  check(
    actor === identity.actor &&
      fingerprint === reviewedFingerprint &&
      digest === hash(bytes) &&
      /^fixture-[a-z0-9-]+$/.test(request) &&
      opening.expectedRevision === 0 &&
      book.version === 1 &&
      !book.history.length &&
      book.property.length > 0,
    'Opening review mismatch.',
  );
  const [local] = (
    await db.query(`select current_database()='oaktown_portfolio_ci'
    and inet_server_addr() is null and current_setting('listen_addresses')='' as disposable`)
  ).rows;
  check(local.disposable, 'Disposable rehearsal only.');
  return transaction(db, identity, 'initialize', async (q, access) => {
    const [prior] = await q(
      'select revision,fingerprint from ops_finance.receipts where actor=$1 and request_ref=$2',
      [actor, request],
    );
    if (prior) {
      check(prior.revision === 1 && prior.fingerprint === fingerprint, 'Opening request conflict.');
      return { revision: 1, replayed: true };
    }
    const [state] = await q(`select exists(select from ops_finance.receipts)
      or exists(select from ops_finance.assets) or exists(select from ops_finance.groups) as populated`);
    check(!state.populated, 'Register already initialized.');
    integrity(book);
    const canonical = await q(
      `select id,landlord_entity,updated_at::text as version,street_address,unit
      from public.properties where id=any($1::uuid[]) order by id for share`,
      [book.property.map((p) => p.id)],
    );
    for (const p of book.property) {
      const live = canonical.find((c) => c.id === p.id);
      check(
        live && live.landlord_entity === p.entity && propertyVersions[p.id] === live.version,
        'Opening property changed.',
      );
    }
    const directory: Directory = {
      properties: canonical.map((c) => ({
        id: c.id,
        streetAddress: c.street_address,
        unit: c.unit,
        landlordEntity: c.landlord_entity,
        city: null,
        state: null,
        postalCode: null,
      })),
      units: [],
    };
    const scan = await preview(bytes, book, directory, access, today());
    const records = scan.rows.filter((r) => !r.excluded);
    const pair = (property?: string, loan?: string) => JSON.stringify([property, loan]);
    const remaining = new Set(book.links.map((x) => pair(x.property, x.loan)));
    for (const l of book.loan)
      if (!book.links.some((x) => x.loan === l.id)) remaining.add(pair(undefined, l.id));
    for (const p of book.property)
      if (!book.links.some((x) => x.property === p.id)) remaining.add(pair(p.id));
    const sourceRows = records.map((r) => {
      check(
        !r.issue &&
          !r.changes.length &&
          r.resolved &&
          remaining.delete(pair(r.resolved.property, r.resolved.loan)),
        'Opening evidence mismatch.',
      );
      return { row: r.number, ...r.resolved };
    });
    check(!remaining.size, 'Incomplete opening crosswalk.');
    // Blank preservation is safe on an edit, but a first snapshot must have positive evidence.
    for (const kind of ['property', 'loan'] as const)
      for (const item of book[kind]) {
        const provided = sourceRows
          .filter((r) => r[kind] === item.id)
          .flatMap((r) => (kind === 'property' ? r.propertyFields : r.loanFields));
        check(
          Object.keys(item.values).every((k) => provided.includes(k)),
          'Missing opening field.',
        );
      }
    const verified = new Date().toISOString();
    function approveProof(proof: Item['proof'][string]) {
      check(proof && isValidIsoDate(proof.asOf) && proof.asOf <= today(), 'Missing opening evidence.');
      return { source: clean(proof.source), reason: clean(proof.reason), asOf: proof.asOf, actor, verified };
    }
    await q(
      `insert into ops_finance.receipts(revision,actor,request_ref,fingerprint,review,digest,original)
      values(1,$1,$2,$3,$4,$5,$6)`,
      [actor, request, fingerprint, { ...opening, verified, sourceRows }, digest, bytes],
    );
    for (const p of book.property) await q('insert into ops_finance.assets values($1,$2)', [p.id, p.entity]);
    const groups = new Map(book.loan.map((l) => [l.group, l.entity]));
    for (const [group, entity] of groups)
      await q('insert into ops_finance.groups values($1,$2)', [clean(group!), entity]);
    for (const l of book.loan)
      await q('insert into ops_finance.facilities values($1,$2,$3)', [clean(l.id), l.entity, l.group]);
    for (const link of book.links) {
      const facility = book.loan.find((l) => l.id === link.loan)!;
      await q('insert into ops_finance.collateral values($1,$2,$3,$4,$5,$6,1,true)', [
        link.property,
        link.loan,
        facility.entity,
        clean(link.collateral),
        link.allocation ?? null,
        approveProof(link.proof),
      ]);
    }
    for (const kind of ['property', 'loan'] as const)
      for (const row of book[kind]) {
        const proof = Object.fromEntries(
          Object.entries(row.values).map(([field, value]) => {
            check(normalize(kind, field, value) === value, 'Unnormalized opening field.');
            return [field, approveProof(row.proof[field])];
          }),
        );
        await q('insert into ops_finance.snapshot values(1,$1,$2,$3,$4)', [
          kind === 'property' ? row.id : null,
          kind === 'loan' ? row.id : null,
          row.values,
          proof,
        ]);
      }
    return { revision: 1, replayed: false };
  });
}
