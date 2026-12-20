import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Plus } from 'lucide-react';
import type { WorkActivityEvent } from '../types/ops';
import {
  blank,
  due,
  duration,
  frequencies,
  handoff,
  monday,
  needsDate,
  personal,
  report,
  shift,
  type DebriefIO,
  type Draft,
  type Plan,
} from './debrief';

const input =
  'rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-base text-slate-100 min-w-0 focus:border-sky-400';
const button =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-600 px-4 py-2 font-medium text-sky-200 hover:bg-slate-800 disabled:opacity-50';
const primary =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-sky-300 px-4 py-2 font-semibold text-slate-950 hover:bg-sky-200 disabled:opacity-50';

export function usePersonalDraft(scope: string, day: string, io?: DebriefIO) {
  const [draft, show] = useState<Draft>(blank);
  const [owner, setOwner] = useState('');
  const [revision, version] = useState<number>();
  const [dirty, mark] = useState(false);
  const [saving, wait] = useState(false);
  const [conflict, warn] = useState(false);
  const generation = useRef(0);
  const [reload, readAgain] = useState(0);
  useEffect(() => {
    const id = ++generation.current;
    setOwner('');
    show(blank());
    mark(false);
    wait(false);
    warn(false);
    version(undefined);
    if (!scope) return;
    if (!io) {
      setOwner(scope);
      return;
    }
    io(day)
      .then((r) => {
        if (id !== generation.current || r.day !== day) return;
        show(r.content);
        version(r.revision);
      })
      .catch(() => {})
      .finally(() => {
        if (id === generation.current) setOwner(scope);
      });
    return () => {
      generation.current++;
    };
  }, [scope, day, io, reload]);
  function change(patch: Partial<Draft>) {
    show((d) => ({ ...d, ...patch }));
    mark(true);
  }
  async function save() {
    if (!io || saving || revision === undefined || !dirty || owner !== scope) return;
    const id = generation.current;
    wait(true);
    try {
      const result = await io(day, { revision, content: draft });
      if (id !== generation.current) return;
      if (result.revision !== revision + 1 || result.day !== day) throw Error();
      version(result.revision);
      mark(false);
      warn(false);
    } catch {
      if (id === generation.current) warn(true);
    } finally {
      if (id === generation.current) wait(false);
    }
  }
  return {
    draft: owner === scope ? draft : blank(),
    ready: !!scope && owner === scope,
    change,
    dirty,
    saving,
    save,
    revision,
    conflict,
    reload: () => {
      if (!dirty || window.confirm('Discard unsaved changes and reload your saved plan?'))
        readAgain((n) => n + 1);
    },
  };
}
type Model = ReturnType<typeof usePersonalDraft>;

export function PlanReminder({ day, model, open }: { day: string; model: Model; open: () => void }) {
  const planned = due(model.draft.plans, day);
  const missing = model.draft.plans.filter((p) => needsDate(p, day));
  if (!model.ready || (!planned.length && !missing.length)) return null;
  return (
    <details className="rounded-xl border border-sky-900 bg-slate-900 px-4 py-3">
      <summary className="cursor-pointer text-sky-200">
        Today · {planned.length} planned {missing.length > 0 && ' · ' + missing.length + ' need a date'}
      </summary>
      <ul className="my-3 space-y-1">
        {planned.map((p) => (
          <li key={p.id}>{p.title}</li>
        ))}
        {missing.map((p) => (
          <li key={p.id} className="text-amber-200">
            {p.title} · Choose a day
          </li>
        ))}
      </ul>
      <button className={button} onClick={open}>
        Manage in Debrief
      </button>
    </details>
  );
}

function CopyText({ text, label, main = false }: { text: string; label: string; main?: boolean }) {
  const [copied, set] = useState('');
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => set(''), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const [manual, select] = useState(false);
  return (
    <div className="space-y-2">
      <button
        className={main ? primary : button}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            set(text);
            select(false);
          } catch {
            select(true);
            set('');
          }
        }}
      >
        {copied === text ? (
          <>
            <Check size={18} />
            Copied
          </>
        ) : (
          <>
            <Copy size={18} />
            {label}
          </>
        )}
      </button>
      {manual && (
        <label className="block text-sky-200">
          Copy the selected text
          <textarea
            className={input + ' block w-full'}
            readOnly
            value={text}
            rows={5}
            autoFocus
            onFocus={(e) => e.target.select()}
          />
        </label>
      )}
    </div>
  );
}

