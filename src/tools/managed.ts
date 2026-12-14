import {
  OaktownStagingReadOnlyClient,
  StagingBackendError,
  type StagingReadOnlySnapshot,
} from '../services/supabaseClient';
import { fromSnapshot, propertyRequest } from './directoryContract';
import { verifyProperty, type Form } from './propertyModel';
import { driveUrl, type Reference } from './operations';
import type { Directory } from '../notices/directory';

// Requires a separate reviewed build after installation. No query/local storage switch.
export const MANAGED_TOOLS_AVAILABLE = import.meta.env?.MODE === 'private-staging';
type Json = Record<string, any>;
type Action = 'property' | 'renewal' | 'bill' | 'import';
type Options = {
  directoryChanged: (d: Directory) => void;
  imported: () => void;
  priority: (title: string) => boolean;
  denied: () => void;
};
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const reconcile = 'Save unverified. Check history and refresh before another save.';
function check(ok: unknown, message = reconcile): asserts ok {
  if (!ok) throw Error(message);
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export function complete(snap: StagingReadOnlySnapshot) {
  return (['ops_tasks', 'properties', 'units', 'renewal_cases', 'ops_events'] as const)
    .map((key) => snap.diagnostics[key])
    .every((c) => c && !c.legacyFallbackUsed && !c.truncated && ['complete', 'empty'].includes(c.status));
}
export function toolSession(
  client: OaktownStagingReadOnlyClient,
  snap: StagingReadOnlySnapshot,
  callbacks: Options,
) {
  const epoch = client.getSessionEpoch(),
    staff = client.getSession();
  check(staff?.isActive && complete(snap), 'Refresh the complete staff snapshot.');
  const actor = staff.userId;
  const writable =
    staff.mode === 'staging_write_test' &&
    ['admin', 'editor'].includes(staff.staffRole) &&
    client.getConfig().writeTestEnabled;
  let closed = false,
    busy = false,
    uncertain = false;
  function current() {
    check(
      !closed &&
        client.getSessionEpoch() === epoch &&
        client.getSession() === staff &&
        client.expiresAt() > Date.now(),
      'Session expired. Sign in again.',
    );
  }
  async function send<T = Json>(path: string, body?: unknown): Promise<T> {
    current();
    try {
      const data = await client.requestJson<T>(path, {
        method: body ? 'POST' : 'GET',
        body,
        mode: staff!.mode,
        expectedEpoch: epoch,
        accessToken: client.getActiveAccessToken() ?? undefined,
      });
      current();
      return data;
    } catch (e) {
      if (
        e instanceof StagingBackendError &&
        ['rls_denied', 'invalid_credentials', 'inactive_staff'].includes(e.code) &&
        client.getSessionEpoch() === epoch
      ) {
        closed = true;
        callbacks.denied();
      }
      throw e;
    }
  }
  const rpc = <T = Json>(name: string, body: Json = {}) => send<T>('/rest/v1/rpc/' + name, body);
  async function directory() {
    const rows = await rpc<Parameters<typeof fromSnapshot>[0]>('ops_directory_snapshot');
    const d = fromSnapshot(rows);
    check(
      rows.properties.every((p) => p.updated_at && p.street_address && p.postal_code),
      'Incomplete properties.',
    );
    return d;
  }
  async function connect() {
    const d = await directory();
    for (const key of ['properties', 'units'] as const) {
      check(
        d[key].length === snap[key].length && snap[key].every((p) => d[key].some((x) => x.id === p.id)),
        'Directory changed. Refresh.',
      );
    }
    let references: Reference[] | undefined;
    try {
      const rows = await rpc<Reference[]>('ops_lease_references');
      check(
        Array.isArray(rows) &&
          rows.every(
            (r) =>
              uuid.test(r.id) &&
              driveUrl(r.drive_file_id) &&
              r.source_name &&
              r.page_count > 0 &&
              /^[0-9a-f]{64}$/.test(r.sha256) &&
              Number.isFinite(Date.parse(r.received_at)),
          ),
      );
      references = rows;
    } catch {
      current();
    } // Missing catalog never substitutes public or fictional files.
    return { directory: d, references };
  }
  async function write<T = Json>(action: Action, input: Json, verify?: (result: Json) => Promise<T>) {
    current();
    check(writable && !busy && !uncertain, 'Save unavailable. Refresh and review history.');
    busy = true;
    const ref = crypto.randomUUID(),
      p_input = structuredClone(input);
    const invoke = (p_action: string) =>
      rpc('ops_tool_review', { p_action, p_request_ref: ref, p_input, p_reviewed: p_action !== 'receipt' });
    try {
      let response;
      try {
        response = await invoke(action);
      } catch (e) {
        if (e instanceof StagingBackendError && e.code !== 'network_error') {
          if (e.code === 'conflict_stale_version') throw Error('Record changed. Refresh and review.');
          throw Error('Save rejected. Check permission, availability and fields.');
        }
      }
      uncertain = true;
      // Never submit a second mutation to recover a timeout.
      const proof = await invoke('receipt');
      check(
        proof?.schema_version === 'oaktown.tool-receipt.v1' &&
          proof.request_ref === ref &&
          proof.actor_id === actor &&
          proof.operation === action &&
          proof.result &&
          (!response || same(proof, response)),
      );
      // Hold the same request lock through independent property readback. A
      // confirmed receipt alone cannot release another create after a lost read.
      const result = verify ? await verify(proof.result) : proof.result;
      current();
      uncertain = false;
      return result as T;
    } catch (e) {
      if (uncertain) throw Error(reconcile + ' Request ' + ref);
      throw e;
    } finally {
      busy = false;
    }
  }
  async function saveProperty(
    id: string | undefined,
    version: string | null | undefined,
    input: Form,
    expected: Form,
  ) {
    return write('property', propertyRequest(id ?? null, version ?? null, input), async (result) => {
      check(uuid.test(result.id) && (!id || id === result.id));
      const next = await directory();
      check(
        next.properties.find((p) => p.id === result.id)?.updatedAt === result.updated_at &&
          result.updated_at !== version,
      );
      verifyProperty(next, result.id, expected);
      callbacks.directoryChanged(next);
      return { id: result.id as string, next, expected };
    });
  }
  async function history(p_case: string | null, p_id: string | null) {
    const rows = await rpc<Json[]>('ops_renewal_history', { p_case, p_id });
    check(
      Array.isArray(rows) &&
        rows.length <= 1000 &&
        new Set(rows.map((x) => x.id)).size === rows.length &&
        rows.every(
          (x) =>
            uuid.test(x.id) &&
            x.entity_type === 'renewal_case' &&
            x.event_type === 'renewal_progress_updated' &&
            (!p_case || x.entity_id === p_case) &&
            (!p_id || x.id === p_id),
        ),
      'History incomplete. Review the case separately.',
    );
    return rows;
  }
  let imported: Json | undefined;
  async function api(path: string, options: { method?: string; body?: string } = {}) {
    current();
    const body = options.body ? JSON.parse(options.body) : {};
    if (path === '/rest/v1/rpc/ops_bill_reminders') {
      const data = await rpc('ops_bill_reminders');
      check(Array.isArray(data.rules) && Array.isArray(data.occurrences), 'Reminder list incomplete.');
      return { ...data, can_edit: writable && data.can_edit === true };
    }
    if (path.startsWith('/rest/v1/ops_events?')) {
      const q = new URLSearchParams(path.split('?')[1]);
      const id = (key: string) => q.get(key)?.slice(3) ?? null;
      const rows = await history(id('entity_id'), id('id'));
      return q.get('limit') === '1' ? rows.slice(0, 1) : rows;
    }
    check(writable, 'Read only.');
    if (path.startsWith('/rest/v1/ops_tasks?') && imported) {
      const codes = imported.entries.map((r: Json) => r.task_code);
      check(codes.every((c: string) => /^[A-Z0-9_-]+$/.test(c)));
      const rows = await send<Json[]>(
        '/rest/v1/ops_tasks?select=id,task_code,task_title,status,priority,parent_task_id,assigned_label,assigned_user_id,intake_details&task_code=in.(' +
          codes.join(',') +
          ')&limit=51',
      );
      check(
        rows.length === codes.length &&
          imported.entries.every((r: Json) =>
            rows.some(
              (x) =>
                x.task_code === r.task_code && x.task_title === r.task_title && x.priority === r.priority,
            ),
          ),
      );
      return rows;
    }
    check(options.method === 'POST', 'Unsupported action.');
    if (path === '/rest/v1/ops_events') {
      check(body.actor_id === actor && snap.cases?.some((c) => c.id === body.entity_id));
      const event = await write('renewal', { p_case: body.entity_id, p_metadata: body.event_metadata });
      check(uuid.test(event.id));
      return [event];
    }
    if (path === '/rest/v1/rpc/ops_bill_reminder_record') {
      const result = await write('bill', body);
      return { ...result, note: body.p_note }; // V1 matches against independent snapshot, ledger omits notes.
    }
    if (path === '/rest/v1/rpc/ops_master_backlog_import') {
      if (body.p_mode === 'preview')
        return rpc('ops_tool_review', {
          p_action: 'preview',
          p_input: body,
          p_request_ref: null,
          p_reviewed: false,
        });
      check(body.p_mode === 'save' && body.p_reviewed === true && body.p_preview_token);
      const receipt = await write('import', body);
      imported = body.p_manifest;
      return receipt;
    }
    throw Error('Unsupported action.');
  }
  return {
    connect,
    saveProperty,
    close: () => {
      closed = true;
    },
    bridge: {
      actor,
      writable,
      api,
      imported: () => {
        current();
        callbacks.imported();
      },
      priority: (title: string) => {
        current();
        return writable && callbacks.priority(title);
      },
    },
  };
}
export type Managed = ReturnType<typeof toolSession>;
