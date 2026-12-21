import { useState, useRef, useEffect } from 'react';
import { directoryItems, staffNoticeDirectory, type Directory } from '../notices/directory';
import { contacts, draft, fields, saveDemo, verifyProperty, type Form } from './propertyModel';
import type { NoticeSource } from '../notices/NoticeStudio';

function Lookup({id,read}:{id:string;read:NonNullable<NoticeSource['lookup']>}) {
  const [data,show]=useState<Awaited<ReturnType<typeof read>>>();
  const [status,say]=useState('');
  useEffect(()=>{
    if(!data)return;
    const timer=setTimeout(()=>show(undefined),Math.min(30000,Math.max(0,data.until-Date.now())));
    return ()=>clearTimeout(timer);
  },[data]);
  const result=data && data.until>Date.now() && data.result.property===id ? data.result : null;
  return <div><button disabled={status==='Checking…'} onClick={async()=>{
    show(undefined); say('Checking…');
    try{show(await read(id));say('')}catch{say('Financial lookup unavailable.')}
  }}>Brain · Financial lookup</button>
  <span role="status">{status}</span>
  {result && <div>{result.mortgage} · {result.pending?'Review required':'Reviewed'}
    {result.loans.map(l=><div key={l.facility}><strong>{l.facility} · {l.group}</strong>
      {(['lender','scheduledPayment','frequency','outstanding'] as const).map(k=>{
        const proof=l.evidence[k];
        return <p key={k}>{k==='scheduledPayment'?'Scheduled payment':k} · {l[k]??'—'} · {proof.state} · {proof.asOf??'Undated'} {proof.sourceRef}</p>
      })}</div>)}</div>}</div>
}

