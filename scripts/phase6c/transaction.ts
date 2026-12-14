// Isolated server contract. Pass a dedicated transaction connection and a verified native session.
// This module has no entry point, client credentials, browser import or access to remote hosts.
import { createHash } from 'node:crypto';
import { apply, authorize, check, type Book, type Review, type Item } from '../../src/finance/register';
import { exportLatest, preview } from '../../src/finance/workbook';
import type { Directory } from '../../src/notices/directory';

type Connection = { query(sql: string, args?: unknown[]): Promise<{ rows: any[] }> };
type Identity = { actor: string; sessionId: string; expires: number; native: boolean };
const hash = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');

type Query = (sql: string, params?: unknown[]) => Promise<any[]>;
async function transaction<T>(
  db: Connection,
  identity: Identity,
  action: 'edit' | 'export',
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
 where g.actor=$1 and case when $3='edit' then g.can_review and m.role in ('editor','admin') else g.can_export and g.portfolio end for share`,
      [actor, sessionId, action],
    );
    check(gate?.enabled && g, 'Financial review disabled.');
    const access = {
      actor,
      active: true,
      read: true,
      edit: action === 'edit',
      export: g.can_export,
      portfolio: g.portfolio,
      properties: g.property_ids,
      groups: g.loan_groups,
      expires: Math.min(expires, g.deadline.getTime()),
    };
    authorize(access, action);
    const result = await execute(query, access);
    authorize(access, action);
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
