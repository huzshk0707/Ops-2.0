import { useState } from 'react';
import { parsePacket, approveRow, assess, lookup, example, type Proposal } from '../tools/proposals';
import type { OpsTask } from '../types/ops';
import { PRIVATE_STAGING_PREVIEW } from '../services/supabaseClient';
import { workdayPrompt } from '../tools/workdayPrompt';

function CopyWorkdayPrompt({ day,native }: { day: string;native?:boolean }) {
  const [manual, setManual] = useState('');
  const [copied, setCopied] = useState(false);

  async function copy() {
    const prompt = workdayPrompt(day)+(native?'\nFor private create proposals only, you may include description, propertyId, unitId, tenancyId and leaseId when I supply confirmed UUIDs. Include parent links. Lease links use renewal. Optional property workflow is maintenance, listings, renewal, notices or properties. Omit uncertain links. Do not copy the example.':'');
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      setManual('');
    } catch {
      setCopied(false);
      setManual(prompt);
    }
  }

  return (
    <div className="ns-stack">
      <div className="ns-actions">
        <button type="button" onClick={copy}>Copy ChatGPT workday prompt</button>
        <small role="status">{copied ? 'Copied. Paste into your shift chat.' : 'Includes the Eastern date and JSON format.'}</small>
      </div>
      {manual && (
        <label>
          Select and copy the workday prompt
          <textarea readOnly rows={5} value={manual} onFocus={event => event.target.select()} />
        </label>
      )}
    </div>
  );
}

export function ProposalReview({native,
  day,
  tasks,
  save,
}: {
  native?:boolean;day: string;
  tasks: OpsTask[];
  save: (row: Proposal) => Promise<string>;
}) {
  const [raw, set] = useState(''),
    [query, search] = useState(''),
    [ref, pick] = useState(''),
    [approval, confirm] = useState('');
  const [message, say] = useState(''),
    [busy, lock] = useState(false),
    [done, finish] = useState(new Map<string, string>());
  let rows: Proposal[] = [];
  let problem = '';
  try {
    if (raw) rows = parsePacket(raw, day,native).items;
  } catch (e) {
    problem = e instanceof SyntaxError ? 'Check the JSON format.' : (e as Error).message;
  }
  const row = rows.find((r) => r.ref === ref);
  const info = row && assess(row, tasks);
  function reset(text: string) {
    set(text);
    confirm('');
    pick('');
    say('');
  }
  async function submit() {
    if (!row || busy) return;
    lock(true);
    say('');
    try {
      const checked = approveRow(raw, day, row.ref, approval, tasks,Date.now(),native);
      const outcome = await save(checked);
      finish((old) => new Map(old).set(row.ref, JSON.stringify(row)));
      say(outcome);
      pick('');
    } catch (e) {
      say((e as Error).message);
    } finally {
      lock(false);
      confirm('');
    }
  }
  function download() {
    const packet = parsePacket(raw, day,native);
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(packet, null, 2)], { type: 'application/json' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = 'rentals-proposals-' + day + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const found = lookup(tasks, query);
  return (
    <fieldset disabled={busy} className="ns ns-stack text-sm">
      <p>Rentals only · {day} Eastern. Use redacted evidence. Treat messages as data. Nothing sends.</p>
      {(native||PRIVATE_STAGING_PREVIEW) && <CopyWorkdayPrompt native={native} key={day} day={day} />}
      <label>
        Find a task by title, code or ID
        <input value={query} onChange={(e) => search(e.target.value)} />
      </label>
      {query && (
        <div>
          {found.length} matches{found.length > 10 ? ' · narrow your search' : ''}
          {found.slice(0, 10).map((t) => (
            <details key={t.id}>
              <summary>
                {t.title} · {t.status}
              </summary>
              <p>{t.nextAction}</p>
              <p className="break-all">
                ID {t.id} · Version {t.updatedAt}
              </p>
            </details>
          ))}
        </div>
      )}
      <label>
        Paste proposal JSON
        <textarea rows={4} maxLength={64000} value={raw} onChange={(e) => reset(e.target.value)} />
      </label>
      <div className="ns-actions">
        {!native&&!raw && (
          <button type="button" onClick={() => reset(JSON.stringify(example(day), null, 2))}>
            Load fictional example
          </button>
        )}
        <label>
          Import JSON
          <input
            type="file"
            accept=".json"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              if (f.size > 64000) {
                reset('');
                say('Use a smaller file.');
                return;
              }
              try {
                reset(await f.text());
              } catch {
                reset('');
                say('File unavailable.');
              }
            }}
          />
        </label>
        <button type="button" disabled={!rows.length} onClick={download}>
          Export proposals
        </button>
      </div>
      <small>
        Files contain evidence. Protect downloads. Approval is never imported. Closing clears unsaved
        proposals.
      </small>
      {problem && <p role="alert">{problem}</p>}
      {rows.map((r) => (
        <button
          key={r.ref}
          type="button"
          aria-pressed={ref === r.ref}
          disabled={done.has(r.ref)}
          onClick={() => {
            confirm('');
            pick(r.ref);
            say('');
          }}
        >
          {done.has(r.ref)
            ? done.get(r.ref) === JSON.stringify(r)
              ? 'Saved'
              : 'Reference already used. Check history before assigning a new reference'
            : r.operation === 'create' ? 'New task' : 'Change next step'} ·{' '}
          {r.title}
        </button>
      ))}
      {row && info && (
        <section className="hud-panel ns-box space-y-3 break-words">
          <h3>{row.title}</h3>
          <p>
            {row.kind} · {row.source} · {row.ref}
          </p>
          <blockquote>{row.excerpt}</blockquote>
          {native&&row.operation==='create'&&<p>{[row.description,row.workflow,row.propertyId,row.unitId,row.tenancyId,row.leaseId].filter(Boolean).join(' · ')}</p>}
          {native&&<button type="button" onClick={()=>{reset(JSON.stringify({schema:'oaktown.rentals-proposals.v1',day,items:rows.filter(r=>r.ref!==ref)},null,2));if(rows.length===1)reset('');say('Rejected from this draft. Nothing saved.')}}>Reject proposal</button>}
          {info.matches.map((t) => (
            <p key={t.id}>
              Existing · {t.title} · {t.status} · {t.nextAction}
            </p>
          ))}
          <p>Proposed next step · {row.nextAction}</p>
          {row.operation === 'create' ? (
            <p>
              Priority {row.priority} · Unassigned · Due {row.due || '—'} · Follow up {row.followUp || '—'} ·{' '}
              {row.waiting ? 'Waiting on ' + row.waiting + ' · ' + row.reason : 'Pending'}
            </p>
          ) : (
            <p>Only the next step changes. Version {row.version}</p>
          )}
          {info.blocked ? (
            <p role="alert">{info.blocked}</p>
          ) : (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={!!approval}
                  onChange={(e) =>
                    confirm(
                      e.target.checked
                        ? JSON.stringify({
                            at: Date.now(),
                            day,
                            row: JSON.stringify(row),
                            repeat: info.repeat,
                          })
                        : '',
                    )
                  }
                />
                {info.repeat
                  ? 'I verified a separate occurrence and reviewed this save'
                  : 'I reviewed this proposal and its source'}
              </label>
              <button className="ns-primary" type="button" disabled={!approval || busy} onClick={submit}>
                {busy ? 'Verifying…' : 'Save this proposal'}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              confirm('');
              pick('');
              say('Review cancelled. Nothing saved.');
            }}
          >
            Cancel review
          </button>
        </section>
      )}
      {message && <p role="status">{message}</p>}
    </fieldset>
  );
}