function Editor({
  data,
  id,
  save,
  cancel,
  managed,nativeSave,
}: {
  data: Directory;
  id?: string;
  save: (result: { id: string; next: Directory; expected: Form }) => void;
  cancel: () => void;
  managed?: NoticeSource['managed'];nativeSave?:NoticeSource['saveNativeProperty'];
}) {
  const [initial] = useState(() => ({
    form: draft(data, id),
    version: data.properties.find((p) => p.id === id)?.updatedAt,
  }));
  const [values, set] = useState(initial.form);
  const [busy, block] = useState(false);
  const [error, report] = useState('');
  return (
    <form
      className="ns-stack"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          if (busy) return;
          block(true);
          const result = saveDemo(data, id, initial.version, values);
          if (
            confirm(
              nativeSave ? 'Review this change to the private property record?' : managed
                ? 'Save this reviewed property to Staging? Blank addressee keeps the current entry.'
                : 'Save this reviewed property in the fictional session? Blank addressee preserves any current entry.',
            )
          )
            save(nativeSave?await nativeSave(id,initial.version,values,result.expected):managed ? await managed.saveProperty(id, initial.version, values, result.expected) : result);
        } catch (e) {
          report((e as Error).message);
        } finally {
          block(false);
        }
      }}
    >
      <h2>{id ? 'Edit property' : 'Add property'}</h2>
      <div className="ns-grid">
        {(Object.keys(fields).filter(k=>!nativeSave||k!=='tenant') as (keyof Form)[]).map((k) => (
          <label key={k}>
            {fields[k]}
            <input
              disabled={busy}
              required={!['unit', 'landlord_entity', 'tenant'].includes(k)}
              maxLength={k === 'state' ? 2 : 500}
              value={values[k]}
              onChange={(e) => set({ ...values, [k]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <p>
        Blank addressee keeps the existing name. Check the recipient before making notices. Changes reset
        verification.
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="ns-actions">
        <button disabled={busy} className="ns-primary">
          Review & save
        </button>
        <button disabled={busy} type="button" onClick={cancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
export function Portfolio({
  source,
  onFinance,
  open,
  focus,
  openVault,
}: {
  source: NoticeSource;
  onFinance: (id:string) => void;
  open: (id: string) => void;
  focus?: string | null;
  openVault: (locator: import('../secure/SecureRecords').Locator) => void;
}) {
  const [query, search] = useState('');
  const [selected, choose] = useState(focus ?? '');
  const [mode, edit] = useState<'add' | 'edit' | 'view'>('view');
  const [message, say] = useState('');
  const [pending, review] = useState<{ id: string; next: Directory; expected: Form }>();
  const input = useRef<HTMLInputElement>(null);
  const detail = useRef<HTMLDivElement>(null);
  const d = source.directory;
  useEffect(() => {
    if (!pending || !d) return;
    try {
      verifyProperty(d, pending.id, pending.expected);
      say(source.demo ? 'Saved and verified · fictional session only' : source.native?'Saved and verified':'Saved and verified in Staging');
    } catch (e) {
      say((e as Error).message);
    }
    review(undefined);
  }, [pending, d]);
  if (!d || source.partial)
    return <p role="alert">Directory unavailable or incomplete. Reconnect and refresh.</p>;
  const items = directoryItems(source.native ? staffNoticeDirectory(d) : d);
  const rows = d.properties
    .flatMap((p) => {
      const units = d.units.filter((u) => u.propertyId === p.id);
      return (units.length ? units : [undefined]).map((u) => {
        const item = items.find((i) => i.unit.id === u?.id);
        const leases = d.leases?.filter((l) => l.unit_id === u?.id) ?? [];
        const cases =
          source.cases?.filter((c) => (c.unit_id ? c.unit_id === u?.id : c.property_id === p.id)) ?? [];
        const bookings = d.bookings?.filter((b) => b.unit_id === u?.id) ?? [];
        const names = leases.flatMap((l) => contacts(d, l.tenancy_id).map((person) => person.display_name));
        return {
          id: u?.id ?? p.id,
          p,
          u,
          leases,
          cases,
          bookings,
          item,
          title: item?.street ?? [p.streetAddress, p.unit].filter(Boolean).join(' '),
          hay: [
            item?.search,
            p.streetAddress,
            p.unit,
            p.city,
            p.state,
            p.postalCode,
            ...(d.aliases?.[p.id] ?? []),
            ...names,
            ...cases.map((c) => c.oak_record_id),
          ]
            .join(' ')
            .toLowerCase(),
        };
      });
    })
    .sort((a, b) => a.title.localeCompare(b.title, 'en', { numeric: true }));
  const filtered = rows.filter((r) =>
    query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .every((w) => r.hay.includes(w)),
  );
  const row = rows.find((r) => r.id === selected) ??
    (source.native && !selected ? filtered[0] : undefined);
  function show(id: string, next: typeof mode = 'view') {
    choose(id);
    edit(next);
    say('');
    requestAnimationFrame(() => {
      detail.current?.focus();
      detail.current?.scrollIntoView({ block: 'nearest' });
    });
  }
  const writable = source.demo ? source.update : source.managed?.bridge.writable||!!source.saveNativeProperty;
  return (
    <div className="ns">
      <div className="ns-row">
        <div>
          <h1 id="linked-module-heading">Portfolio</h1>
          <p>
            {d.properties.length} properties · {d.units.length} units / lots ·{' '}
            {source.demo
              ? 'Fictional session'
              : source.native ? writable?'Private · Reviewed edits':'Private · read only' : source.managed
                ? writable
                  ? 'Staging · reviewed edits'
                  : 'Staging · read only'
                : 'Read only · linked contacts unavailable'}
          </p>
        </div>
        {writable && !source.native && (
          <button disabled={mode !== 'view'} onClick={() => show('', 'add')}>
            Add property
          </button>
        )}
      </div>
      <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-start">
        <div className="hud-panel ns-box">
          <label>
            Find a property or unit
            <input
              ref={input}
              type="search"
              placeholder="Address, alias, tenant or case"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <p role="status">
            {!rows.length ? 'No properties in this directory. Refresh records or check staff access.' :
              !filtered.length ? 'No matches. Try a street or unit.' : filtered.length + ' of ' + rows.length + ' results'}
          </p>
          <div className="ns-stack max-h-96 overflow-y-auto">
            {filtered.map((r) => (
              <button
                key={r.id}
                className="!justify-start text-left"
                aria-current={row?.id === r.id}
                disabled={mode !== 'view'}
                onClick={() => show(r.id)}
              >
                <span>
                  {r.title}
                  <small>
                    {[r.p.city, r.u?.unitCode, r.u?.occupancyStatus, r.u ? '' : 'No linked unit']
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
              </button>
            ))}
          </div>
        </div>
        <div className="hud-panel ns-box" tabIndex={-1} ref={detail}>
          {message && <p role="status">{message}</p>}
          {mode !== 'view' && writable ? (
            <Editor
              managed={source.managed} nativeSave={source.saveNativeProperty}
              data={d}
              id={mode === 'edit' ? row?.p.id : undefined}
              cancel={() => edit('view')}
              save={(result) => {
                source.update?.(result.next);
                review(result);
                choose(mode === 'edit' ? row?.id ?? selected : result.id);
                edit('view');
                search('');
              }}
            />
          ) : !row ? (
            <p>{selected ? 'Selection unavailable. ' : ''}Choose a result to review its records.</p>
          ) : (
            <>
              <button className="ns-link justify-self-start" onClick={() => input.current?.focus()}>
                Back to results
              </button>
              {!filtered.includes(row) && <p>Outside current results</p>}
              <h2>{row.title}</h2>
              <p>
                {[
                  row.p.city,
                  row.p.state,
                  row.p.postalCode,
                  row.p.portfolioState,
                  row.u?.unitCode,
                  row.u?.unitClass,
                  row.u?.occupancyStatus,
                  row.u?.managedBy,
                  row.u?.verificationStatus,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <div>
                Legal landlord · {row.p.landlordEntity || 'Not recorded'}
                {!source.native && <><br />Property addressee · {draft(d, row.p.id).tenant || 'Not recorded'}</>}
              </div>
              <div className="ns-actions">
                {row.u && (
                  <button className="ns-primary" onClick={() => open(row.id)}>
                    Review in Notices
                  </button>
                )}
                {source.lookup && <Lookup key={row.p.id} id={row.p.id} read={source.lookup}/>}
                {(source.demo || source.profileIds?.includes(row.p.id)) && <button onClick={() => onFinance(row.p.id)}>Property profile</button>}
                <button onClick={() => openVault(row.u ? { field: 'unit', lookup: row.u.id }
                  : { field: 'property', lookup: row.p.id })}>Secure records</button>
                {writable && <button onClick={() => show(row.id, 'edit')}>Edit property</button>}
              </div>
              {row.item && (
                <p>
                  {row.item.source} · {row.item.tenant || 'Verify manually'}
                </p>
              )}
              {source.records?.(row.p.id)}
              <h2>Linked records</h2>
              {!row.leases.length && !row.bookings.length && (
                <p>No linked lease or booking supplied. Verify occupancy separately.</p>
              )}
              {source.native &&
                d.tenancies
                  ?.filter((t) => t.unit_id === row.u?.id && !row.leases.some((l) => l.tenancy_id === t.id))
                  .map((t) => (
                    <details key={t.id}>
                      <summary>Tenancy · {t.status}</summary>
                      {contacts(d, t.id).map((person) => (
                        <p key={person.id}>
                          {[person.display_name, person.contact_verification, person.phone, person.email]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      ))}
                    </details>
                  ))}
              {row.leases.map((l, i) => (
                <details key={i}>
                  <summary>
                    {l.lease_label || l.source_lease_key || 'Lease'} · Verify current occupancy
                  </summary>
                  <p>
                    {[l.lease_status, l.term_start, l.term_end, l.verification_status]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {d.rents
                    ?.filter((r) => r.lease_id === l.id)
                    .map((r) => (
                      <p key={r.id}>
                        Rent · USD {r.amount_usd} · {r.billing_period} · {r.rent_kind} ·{' '}
                        {r.effective_from ?? 'Start unknown'} – {r.effective_to ?? 'End unknown'} ·{' '}
                        {r.verification_status}
                      </p>
                    ))}
                  {contacts(d, l.tenancy_id).map((person) => (
                    <p key={person.id}>
                      {[person.display_name, person.contact_verification, person.phone, person.email]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  ))}
                </details>
              ))}
              {row.bookings.map((b, i) => (
                <p key={i}>
                  {[b.source_booking_key, b.booking_label, b.status, b.check_in, b.check_out].join(' · ')}
                </p>
              ))}
              {row.cases.map((c) => (
                <p key={c.id}>
                  {[
                    c.oak_record_id,
                    c.unit_id ? 'Unit' : 'Whole property',
                    c.action_status,
                    c.current_status,
                    c.next_action,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
