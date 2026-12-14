import { useEffect, useRef, useState } from 'react';
import { KeyRound } from 'lucide-react';

type Scope = {
  kind: string;
  propertyId: string | null;
  unitId: string | null;
  deviceId: string | null;
  accountId: string | null;
};
type Entry = Scope & {
  id: string;
  version: number;
  status: 'reserved' | 'unverified' | 'verified' | 'expired' | 'revoked';
  expiresAt: string | null;
};
export type Locator = { field: string; lookup: string };
declare const __DISPOSABLE_VAULT__: boolean;
const enabled =
  typeof __DISPOSABLE_VAULT__ !== 'undefined' &&
  __DISPOSABLE_VAULT__ === true &&
  import.meta.env?.MODE === 'fictional-vault' &&
  window.location.hostname === '127.0.0.1';

export function SecureRecords({ initial, demo }: { initial?: Locator; demo: boolean }) {
  return (
    <section className="hud-panel ns ns-stack ns-box min-w-0">
      <h1 id="linked-module-heading" className="flex gap-2 items-center">
        <KeyRound size={18} />
        Secure Records
      </h1>
      {enabled && demo ? (
        <IsolatedRecords initial={initial} />
      ) : (
        <p>
          Vault locked. Protected access requires a verified native session, a record grant and a configured
          key service.
        </p>
      )}
    </section>
  );
}