function PlanEditor({ day, plans, change }: { day: string; plans: Plan[]; change: (plans: Plan[]) => void }) {
  const tomorrow = shift(day, 1);
  const fresh = (): Plan => ({ title: '', kind: 'once', date: tomorrow, id: '' });
  const [item, edit] = useState<Plan>(fresh);
  const [error, say] = useState('');
  const weekly = item.kind === 'flexible';
  const start = monday(day),
    nextWeek = shift(start, 7);
  function choose(p: Plan) {
    const current = p.next && monday(p.next) === start ? p.next : p.date;
    if (p.kind === 'flexible' && monday(current) < start) edit({ ...p, date: '', next: undefined });
    else if (p.kind === 'flexible' && current === p.next) edit({ ...p, date: current, next: undefined });
    else edit(p);
    say('');
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const title = item.title.trim();
    if (!title) return say('Enter a task name.');
    if (
      plans.some(
        (p) =>
          p.id !== item.id &&
          p.title.toLowerCase() === title.toLowerCase() &&
          p.kind === item.kind &&
          p.date === item.date,
      )
    )
      return say('Already planned.');
    if (!item.id && plans.length >= 150) return say('Remove an old item first.');
    const row = { ...item, title, id: item.id || crypto.randomUUID() };
    change(item.id ? plans.map((p) => (p.id === row.id ? row : p)) : [...plans, row]);
    edit(fresh());
    say('');
  }
  return (
    <div className="space-y-3">
      <form className="flex flex-wrap items-end gap-2" onSubmit={submit}>
        <label className="grow">
          Action
          <input
            className={input + ' block w-full'}
            placeholder="What needs doing?"
            required
            maxLength={180}
            value={item.title}
            onChange={(e) => edit({ ...item, title: e.target.value })}
          />
        </label>
        <label>
          Repeat
          <select
            aria-label="Repeat"
            className={input + ' block'}
            value={item.kind}
            onChange={(e) =>
              edit({ ...item, kind: e.target.value as Plan['kind'], date: tomorrow, next: undefined })
            }
          >
            {Object.entries(frequencies).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          {item.kind === 'once' ? 'Priority date' : weekly ? 'Chosen day' : 'First date'}
          <input
            type="date"
            required
            className={input + ' block'}
            value={item.date}
            min={weekly ? start : item.id ? undefined : day}
            max={weekly ? shift(nextWeek, 6) : undefined}
            onChange={(e) => edit({ ...item, date: e.target.value, next: undefined })}
          />
        </label>
        {weekly && item.date && monday(item.date) === start && (
          <label>
            Next week (optional)
            <input
              type="date"
              className={input + ' block'}
              min={nextWeek}
              max={shift(nextWeek, 6)}
              value={item.next ?? ''}
              onChange={(e) => edit({ ...item, next: e.target.value || undefined })}
            />
          </label>
        )}
        <button className={button}>
          {item.id ? (
            'Update plan'
          ) : (
            <>
              <Plus size={16} />
              Add to plan
            </>
          )}
        </button>
        {item.id && (
          <button
            type="button"
            className={button}
            onClick={() => {
              edit(fresh());
              say('');
            }}
          >
            Cancel
          </button>
        )}
      </form>
      {item.kind === 'monthly' && Number(item.date.slice(8)) > 28 && (
        <p>Months without this date are skipped.</p>
      )}
      {error && (
        <p role="alert" className="text-amber-200">
          {error}
        </p>
      )}
      {plans.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sky-200">Manage schedule · {plans.length}</summary>
          {plans.map((p) => (
            <div className="flex flex-wrap items-center gap-3 border-t border-slate-800 py-3" key={p.id}>
              <div className="mr-auto">
                <p>{p.title}</p>
                <span className="text-slate-400">
                  {frequencies[p.kind]} · {p.date}
                  {p.next && ' · ' + p.next}
                </span>
              </div>
              <button className={button} onClick={() => choose(p)}>
                {needsDate(p, tomorrow) ? 'Choose date' : 'Edit'}
              </button>
              <button
                className={button}
                onClick={() => {
                  change(plans.filter((x) => x.id !== p.id));
                  if (item.id === p.id) edit(fresh());
                }}
              >
                Remove from plan
              </button>
            </div>
          ))}
        </details>
      )}
    </div>
  );
}

