import { useMemo, useRef, useState } from 'react';
import { Files, FolderOpen, Download, Plus, Upload } from 'lucide-react';
import type { OpsTask } from '../types/ops';
import { addUnits, directoryItems, fictionalDirectory, type Directory } from './directory';
import {
  type Notice,
  type Batch,
  decodeBatch,
  duplicate,
  emptyBatch,
  mailingCsv,
  newNotice,
  uid,
} from './batch';
import { today } from './v1/model';
import { UnitPicker } from './UnitPicker';
import { Editor } from './Editor';
import { Review, download } from './Review';
import './studio.css';

export interface NoticeSource {
  storageKey: string;
  demo?: boolean;
  partial?: boolean;
  directory?: Directory | null;
}

const steps = ['Select units', 'Edit details', 'Review & export'];
const warning = 'Local saving unavailable. Export JSON before leaving.';
function read(key: string) {
  try {
    const stored = key && localStorage.getItem(key);
    return { batch: stored ? decodeBatch(stored, true) : emptyBatch(), stored, warning: '' };
  } catch {
    return { batch: emptyBatch(), stored: null, warning: 'Cannot open saved drafts. ' + warning };
  }
}

export function NoticeStudio({ source, boundTask }: { source: NoticeSource; boundTask: OpsTask | null }) {
  const { storageKey, demo, partial } = source;
  const directory = demo ? fictionalDirectory : source.directory;
  const items = useMemo(() => (directory && !partial ? directoryItems(directory) : []), [directory, partial]);
  const [initial] = useState(() => read(storageKey));
  const [batch, setBatch] = useState(initial.batch);
  const [step, setStep] = useState(initial.batch.selected ? 1 : 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [unsaved, setUnsaved] = useState(initial.warning);
  const [feedback, setFeedback] = useState('');
  const stored = useRef(initial.stored);
  const current = useRef(batch);
  const heading = useRef<HTMLHeadingElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const n = batch.notices.find((item) => item.id === batch.selected);
  const full = batch.notices.length >= 250;
  if (!storageKey || !directory) return <p>Reconnect to load your notice workspace.</p>;

  function go(next: number) {
    setStep(next);
    setFeedback('');
    setError('');
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: 'start' });
    });
  }
  function update(next: Batch) {
    current.current = next;
    setBatch(next);
    setError('');
    setFeedback('');
    try {
      if (localStorage.getItem(storageKey) !== stored.current) {
        setUnsaved('Saved drafts changed in another tab. Export JSON before leaving.');
        return;
      }
      const value = JSON.stringify(next);
      localStorage.setItem(storageKey, value);
      stored.current = value;
      setUnsaved('');
    } catch {
      setUnsaved(warning);
    }
  }
  function change(item: Notice) {
    update({ ...batch, notices: batch.notices.map((x) => (x.id === item.id ? item : x)) });
  }
  function add(item: Notice) {
    if (full) return setError('250 drafts reached. Export a batch first.');
    update({ ...batch, notices: [...batch.notices, item], selected: item.id });
    go(1);
  }
  function save() {
    if (!n?.street.trim() || !n.cityline.trim()) return setError('Complete both mailing lines first.');
    const old = batch.properties.find(
      (p) =>
        p.street.toLowerCase() === n.street.toLowerCase() &&
        p.cityline.toLowerCase() === n.cityline.toLowerCase(),
    );
    if (old && !confirm('Update the landlord for this saved address?')) return;
    if (!old && batch.properties.length >= 1000) return setError('Saved address limit reached.');
    const address = { id: old?.id ?? uid(), street: n.street, cityline: n.cityline, owner: n.owner };
    update({ ...batch, properties: [...batch.properties.filter((x) => x !== old), address] });
    setFeedback('Address added to the local batch.');
  }
  async function importFile(upload: File) {
    try {
      if (upload.size > 16 * 1024 * 1024) throw Error('File exceeds 16 MB.');
      const next = decodeBatch(await upload.text());
      if (!file.current || current.current !== batch)
        throw Error('Drafts changed. Review before importing again.');
      if (
        batch.notices.length &&
        !confirm(
          `Replace ${batch.notices.length} current drafts with ${next.notices.length} imported drafts? Save a JSON backup first.`,
        )
      )
        return;
      update(next);
      go(1);
    } catch (e) {
      setError('Import refused. ' + (e instanceof SyntaxError ? 'Invalid JSON.' : (e as Error).message));
    }
  }
  return (
    <fieldset className="ns" disabled={busy} aria-busy={busy}>
      <div className="ns-row">
        <div>
          <p className="ns-eyebrow">7-DAY NOTICE · PS FORM 3877</p>
          <h1 ref={heading} tabIndex={-1} id="linked-module-heading" className="font-display">
            Notices & USPS Firm Book
          </h1>
        </div>
        <details className="ns-files">
          <summary>
            <FolderOpen />
            Batch files
          </summary>
          <div className="ns-stack">
            <small className="ns-wide">
              Drafts and saved addresses stay in this browser profile. Keep exported files private. Clear the
              batch before sharing the device.
            </small>
            <button onClick={() => file.current?.click()}>
              <Upload />
              Import JSON
            </button>
            <input
              hidden
              ref={file}
              type="file"
              aria-label="Import batch file"
              accept=".json,application/json"
              onChange={(e) => {
                const selected = e.target.files?.[0];
                e.target.value = '';
                if (selected) void importFile(selected);
              }}
            />
            <button
              disabled={!n}
              onClick={() =>
                download(
                  new Blob([JSON.stringify(batch, null, 2)], { type: 'application/json' }),
                  `Oaktown_Notice_Batch_${today()}.json`,
                )
              }
            >
              <Download />
              Export JSON
            </button>
            <button
              disabled={!n}
              onClick={() => {
                if (confirm('Download the draft mailing list? Keep recipient details private.'))
                  download(
                    new Blob([mailingCsv(batch)], { type: 'text/csv' }),
                    `Oaktown_Notice_Mailing_List_DRAFT_${today()}.csv`,
                  );
              }}
            >
              <Files />
              Mailing list CSV
            </button>
            <button
              disabled={!n}
              onClick={() => {
                if (!confirm('Clear all local drafts and saved addresses? Export JSON first.')) return;
                update(emptyBatch());
                go(0);
              }}
            >
              Clear batch
            </button>
          </div>
        </details>
      </div>
      <nav aria-label="Notice preparation">
        {steps.map((label, i) => (
          <button
            key={label}
            aria-current={i === step ? 'step' : undefined}
            disabled={!n && i > 0}
            onClick={() => go(i)}
          >
            <span>0{i + 1}</span>
            {label}
          </button>
        ))}
      </nav>
      <div className="ns-row">
        {n && (
          <div className="ns-actions">
            <select
              aria-label="Selected draft"
              value={n.id}
              onChange={(e) => update({ ...batch, selected: e.target.value })}
            >
              {batch.notices.map((notice, i) => (
                <option key={notice.id} value={notice.id}>
                  {i + 1} / {batch.notices.length} · {notice.street || 'Untitled draft'}
                </option>
              ))}
            </select>
            <button disabled={full} onClick={() => add(newNotice())}>
              <Plus />
              New
            </button>
          </div>
        )}
        <small role="status">
          {feedback || (n && !unsaved ? 'Saved on this browser · ' : '')}
          {demo ? 'Fictional demo' : 'Staging snapshot'} · No sending
        </small>
      </div>
      {unsaved && <p role="alert">{unsaved}</p>}
      {error && <p role="alert">{error}</p>}
      {step === 0 && (
        <>
          {partial && <p role="alert">Partial snapshot. Refresh the workspace before selecting units.</p>}
          <UnitPicker
            items={items}
            linkedId={boundTask?.unitId ?? undefined}
            manual={() => add(newNotice())}
            add={(units) => {
              try {
                update(addUnits(batch, units));
                go(1);
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          />
        </>
      )}
      {n && step === 1 && (
        <>
          {batch.properties.length > 0 && (
            <select
              aria-label="Use saved mailing address"
              value=""
              onChange={(e) => {
                const p = batch.properties.find((p) => p.id === e.target.value);
                if (!p || !confirm('Replace mailing lines and landlord? Recheck the recipient and balance.'))
                  return;
                change({
                  ...n,
                  street: p.street,
                  cityline: p.cityline,
                  owner: p.owner,
                  sourcePropertyId: undefined,
                });
              }}
            >
              <option value="">Use saved mailing address…</option>
              {batch.properties.map((p) => (
                <option value={p.id} key={p.id}>
                  {p.street}, {p.cityline}
                </option>
              ))}
            </select>
          )}
          <Editor
            key={n.id}
            notice={n}
            change={(patch) => change({ ...n, ...patch })}
            clone={() => add(duplicate(n))}
            canDuplicate={!full}
            review={() => go(2)}
            save={save}
            remove={() => {
              if (!confirm('Remove this draft from the batch?')) return;
              const notices = batch.notices.filter((x) => x !== n);
              update({ ...batch, notices, selected: notices[0]?.id ?? '' });
              go(notices.length ? 1 : 0);
            }}
          />
        </>
      )}
      {n && step === 2 && (
        <Review
          batch={batch}
          n={n}
          directory={directory}
          change={change}
          edit={(item) => {
            update({ ...batch, selected: item.id });
            go(1);
          }}
          busy={busy}
          setBusy={setBusy}
        />
      )}
    </fieldset>
  );
}
