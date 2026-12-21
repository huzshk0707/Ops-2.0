import { useRef, useState } from 'react';
import { ArrowRight, Copy, Plus, Trash2, Upload } from 'lucide-react';
import { defaultNoticeOwner } from './v1/batch';
import { money } from './v1/model';
import { issues, newCharge, reviewStatement, total, uid, type Charge, type Notice } from './batch';

function StatementImport({ notice, apply }: { notice: Notice; apply: (charges: Charge[]) => void }) {
  const [raw, setRaw] = useState('');
  const [plan, setPlan] = useState<ReturnType<typeof reviewStatement>>();
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const read = useRef(0);
  const reset = (value: string) => {
    read.current++;
    setRaw(value);
    setPlan(undefined);
    setConfirmed(false);
    setError('');
  };
  return (
    <details className="ns-import">
      <summary>
        <Upload /> Import statement CSV
      </summary>
      <div className="ns-stack">
        <small>
          One lease per file. Rent and recorded late fees group by month. No new fees are calculated.
        </small>
        <input
          type="file"
          accept=".csv,.tsv,text/csv"
          aria-label="Statement file"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            reset('');
            const token = read.current;
            if (file.size > 1024 * 1024) return setError('File exceeds 1 MB.');
            try {
              const value = await file.text();
              if (token === read.current) reset(value);
            } catch {
              if (token === read.current) setError('Could not read file.');
            }
          }}
        />
        <label>
          Or paste statement rows
          <textarea
            rows={4}
            value={raw}
            onChange={(e) => reset(e.target.value)}
            placeholder="Due Date,Category,Description,Status,Amount,Amount Due,Lease Title"
          />
        </label>
        <button
          disabled={!raw.trim()}
          onClick={() => {
            reset(raw);
            try {
              setPlan(reviewStatement(raw, notice));
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          Preview statement
        </button>
        {error && <p role="alert">{error}</p>}
        {plan &&
          (plan.target !== notice ? (
            <p role="alert">Draft changed. Preview again.</p>
          ) : (
            <>
              <strong>{plan.leaseTitle || 'No lease title · verify the unit manually'}</strong>
              {!plan.propertyMatch && (
                <p role="alert">Lease title does not match this property. Verify before applying.</p>
              )}
              {!!plan.repeats.length && (
                <p role="alert">
                  Possible duplicate rows {plan.repeats.join(', ')}. The total includes each row. Correct
                  accidental repeats first.
                </p>
              )}
              <div className="ns-table">
                <table>
                  <thead>
                    <tr>
                      {['Due date', 'Category', 'Description', 'Status', 'Amount', 'Amount due'].map((v) => (
                        <th key={v}>{v}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {plan.charges.map((row, i) => (
                      <tr key={i}>
                        {[
                          row.dueDate,
                          row.category,
                          row.description,
                          row.status,
                          row.amount,
                          row.amountDue,
                        ].map((v, j) => (
                          <td key={j}>{v}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                {plan.included} outstanding · {plan.ignoredSettled} settled and {plan.ignoredFuture} future
                excluded
              </p>
              <label className="ns-check">
                <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
                I verified the unit, dates, repeated rows and total due of {plan.totalDue} USD.
              </label>
              <button
                disabled={!confirmed}
                className="ns-primary"
                onClick={() => {
                  if (
                    !confirm(
                      `Replace ${notice.charges.length} existing row(s) for ${notice.street} with ${plan.charges.length} reviewed row(s) totaling $${plan.totalDue}?`,
                    )
                  )
                    return;
                  apply(plan.charges.map(({ sourceCount, ...r }) => ({ ...r, id: uid() })));
                  reset('');
                }}
              >
                Apply reviewed charges
              </button>
            </>
          ))}
      </div>
    </details>
  );
}
const chargeLabels = {
  dueDate: 'Due date',
  category: 'Category',
  description: 'Description',
  status: 'Status',
  amount: 'Amount',
  amountDue: 'Amount due',
};
const fields = {
  tenant: 'Recipient name(s)',
  street: 'Mailing street address',
  cityline: 'Mailing city, state and ZIP',
  owner: 'Landlord / entity',
  noticeDate: 'Notice date',
  firmSender: 'Firm Book sender override',
  refNumber: 'Reference',
};
export function Editor({
  notice: n,
  recipient,
  change,
  clone,
  remove,
  review,
  save,
  canDuplicate,
}: {
  notice: Notice;
  recipient?: Pick<import('./directory').Item, 'tenant' | 'source'>;
  change: (patch: Partial<Notice>) => void;
  clone: () => void;
  remove: () => void;
  review: () => void;
  save: () => void;
  canDuplicate: boolean;
}) {
  const errors = issues(n);
  const rowChange = (i: number, patch: Partial<Charge>) =>
    change({ charges: n.charges.map((r, j) => (i === j ? { ...r, ...patch } : r)) });
  return (
    <div className="ns-layout">
      <div className="ns-stack">
        <div className="hud-panel ns-box">
          <div className="ns-row">
            <h2>Recipient & mailing</h2>
            <button className="ns-link" onClick={save}>
              Save address
            </button>
          </div>
          {recipient && (
            <div className="ns-row" id="ns-recipient-source">
              {recipient.tenant && recipient.tenant !== n.tenant ? (
                <>
                  <span>Current tenancy · {recipient.tenant}</span>
                  <button className="ns-link" onClick={() => change({ tenant: recipient.tenant })}>
                    Use current tenant names
                  </button>
                </>
              ) : (
                <span>
                  {recipient.source}
                  {!recipient.tenant && !n.tenant ? ' · Enter the recipient below' : ''}
                </span>
              )}
            </div>
          )}
          <div className="ns-grid">
            {(Object.keys(fields) as (keyof typeof fields)[]).map((key) => (
              <label key={key} className={key === 'tenant' ? 'ns-wide' : ''}>
                {fields[key]}
                <input
                  id={'ns-' + key}
                  aria-describedby={key === 'tenant' && recipient ? 'ns-recipient-source' : undefined}
                  value={n[key]}
                  maxLength={2000}
                  type={key === 'noticeDate' ? 'date' : 'text'}
                  aria-invalid={!!errors[key]}
                  placeholder={key === 'firmSender' ? 'Defaults to name before dba' : undefined}
                  onChange={(e) => change({ [key]: e.target.value })}
                />
              </label>
            ))}
          </div>
          {!n.owner && (
            <button onClick={() => change({ owner: defaultNoticeOwner })}>
              Use template landlord · {defaultNoticeOwner}
            </button>
          )}
          <small>Return address · PO Box 7, Hillview, KY 40129</small>
        </div>
        <div className="hud-panel ns-box">
          <div className="ns-row">
            <h2>Current statement</h2>
            <strong>{money(total(n))} due</strong>
          </div>
          <StatementImport notice={n} apply={(charges) => change({ charges })} />
          {n.charges.map((r, i) => (
            <fieldset className="ns-charge" key={r.id}>
              <legend>Charge {i + 1}</legend>
              <div className="ns-grid">
                {(Object.keys(chargeLabels) as (keyof typeof chargeLabels)[]).map((key) => {
                  const id = `${i}-${key}`;
                  return (
                    <label key={key}>
                      {chargeLabels[key]}
                      <input
                        type={key === 'dueDate' ? 'date' : 'text'}
                        id={'ns-' + id}
                        maxLength={key.startsWith('amount') ? 64 : 2000}
                        inputMode={key.startsWith('amount') ? 'decimal' : undefined}
                        value={r[key]}
                        aria-invalid={!!errors[id]}
                        onChange={(e) => rowChange(i, { [key]: e.target.value })}
                      />
                    </label>
                  );
                })}
              </div>
              <button
                className="ns-link"
                disabled={n.charges.length === 1}
                onClick={() => {
                  if (confirm(`Remove charge ${i + 1}?`))
                    change({ charges: n.charges.filter((x) => x !== r) });
                }}
              >
                Remove charge
              </button>
            </fieldset>
          ))}
          <button
            id="ns-add"
            disabled={n.charges.length >= 200}
            onClick={() => change({ charges: [...n.charges, { ...newCharge(), category: '' }] })}
          >
            <Plus />
            Add charge
          </button>
        </div>
      </div>
      <div className="hud-panel ns-box">
        <h2>{Object.keys(errors).length ? 'Check before export' : 'Ready for review'}</h2>
        <div className="ns-list">
          {Object.entries(errors).map(([field, message]) => (
            <button
              className="ns-link ns-issue"
              key={field}
              onClick={() => document.getElementById('ns-' + field)?.focus()}
            >
              {message}
            </button>
          ))}
        </div>
        <p>
          Use recorded amounts only. A Firm Book needs verified mailing details and sender for each entry.
        </p>
        <button className="ns-primary" onClick={review}>
          Review & export <ArrowRight />
        </button>
        <button disabled={!canDuplicate} onClick={clone}>
          <Copy />
          Duplicate draft
        </button>
        <button onClick={remove}>
          <Trash2 />
          Remove draft
        </button>
      </div>
    </div>
  );
}
