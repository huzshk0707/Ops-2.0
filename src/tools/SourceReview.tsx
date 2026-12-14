import { useState } from 'react';
import { dryRun, reviewSnapshot } from './reconciliation';
import { fictionalSnapshot } from './reconciliationFixtures';

export function Reconciliation() {
  const [result, show] = useState<Awaited<ReturnType<typeof dryRun>>>();
  const [review, finish] = useState<ReturnType<typeof reviewSnapshot>>();
  const [busy, lock] = useState(false);
  const [failed, fail] = useState(false);
  const [checked, confirm] = useState(false);

  async function run(conflicts: boolean) {
    lock(true);
    fail(false);
    show(undefined);
    finish(undefined);
    confirm(false);
    try {
      show(await dryRun(await fictionalSnapshot(conflicts)));
    } catch {
      fail(true);
    } finally {
      lock(false);
    }
  }

  return (
    <section className="hud-panel ns-box ns-stack">
      <h1 id="linked-module-heading">Source reconciliation</h1>
      <p>
        Fictional dry run · Inspect changes and quarantine conflicts. Review lasts until you leave this tool.
      </p>
      <div className="ns-actions">
        <button disabled={busy} onClick={() => run(false)}>
          Compare fictional snapshot
        </button>
        <button disabled={busy} onClick={() => run(true)}>
          Review conflict example
        </button>
      </div>
      {failed && <p role="alert">Comparison failed. Reopen the snapshot before review.</p>}
      {result && (
        <>
          <h2>
            {result.report.length} mappings · {result.report.filter((r) => r.issues.length).length}{' '}
            quarantined · {result.unmapped.length} unmapped targets
          </h2>
          <p className="break-all">Snapshot SHA-256 {result.snapshot}</p>
          <details>
            <summary>Counts by entity and disposition</summary>
            {[...result.counts].map(([key, count]) => (
              <p key={key}>
                {key} · {count}
              </p>
            ))}
          </details>
          {result.report.map(
            ({ row, before, after, changed, issues, disposition, previous, copyEligible }, i) => (
              <details className="border-t border-slate-700 py-2 break-words" key={row.externalKey}>
                <summary className="cursor-pointer">
                  {row.kind} · {disposition} · {review?.[i].reviewStatus ?? 'pending'}
                </summary>
                <p>
                  {row.source.system} · {row.source.owner} · {row.source.date} · {row.evidence} ·{' '}
                  {row.transformation}
                </p>
                <p>
                  Target {row.target} · {row.expectedVersion ?? 'new'}
                </p>
                <p className="break-all">Source SHA-256 {row.source.hash}</p>
                <p>
                  {row.externalKey} · {row.classification}
                </p>
                {row.kind === 'contact' && (
                  <p>{copyEligible ? 'Verified unique match' : 'Copy restricted'}</p>
                )}
                {changed.map((field) => (
                  <p key={field}>
                    {field} · {previous?.[field] ?? 'absent'} → {row.facts[field] ?? 'missing'}
                  </p>
                ))}
                <p className="break-all">
                  Before {before ?? 'absent'}
                  <br />
                  After {after}
                </p>
                {issues.map((issue, index) => (
                  <p key={index} className="text-amber-300">
                    {issue}
                  </p>
                ))}
              </details>
            ),
          )}
          <label>
            <input
              type="checkbox"
              checked={checked}
              disabled={!!review}
              onChange={(event) => confirm(event.target.checked)}
            />{' '}
            I reviewed this snapshot and its exceptions
          </label>
          <button
            disabled={!checked || !!review}
            onClick={() => finish(reviewSnapshot(result, result.snapshot, checked))}
          >
            Mark dry run reviewed
          </button>
          {review && (
            <p role="status">Review recorded in memory · 0 writes · {result.snapshot.slice(0, 16)}</p>
          )}
        </>
      )}
    </section>
  );
}
