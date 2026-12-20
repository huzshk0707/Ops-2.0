import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Download, FileSpreadsheet, Search, Upload, ArrowUpRight } from 'lucide-react';
import type { NoticeSource } from '../notices/NoticeStudio';
import type { Directory } from '../notices/directory';
import { contacts } from '../tools/propertyModel';
import { exampleAccess, exampleBook } from './example';
import {
  apply,
  check,
  fields,
  difference,
  flags,
  label,
  linked,
  money,
  today,
  totals,
  type Book,
  type Change,
  type Item,
  type Kind,
  type Values,
  type Mapping,
} from './register';
import type { Preview } from './workbook';
import './schedule.css';

type Remote = {
  access: import('./register').Access;
  approve: (review:import('./register').Review)=>Promise<Book>;
  recover: (request:string)=>Promise<Book>;
  download: (version:number)=>Promise<{name:string;bytes:Uint8Array}>;
};
export type Session = { remote?:Remote; pending?:string; book?: Book; selected?: string; archives?: Map<string, Uint8Array> };
const sections = ['Overview', 'Lease/Tenant', 'Maintenance', 'Finance', 'Activity'];
const show = (item: Item, k: string) =>
  item.values[k]
    ? ['rent', 'payment', 'value', 'zillow', 'taxes', 'balance', 'insurance', 'limit'].includes(k)
      ? money(item.values[k])
      : item.values[k]
    : 'Unknown';
