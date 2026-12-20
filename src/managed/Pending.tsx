import { useRef, useState } from 'react';
import { parsePacket, assess, proposalPayload, type Proposal } from '../tools/proposals';
import { generateSafeBatchRef } from '../services/v1WriteTransport';
import type { OpsTask } from '../types/ops';
import type { Commands } from './Workday';

export type Delivery = { id: string; received: string; item: Proposal };

export function Pending({
  inbox,
  day,
  tasks,
  commands,
  reject,
  stale,
}: {
  inbox: Delivery[];
  day: string;
  tasks: OpsTask[];
  commands: Commands;
  reject: (id: string) => Promise<void>;
  stale: boolean;
}) {
  const [draft, edit] = useState<Proposal>();
  const [id, select] = useState('');
  const [error, say] = useState('');
  const [busy, lock] = useState(false);
  const active = useRef(false);
  const row = inbox.find((x) => x.id === id);
  const match = draft && assess(draft, tasks);
  async function review(decline = false) {
    if (active.current || !row || !draft) return;
    active.current = true;
    lock(true);
    say('');
    try {
      if (decline) {
        if (!window.confirm('Reject “' + row.item.title + '”? This reference will stay rejected.')) return;
        await reject(row.id);
      } else {
        const [item] = parsePacket(
          JSON.stringify({ schema: 'oaktown.rentals-proposals.v1', day, items: [draft] }),
          day,
          true,
        ).items;
        const result = assess(item, tasks);
        if (stale || result.blocked) throw Error(result.blocked || 'Refresh the changed records first.');
        if (
          result.repeat &&
          !window.confirm('A historical task matches. Confirm this is a separate occurrence.')
        )
          return;
        await commands.review('proposal', {
          ref: item.ref,
          delivery: row.id,
          payload: proposalPayload(item, day, crypto.randomUUID(), generateSafeBatchRef('proposal')),
          description: item.operation === 'create' ? item.description : undefined,
          lease: item.operation === 'create' ? item.leaseId : undefined,
        });
      }
      select('');
      edit(undefined);
    } catch (e) {
      say(e instanceof Error ? e.message : 'Check the delivery before continuing.');
    } finally {
      active.current = false;
      lock(false);
    }
  }
  if (!inbox.length) return null;
  return (
    <details className="max-h-[45vh] overflow-auto">
      <summary className="cursor-pointer text-amber-200">ChatGPT · {inbox.length} pending approval</summary>
      <fieldset className="ns ns-stack py-2" disabled={busy}>
        {inbox.map((x) => (
          <button
            key={x.id}
            aria-pressed={x.id === id}
            onClick={() => {
              edit(x.item);
              select(x.id);
              say('');
            }}
          >
            {x.item.operation === 'create' ? 'New task' : 'Update'} · {x.item.title} · {x.item.ref}
          </button>
        ))}
        {row && draft && (
          <>
            <p>
              {draft.kind} · {draft.source} · {row.received}
            </p>
            <blockquote className="whitespace-pre-wrap">{draft.excerpt}</blockquote>
            <details>
              <summary>Original proposal and links</summary>
              <pre className="whitespace-pre-wrap break-all">{JSON.stringify(row.item, null, 2)}</pre>
            </details>
            {draft.operation === 'create' ? (
              <>
                <label>
                  Proposed title
                  <input
                    value={draft.title}
                    maxLength={200}
                    onChange={(e) => edit({ ...draft, title: e.target.value })}
                  />
                </label>
                <label>
                  Priority
                  <select
                    value={draft.priority}
                    onChange={(e) => edit({ ...draft, priority: Number(e.target.value) as 1 | 2 | 3 })}
                  >
                    {[1, 2, 3].map((n) => (
                      <option key={n} value={n}>
                        L{n}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Description
                  <textarea
                    value={draft.description ?? ''}
                    onChange={(e) => edit({ ...draft, description: e.target.value || undefined })}
                  />
                </label>
                <label>
                  Due date
                  <input
                    type="date"
                    value={draft.due ?? ''}
                    onChange={(e) => edit({ ...draft, due: e.target.value || undefined })}
                  />
                </label>
                <label>
                  Follow-up
                  <input
                    type="date"
                    value={draft.followUp ?? ''}
                    onChange={(e) => edit({ ...draft, followUp: e.target.value || undefined })}
                  />
                </label>
              </>
            ) : (
              <p>
                {draft.title} · {draft.taskId} · {draft.version} · Current action{' '}
                {match?.matches[0]?.nextAction}
              </p>
            )}
            <label>
              Proposed next action
              <textarea
                value={draft.nextAction}
                maxLength={500}
                onChange={(e) => edit({ ...draft, nextAction: e.target.value })}
              />
            </label>
            {match?.blocked && <p role="alert">{match.blocked}</p>}
            <div className="ns-actions">
              <button disabled={stale || !!match?.blocked} onClick={() => void review()}>
                Review for approval
              </button>
              <button onClick={() => void review(true)}>Reject delivery</button>
            </div>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </fieldset>
    </details>
  );
}
