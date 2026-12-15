import pg from 'pg';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual as equal } from 'node:util';
import { apply, authorize, integrity, normalize } from '../../src/finance/register.ts';
import { exportLatest } from '../../src/finance/workbook.ts';
import { project, requireOk, uuid } from './native.mjs';

export const hash = (data) => createHash('sha256').update(data).digest('hex');
export function loginFor(action) {
  switch (action) {
    case 'verify':
    case 'initialize':
      return 'ops_opening';
    case 'commit':
      return 'ops_reviewer';
    case 'export':
      return 'ops_export';
    case 'lookup':
      return 'ops_lookup';
    case 'receipt':
    case 'read':
      return 'ops_register';
    default:
      throw Error('Unsupported operation.');
  }
}
export function connection(passwords) {
  return async (action) => {
    const user = action === 'receipt' && passwords.ops_opening ? 'ops_opening' : loginFor(action);
    const password = passwords[user];
    requireOk(typeof password === 'string' && password.length >= 16);
    const db = new pg.Client({
      host: 'db.' + project + '.supabase.co',
      port: 5432,
      database: 'postgres',
      user,
      password,
      ssl: { rejectUnauthorized: true },
      connectionTimeoutMillis: 8000,
      options: '-c search_path=pg_catalog -c statement_timeout=12000 -c lock_timeout=2500',
    });
    await db.connect();
    return db;
  };
}

// No SQL, session claims, role, connection string or RPC name from a client.
const actions = {
  read: "select ops_finance.read_book('read') result",
  export: "select ops_finance.read_book('export') result",
  verify: "select ops_finance.read_book('verify') result",
  lookup: 'select ops_finance.brain($1) result',
  receipt: 'select ops_finance.receipt($1) result',
  commit: 'select ops_finance.append_review($1,$2) result',
  initialize: 'select ops_finance.initialize($1,$2,$3) result',
};
export async function execute(connect, session, action, ...args) {
  await session.verify();
  const db = await connect(action);
  try {
    await db.query('begin');
    await db.query(
      "select set_config('request.jwt.claims',$1,true),set_config('request.jwt.claim.sub',$2,true)",
      [JSON.stringify(session.claims), session.current().userId],
    );
    const { rows } = await db.query(actions[action], args);
    session.current();
    await db.query('commit');
    return rows[0].result;
  } finally {
    await db.end();
  }
}
export function register(connect, session, directory, writes = false, exports = true) {
  const actor = session.current().userId;
  const run = (...args) => execute(connect, session, ...args);
  async function load(action = 'read') {
    const { book, access } = await run(action);
    authorize(access, 'portfolio');
    requireOk(access.actor === actor && book.version === book.history.length + 1 && book.property.length);
    integrity(book);
    for (const p of book.property)
      requireOk(directory.properties.some((d) => d.id === p.id && d.landlordEntity === p.entity));
    for (const kind of ['property', 'loan'])
      for (const item of book[kind]) {
        for (const [key, value] of Object.entries(item.values))
          requireOk(item.proof[key]?.asOf && normalize(kind, key, value) === value);
      }
    access.edit = access.edit && writes;
    access.export = access.export && exports;
    return { book, access };
  }
  async function lookup(id) {
    requireOk(uuid.test(id) && directory.properties.some((d) => d.id === id));
    const { result, until } = await run('lookup', id);
    requireOk(result.schema === 'ops.finance.property.v1' && result.property === id && until > Date.now());
    return { result, until };
  }
  async function download(version) {
    requireOk(exports);
    const { book, access } = await load('export');
    requireOk(version === book.version);
    const { bytes, name } = await exportLatest(book, directory, access);
    requireOk((await load('export')).book.version === version);
    return { name, bytes: Buffer.from(bytes).toString('base64') };
  }
  async function receipt(request) {
    requireOk(uuid.test(request));
    const saved = await run('receipt', request);
    requireOk(
      saved?.actor === actor &&
        saved.request === request &&
        saved.review.actor === actor &&
        saved.review.next === saved.revision,
    );
    const { book } = await load();
    requireOk(equal(book.history[saved.revision - 2], saved.review));
    for (const c of saved.review.changes) {
      const latest = book.history
        .slice(saved.revision - 1)
        .flatMap((x) => x.changes)
        .find((x) => x.id === c.id && x.kind === c.kind && x.field === c.field);
      const item = book[c.kind].find((x) => x.id === c.id);
      requireOk(
        latest
          ? latest.before === c.after
          : item.values[c.field] === c.after &&
              item.proof[c.field].actor === actor &&
              item.proof[c.field].asOf === c.asOf,
      );
    }
    return { book, saved };
  }
  async function confirm(body) {
    requireOk(writes && Array.isArray(body.changes) && body.changes.length <= 64 && uuid.test(body.request));
    const { version, request, reason, source } = body;
    const changes = body.changes.map(({ kind, id, field, before, after, asOf }) => ({
      kind,
      id,
      field,
      before,
      after,
      asOf,
    }));
    const review = { version, request, reason, source, changes };
    requireOk(
      equal(review, body) && changes.every((c) => c.kind === changes[0].kind && c.id === changes[0].id),
    );
    const fingerprint = hash(JSON.stringify(review));
    const { book, access } = await load();
    authorize(access, 'edit');
    const prior = await run('receipt', request);
    if (prior) requireOk(prior.fingerprint === fingerprint);
    else {
      const next = apply(book, access, review);
      requireOk(next.version === version + 1);
      const n = await run('commit', next.history.at(-1), fingerprint);
      requireOk(n === next.version);
    }
    const result = await receipt(request);
    requireOk(result.saved.fingerprint === fingerprint);
    return result;
  }
  return { load, lookup, download, confirm, receipt };
}
