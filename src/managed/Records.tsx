import { useState } from 'react';
import type { Directory } from '../notices/directory';

type RecordItem = {
  kind: string;
  ref: string;
  revision: number;
  propertyId: string;
  unitId?: string;
  asOf: string;
  digest: string;
  row: number;
  facts: Record<string, string | number>;
};
const workflows = ['maintenance', 'listing', 'lead', 'application'];
export type RecordsAccess = {
  current: (property: string) => Promise<RecordItem[]>;
  save: (row: unknown) => Promise<void>;
  day: string;
  edit: boolean;
};

// One manual observation per review. No claim that a submitted application
// was processed, a listing published or a maintenance request dispatched.
export function Records({
  access,
  directory,
  propertyId,
  guides = false,
}: {
  access: RecordsAccess;
  directory: Directory;
  propertyId?: string;
  guides?: boolean;
}) {
  const [property, choose] = useState(propertyId ?? '');
  const [rows, setRows] = useState<RecordItem[]>();
  const [edit, select] = useState<RecordItem | null>();
  const [busy, lock] = useState(false);
  const [message, say] = useState('');
  async function refresh(id = property) {
    setRows(undefined);
    const values = await access.current(id);
    if (!Array.isArray(values) || values.some(row => row.propertyId !== id)) throw Error('Property records could not be verified.');
    setRows(values.filter((v) => !guides || ['listing', 'lead', 'application'].includes(v.kind)));
  }
  async function run(action: () => Promise<void>) {
    lock(true);
    say('');
    try {
      await action();
    } catch (e) {
      say((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <details open={guides} className="ns-stack rounded-lg border border-slate-700 p-3">
      <summary className="cursor-pointer text-sky-300">
        {guides ? 'Listing, lead and application records' : 'Maintenance and source records'}
      </summary>
      <fieldset className="ns-stack" disabled={busy}>
        {!propertyId && (
          <select
            aria-label="Property for records"
            value={property}
            onChange={(e) => {
              const id = e.target.value;
              choose(id);
              select(undefined);
              setRows(undefined);
              say('');
              if (guides && id) void run(() => refresh(id));
            }}
          >
            <option value="">Choose a property</option>
            {directory.properties.map((p) => (
              <option key={p.id} value={p.id}>
                {[p.streetAddress,p.unit,p.city].filter(Boolean).join(' · ')}
              </option>
            ))}
          </select>
        )}
        <button
          disabled={!property}
          onClick={() =>
            run(async () => {
              select(undefined);
              await refresh();
            })
          }
        >
          {busy ? 'Loading…' : guides ? 'Refresh property records' : 'Load current records'}
        </button>
        {guides && !directory.properties.length && <p>No properties available. Refresh records.</p>}
        {rows && edit === undefined && (
          <>
            {rows.length === 0 && <p>{guides ? 'No saved listings, leads or applications for this property.' : 'No verified entries for this selection.'}</p>}
            {rows.map((item) => (
              <article key={item.kind + ':' + item.ref} className="border-t border-slate-700 py-2">
                <strong>
                  {item.kind} · {item.ref} · {item.facts.status}
                </strong>
                <p>{item.facts.summary}</p>
                {(['amountCents', 'rentCents', 'balanceCents'] as const).map((key) => {
                  const n = item.facts[key];
                  return typeof n === 'number' && Number.isSafeInteger(n) ? (
                    <p key={key}>
                      {{ amountCents: 'Amount', rentCents: 'Rent', balanceCents: 'Balance' }[key]} · USD{' '}
                      {(n / 100).toFixed(2)}
                    </p>
                  ) : null;
                })}
                <p>
                  {[
                    item.unitId &&
                      (directory.units.find((u) => u.id === item.unitId)?.unitLabel || item.unitId),
                    item.facts.start,
                    item.facts.end,
                    item.facts.due && 'Due ' + item.facts.due,
                    item.facts.followUp && 'Follow up ' + item.facts.followUp,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <p>
                  {item.asOf} · v{item.revision}
                </p>
                <details>
                  <summary>Details and evidence</summary>
                  <pre className="whitespace-pre-wrap break-all">{JSON.stringify(item, null, 2)}</pre>
                </details>
                {access.edit && workflows.includes(item.kind) && (
                  <button onClick={() => select(item)}>Update record</button>
                )}
              </article>
            ))}
            {access.edit && <button onClick={() => select(null)}>New operational record</button>}
          </>
        )}
        {edit !== undefined && (
          <form
            className="ns-stack"
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              const value = (key: string) => String(form.get(key) ?? '').trim();
              void run(async () => {
                const facts = {
                  ...edit?.facts,
                  status: value('status'),
                  summary: value('summary'),
                  followUp: value('followUp') || undefined,
                };
                const row = {
                  kind: edit?.kind ?? value('kind'),
                  ref: edit?.ref ?? value('ref'),
                  propertyId: property,
                  ...(edit
                    ? Object.fromEntries(
                        Object.entries(edit).filter(([k]) =>
                          ['unitId', 'tenancyId', 'leaseId', 'personId'].includes(k),
                        ),
                      )
                    : { unitId: value('unit') || undefined }),
                  expected: edit?.revision ?? 0,
                  asOf: value('asOf'),
                  facts,
                  verified: true,
                  digest: value('digest'),
                  row: Number(value('row')),
                };
                await access.save(row);
                select(undefined);
                setRows(undefined);
                await refresh();
                say('Saved and verified.');
              });
            }}
          >
            {edit ? (
              <p>
                {edit.kind} · {edit.ref} · v{edit.revision}
              </p>
            ) : (
              <>
                <label>
                  Record type
                  <select name="kind">
                    {workflows
                      .filter((k) => !guides || k !== 'maintenance')
                      .map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                  </select>
                </label>
                <label>
                  Stable source ID
                  <input required name="ref" pattern="[a-zA-Z0-9_\-]{1,80}" />
                </label>
                <label>
                  Unit
                  <select name="unit">
                    <option value="">Whole property</option>
                    {directory.units
                      .filter((u) => u.propertyId === property)
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.id}
                        </option>
                      ))}
                  </select>
                </label>
              </>
            )}
            <label>
              Status code
              <input name="status" required pattern="[a-z][a-z_]{0,39}" defaultValue={edit?.facts.status} />
            </label>
            <label>
              Redacted summary
              <textarea name="summary" required maxLength={500} defaultValue={edit?.facts.summary} />
            </label>
            <label>
              Follow up
              <input type="date" name="followUp" defaultValue={edit?.facts.followUp} />
            </label>
            <label>
              Verified as of
              <input required type="date" name="asOf" max={access.day} min={edit?.asOf} />
            </label>
            <label>
              Source SHA-256
              <input required name="digest" pattern="[a-f0-9]{64}" />
            </label>
            <label>
              Source row
              <input required name="row" type="number" min={1} max={999999999} />
            </label>
            <button>Review record</button>
            <button type="button" onClick={() => select(undefined)}>
              Cancel
            </button>
          </form>
        )}
        <p role="status">{message}</p>
      </fieldset>
    </details>
  );
}
