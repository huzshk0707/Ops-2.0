import { readV1 } from '../phase6b/read.ts';
import {
  mapSupabaseRenewal,
  mapSupabaseEvents,
  mapSupabaseMorningPlanHead,
} from '../../src/services/supabaseMappers.ts';
import { today } from '../../src/finance/register.ts';
import { validateBrainRead, BRAIN_MODULES } from '../../src/services/brainRead.ts';

export const project = 'wjdzaexhhjsjtdgxivyw';
const base = 'https://' + project + '.supabase.co';
export const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
export function requireOk(condition) {
  if (!condition) throw Error('Private connection unavailable.');
}

export function native(key, send = fetch, workday = false) {
  requireOk(/^sb_publishable_[a-zA-Z0-9_-]{20,}$/.test(key));
  async function call(path, token, body) {
    const response = await send(base + path, {
      method: body ? 'POST' : 'GET',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
      headers: {
        apikey: key,
        'Content-Type': 'application/json',
        ...(token ? { authorization: 'Bearer ' + token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    requireOk(response.ok && response.status !== 206 && (!response.url || response.url === base + path));
    if (response.status === 204) return;
    return response.json();
  }
  async function signIn({ email, password }, onToken) {
    requireOk(
      typeof email === 'string' &&
        typeof password === 'string' &&
        email.length <= 320 &&
        password.length <= 1024,
    );
    const { access_token: token } = await call('/auth/v1/token?grant_type=password', null, {
      email,
      password,
    });
    const session = await resume(token);
    onToken?.(token);
    return session;
  }
  async function resume(token) {
    requireOk(typeof token === 'string' && token.split('.').length === 3);
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url'));
    requireOk(
      claims.iss === base + '/auth/v1' &&
        claims.aud === 'authenticated' &&
        claims.role === 'authenticated' &&
        uuid.test(claims.sub) &&
        uuid.test(claims.session_id) &&
        claims.is_anonymous === false &&
        !('client_id' in claims) &&
        !('oauth_client_id' in claims) &&
        Number.isSafeInteger(claims.exp) &&
        claims.exp * 1000 > Date.now(),
    );
    const user = await call('/auth/v1/user', token);
    requireOk(user.id === claims.sub && user.is_anonymous !== true);
    const rpc = (name, args = {}) => call('/rest/v1/rpc/' + name, token, args);
    const staff = await rpc('ops_managed_status');
    const same = (x) =>
      requireOk(
        x.actor === claims.sub &&
          x.session === claims.session_id &&
          ['admin', 'editor', 'viewer'].includes(x.role) &&
          x.role === staff.role &&
          x.until === staff.until &&
          Number.isSafeInteger(x.until) &&
          x.until <= claims.exp &&
          x.until * 1000 > Date.now(),
      );
    same(staff);
    const access = {
      userId: staff.actor,
      sessionId: staff.session,
      native: true,
      expiresAt: staff.until * 1000,
      epoch: 1,
    };
    let closed = false;
    function current() {
      requireOk(!closed);
      same(staff);
      return access;
    }
    async function verify() {
      current();
      same(await rpc('ops_managed_status'));
      current();
    }
    const work =
      workday && staff.role !== 'viewer'
        ? async (action, p = {}) => {
            current();
            const result = await rpc('ops_workday', { action, p });
            await verify();
            return result;
          }
        : undefined;
    async function snapshot() {
      const permissions = await work?.('state');
      const raw = await rpc('ops_managed_snapshot');
      same(raw.staff);
      const { tasks, cases, directory, references, bills } = await readV1(current, async () => raw);
      const index = (rows) => new Map(rows.map((r) => [r.id, r]));
      const leases = index(directory.leases);
      requireOk(
        Array.isArray(raw.rents) &&
          raw.rents.length <= 5000 &&
          index(raw.rents).size === raw.rents.length &&
          raw.rents.every(
            (r) => uuid.test(r.id) && leases.has(r.lease_id) && /^\d+\.\d{2}$/.test(r.amount_usd),
          ),
      );
      directory.rents = raw.rents;
      const properties = index(directory.properties),
        units = index(directory.units);
      requireOk(
        Array.isArray(raw.events) &&
          raw.events.length <= 5000 &&
          index(raw.events).size === raw.events.length &&
          raw.events.every((e) => uuid.test(e.id) && Number.isFinite(Date.parse(e.occurred_at))),
      );
      const events = index(raw.events);
      requireOk(raw.history.every((e) => events.get(e.id)?.entity_id === e.entity_id));
      tasks.forEach((t) => {
        t.sourceNote = permissions?.links?.[t.id]
          ? 'Native V1 record · Reviewed lease ' + permissions.links[t.id]
          : 'Native V1 record';
      });
      const renewals = cases
        .map((r) =>
          mapSupabaseRenewal(
            { ...r, property_id: r.property_id ?? units.get(r.unit_id)?.propertyId },
            properties,
            units,
            tasks,
            today(),
          ),
        )
        .filter(Boolean);
      const { auditEvents } = mapSupabaseEvents(raw.events, index(tasks));
      const diagnostics = {};
      for (const [collection, rows] of Object.entries({
        ops_tasks: tasks,
        properties: raw.properties,
        units: raw.units,
        renewal_cases: cases,
        ops_events: raw.events,
      }))
        diagnostics[collection] = {
          collection,
          status: rows.length ? 'complete' : 'empty',
          totalReturned: rows.length,
          pagesFetched: 1,
          truncated: false,
        };
      const snapshot = {
        diagnostics,
        properties: directory.properties,
        units: directory.units,
        tasks: tasks.filter((t) => !t.archived),
        archivedTasks: tasks.filter((t) => t.archived),
        renewals,
        cases,
        activities: permissions?.performer
          ? mapSupabaseEvents(permissions.activities, index(tasks)).activities
          : [],
        auditEvents,
        sodApproval: mapSupabaseMorningPlanHead(permissions?.head),
        sodHeadStatus: permissions?.tasks ? (permissions.head ? 'approved' : 'empty') : 'unverified',
        sodReadNote: permissions?.tasks ? null : 'Unavailable in read-only mode',
        fetchedAt: new Date().toISOString(),
      };
      await verify();
      requireOk(!permissions?.head || snapshot.sodApproval?.eventId === permissions.head.approval_id);
      requireOk(!permissions?.performer || permissions.activities.length === snapshot.activities.length);
      requireOk(/^[0-9a-f]{64}$/.test(raw.stamp));
      return {
        work: permissions ? { ...permissions, head: undefined, activities: undefined } : undefined,
        stamp: raw.stamp,
        snapshot,
        directory,
        references,
        bills,
        journal: raw.history,
        session: {
          isActive: true,
          verifiedAt: snapshot.fetchedAt,
          mode: 'staging_readonly',
          userId: user.id,
          email: user.email,
          staffRole: staff.role,
        },
        expires: access.expiresAt,
      };
    }
    async function guidance(module) {
      requireOk(BRAIN_MODULES.includes(module));
      current();
      const result = validateBrainRead(await rpc('ops_knowledge_read', { p_module: module }), module);
      await verify();
      return result;
    }
    return {
      claims,
      role: staff.role,
      async debrief({ day, change }) {
        current();
        requireOk(
          work &&
            typeof day === 'string' &&
            (!change ||
              (Number.isSafeInteger(change.revision) &&
                change.content &&
                typeof change.content === 'object')),
        );
        const params = {
          p_day: day,
          p_revision: change?.revision ?? null,
          p_content: change?.content ?? null,
        };
        const result = await rpc('ops_personal_debrief', params);
        requireOk(
          result?.day === day &&
            Number.isSafeInteger(result.revision) &&
            result.content?.comments &&
            typeof result.content.notes === 'string' &&
            Array.isArray(result.content.plans),
        );
        return result;
      },
      current,
      snapshot,
      verify,
      guidance,
      work,
      fresh: async (stamp) => {
        current();
        return stamp === (await rpc('ops_managed_stamp'));
      },
      logout: async () => {
        closed = true;
        await call('/auth/v1/logout?scope=local', token, {});
      },
    };
  }
  return Object.assign(signIn, { resume });
}
