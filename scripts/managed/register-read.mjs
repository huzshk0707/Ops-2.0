import pg from 'pg';
import { authorize, integrity, normalize } from '../../src/finance/register.ts';
import { project, requireOk } from './native.mjs';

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
    case 'readStatus':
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
  readStatus: `select jsonb_build_object('access', b->'access', 'version', b->'book'->'version') result
    from ops_finance.read_book('read') as reg(b)`,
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

export async function readRegister(run, actor, directory, action = 'read', writes = false, exports = false) {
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