export function PersonalDebrief({
  day,
  performer,
  entries,
  model,
  stale,
}: {
  day: string;
  performer: string;
  entries: WorkActivityEvent[];
  model: Model;
  stale: boolean;
}) {
  const { draft, ready, save, dirty, saving, change, conflict, revision } = model;
  const activities = personal(entries, performer, day);
  const tomorrow = shift(day, 1);
  const scheduled = due(draft.plans, tomorrow);
  const missing = draft.plans.filter((p) => needsDate(p, tomorrow));
  const text = report(entries, performer, day, draft);
  const [editing, toggle] = useState<string>();
  if (!ready) return <p role="status">Loading your debrief…</p>;
  function comment(id: string, value?: string) {
    const comments = { ...draft.comments };
    if (value === undefined) delete comments[id];
    else comments[id] = value;
    change({ comments });
  }
  return (
    <section className="mx-auto w-full max-w-5xl space-y-5 overflow-y-auto p-6 text-base text-slate-100">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">
            Personal EOD · {performer} · {day} ET
          </h2>
          <p className="text-slate-400">{activities.length} saved entries · Edits affect this report only</p>
        </div>
        <CopyText main text={text} label="Copy EOD" />
      </header>
      <div
        className="sticky top-0 z-10 flex flex-wrap items-center gap-3 rounded-lg bg-slate-950/95 px-3 py-2"
        role="status"
      >
        <span className={dirty || stale || revision === undefined ? 'text-amber-200' : 'text-slate-300'}>
          {stale
            ? 'Snapshot changed. Copy edits before refreshing.'
            : conflict
              ? 'Save unverified. Copy your changes before reloading.'
              : revision === undefined
                ? 'Session only · Saved drafts and schedules unavailable'
                : saving
                  ? 'Saving…'
                  : dirty
                    ? 'Unsaved changes'
                    : revision
                      ? 'Saved'
                      : 'Ready'}
        </span>
        {revision !== undefined && (
          <button className={button} disabled={!dirty || saving || stale || conflict} onClick={save}>
            Save debrief &amp; plan
          </button>
        )}
        {(conflict || revision === undefined) && (
          <button className={button} onClick={model.reload}>
            Reload draft
          </button>
        )}
      </div>
      <fieldset disabled={saving} className="min-w-0 space-y-5">
        <div className="hud-panel divide-y divide-slate-800 rounded-xl px-5">
          {!activities.length && <p className="py-4">No work recorded for this Eastern day.</p>}
          {activities.map((a) => (
            <article className="space-y-2 py-4" key={a.id}>
              <div className="flex items-center justify-between gap-3">
                <strong>
                  {a.label}
                  <span className="font-normal text-slate-400">{duration(a)}</span>
                </strong>
                <button
                  className="shrink-0 text-sky-300"
                  onClick={() => toggle(editing === a.id ? undefined : a.id)}
                >
                  {editing === a.id ? 'Done editing' : 'Edit comment'}
                </button>
              </div>
              {editing === a.id ? (
                <textarea
                  autoFocus
                  rows={3}
                  aria-label={'Comment for ' + a.label}
                  maxLength={4000}
                  className={input + ' w-full'}
                  value={draft.comments[a.id] ?? a.summary}
                  onChange={(e) => comment(a.id, e.target.value)}
                  onBlur={() => {
                    if (draft.comments[a.id] !== undefined && !draft.comments[a.id].trim()) comment(a.id);
                  }}
                />
              ) : (
                <p className="whitespace-pre-wrap break-words">{draft.comments[a.id]?.trim() || a.summary}</p>
              )}
              {draft.comments[a.id] !== undefined && (
                <button className="text-slate-300 underline" onClick={() => comment(a.id)}>
                  Restore original
                </button>
              )}
            </article>
          ))}
          <label className="block py-4">
            Closing notes
            <textarea
              rows={2}
              className={input + ' mt-2 w-full'}
              value={draft.notes}
              placeholder="Anything else to include in today’s report?"
              maxLength={4000}
              onChange={(e) => change({ notes: e.target.value })}
            />
          </label>
        </div>
        <section className="hud-panel space-y-4 rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-lg font-semibold">Tomorrow · {tomorrow} ET</h3>
            <CopyText text={handoff(text, day, draft.plans)} label="Copy for ChatGPT" />
          </div>
          {scheduled.map((p) => (
            <p className="flex flex-wrap justify-between gap-2" key={p.id}>
              {p.title}
              <span className="text-sky-300">{frequencies[p.kind]}</span>
            </p>
          ))}
          {missing.map((p) => (
            <p key={p.id} className="text-amber-200">
              {p.title} · Choose a date in Manage schedule
            </p>
          ))}
          {!scheduled.length && !missing.length && <p className="text-slate-400">No items planned yet.</p>}
          <PlanEditor day={day} plans={draft.plans} change={(plans) => change({ plans })} />
          <p className="text-slate-400">
            Plans appear in Scan on their date. Copy for ChatGPT includes today’s report and tomorrow’s plan.
            No tasks are created here.
          </p>
        </section>
      </fieldset>
    </section>
  );
}
