import { boardAction, actions } from './board';
import { useRef, useState } from 'react';
import type { Directory } from '../notices/directory';

export type Work = {
  inbox?: import('./Pending').Delivery[];
  launchMode?: 'keep' | 'open' | null;
  closedBy?: string | null;
  opening: boolean;
  opened: boolean;
  cutoff: string | null;
  tasks: boolean;
  day: string;
  performer: string | null;
  previous: string | null;
  operations: boolean;
  context: boolean;
  sources: boolean;
  canonical?: boolean;
};
export type Ticket = {
  ticket: string;
  kind: string;
  body: Record<string, unknown> & { rows?: unknown[]; pending?: unknown[]; board?: unknown[] };
};
export type Commands = {
  prepare: (kind: string, body: unknown) => Promise<Ticket>;
  cancel: (ticket: string) => Promise<unknown>;
  approve: (ticket: string, confirmation?: string) => Promise<unknown>;
  review: (kind: string, body: unknown) => Promise<unknown>;
};

export function Workday({
  work,
  directory,
  commands,
  read,
  recover,
}: {
  work: Work;
  directory: Directory;
  commands: Commands;
  recover: (id: string) => Promise<void>;
  read: (route: string, body: unknown) => Promise<unknown>;
}) {
  const [property, choose] = useState(''),
    [raw, edit] = useState(''),
    [result, display] = useState<unknown>(),
    [message, say] = useState(''),
    [busy, lock] = useState(false);
  const [ticket, setTicket] = useState<Ticket>(),
    [phrase, type] = useState(''),
    [request, setRequest] = useState('');
  const modal = useRef<HTMLDialogElement>(null);
  const exact = ticket?.body.board ? ticket.kind.toUpperCase() + ' ' + ticket.ticket : '';
  const action = boardAction(work);
  const board = action && ticket?.kind === action ? actions[action] : undefined;
  const resuming = action === 'resume' && ticket?.kind === action;
  const sources = work.sources || work.operations;
  async function run(fn: () => Promise<void>) {
    lock(true);
    say('');
    try {
      await fn();
    } catch (e) {
      say(e instanceof SyntaxError ? 'Check the JSON format.' : (e as Error).message);
    } finally {
      lock(false);
    }
  }
  async function preview(kind: string) {
    const body = kind === 'sources' || kind === 'canonical' ? { rows: JSON.parse(raw) } : {};
    const t = await commands.prepare(kind, body);
    if (t.kind !== kind || (kind === action && !Array.isArray(t.body.board))) {
      await commands.cancel(t.ticket);
      throw Error('Board review unavailable. Refresh records.');
    }
    type('');
    setTicket(t);
    modal.current?.showModal();
  }
  function dismiss() {
    if (ticket)
      void commands.cancel(ticket.ticket).catch(() => say('Review closed. Ticket expires in ten minutes.'));
    setTicket(undefined);
    modal.current?.close();
  }
  return (
    <section className="space-y-3 py-2 text-sm text-slate-200">
      <p>{work.tasks ? 'Leave editing on for daily work.' : work.opened ? 'This account can view tasks.' : 'Task editing is off.'}</p>
      {action && (
        <details>
          <summary className="cursor-pointer text-action">{actions[action][0]}</summary>
          <p className="my-2">{actions[action][1]} Preview changes nothing.</p>
          <button className="rounded border border-slate-600 px-3 py-2" disabled={busy}
            onClick={() => run(() => preview(action))}>
            Preview {actions[action][0].toLowerCase()}
          </button>
        </details>
      )}
      <details>
        <summary className="cursor-pointer text-slate-300">Private reviews · Sources and receipts</summary>
        <fieldset disabled={busy} className="ns ns-stack py-3">
          {(sources || work.context) && (
            <>
              <select
                aria-label="Property for private review"
                value={property}
                onChange={(e) => {
                  choose(e.target.value);
                  display(undefined);
                }}
              >
                <option value="">Select property</option>
                {directory.properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.streetAddress} · {p.id}
                  </option>
                ))}
              </select>
              <div className="ns-actions">
                {work.context && (
                  <button
                    disabled={!property}
                    onClick={() => run(async () => display(await read('context', { property })))}
                  >
                    Review Brain context
                  </button>
                )}
                {sources &&
                  ['current', 'history'].map((label) => (
                    <button
                      key={label}
                      disabled={!property}
                      onClick={() =>
                        run(async () =>
                          display(
                            await read('register', { property, history: label === 'history' ? 'yes' : 'no' }),
                          ),
                        )
                      }
                    >
                      Source records · {label}
                    </button>
                  ))}
              </div>
              {result !== undefined && (
                <>
                  <p>Private · check dates and redact before sharing. No automatic sync.</p>
                  <pre className="whitespace-pre-wrap break-all">{JSON.stringify(result, null, 2)}</pre>
                </>
              )}
            </>
          )}
          {sources && (
            <details>
              <summary>Reconcile sources · maintenance, listings, leads and applications</summary>
              <p>
                Paste up to 50 normalized rows. Use the property UUID and latest revision. Keep private
                documents outside Ops.
              </p>
              <textarea
                aria-label="Private source rows"
                rows={4}
                value={raw}
                onChange={(e) => edit(e.target.value)}
              />
              <button disabled={!raw} onClick={() => run(() => preview('sources'))}>
                Check source rows
              </button>
              {work.canonical && (
                <button disabled={!raw} onClick={() => run(() => preview('canonical'))}>
                  Check canonical rows
                </button>
              )}
            </details>
          )}
          <details>
            <summary>Recover a receipt</summary>
            <input
              aria-label="Review ticket"
              placeholder="Ticket UUID"
              value={request}
              onChange={(e) => setRequest(e.target.value)}
            />
            <button onClick={() => run(() => recover(request))}>Verify without saving</button>
          </details>
        </fieldset>
      </details>
      <p role="status" className="break-words">
        {message}
      </p>
      <dialog
        className="m-auto w-[92vw] max-w-3xl rounded-xl border border-slate-700 bg-slate-950 p-6 text-white backdrop:bg-black/70"
        ref={modal}
        onCancel={(e) => {
          e.preventDefault();
          if (!busy) dismiss();
        }}
      >
        {ticket && (
          <div className="ns ns-stack">
            <h2>
              {exact
                ? board?.[0] ?? 'Review board'
                : ticket.body.rows?.length + ' ready · ' + ticket.body.pending?.length + ' pending'}
            </h2>
            {ticket.kind === 'canonical' && (
              <p>Changes shared V1 records. Compare each UUID, source and previous value before approval.</p>
            )}
            {board && <p>{board[1]} · {ticket.body.board!.length} tasks in review</p>}
            <details open={!board || action === 'open' || action === 'restore'}>
              <summary className="cursor-pointer text-action">Review details</summary>
              <pre className="max-h-[45vh] overflow-auto whitespace-pre-wrap break-all">
                {JSON.stringify(ticket.body, null, 2)}
              </pre>
            </details>
            {exact && !resuming && (
              <label>
                Type {exact}
                <input value={phrase} onChange={(e) => type(e.target.value)} />
              </label>
            )}
            <button
              disabled={busy || (!resuming && phrase !== exact) || ticket.body.rows?.length === 0}
              onClick={() =>
                run(async () => {
                  const id = ticket.ticket;
                  modal.current?.close();
                  setTicket(undefined);
                  setRequest(id);
                  await commands.approve(id, resuming ? exact : phrase);
                  display(undefined);
                  if (!exact && !ticket.body.pending?.length) edit('');
                })
              }
            >
              {board ? 'Confirm · ' + board[0] : 'Approve reviewed ' + ticket.kind}
            </button>
            <button disabled={busy} onClick={dismiss}>
              Cancel
            </button>
          </div>
        )}
      </dialog>
    </section>
  );
}

