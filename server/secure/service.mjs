import { randomBytes } from 'node:crypto';
import { recordDraft } from './record-draft.cjs';
import { seal, open } from './envelope.mjs';

const uuid = (value) =>
  typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value);
const date = (value) =>
  typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const exact = (obj, fields) =>
  obj &&
  typeof obj === 'object' &&
  !Array.isArray(obj) &&
  Object.keys(obj).length === fields.length &&
  fields.every((field) => Object.hasOwn(obj, field));
const denied = Object.freeze({ allowed: false });
const common = ['action', 'request', 'purpose'];

function validate(input) {
  if (
    !uuid(input?.request) ||
    !['record_review', 'property_access', 'utility_service', 'vendor_service', 'administration'].includes(
      input.purpose,
    )
  )
    return false;
  if (input.action === 'search')
    return (
      exact(input, [...common, 'field', 'lookup']) &&
      uuid(input.lookup) &&
      ['record', 'account', 'device', 'property', 'unit'].includes(input.field)
    );
  if (
    !uuid(input.id) ||
    !Number.isSafeInteger(input.version) ||
    input.version < 0 ||
    !exact(input.scope, ['kind', 'deviceId', 'accountId', 'propertyId', 'unitId'])
  )
    return false;
  const fields = [...common, 'scope', 'id', 'version'];
  const payload = ['create', 'rotate'].includes(input.action);
  if (payload) {
    if (!date(input.expiresAt) || typeof input.sourceKind !== 'string') return false;
    fields.push('sourceKind', 'expiresAt');
  } else if (['grant', 'withdraw'].includes(input.action)) {
    if (!uuid(input.recipient) || !['metadata', 'edit', 'reveal', 'document'].includes(input.capability))
      return false;
    fields.push('recipient', 'capability');
    if (input.action === 'grant') {
      if (!date(input.until)) return false;
      fields.push('until');
    }
  } else if (!['verify', 'revoke', 'reveal'].includes(input.action)) return false;
  if (!exact(input, fields)) return false;
  recordDraft({
    ...input.scope,
    verification: 'unverified',
    sourceKind: payload ? input.sourceKind : 'staff_report',
    expiresAt: input.expiresAt,
  });
  return true;
}

// authenticate must verify issuer, audience, signature, native client, expiry
// and time of the actual strong challenge. Never decode browser claims here.
export function secureService({ pool, authenticate, provider }) {
  return async (credential, body) => {
    let connection;
    let clear;
    let committed = false;
    try {
      const cmd = structuredClone(body);
      if (!validate(cmd) || !provider || !authenticate || !pool) return denied;
      const principal = await authenticate(credential);
      if (!uuid(principal?.actor) || !uuid(principal.session) || !date(principal.expiresAt)) return denied;
      const claims = {
        actor: principal.actor,
        session: principal.session,
        client: principal.client,
        expiresAt: principal.expiresAt,
        aal: principal.aal,
        strongAt: date(principal.strongAt) ? principal.strongAt : null,
      };
      let sealed = null;
      if (['create', 'rotate'].includes(cmd.action)) {
        // Development contract accepts no user payload, even from an authorized operator.
        if (provider.environment !== 'disposable') return denied;
        const example = Buffer.from('FICT-' + randomBytes(8).toString('hex'));
        try {
          sealed = await seal(provider, { ...cmd, version: cmd.version + 1 }, example);
        } finally {
          example.fill(0);
        }
      }
      connection = await pool.connect();
      await connection.query('begin');
      await connection.query('set local synchronous_commit = on');
      await connection.query("set local statement_timeout = '4s'");
      const {
        rows: [role],
      } = await connection.query('select current_user as name');
      if (role.name !== 'ops_secure_gateway') throw Error('Invalid service role');
      const {
        rows: [row],
      } = await connection.query('select oaktown_secure.dispatch($1,$2,$3) as decision', [
        claims,
        cmd,
        sealed,
      ]);
      const { allowed, receipt, version, result } = row.decision;
      if (!uuid(receipt)) throw Error('Missing decision receipt');
      if (allowed && cmd.action === 'reveal') {
        try {
          clear = await open(provider, cmd, result);
          if (!(Date.parse(result.validUntil) > Date.now())) throw Error('Expired');
        } catch {
          await connection.query('select oaktown_secure.disclosure_failed($1)', [receipt]);
          await connection.query('commit');
          committed = true;
          return denied;
        }
      }
      await connection.query('commit');
      committed = true;
      if (!allowed) return denied;
      if (cmd.action === 'search') return { allowed, receipt, matches: result.matches };
      if (cmd.action === 'reveal') {
        if (!(Date.parse(result.validUntil) > Date.now())) return denied;
        return { allowed, receipt, version, validUntil: result.validUntil, value: clear.toString('utf8') };
      }
      return { allowed, receipt, version };
    } catch {
      // A lost commit acknowledgement is uncertain. Never repeat the operation.
      return denied;
    } finally {
      clear?.fill(0);
      if (connection) connection.release(!committed);
    }
  };
}

// Mount only in the isolated fictional harness until native verification and
// key custody are approved. No browser role, step-up or actor overrides.
export function secureEndpoint(service, origin) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const reject = () => res.writeHead(403).end('{"allowed":false}');
    if (
      req.method !== 'POST' ||
      req.url !== '/private/records' ||
      req.headers.origin !== origin ||
      req.headers.host !== new URL(origin).host ||
      req.headers['content-type'] !== 'application/json' ||
      !req.headers.authorization
    )
      return reject();
    try {
      let body = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 4096) return reject();
      }
      const response = await service(req.headers.authorization, JSON.parse(body));
      if (!response.allowed) return reject();
      res.end(JSON.stringify(response));
    } catch {
      reject();
    }
  };
}
