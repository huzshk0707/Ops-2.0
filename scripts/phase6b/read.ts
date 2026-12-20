// Disposable contract only. No URL, key, grants or application import.
// A trusted runner supplies a previously verified, native staff transaction.
// One statement keeps the related collections on the same MVCC snapshot.
import { fromSnapshot } from '../../src/tools/directoryContract';
import { driveUrl, type Reference } from '../../src/tools/operations';
import {
  mapSupabaseTask,
  mapSupabaseProperty,
  mapSupabaseUnit,
  type RawSupabaseTaskRow,
  type RawSupabaseRenewalRow,
} from '../../src/services/supabaseMappers';

type Staff = {
  userId: string;
  sessionId: string;
  epoch: number;
  expiresAt: number;
  native: boolean;
};
type History = {
  id: string;
  entity_id: string;
  occurred_at: string;
  actor_id: string | null;
  event_metadata: Record<string, unknown>;
};
type Bills = {
  rules: { id: string; label: string; day_from: number; day_through: number; active: boolean }[];
  occurrences: {
    rule_id: string;
    period: string;
    revision: number;
    last_event_id: string;
    last_action: string;
  }[];
};
type Snapshot = Parameters<typeof fromSnapshot>[0] & {
  actor: string;
  session: string;
  tasks: RawSupabaseTaskRow[];
  cases: RawSupabaseRenewalRow[];
  history: History[];
  references: Reference[];
  bills: Bills;
};

const projections = {
  properties:
    'id,portfolio_id,street_address,unit,city,state,postal_code,landlord_entity,portfolio_state,updated_at from public.properties',
  units:
    'id,property_id,unit_code,unit_label,unit_class,occupancy_status,managed_by,verification_status from public.units',
  propertyAliases: 'id,property_id,alias from public.property_aliases',
  unitAliases: 'id,unit_id,alias from public.unit_aliases',
  people: 'id,display_name from public.people',
  tenancies: `id,unit_id,case when move_in_date > (now() at time zone 'America/New_York')::date
    or move_out_date <= (now() at time zone 'America/New_York')::date then 'unknown' else status end status
    from public.tenancies`,
  parties: `id,tenancy_id,person_id,party_role,to_date from public.tenancy_people
    where from_date is null or from_date <= (now() at time zone 'America/New_York')::date`,
  leases:
    'id,unit_id,tenancy_id,source_lease_key,lease_label,term_start,term_end,lease_status,verification_status from public.leases',
  bookings: 'id,unit_id,source_booking_key,booking_label,status,check_in,check_out from public.bookings',
  cases: `id,property_id,unit_id,lease_id,tenancy_id,oak_record_id,category,current_status,action_status,
    signature_status,turbo_tenant_status,next_action,action_owner_label,recorded_end,is_applicable,
    recorded_start,verification_flags,fixed_offer_raw,m2m_offer_raw from public.renewal_cases`,
  tasks: `id,task_code,parent_task_id,task_title,status,priority,due_at,assigned_label,assigned_user_id,
    property_id,unit_id,tenancy_id,lease_id,renewal_case_id,notes,workflow_key,updated_at,completed_at,archived_at,
    (select jsonb_object_agg(key,value) from jsonb_each(intake_details)
      where key in ('next_action','waiting_on','blocked_reason','completion_summary','due','follow_up')) intake_details
    from public.ops_tasks`,
  history: `id,entity_type,entity_id,event_type,actor_id,occurred_at,summary,
    coalesce((select jsonb_object_agg(key,value) from jsonb_each(event_metadata)
      where key in ('version','status','next_action','note','message','previous_event_id')), '{}'::jsonb) event_metadata
    from public.ops_events where entity_type='renewal_case' and event_type='renewal_progress_updated'`,
  references:
    'id,source_name,page_count,sha256,received_at,drive_file_id from public.lease_reference_documents',
};

// Only constant projections. An unconfirmed source must not even be referenced.
export function statement(confirmed: boolean, managed = false) {
  const columns = Object.entries({
    ...projections,
    ...(managed
      ? {
          people: 'id,display_name,email,phone,contact_verification from public.people',
          rents:
            'id,lease_id,amount_usd::text,billing_period,effective_from,effective_to,rent_kind,verification_status from public.rent_schedules',
        }
      : {}),
    ...(confirmed
      ? {
          addressees:
            "id,property_id,notice_addressee_text from public.property_addressees where verification_status='verified'",
        }
      : {}),
  }).map(([name, projection]) => {
    const order = name === 'history' ? 'occurred_at desc,id desc' : 'id';
    const limit = name === 'history' ? 1001 : 5001;
    return `'${name}',(select coalesce(jsonb_agg(r order by ${order}),'[]'::jsonb)
      from (select ${projection} order by ${order} limit ${limit}) r)`;
  });
  if (!confirmed) columns.push("'addressees','[]'::jsonb");
  return `with identity as (select current_setting('request.jwt.claims',true)::jsonb j)
    select jsonb_build_object('actor',auth.uid(),'session',j->>'session_id',
      ${columns.join(',\n')},
      'bills',(select jsonb_build_object(
        'rules',(select coalesce(jsonb_agg(r),'[]') from jsonb_to_recordset(b->'rules')
          r(id uuid,label text,day_from int,day_through int,active boolean${managed ? ',recipient text,instructions text,start_month date,lead_days int,kind text' : ''})),
        'occurrences',(select coalesce(jsonb_agg(o),'[]') from jsonb_to_recordset(b->'occurrences')
          o(rule_id uuid,period date,revision int,last_event_id uuid,last_action text${managed ? ',reminded_at timestamptz,verified_at timestamptz,updated_at timestamptz,note text' : ''})))
        from public.ops_bill_reminders() b
        where jsonb_typeof(b->'rules')='array' and jsonb_typeof(b->'occurrences')='array'))
    from identity
    where current_user='authenticated' and current_setting('transaction_read_only')='on'
      and current_setting('row_security')='on' and j->>'role'='authenticated'
      and j->>'sub'=auth.uid()::text and j->'is_anonymous'='false'::jsonb
      and not (j ? 'client_id') and exists(select from public.staff_memberships
        where user_id=auth.uid() and is_active and role in ('viewer','editor','admin'))`;
}

