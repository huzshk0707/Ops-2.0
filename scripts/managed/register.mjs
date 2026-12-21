import { createHash } from 'node:crypto';
import { isDeepStrictEqual as equal } from 'node:util';
import { apply, authorize } from '../../src/finance/register.ts';
import { exportLatest } from '../../src/finance/workbook.ts';
import { requireOk, uuid } from './native.mjs';

import { execute, readRegister } from './register-read.mjs';

export const hash = (data) => createHash('sha256').update(data).digest('hex');
export { connection, execute, loginFor } from './register-read.mjs';
export function register(connect, session, directory, writes = false, exports = true) {
  const actor = session.current().userId;
  const run = (...args) => execute(connect, session, ...args);
  const load = (action='read') => readRegister(run, actor, directory, action, writes, exports);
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
