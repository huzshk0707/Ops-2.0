import { AppearanceProvider, ThemePicker } from '../themes/Appearance';
import { createRoot } from 'react-dom/client';
import { useCallback, useRef, useState, useEffect, type ComponentProps } from 'react';
import App from '../App';
import { NativeGuidance } from '../components/SopRail';
import type { KnowledgeResult } from '../services/brainRead';
import type { Book, Access } from '../finance/register';
import { Pending, type Delivery } from './Pending';
import { Records } from './Records';
import { ReviewDialog, Workday, type Work, type Commands, type Ticket } from './Workday';
import { propertyRequest } from '../tools/directoryContract';
import { verifyProperty } from '../tools/propertyModel';
import '../index.css';

type Deck = NonNullable<ComponentProps<typeof App>['native']>;
type Data = {
  work?: Work;
  snapshot: Deck['snapshot'];
  session: Deck['session'];
  deadline: number;
  directory: Deck['extensions']['directory'];
  references: Deck['extensions']['references'];
  bills: Record<string, unknown>;
  journal: { entity_id: string; id: string }[];
  schedule?: { book: Book; access: Access };
  lookup: boolean;
  financeState?: Deck['extensions']['financeState'];
  vaultConnected?: boolean;
};

function Private() {
  const key = useRef('');
  const [status, report] = useState('');
  const current = useRef<Data | undefined>(undefined);
  const saving = useRef(false);
  const [pending, present] = useState<Ticket>();
  const decision = useRef<((value: boolean) => void) | null>(null);
  function decide(value: boolean) {
    decision.current?.(value);
    decision.current = null;
    present(undefined);
  }
  async function ask(ticket: Ticket) {
    if (decision.current || saving.current) throw Error('Finish the open review first.');
    const before = key.current;
    const yes = await new Promise<boolean>((resolve) => {
      decision.current = resolve;
      present(ticket);
    });
    if (!before || before !== key.current) throw Error('Session ended.');
    if (!yes) {
      await commands.cancel(ticket.ticket);
      throw Error('Review cancelled. Nothing saved.');
    }
  }
  const [data, show] = useState<Data>();
  const [inbox, setInbox] = useState<Delivery[]>([]);
  const generation = useRef(0);
  function updateInbox(rows: Delivery[] = []) {
    generation.current++;
    setInbox(rows);
  }
  const [stale, mark] = useState(false);
  const [busy, wait] = useState(false);
  const [message, say] = useState('');
  function clear() {
    key.current = '';
    updateInbox();
    decide(false);
    current.current = undefined;
    report('');
    show(undefined);
    say('Session ended. Sign in for a fresh snapshot.');
  }
  async function call<T>(route: string, body: unknown = {}): Promise<T> {
    const before = key.current;
    const r = await fetch('/native-api/' + route, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-ops-session': before },
      body: JSON.stringify(body),
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
    });
    if (r.status === 401 && before === key.current) clear();
    if (!r.ok) throw Error('Unavailable. Check access and refresh records.');
    const result = await r.json();
    if (before !== key.current) throw Error('Expired session.');
    return result;
  }
  const debrief = useCallback<import('./debrief').DebriefIO>(
    (day, change) => call('debrief', { day, change }), [],
  );
  function logout() {
    void call('logout').catch(() => {});
    clear();
  }
  async function load(credentials?: FormData) {
    if (busy) return;
    if (!credentials && !window.confirm('Refresh records and discard local drafts?')) return;
    wait(true);
    show(undefined);
    say('');
    try {
      if (credentials)
        key.current = (await call<{ key: string }>('login', Object.fromEntries(credentials))).key;
      const next = await call<Data>('snapshot');
      if (next.deadline <= Date.now()) throw Error();
      mark(false);
      updateInbox(next.work?.inbox);
      current.current = next;
      show(next);
      report('');
    } catch {
      logout();
      say('Sign-in or complete read unavailable. Check access and retry.');
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    if (!data) return;
    const before = key.current;
    const check = () => {
      const epoch = generation.current;
      if (before === key.current)
        void call<{ stale: boolean; inbox?: Delivery[] }>('check')
          .then((r) => {
            if (epoch === generation.current) {
              mark(r.stale);
              updateInbox(r.inbox);
            }
          })
          .catch(() => {
            if (before === key.current) {
              logout();
              say('Connection unavailable. Sign in again to reload verified records.');
            }
          });
    };
    const timer = setInterval(check, 30000);
    const expiry = setTimeout(logout, Math.max(0, data.deadline - Date.now()));
    window.addEventListener('focus', check);
    window.addEventListener('pagehide', logout);
    return () => {
      clearInterval(timer);
      clearTimeout(expiry);
      window.removeEventListener('focus', check);
      window.removeEventListener('pagehide', logout);
    };
  }, [data]);
  if (!data)
    return (
      <main className="staff-login grid min-h-screen place-items-center">
        <ThemePicker />
        <form
          className="hud-panel grid gap-5 rounded-xl p-8"
          onSubmit={(e) => {
            e.preventDefault();
            const credentials = new FormData(e.currentTarget);
            e.currentTarget.reset();
            void load(credentials);
          }}
        >
          <h1 className="text-xl">Oaktown Ops <span><span className="login-dot">· </span>Private staff</span></h1>
          <p>Access by staff permission</p>
          <input
            className="bg-slate-900 p-3"
            name="email"
            type="email"
            required
            aria-label="Staff email"
            placeholder="Staff email"
            autoComplete="username"
          />
          <input
            className="bg-slate-900 p-3"
            name="password"
            type="password"
            required
            aria-label="Password"
            placeholder="Password"
            autoComplete="current-password"
          />
          <button className="rounded bg-sky-400 p-3 text-slate-950" disabled={busy}>
            {busy ? 'Checking records…' : 'Sign in'}
          </button>
          <span role="status">{message}</span>
        </form>
      </main>
    );
  const { session, schedule, directory, journal, snapshot, references } = data;
  const finance: Deck['finance'] = schedule
    ? {
        book: schedule.book,
        remote: {
          access: schedule.access,
          approve: async (review) => (await call<{ book: Book }>('confirm', review)).book,
          recover: async (request) => (await call<{ book: Book }>('receipt', { request })).book,
          download: async (version) => {
            const file = await call<{ bytes: string; name: string }>('download', { version });
            return { name: file.name, bytes: Uint8Array.from(atob(file.bytes), (c) => c.charCodeAt(0)) };
          },
        },
      }
    : {};
  const work = data.work;
  const workCall = <T,>(action: string, p: unknown) => call<T>('work', { action, p });
  async function finish(ticket: string, confirmation?: string, recover = false) {
    if (saving.current) throw Error('A review is in progress.');
    saving.current = true;
    report('Checking ticket ' + ticket);
    try {
      const { receipt, next } = await workCall<{ receipt: Record<string, unknown>; next: Data }>(
        recover ? 'recover' : 'confirm',
        { ticket, approved: !recover, confirmation },
      );
      current.current = { ...current.current!, ...next };
      updateInbox(next.work?.inbox);
      show(current.current);
      report(
        'Verified · ' +
          ticket +
          ' · ' +
          String(receipt.id ?? receipt.task_id ?? receipt.event_id ?? receipt.last_event_id ?? '') +
          ' ' +
          String(receipt.version ?? receipt.updated_at ?? ''),
      );
      return { receipt, next };
    } catch {
      const issue =
        'Save unverified. Check the receipt and current records before retrying. Ticket ' + ticket;
      report(issue);
      throw Error(issue);
    } finally {
      saving.current = false;
    }
  }
  const commands: Commands = {
    prepare: (kind, body) => workCall<Ticket>('prepare', { kind, body }),
    approve: finish,
    cancel: (ticket) => workCall('cancel', { ticket }),
    review: async (kind, body) => {
      const t = await commands.prepare(kind, body);
      await ask(t);
      return finish(t.ticket);
    },
  };
  const apply = async (kind: string, body: unknown) =>
    (await commands.review(kind, body)) as Awaited<ReturnType<typeof finish>>;
  const bridge = {
    actor: session.userId,
    writable: !!work?.operations,
    imported: () => {},
    priority: () => false,
    async api(path: string, options: { method?: string; body?: string } = {}) {
      if (Date.now() < data.deadline) {
        if (work?.operations && options.method === 'POST' && options.body) {
          const input = JSON.parse(options.body);
          if (path === '/rest/v1/rpc/ops_bill_reminder_record') return (await apply('bill', input)).receipt;
          if (path === '/rest/v1/ops_events' && input.actor_id === session.userId) {
            const { receipt, next } = await apply('renewal', {
              p_case: input.entity_id,
              p_metadata: input.event_metadata,
            });
            return next.journal.filter((e) => e.id === receipt.id);
          }
        }
        if (path === '/rest/v1/rpc/ops_bill_reminders')
          return { ...current.current?.bills, can_edit: !!work?.operations };
        if (path.startsWith('/rest/v1/ops_events?')) {
          const q = new URLSearchParams(path.split('?')[1]);
          const rows = (current.current?.journal ?? []).filter(
            (e) =>
              (!q.has('id') || q.get('id') === 'eq.' + e.id) &&
              (!q.has('entity_id') || q.get('entity_id') === 'eq.' + e.entity_id),
          );
          return q.get('limit') === '1' ? rows.slice(0, 1) : rows;
        }
      }
      throw Error('Read only.');
    },
  };
  const extensions: Deck['extensions'] = {
    native: true,
    financeState: data.financeState,
    vaultSearch: data.vaultConnected ? location => call('vault-index',location) : undefined,
    records:
      (work?.operations || work?.sources) && directory
        ? (propertyId, guides) => (
            <Records
              key={propertyId ?? 'guides'}
              propertyId={propertyId}
              guides={guides}
              directory={directory}
              access={{
                day: work.day,
                edit: work.operations,
                current: (property) => workCall('register', { property }),
                save: async (row) => {
                  const t = await commands.prepare('sources', { rows: [row] });
                  if (t.body.rows?.length !== 1) {
                    await commands.cancel(t.ticket);
                    throw Error('Pending verification · ' + JSON.stringify(t.body.pending));
                  }
                  await ask(t);
                  await finish(t.ticket);
                },
              }}
            />
          )
        : undefined,
    saveNativeProperty: work?.operations
      ? async (id, version, input, expected) => {
          if (!id || !version || input.tenant)
            throw Error('Edit existing properties only. Review recipients in Notices.');
          const { next } = await apply('property', propertyRequest(id, version, input));
          verifyProperty(next.directory!, id, expected);
          return { id, next: next.directory!, expected };
        }
      : undefined,
    storageKey: 'ops.native.' + session.userId,
    bridge,
    directory,
    journal,
    references,
    profileIds: schedule?.book.property.map((p) => p.id),
    lookup: data.lookup ? (id) => call('lookup', { id }) : undefined,
  };
  return (
    <NativeGuidance.Provider
      value={{ expires: data.deadline, read: (module) => call<KnowledgeResult>('guidance', { module }) }}
    >
      {pending && <ReviewDialog ticket={pending} decide={decide} />}
      <App
        native={{
          debrief,
          work,
          commands,
          boardSettings: work && directory ? (
                <Workday
                  work={work}
                  directory={directory}
                  commands={commands}
                  read={workCall}
                  recover={async (id) => {
                    await finish(id, undefined, true);
                  }}
                />
          ) : null,
          controls:
            work && directory ? (
              <>
                {status.startsWith('Verified · ') ? (
                  <details className="px-5 py-1 text-sm break-words">
                    <summary className="cursor-pointer text-action">Saved · View receipt</summary>
                    {status}
                  </details>
                ) : status && <p role="status" className="px-5 py-1 text-sm break-words">{status}</p>}
                {work.tasks && (
                  <Pending
                    inbox={inbox}
                    day={work.day}
                    tasks={[...snapshot.tasks, ...snapshot.archivedTasks]}
                    commands={commands}
                    stale={stale}
                    reject={async (id) => {
                      // A lost response is resolved only by reading the decision.
                      await workCall('reject', { id, confirmation: 'REJECT ' + id }).catch(() => undefined);
                      const saved = await workCall<{ id: string; decision: string }>('decision', { id });
                      if (saved.id !== id || saved.decision !== 'rejected')
                        throw Error('Rejection unverified. Refresh records.');
                      generation.current++;
                      setInbox((list) => list.filter((row) => row.id !== id));
                      report('Proposal rejected.');
                    }}
                  />
                )}
              </>
            ) : null,
          stale,
          session,
          snapshot,
          extensions,
          finance,
          refresh: () => void load(),
          logout,
        }}
      />
    </NativeGuidance.Provider>
  );
}
createRoot(document.getElementById('root')!).render(<AppearanceProvider><Private /></AppearanceProvider>);
