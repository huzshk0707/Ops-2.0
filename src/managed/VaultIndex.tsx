import { useState } from 'react';
import type { Directory } from '../notices/directory';
import type { Locator } from '../secure/SecureRecords';

export type VaultSearch = (location: Locator) => Promise<
  {
    kind: 'lockbox' | 'gate' | 'door';
    unitId: string | null;
    status: string;
  }[]
>;

export function VaultIndex({
  directory,
  initial,
  read,
}: {
  directory: Directory;
  initial?: Locator;
  read?: VaultSearch;
}) {
  const unit = initial?.field === 'unit' ? directory.units.find((u) => u.id === initial.lookup) : undefined;
  const [property, choose] = useState(
    unit?.propertyId ?? (initial?.field === 'property' ? initial.lookup : ''),
  );
  const [unitId, select] = useState(unit?.id ?? '');
  const [rows, show] = useState<Awaited<ReturnType<VaultSearch>>>();
  const [busy, wait] = useState(false);
  const [message, say] = useState('');
  const units = directory.units.filter((u) => u.propertyId === property);
  function reset() {
    show(undefined);
    say('');
  }
  async function search() {
    if (!property || !read || busy) return;
    wait(true);
    reset();
    try {
      show(await read(unitId ? { field: 'unit', lookup: unitId } : { field: 'property', lookup: property }));
    } catch {
      say('Can’t check this location. Verify Vault access before retrying.');
    } finally {
      wait(false);
    }
  }
  return (
    <section className="ns ns-stack hud-panel ns-box">
      <h1 id="linked-module-heading">Secure Vault</h1>
      {!read ? (
        <p role="status">Vault service disconnected. Connect the private records service to check access.</p>
      ) : (
        <fieldset className="ns-stack" disabled={busy}>
          <p>Access devices · Status only. Codes stay hidden.</p>
          <select
            aria-label="Vault property"
            value={property}
            onChange={(e) => {
              reset();
              choose(e.target.value);
              select('');
            }}
          >
            <option value="">Choose property</option>
            {directory.properties.map((p) => (
              <option value={p.id} key={p.id}>
                {p.streetAddress} {p.unit} · {p.city}
              </option>
            ))}
          </select>
          {units.length > 0 && (
            <select
              aria-label="Vault unit"
              value={unitId}
              onChange={(e) => {
                reset();
                select(e.target.value);
              }}
            >
              <option value="">Entire property</option>
              {units.map((u) => (
                <option value={u.id} key={u.id}>
                  {u.unitLabel || u.unitCode}
                </option>
              ))}
            </select>
          )}
          <button onClick={search} disabled={!property}>
            {busy ? 'Checking…' : 'Check access devices'}
          </button>
          <p role="status">
            {message || (rows?.length === 0 && 'No devices visible to you at this location.')}
          </p>
          {rows?.map((r, i) => (
            <div key={i} className="flex justify-between gap-3">
              <strong>
                {r.kind} · {r.unitId ? units.find((u) => u.id === r.unitId)?.unitLabel : 'Property'}
              </strong>
              <span>{r.status}</span>
            </div>
          ))}
        </fieldset>
      )}
    </section>
  );
}