function obligations(book: Book, p: Item) {
  const loans = linked(book, p.id);
  const issues = [...flags(p), ...loans.flatMap((l) => flags(l))];
  if (p.values.mortgage === 'Mortgaged' && !loans.length) issues.push('Check loan links');
  return { loans, issues: [...new Set(issues)] };
}
function Facts({ item, kind, edit }: { item: Item; kind: Kind; edit?: () => void }) {
  const keys = Object.keys(fields[kind]);
  return (
    <article>
      <div className="bar">
        <h3>{item.group ?? 'Property finances'}</h3>
        {edit && <button onClick={edit}>Update financial detail</button>}
      </div>
      <dl>
        {keys.map((k) => (
          <div key={k}>
            <dt>{label(k)}</dt>
            <dd>
              {show(item, k)}
              {item.proof[k] && (
                <small>
                  {item.proof[k].asOf} · {item.proof[k].source}
                </small>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <details>
        <summary>Verification history by field</summary>
        {Object.entries(item.proof).map(([k, v]) => (
          <p key={k}>
            {label(k)} · {v.verified.slice(0, 10)} · {v.actor} · {v.reason}
          </p>
        ))}
      </details>
    </article>
  );
}
type Props = { session: Session; source: NoticeSource; directory: Directory };
type View = 'list' | 'profile' | 'edit' | 'import' | 'export' | 'review';
export default function Schedule({ session, source, directory: d }: Props) {
  const [b, save] = useState(() => session.book ?? exampleBook(d));
  const remote=session.remote;
  const [access, role] = useState(() => remote?.access ?? exampleAccess());
  const [pending, uncertain]=useState(session.pending);
  const [ref,receiptRef]=useState('');
  const inFlight=useRef(false);
  const [selected, select] = useState(session.selected);
  const [view, go] = useState<View>(selected ? 'profile' : 'list');
  const [tab, open] = useState('Overview');
  const [editing, edit] = useState<{ kind: Kind; item: Item }>();
  const [input, write] = useState<Values>({});
  const [asOf, date] = useState('');
  const [reference, cite] = useState('');
  const [reason, explain] = useState('');
  const [file, load] = useState<Preview>();
  const [changes, stage] = useState<Change[]>([]);
  const [mapping, mapRows] = useState<Mapping>({});
  const [request, identify] = useState('');
  const [message, say] = useState('');
  const [busy, wait] = useState(false);
  const [query, search] = useState('');
  const [filter, set] = useState<Values>({});
  const [verifyBalance, reverify] = useState(false);
  const [expired, lock] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const dirty = ['edit', 'import', 'review'].includes(view);
  useEffect(() => {
    session.selected = undefined;
  }, [session]);
  useEffect(() => {
    heading.current?.focus();
  }, [view]);
  useEffect(() => {
    const timer = setTimeout(() => lock(true), Math.max(0, access.expires - Date.now()));
    return () => clearTimeout(timer);
  }, [access]);
  useEffect(() => {
    if (!dirty) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  if (expired || access.expires <= Date.now())
    return <p role="alert">Financial review expired. Refresh your session.</p>;
  const p = b.property.find((x) => x.id === selected),
    canonical = d.properties.find((x) => x.id === selected);
  const name = (id: string) => d.properties.find((x) => x.id === id)?.streetAddress ?? 'Unresolved property';
  const affected = (kind: Kind, id: string) =>
    kind === 'property'
      ? name(id)
      : [
          b.loan.find((l) => l.id === id)?.group,
          ...b.links.filter((x) => x.loan === id).map((x) => name(x.property)),
        ].join(' · ');
  const units = d.units.filter((u) => u.propertyId === selected),
    unitIds = new Set(units.map((u) => u.id));
  const tasks = source.tasks?.filter((t) => t.propertyId === selected || unitIds.has(t.unitId ?? '')) ?? [];
  const cases = source.cases?.filter((t) => t.property_id === selected || unitIds.has(t.unit_id ?? '')) ?? [];
  const matches = (list: string[]) =>
    query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .every((w) => list.join(' ').toLowerCase().includes(w));
  const records = b.property.map((row) => ({ row, ...obligations(b, row) }));
  const filtered = records.filter(
    ({ row, loans, issues }) =>
      matches([name(row.id), row.entity, ...loans.flatMap((l) => [l.values.bank, l.group!])]) &&
      Object.entries(filter).every(
        ([k, v]) =>
          !v ||
          (k === 'attention'
            ? v === 'Review due'
              ? issues.includes(v)
              : issues.length
            : (row.values[k] ?? 'Unknown') === v),
      ),
  );
  const unallocated = b.loan.filter((l) => !b.links.some((x) => x.loan === l.id));
  const mismatch = b.property.some(
    (r) => d.properties.find((x) => x.id === r.id)?.landlordEntity !== r.entity,
  );
  const sums = totals(b, access);
  const groups = p ? obligations(b, p) : null;
  function reset(next: View) {
    go(next);
    say('');
    stage([]);
    reverify(false);
    mapRows({});
    load(undefined);
    write({});
    date('');
    cite('');
    explain('');
    edit(undefined);
  }
  function start(kind: Kind, item: Item) {
    reset('edit');
    edit({ kind, item });
    write({ ...item.values });
  }
  async function run(action: () => Promise<void> | void) {
    wait(true);
    say('');
    try {
      await action();
    } catch (e) {
      say(e instanceof Error ? e.message : 'Review failed. No changes approved.');
    } finally {
      wait(false);
    }
  }
  async function remap(number: number, property: string, loan?: string) {
    if (!file) return;
    const next = { ...mapping };
    if (property) next[number] = { property, loan };
    else delete next[number];
    const { preview } = await import('./workbook');
    const result = await preview(file.raw, b, d, access, asOf, next);
    mapRows(next);
    load(result);
    stage([]);
  }
  function review() {
    const list = editing ? difference(editing.kind, editing.item, input, asOf) : changes;
    if (
      editing &&
      verifyBalance &&
      editing.item.values.balance &&
      input.balance === editing.item.values.balance
    )
      list.push(...difference(editing.kind, editing.item, { balance: input.balance }, asOf, true));
    const ref = crypto.randomUUID();
    apply(b, access, {
      version: file?.version ?? b.version,
      request: ref,
      source: reference,
      reason,
      digest: file?.digest,
      mapping: file ? mapping : undefined,
      changes: list,
    });
    identify(ref);
    stage(list);
    go('review');
  }
  async function recover(key:string){
    check(remote && key,'Enter a receipt reference.');
    const result=await remote.recover(key);
    session.book=result;
    session.pending=undefined;
    uncertain(undefined);
    save(result);
    reset('list');
    say('Receipt verified · '+key+' · latest v'+result.version);
  }
  async function confirm() {
    check(session.book === undefined || session.book === b, 'Schedule changed. Reopen before approval.');
    if(remote){
      if(inFlight.current || session.pending) return;
      inFlight.current=true;
      session.pending=request;
      uncertain(request);
      try {
        const result=await remote.approve({version:b.version,request,source:reference,reason,changes});
        session.book=result;
        save(result);
        session.pending=undefined;
        uncertain(undefined);
        reset('list');
        say('Receipt verified · '+request+' · latest v'+result.version);
      }catch{
        say('Save unverified. Check the receipt or refresh records before another review.');
      }finally{inFlight.current=false}
      return;
    }
    const result = apply(b, access, {
      version: file?.version ?? b.version,
      request,
      source: reference,
      reason,
      digest: file?.digest,
      mapping: file ? mapping : undefined,
      changes,
    });
    if (file) (session.archives ??= new Map()).set(file.digest, file.raw);
    session.book = result;
    save(result);
    reset(editing && p ? 'profile' : 'list');
    say('Approved · v' + result.version + ' · Receipt ' + request.slice(0, 8));
  }
  async function download() {
    const { exportLatest } = await import('./workbook');
    const result = remote ? await remote.download(b.version) : await exportLatest(b, d, access);
    check(!session.book || session.book === b, 'Schedule changed. Refresh preview.');
    const url = URL.createObjectURL(
      new Blob([new Uint8Array(result.bytes)], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = result.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    say('Downloaded approved version ' + b.version);
  }
  function changesList(list: Change[]) {
    return list.map((c) => (
      <div className="change" key={[c.kind, c.id, c.field].join(':')}>
        <span>
          {affected(c.kind, c.id)}
          <small>
            {c.sourceRow ? 'Row ' + c.sourceRow + ' · ' : ''}
            {label(c.field)} · {b[c.kind].find((x) => x.id === c.id)?.proof[c.field]?.asOf ?? 'Unknown'} →{' '}
            {c.asOf}
          </small>
        </span>
        <span>
          {c.before ?? 'Unknown'} → <strong>{c.after}</strong>
        </span>
      </div>
    ));
  }
  const reviewControls = (
    <div className="form">
      <label>
        Effective date
        <input
          type="date"
          max={today()}
          value={asOf}
          disabled={busy}
          onChange={(e) => {
            date(e.target.value);
            load(undefined);
            mapRows({});
            stage([]);
          }}
        />
      </label>
      <label>
        Source reference
        <input
          placeholder="Example statement · ref A"
          value={reference}
          onChange={(e) => cite(e.target.value)}
        />
      </label>
      <label>
        Reason
        <input value={reason} placeholder="What changed?" onChange={(e) => explain(e.target.value)} />
      </label>
    </div>
  );
  const title = {
    list: 'Financial Schedule',
    profile: canonical?.streetAddress ?? 'Property profile',
    edit: 'Update financial detail',
    review: 'Review changes',
    import: 'Import reviewed Excel',
    export: 'Export latest Excel',
  }[view];
  const back = () => reset(view === 'edit' && p ? 'profile' : 'list');
  const summary = (
    <div className="metrics">
      <div>
        Outstanding<em>{money(sums.balance)}</em>
        <small>
          {sums.loans} obligations · {sums.incomplete ? 'Partial · verify' : 'Reviewed'}
        </small>
      </div>
      <div>
        Monthly payments<em>{money(sums.payment)}</em>
        <small>Known amounts · counted once</small>
      </div>
      <div>
        Needs review<em>{records.filter((r) => r.issues.length).length + unallocated.length}</em>
        <small>Properties + unallocated loans</small>
      </div>
    </div>
  );
  return (
    <div className="finance" data-unsaved={dirty}>
      {view !== 'list' && (
        <button disabled={busy} onClick={view === 'review' ? () => go(editing ? 'edit' : 'import') : back}>
          <ArrowLeft /> {view === 'review' ? 'Back to draft' : dirty ? 'Discard draft' : 'Schedule'}
        </button>
      )}
      <header className="bar">
        <div>
          <small>
            {remote?'Private register':'Fictional session'} · v{b.version} · {dirty ? 'Draft' : 'Approved'}
          </small>
          <h1 ref={heading} tabIndex={-1} id="linked-module-heading">
            {title}
          </h1>
        </div>
        {view === 'list' && (
          <div className="actions">
            {!remote && <><select
              aria-label="Fictional session role"
              value={access.edit ? 'editor' : 'viewer'}
              onChange={(e) => {
                role(exampleAccess(e.target.value === 'editor'));
                say('');
              }}
            >
              <option value="viewer">Demo viewer</option>
              <option value="editor">Demo reviewer</option>
            </select>
            <button disabled={mismatch || !access.edit} onClick={() => reset('import')}>
              <Upload />
              Import reviewed Excel
            </button></>}
            <button disabled={mismatch || !access.export} className="primary" onClick={() => reset('export')}>
              <Download />
              Export latest Excel
            </button>
          </div>
        )}
      </header>
      {remote && (pending || view==='list') && <div className="actions">
        {pending ? <span>Unverified request · {pending}</span> :
          <input aria-label="Receipt reference" placeholder="Receipt reference" value={ref} onChange={e=>receiptRef(e.target.value)} />}
        <button disabled={busy||!(pending||ref)} onClick={()=>run(()=>recover(pending||ref))}>Check receipt</button>
      </div>}
      {mismatch && (
        <p role="alert">Property identity changed. Confirm the entity mapping before edits or export.</p>
      )}
      {message && (
        <p role="status" className="message">
          {message}
        </p>
      )}
      {view === 'list' && (
        <>
          {summary}
          <div className="filters">
            <label className="search">
              <Search />
              <input
                type="search"
                aria-label="Search financial schedule"
                placeholder="Property, entity, lender, group"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            {Object.entries({
              asset: fields.property.asset,
              lifecycle: fields.property.lifecycle,
              mortgage: fields.property.mortgage,
              attention: ['Review due', 'Exceptions'],
            }).map(([k, choices]) => (
              <select
                key={k}
                aria-label={label(k)}
                value={filter[k] ?? ''}
                onChange={(e) => set({ ...filter, [k]: e.target.value })}
              >
                <option value="">{label(k)}</option>
                {choices.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            ))}
          </div>
          <small>
            {filtered.length} of {records.length} properties · Portfolio totals above stay fixed
          </small>
          <div className="gridwrap" role="region" aria-label="Property schedule" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  {[
                    'Property',
                    'Lender',
                    'Rent',
                    'Payment',
                    'Value',
                    'Zillow',
                    'Balance',
                    'Insurance',
                    'Taxes',
                  ].map((h) => (
                    <th scope="col" key={h}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map(({ row: r, loans, issues }) => (
                  <tr key={r.id}>
                    <th scope="row">
                      <button
                        className="jump"
                        onClick={() => {
                          select(r.id);
                          open('Overview');
                          reset('profile');
                        }}
                      >
                        {name(r.id)}
                        <ArrowUpRight />
                      </button>
                      <small>
                        {r.values.asset} · {r.values.lifecycle}
                      </small>
                      <small className={issues.length ? 'warning' : ''}>
                        {r.values.mortgage ?? 'Unknown'} {issues.length ? '· Review' : ''}
                      </small>
                    </th>
                    <td>
                      {loans.map((l) => (
                        <div key={l.id}>
                          {l.values.bank ?? 'Unknown'}
                          <small>{l.group}</small>
                        </div>
                      ))}
                      {!loans.length && '—'}
                    </td>
                    <td>{show(r, 'rent')}</td>
                    {(['payment', 'value', 'zillow', 'balance', 'insurance', 'taxes'] as const).map((k) => (
                      <td key={k}>
                        {k === 'payment' || k === 'balance' ? (
                          loans.length ? (
                            loans.map((l) => (
                              <div key={l.id}>
                                {show(l, k)}
                                <small>
                                  {k === 'payment' ? l.values.frequency : l.proof.balance?.asOf}
                                  {b.links.filter((x) => x.loan === l.id).length > 1 ? ' · Shared' : ''}
                                </small>
                              </div>
                            ))
                          ) : (
                            '—'
                          )
                        ) : (
                          <>
                            {show(r, k)}
                            <small>
                              {k === 'insurance'
                                ? r.values.insuranceBasis
                                : k === 'taxes'
                                  ? r.values.taxBasis
                                  : r.proof[k]?.asOf}
                            </small>
                          </>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!filtered.length && (
            <p>
              No property matches.{' '}
              <button
                onClick={() => {
                  set({});
                  search('');
                }}
              >
                Clear filters
              </button>
            </p>
          )}
          {unallocated
            .filter((l) => matches([l.group!, l.values.bank]))
            .map((l) => (
              <article className="bar" key={l.id}>
                <span>
                  <small className="warning">Unallocated obligation</small>
                  {l.group} · {l.values.bank} · {show(l, 'balance')}
                </span>
                <button
                  disabled={mismatch || !access.edit}
                  onClick={() => {
                    select(undefined);
                    start('loan', l);
                  }}
                >
                  Update financial detail
                </button>
              </article>
            ))}
          <small>
            {!remote && 'Session only · Reload resets examples. '}Shared amounts are full facility values. A dash means no
            linked loan. Switch to Demo reviewer to edit or export.
          </small>
        </>
      )}
      {view === 'profile' &&
        (!p || !canonical ? (
          <p>Financial mapping pending. Verify this property separately.</p>
        ) : (
          <>
            <p>
              {canonical.landlordEntity} · {canonical.city} {canonical.state} {canonical.postalCode}
            </p>
            <nav aria-label="Property sections">
              {sections.map((s) => (
                <button key={s} aria-pressed={s === tab} onClick={() => open(s)}>
                  {s}
                </button>
              ))}
            </nav>
            {tab === 'Overview' && (
              <article>
                <h3>Property overview</h3>
                <dl>
                  {['asset', 'lifecycle', 'marketing', 'mortgage', 'ownership'].map((k) => (
                    <div key={k}>
                      <dt>{label(k)}</dt>
                      <dd>{show(p, k)}</dd>
                    </div>
                  ))}
                  <div>
                    <dt>Occupancy</dt>
                    <dd>{units.map((u) => u.occupancyStatus ?? 'Unknown').join(' · ') || 'Unknown'}</dd>
                  </div>
                </dl>
                <h3>Linked obligations</h3>
                {groups!.loans.map((l) => (
                  <p key={l.id}>
                    {l.group} · {show(l, 'bank')} · {show(l, 'balance')}{' '}
                    <small>As of {l.proof.balance?.asOf ?? 'unknown'}</small>
                  </p>
                ))}
                {!groups!.loans.length && <p>No linked obligation · {show(p, 'mortgage')}</p>}
                <button className="primary" onClick={() => open('Finance')}>
                  View finance
                </button>
              </article>
            )}
            {tab === 'Lease/Tenant' && (
              <article>
                <h3>Operational leases</h3>
                {units.map((u) => (
                  <div key={u.id}>
                    <p>
                      {u.unitLabel} · {u.occupancyStatus ?? 'Occupancy unknown'}
                    </p>
                    {d.leases
                      ?.filter((l) => l.unit_id === u.id)
                      .map((l) => (
                        <p key={l.id}>
                          {l.lease_label} · {l.term_start} – {l.term_end} ·{' '}
                          {contacts(d, l.tenancy_id ?? undefined)
                            .map((c) => c.display_name)
                            .join(', ') || 'Tenant unverified'}
                        </p>
                      ))}
                    {d.bookings
                      ?.filter((r) => r.unit_id === u.id)
                      .map((r) => (
                        <p key={r.source_booking_key}>
                          {r.booking_label} · {r.status}
                        </p>
                      ))}
                  </div>
                ))}
                {cases.map((r) => (
                  <p key={r.id}>
                    {r.oak_record_id} · {r.current_status}
                  </p>
                ))}
                <p>
                  Operational rent unavailable · Schedule estimate {show(p, 'rent')} · Accounting disconnected
                </p>
              </article>
            )}
            {tab === 'Maintenance' && (
              <article>
                <h3>Linked maintenance tasks</h3>
                {tasks
                  .filter((t) => t.rawWorkflowKey === 'maintenance')
                  .map((t) => (
                    <p key={t.id}>
                      {t.title} · {t.status}
                    </p>
                  ))}
                {!tasks.some((t) => t.rawWorkflowKey === 'maintenance') && (
                  <p>No linked maintenance tasks supplied.</p>
                )}
              </article>
            )}
            {tab === 'Finance' && (
              <>
                <p className="warning">{groups!.issues.join(' · ') || 'No pending checks'}</p>
                <small>
                  Last change ·{' '}
                  {Object.values(p.proof)
                    .concat(groups!.loans.flatMap((l) => Object.values(l.proof)))
                    .map((s) => s.verified)
                    .sort()
                    .at(-1)
                    ?.slice(0, 10) ?? 'Unknown'}{' '}
                  · Schedule estimates only · Accounting disconnected
                </small>
                {groups!.loans.map((l) => (
                  <div key={l.id}>
                    <p>{affected('loan', l.id)}</p>
                    <small>
                      Full obligation · Documented allocation{' '}
                      {money(b.links.find((x) => x.loan === l.id && x.property === p.id)?.allocation)}
                    </small>
                    <Facts
                      item={l}
                      kind="loan"
                      edit={!mismatch && access.edit ? () => start('loan', l) : undefined}
                    />
                  </div>
                ))}
                <Facts
                  item={p}
                  kind="property"
                  edit={!mismatch && access.edit ? () => start('property', p) : undefined}
                />
              </>
            )}
            {tab === 'Activity' && (
              <article>
                <h3>Approved activity</h3>
                {[...b.history]
                  .reverse()
                  .filter((h) => h.affected.includes(p.id))
                  .map((h) => (
                    <div key={h.request}>
                      <p>
                        v{h.next} · {h.actor} · {h.verified.slice(0, 10)} · {h.reason} · {h.source}
                      </p>
                      {changesList(h.changes)}
                    </div>
                  ))}
                <p>Opening review · {Object.values(p.proof)[0]?.verified.slice(0, 10)}</p>
                {tasks.map((t) => (
                  <p key={t.id}>
                    {t.title} · {t.status}
                  </p>
                ))}
              </article>
            )}
          </>
        ))}
      {(view === 'edit' || view === 'import') && (
        <article>
          {editing && (
            <>
              <h3>{affected(editing.kind, editing.item.id)}</h3>
              <div className="form">
                {Object.entries(fields[editing.kind]).map(([k, type]) => (
                  <label key={k}>
                    {label(k)}
                    {typeof type === 'string' ? (
                      <input
                        type={type === 'date' ? 'date' : 'text'}
                        inputMode={type === 'money' ? 'decimal' : 'text'}
                        placeholder="Unknown"
                        value={input[k] ?? ''}
                        onChange={(e) => write({ ...input, [k]: e.target.value })}
                      />
                    ) : (
                      <select
                        value={input[k] ?? ''}
                        onChange={(e) => write({ ...input, [k]: e.target.value })}
                      >
                        <option value="">Unrecorded</option>
                        {type.map((v: string) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    )}
                  </label>
                ))}
              </div>
            </>
          )}
          {editing?.kind === 'loan' &&
            editing.item.values.balance &&
            input.balance === editing.item.values.balance && (
              <label className="pick">
                <input type="checkbox" checked={verifyBalance} onChange={(e) => reverify(e.target.checked)} />
                Reverify unchanged balance on the effective date
              </label>
            )}
          <h3>Evidence</h3>
          {reviewControls}
          <small>
            Use fictional sources only. Mapping a row resets the selection. Blank fields keep the approved
            value.
          </small>
          {view === 'import' && (
            <>
              <label>
                Choose synthetic XLSX · Enter effective date first
                <input
                  type="file"
                  key={asOf}
                  accept=".xlsx"
                  disabled={busy || !asOf}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    load(undefined);
                    mapRows({});
                    stage([]);
                    if (f)
                      void run(async () => {
                        check(f.size <= 4000000, 'File too large.');
                        const { preview } = await import('./workbook');
                        load(await preview(new Uint8Array(await f.arrayBuffer()), b, d, access, asOf));
                      });
                  }}
                />
              </label>
              {file && (
                <>
                  <p>
                    {file.rows.filter((r) => r.changes.length).length} changed ·{' '}
                    {file.rows.filter((r) => r.issue).length} excluded ·{' '}
                    {file.rows.filter((r) => !r.issue && !r.changes.length).length} unchanged
                  </p>
                  {file.rows.map((r) => (
                    <div key={r.number}>
                      {r.review.length > 0 && <small className="warning">Row {r.number} · {r.review.join(' · ')}</small>}
                      {r.mappable && (r.issue || mapping[r.number]) && (
                        <div className="form">
                          <label>
                            Row {r.number} · {r.address}
                            <select
                              disabled={busy}
                              value={mapping[r.number]?.property ?? ''}
                              onChange={(e) => run(() => remap(r.number, e.target.value))}
                            >
                              <option value="">Confirm property and entity</option>
                              {b.property.map((item) => (
                                <option key={item.id} value={item.id}>
                                  {name(item.id)} · {d.properties.find((x) => x.id === item.id)?.unit} ·{' '}
                                  {item.entity} · {item.id}
                                </option>
                              ))}
                            </select>
                          </label>
                          {mapping[r.number] && (
                            <label>
                              Confirm obligation
                              <select
                                disabled={busy}
                                value={mapping[r.number].loan ?? ''}
                                onChange={(e) =>
                                  run(() => remap(r.number, mapping[r.number].property, e.target.value))
                                }
                              >
                                <option value="">No mapped loan</option>
                                {linked(b, mapping[r.number].property).map((l) => (
                                  <option key={l.id} value={l.id}>
                                    {l.group} · {l.values.bank} · {l.id}
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                        </div>
                      )}
                      {r.issue ? (
                        <small className="warning">
                          Row {r.number} · {r.issue}
                        </small>
                      ) : r.changes.length ? (
                        <>
                          <label className="pick">
                            <input
                              type="checkbox"
                              checked={changes.includes(r.changes[0])}
                              onChange={(e) =>
                                stage(
                                  e.target.checked
                                    ? [...changes, ...r.changes]
                                    : changes.filter((c) => !r.changes.includes(c)),
                                )
                              }
                            />
                            Row {r.number} · {r.address}
                          </label>
                          {changesList(r.changes)}
                        </>
                      ) : null}
                    </div>
                  ))}
                </>
              )}
            </>
          )}
          <button
            className="primary"
            disabled={busy || !asOf || !reference || !reason || (!editing && !changes.length)}
            onClick={() => run(review)}
          >
            Review changes
          </button>
        </article>
      )}
      {view === 'review' && (
        <article>
          <p>
            {remote && <>Request {request} · </>}{reference} · {reason}
          </p>
          {changesList(changes)}
          <button className="primary" disabled={busy || !!pending} onClick={() => run(confirm)}>
            Approve {changes.length} {changes.length === 1 ? 'change' : 'changes'}
          </button>
        </article>
      )}
      {view === 'export' && (
        <>
          {summary}
          <article>
            <h3>
              <FileSpreadsheet /> Approved schedule · {today()}
            </h3>
            <p>
              All properties · One row per relationship · Shared balances and monthly payments counted once
            </p>
            {b.loan.map((l) => (
              <p key={l.id}>
                {affected('loan', l.id)} · {show(l, 'balance')} · {l.proof.balance?.asOf ?? 'Date unknown'}
              </p>
            ))}
            <button disabled={busy} className="primary" onClick={() => run(download)}>
              <Download />
              Download XLSX
            </button>
          </article>
        </>
      )}
    </div>
  );
}
