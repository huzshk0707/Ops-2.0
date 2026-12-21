import { useState } from 'react';
import { VaultIndex } from '../managed/VaultIndex';
import { SecureRecords, type Locator } from '../secure/SecureRecords';
import { Reconciliation } from './SourceReview';
import { Portfolio } from './Portfolio';
import { LeaseTools } from './LeaseTools';
import type { NoticeSource } from '../notices/NoticeStudio';
import type { OpsTask } from '../types/ops';
import { driveUrl } from './operations';

export function Workspace({
  source,
  onFinance,
  task,
  guides,
  open,
}: {
  source: NoticeSource;
  onFinance: (id:string) => void;
  task: OpsTask | null;
  guides: boolean;
  open: (id: string) => void;
}) {
  const [page, set] = useState(guides ? 'listings' : 'directory');
  const [vault, locate] = useState<Locator>();
  const [handoff, prepare] = useState('');
  const labels = {
    directory: 'Properties',
    today: 'Bill reminders',
    import: 'Backlog import',
    library: 'Reference library',
    review: 'Reconcile sources',
  };
  if (!source.storageKey || source.partial || !source.directory)
    return <p role="alert">Refresh the complete workspace before opening these tools.</p>;
  return (
    <div className="ns">
      {guides ? (
        <>
          <h1 id="linked-module-heading">Listings & Leads</h1>
          {source.records?.(undefined,true)}
          {source.native ? !source.records && <p role="status">Saved leads aren’t available to this session. Check source access in Board settings.</p> :
            <p>{source.records?'Private review':'Guides only'} · Use redacted details. No publishing, sending or application decisions.</p>}
        </>
      ) : (
        <div className="ns-actions">
          {Object.entries(labels).filter(([id])=>!source.native || !['review','import'].includes(id)).map(([id, label]) => (
            <button aria-pressed={page === id} key={id} onClick={() => set(id)}>
              {label}
            </button>
          ))}
        </div>
      )}
      {page === 'vault' ? (
        source.native ? <VaultIndex initial={vault} directory={source.directory} read={source.vaultSearch} />
          : <SecureRecords initial={vault} demo={!!source.demo} />
      ) : page === 'review' ? (
        <Reconciliation />
      ) : page === 'directory' ? (
        <Portfolio onFinance={onFinance} source={source} open={open} focus={task?.unitId}
          openVault={locator => { locate(locator); set('vault'); }} />
      ) : page === 'library' ? (
        <section className="hud-panel ns-box">
          <h1 id="linked-module-heading">Lease reference library</h1>
          <p>Originals require separate Drive access. Verify the correct property, tenancy and version.</p>
          {!source.references ? (
            <p>Restricted catalog unavailable. The staff-only source has not been connected.</p>
          ) : !source.references.length ? (
            <p>No files cataloged.</p>
          ) : (
            source.references.map((d) => {
              const url = driveUrl(d.drive_file_id);
              return (
                <div key={d.id}>
                  <h2>{d.source_name}</h2>
                  <p>
                    {d.page_count} pages · {d.received_at.slice(0, 10)}
                  </p>
                  <small>SHA-256 · {d.sha256}</small>
                  {url ? (
                    <a href={url} target="_blank" rel="noopener noreferrer">
                      Open original in Drive
                    </a>
                  ) : (
                    <p>Verify the Drive file ID.</p>
                  )}
                </div>
              );
            })
          )}
        </section>
      ) : !guides &&
        (!source.bridge || (page === 'import' && source.managed && !source.managed.bridge.writable)) ? (
        <p role="status">
          Managed reminders and imports unavailable. A reviewed backend and permission check are required.
        </p>
      ) : (
        <>
          {!guides && (
            <>
              <h1 id="linked-module-heading">
                {page === 'today' ? 'Monthly reminders' : 'Controlled import'}
              </h1>
              <p>
                {source.demo
                  ? 'Fictional session only · Use test data. Tasks added to the demo deck persist on this device.'
                  : source.native ? source.saveNativeProperty?'Private · Reviewed edits':'Private · Read only' : 'Staging · Reviewed changes require Editor access.'}
                No payments or messages.
              </p>
            </>
          )}
          <details open={!source.native || !guides || !!handoff}>
          {source.native && guides ? <summary>Guides · Listings, leads and applications</summary> : <summary hidden>Workflow tools</summary>}
          <iframe
            className="w-full min-h-96"
            title="Workflow tools"
            hidden={!!handoff}
            key={page}
            src="./operations/tools.html"
            onLoad={(e) =>
              (
                e.currentTarget.contentWindow as Window & {
                  openTools: (
                    page: string,
                    bridge: NoticeSource['bridge'],
                    handoff: (target: string) => void,
                  ) => void;
                }
              ).openTools(page, source.bridge, prepare)
            }
          />
          </details>
          {handoff && (
            <>
              <button
                onClick={() => {
                  if (
                    !document.querySelector('iframe[data-unsaved=true]') ||
                    confirm('Discard the current preparation and return to the guide?')
                  )
                    prepare('');
                }}
              >
                Back to application guide
              </button>
              <LeaseTools task={task} source={source} initial={handoff} />
            </>
          )}
        </>
      )}
    </div>
  );
}