function IsolatedRecords({ initial }: { initial?: Locator }) {
  const [field, setField] = useState(initial?.field ?? 'unit');
  // The disposable exercise registers a single exact demo-directory crosswalk.
  const [lookup, setLookup] = useState(
    initial?.field === 'unit' && initial.lookup === 'demo-u0'
      ? '40000000-0000-4000-8000-000000000001'
      : (initial?.lookup ?? ''),
  );
  const [matches, setMatches] = useState<Entry[]>([]);
  const [entry, select] = useState<Entry>();
  const [purpose, reason] = useState('');
  const [review, setReview] = useState('');
  const [message, say] = useState('');
  const [busy, lock] = useState(false);
  const output = useRef<HTMLSpanElement>(null);
  const timer = useRef<number>(0);
  const generation = useRef(0);
  const sending = useRef(false);

  function mask() {
    generation.current++;
    window.clearTimeout(timer.current);
    if (output.current) output.current.textContent = '••••••••';
  }
  useEffect(() => {
    const events = ['blur', 'pagehide', 'visibilitychange', 'popstate', 'keydown'];
    events.forEach((event) => window.addEventListener(event, mask));
    return () => {
      mask();
      events.forEach((event) => window.removeEventListener(event, mask));
    };
  }, []);

  function clear() {
    mask();
    setMatches([]);
    select(undefined);
    setReview('');
    reason('');
    say('');
  }

  async function run(action: string) {
    if (sending.current) return;
    mask();
    const token = generation.current;
    const request = crypto.randomUUID();
    const command: Record<string, unknown> = { request, action, purpose: 'record_review' };
    if (action === 'search') {
      Object.assign(command, { field, lookup });
    } else {
      if (!entry) return;
      const { id, version, kind, propertyId, unitId, deviceId, accountId } = entry;
      Object.assign(command, { id, version, scope: { kind, propertyId, unitId, deviceId, accountId } });
      if (action === 'reveal') command.purpose = purpose;
      if (action === 'revoke') command.purpose = 'administration';
      if (action === 'create' || action === 'rotate') {
        command.sourceKind = 'staff_report';
        command.expiresAt = new Date(Date.now() + 86400000).toISOString();
      }
    }
    sending.current = true;
    lock(true);
    say('');
    setReview('');
    try {
      const response = await fetch('/private/records', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(command),
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok || response.headers.get('cache-control') !== 'no-store') throw Error();
      const result = await response.json();
      if (!result.allowed || !result.receipt) throw Error();
      if (action === 'reveal') {
        if (
          token !== generation.current ||
          document.hidden ||
          !output.current ||
          result.version !== entry?.version ||
          typeof result.value !== 'string'
        )
          return;
        const remaining = Math.min(10000, Date.parse(result.validUntil) - Date.now());
        if (!(remaining > 0)) return;
        output.current.textContent = result.value;
        timer.current = window.setTimeout(mask, remaining);
      } else {
        clear();
        if (action === 'search') setMatches(result.matches);
      }
      say(
        action === 'search'
          ? result.matches.length + ' authorized matches'
          : 'Receipt ' +
              result.receipt +
              (action === 'reveal' ? '' : ' · Search again to verify the current version.'),
      );
    } catch {
      clear();
      say('Access denied or outcome uncertain. Check the audit before another action. Request ' + request);
    } finally {
      sending.current = false;
      lock(false);
    }
  }

  return (
    <fieldset disabled={busy} className="ns-stack min-w-0" onPointerDown={mask}>
      <p>Fictional exercise · The server generates test values. Use exact IDs only.</p>
      <div className="ns-row">
        <label>
          Find by
          <select
            value={field}
            onChange={(e) => {
              clear();
              setField(e.target.value);
            }}
          >
            {['property', 'unit', 'device', 'account', 'record'].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <label>
          Exact ID
          <input
            autoComplete="off"
            maxLength={36}
            value={lookup}
            onChange={(e) => {
              clear();
              setLookup(e.target.value);
            }}
          />
        </label>
        <button disabled={!lookup} onClick={() => run('search')}>
          Search records
        </button>
      </div>
      {matches.map((item) => (
        <button
          key={item.id}
          aria-pressed={item === entry}
          className="break-all"
          onClick={() => {
            mask();
            select(item);
            reason('');
            setReview('');
          }}
        >
          {item.kind} · {item.status} · v{item.version} · {item.id}
        </button>
      ))}
      {entry && (
        <>
          <p className="break-all">
            {entry.deviceId ?? entry.accountId} · {entry.expiresAt ?? 'Awaiting creation'}
          </p>
          <p>
            Protected value ·{' '}
            <span ref={output} className="select-none font-mono" translate="no">
              ••••••••
            </span>
          </p>
          {entry.status === 'verified' && (
            <>
              <label>
                Access reason
                <select
                  value={purpose}
                  onChange={(e) => {
                    mask();
                    reason(e.target.value);
                  }}
                >
                  <option value="">Choose a purpose</option>
                  <option value="property_access">Property access</option>
                  <option value="utility_service">Utility service</option>
                  <option value="vendor_service">Vendor service</option>
                </select>
              </label>
              <div className="ns-actions">
                <button disabled={!purpose} onClick={() => run('reveal')}>
                  Reveal for 10 seconds
                </button>
                <button onClick={mask}>Mask now</button>
              </div>
            </>
          )}
          <div className="ns-actions">
            {entry.status === 'reserved' && (
              <button onClick={() => setReview('create')}>Create unverified example</button>
            )}
            {entry.status === 'unverified' && (
              <button onClick={() => setReview('verify')}>Verify independently</button>
            )}
            {entry.version > 0 && entry.status !== 'revoked' && (
              <>
                <button onClick={() => setReview('rotate')}>Rotate</button>
                <button onClick={() => setReview('revoke')}>Revoke</button>
              </>
            )}
          </div>
          {review && (
            <div className="ns-stack">
              <p className="break-all">
                {review} · {entry.kind} · {entry.id} · v{entry.version}
              </p>
              <p>
                {review === 'verify'
                  ? 'Confirm the current version against independent evidence.'
                  : review === 'revoke'
                    ? 'This closes the record and its grants.'
                    : 'The new version expires in 24 hours and requires independent verification.'}
              </p>
              <div className="ns-actions">
                <button onClick={() => run(review)}>Confirm {review}</button>
                <button onClick={() => setReview('')}>Cancel</button>
              </div>
            </div>
          )}
        </>
      )}
      <p className="break-all" role="status">
        {message}
      </p>
    </fieldset>
  );
}
