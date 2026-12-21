import { authorize } from '../../src/finance/register.ts';
import { connection, execute, readRegister } from '../managed/register-read.mjs';
import { requireOk, uuid } from '../managed/native.mjs';

// Never use an opening, reviewer or export credential in the hosted app.
export async function hostedSchedule(env, session, directory, connect = registerConnection(env)) {
  if (env.OAKTOWN_FINANCE_READ !== 'approved' || !env.OAKTOWN_REGISTER_PASSWORD)
    return { schedule: null, financeState: 'disconnected' };
  try {
    const schedule = await readRegister(
      () => execute(connect, session, 'read'),
      session.current().userId,
      directory,
    );
    await session.verify();
    return { schedule, financeState: 'connected' };
  } catch {
    // An unavailable optional register must not remove staff access to the board.
    return { schedule: null, financeState: 'unavailable' };
  }
}

function registerConnection(env) {
  return connection({ ops_register: env.OAKTOWN_REGISTER_PASSWORD });
}

// Poll access and revision without reloading the staff directory or transferring loan details.
export async function scheduleVersion(env, session, expiry, connect = registerConnection(env)) {
  requireOk(env.OAKTOWN_FINANCE_READ === 'approved' && !!env.OAKTOWN_REGISTER_PASSWORD);
  const { access, version } = await execute(connect, session, 'readStatus');
  authorize(access, 'portfolio');
  requireOk(
    access.actor === session.current().userId && access.expires === expiry && Number.isSafeInteger(version),
  );
  return version;
}

// Private service binding to the existing audited Secure Records endpoint.
// The downstream service authenticates the original staff token independently.
// Only metadata for this exact location may cross back to the deck.
export async function vaultIndex(binding, token, input, directory) {
  const { field, lookup } = input;
  requireOk(
    binding &&
      Object.keys(input).length === 2 &&
      uuid.test(lookup) &&
      (field === 'unit' || field === 'property'),
  );
  const collection = field === 'unit' ? directory.units : directory.properties;
  requireOk(collection.some((x) => x.id === lookup));
  const url = 'https://vault.internal/private/records';
  const reply = await binding.fetch(
    new Request(url, {
      method: 'POST',
      redirect: 'manual',
      headers: {
        'Content-Type': 'application/json',
        Origin: new URL(url).origin,
        Authorization: 'Bearer ' + token,
      },
      body: JSON.stringify({
        action: 'search',
        purpose: 'record_review',
        request: crypto.randomUUID(),
        field,
        lookup,
      }),
      signal: AbortSignal.timeout(8000),
    }),
  );
  requireOk(reply.status === 200 && reply.headers.get('cache-control') === 'no-store');
  const { allowed, receipt, matches } = await reply.json();
  requireOk(allowed === true && uuid.test(receipt) && Array.isArray(matches));
  return matches.map((row) => {
    requireOk(
      row[field + 'Id'] === lookup &&
        ['door', 'gate', 'lockbox'].includes(row.kind) &&
        ['reserved', 'unverified', 'verified', 'expired', 'revoked'].includes(row.status),
    );
    if (row.unitId != null)
      requireOk(directory.units.some((unit) => unit.id === row.unitId && unit.propertyId === row.propertyId));
    return { kind: row.kind, status: row.status, unitId: row.unitId ?? null };
  });
}