function requireValid(ok: unknown): asserts ok {
  if (!ok) throw Error('V1 review unavailable. Verify staff access and source integrity.');
}

export async function readV1(
  staff: () => Staff,
  query: (sql: string) => Promise<unknown>,
  addresseeSource: 'unconfirmed' | 'verified' = 'unconfirmed',
) {
  const before = { ...staff() };
  requireValid(before.native === true && before.userId && before.sessionId && before.expiresAt > Date.now());
  const data = (await query(statement(addresseeSource === 'verified'))) as Snapshot;
  const after = staff();
  requireValid(
    after.native === true &&
      after.epoch === before.epoch &&
      after.expiresAt > Date.now() &&
      before.expiresAt > Date.now() &&
      before.userId === after.userId &&
      before.sessionId === after.sessionId &&
      data?.actor === before.userId &&
      data.session === before.sessionId,
  );
  for (const key of Object.keys(projections) as (keyof typeof projections)[]) {
    requireValid(Array.isArray(data[key]) && data[key].length <= (key === 'history' ? 1000 : 5000));
  }
  requireValid(
    Array.isArray(data.addressees) &&
      data.addressees.length <= 5000 &&
      (addresseeSource === 'verified' || !data.addressees.length),
  );
  const directory = fromSnapshot(data);
  function index<T extends { id?: string }>(rows: T[]) {
    const ids = new Map<string, T>(rows.map((r) => [r.id!, r]));
    requireValid(ids.size === rows.length && rows.every((r) => !!r.id));
    return ids;
  }
  const properties = index(data.properties.map(mapSupabaseProperty));
  const units = index(data.units.map(mapSupabaseUnit));
  const tenancies = index(data.tenancies),
    leases = index(data.leases);
  const cases = index(data.cases),
    tasks = index(data.tasks);
  function property(row: RawSupabaseRenewalRow) {
    return row.property_id ?? units.get(row.unit_id ?? '')?.propertyId;
  }
  for (const row of [...data.cases, ...data.tasks]) {
    const unit = units.get(row.unit_id ?? '');
    const lease = leases.get(row.lease_id ?? '');
    if (row.property_id) requireValid(properties.has(row.property_id));
    if (row.unit_id) requireValid(unit && (!row.property_id || unit.propertyId === row.property_id));
    if (row.tenancy_id) requireValid(unit && tenancies.get(row.tenancy_id)?.unit_id === row.unit_id);
    if (row.lease_id)
      requireValid(
        unit &&
          lease &&
          lease.unit_id === row.unit_id &&
          (!row.tenancy_id || row.tenancy_id === lease.tenancy_id),
      );
  }
  requireValid(data.cases.every((row) => !!property(row)));
  for (const task of data.tasks) {
    if (task.parent_task_id) requireValid(tasks.has(task.parent_task_id));
    if (!task.renewal_case_id) continue;
    const renewal = cases.get(task.renewal_case_id);
    requireValid(
      renewal &&
        property(renewal) === property(task) &&
        (!renewal.unit_id || renewal.unit_id === task.unit_id) &&
        (!renewal.lease_id || !task.lease_id || renewal.lease_id === task.lease_id) &&
        (!renewal.tenancy_id || !task.tenancy_id || renewal.tenancy_id === task.tenancy_id),
    );
  }
  index(data.history);
  requireValid(data.history.every((e) => cases.has(e.entity_id)));
  index(data.references);
  requireValid(
    data.references.every(
      (r) =>
        typeof r.drive_file_id === 'string' &&
        driveUrl(r.drive_file_id) &&
        /^[0-9a-f]{64}$/.test(r.sha256) &&
        Number.isInteger(r.page_count) &&
        r.page_count > 0,
    ),
  );
  requireValid(Array.isArray(data.bills?.rules) && Array.isArray(data.bills.occurrences));
  const rules = index(data.bills.rules);
  const periods = new Set(data.bills.occurrences.map((o) => o.rule_id + '/' + o.period));
  requireValid(periods.size === data.bills.occurrences.length);
  requireValid(
    data.bills.occurrences.every((o) => rules.has(o.rule_id) && o.last_event_id && o.revision > 0),
  );
  return {
    directory,
    cases: data.cases,
    references: data.references,
    history: (id: string) => {
      requireValid(cases.has(id));
      return data.history.filter((e) => e.entity_id === id);
    },
    bills: { ...data.bills, can_edit: false as const },
    tasks: data.tasks.map((row) => ({
      ...mapSupabaseTask(row, properties, units, new Map()),
      sourceNote: 'Synthetic V1 review',
    })),
  };
}