export function ReviewDialog({ ticket, decide }: { ticket: Ticket; decide: (yes: boolean) => void }) {
  const body = ticket.body;
  const payload = body.payload as
    | { export?: { proposals?: { changes: unknown }[]; activities?: { summary: string }[] } }
    | undefined;
  const change =
    payload?.export?.proposals?.[0]?.changes ??
    payload?.export?.activities?.[0] ??
    body.changes ??
    body.p_metadata ??
    body.p_data ??
    body;
  return (
    <dialog
      ref={(node) => {
        if (node && !node.open) node.showModal();
      }}
      className="m-auto w-[92vw] max-w-xl rounded-xl border border-slate-700 bg-slate-950 p-6 text-slate-100 shadow-xl backdrop:bg-black/70"
      onCancel={(e) => {
        e.preventDefault();
        decide(false);
      }}
    >
      <h2 className="text-xl font-semibold">Review {ticket.kind}</h2>
      <div className="my-4 max-h-[58vh] overflow-auto break-words text-sm">
        {Object.entries(change as Record<string, unknown>)
          .filter(([, value]) => value != null)
          .map(([field, value]) => (
            <div key={field} className="mb-2">
              <span className="text-slate-400">{field.replaceAll('_', ' ')} · </span>
              {typeof value === 'object' ? JSON.stringify(value) : String(value)}
            </div>
          ))}
        <details>
          <summary className="cursor-pointer text-sky-300">Exact fields and evidence</summary>
          <pre className="whitespace-pre-wrap break-all">{JSON.stringify(body, null, 2)}</pre>
        </details>
        <small>Ticket {ticket.ticket}</small>
      </div>
      <div className="flex justify-end gap-3">
        <button className="rounded border border-slate-500 px-4 py-2" onClick={() => decide(false)}>
          Cancel
        </button>
        <button className="rounded bg-sky-400 px-4 py-2 text-slate-950" onClick={() => decide(true)}>
          Approve {ticket.kind}
        </button>
      </div>
    </dialog>
  );
}
