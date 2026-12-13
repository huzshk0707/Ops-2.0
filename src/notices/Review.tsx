import { useLayoutEffect, useRef, useState } from 'react';
import { Download, Printer, Copy, ArrowLeft } from 'lucide-react';
import { defaultNoticeOwner, safeFirmSender, safePropertyFilename } from './v1/batch';
import { today, money } from './v1/model';
import { issues, firmIssue, firmFields, total, type Notice, type Batch } from './batch';
import { emailLookup, type Directory } from './directory';

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

const modes = { single: 'Notice', batch: 'Batch ZIP', firm: 'Firm Book', message: 'Tenant message' };
type Mode = keyof typeof modes;
interface Renderer {
  preview: (notices: Notice[], mode: Mode) => { count: number; message: string; overflow: number };
  createNoticePdf: (n: Notice) => Promise<Blob>;
  createFirmPdf: () => Promise<Blob>;
  createBatchZip: (notices: Notice[], progress: (i: number) => void) => Promise<Blob>;
}
function CopyControl({ label, value }: { label: string; value: string }) {
  const [status, setStatus] = useState('');
  return (
    <>
      <button
        disabled={!value}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setStatus('Copied');
          } catch {
            setStatus('Clipboard unavailable. Select the text and copy manually.');
          }
        }}
      >
        <Copy />
        {label}
      </button>
      {status && <small role="status">{status}</small>}
    </>
  );
}

export function Review({
  batch,
  n,
  directory,
  change,
  edit,
  busy,
  setBusy,
}: {
  batch: Batch;
  n: Notice;
  directory: Directory;
  change: (n: Notice) => void;
  edit: (n: Notice) => void;
  busy: boolean;
  setBusy: (v: boolean) => void;
}) {
  const [mode, setMode] = useState<Mode>('single');
  const [renderer, setRenderer] = useState<Renderer>();
  const frame = useRef<HTMLIFrameElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(false);
  const [status, setStatus] = useState('');
  const [preview, setPreview] = useState<ReturnType<Renderer['preview']>>();
  const [failure, setFailure] = useState('');
  const exporting = useRef(false);
  const firm = mode === 'firm',
    all = firm || mode === 'batch';
  const targets = all ? batch.notices : [n];
  const invalid = targets.find((item) => (firm ? firmIssue(item) : Object.keys(issues(item)).length));
  const missing = firm && invalid ? firmIssue(invalid) : undefined;
  const email = emailLookup(directory, n.sourcePropertyId, n.tenant);
  const pageWidth = firm ? 1056 : 816;
  const scale = zoom ? 1 : Math.min(1, width / pageWidth);
  useLayoutEffect(() => {
    if (!viewport.current) return;
    const observer = new ResizeObserver((entries) => setWidth(entries[0].contentRect.width));
    observer.observe(viewport.current);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    setStatus('');
    if (!renderer) return;
    try {
      setPreview(renderer.preview(mode === 'batch' || mode === 'firm' ? batch.notices : [n], mode));
      setFailure('');
    } catch {
      setPreview(undefined);
      setFailure('Could not prepare pages. Reopen review to try again.');
    }
  }, [batch, mode, renderer, n]);
  async function generate(print = false) {
    if (preview?.overflow || invalid || !renderer || !preview || exporting.current || busy || failure) return;
    if (
      !confirm(
        firm
          ? 'Verify every Firm Book recipient and sender address. This PDF does not prove mailing or USPS acceptance. Continue?'
          : 'Verify names, addresses, landlord, dates, itemized amounts and applicable notice wording. Confirm that delivery supports the USPS Certified Mail statement. Continue?',
      )
    )
      return;
    if (print) {
      frame.current?.contentWindow?.print();
      return;
    }
    exporting.current = true;
    setBusy(true);
    setStatus('Preparing download…');
    try {
      const file = firm
        ? await renderer.createFirmPdf()
        : all
          ? await renderer.createBatchZip(targets, (i) => setStatus(`Preparing ${i} of ${targets.length}…`))
          : await renderer.createNoticePdf(n);
      if (!frame.current) return;
      const name = firm
        ? `Oaktown_Firm_Book_${today()}.pdf`
        : all
          ? `Oaktown_7_Day_Notices_${today()}.zip`
          : safePropertyFilename(n) + '.pdf';
      download(file, name);
      setStatus(`Download prepared · ${name}`);
    } catch {
      setStatus('Download failed. Reopen review and verify the document before retrying.');
    } finally {
      exporting.current = false;
      setBusy(false);
    }
  }
  const disabled = !!preview?.overflow || !!invalid || !preview || !renderer || !!failure || busy;
  return (
    <div className="ns-stack">
      <div className="ns-actions">
        {(Object.keys(modes) as Mode[]).map((m) => (
          <button
            key={m}
            aria-pressed={m === mode}
            onClick={() => {
              setMode(m);
              setZoom(false);
            }}
          >
            {modes[m]}
          </button>
        ))}
      </div>
      <div className="ns-layout">
        <div className="hud-panel ns-box" ref={viewport}>
          <div className="ns-row">
            <h2>{firm ? 'PS Form 3877' : mode === 'message' ? 'Tenant message' : '7-day notice'}</h2>
            {mode !== 'message' && (
              <button className="ns-link" onClick={() => setZoom(!zoom)}>
                {zoom ? 'Fit width' : 'Actual size'}
              </button>
            )}
          </div>
          {failure && <p role="alert">{failure}</p>}
          {!!preview?.overflow && (
            <p role="alert">
              Page {preview.overflow} has text outside the printable area. Review the entry before
              downloading.
            </p>
          )}
          {mode === 'message' && (
            <>
              <strong>
                {n.tenant} · {n.street}
              </strong>
              <textarea
                aria-label="Message from selected notice"
                readOnly
                rows={16}
                value={invalid ? '' : (preview?.message ?? '')}
              />
            </>
          )}
          <div className="ns-pages" hidden={mode === 'message'}>
            <div
              style={{ width: pageWidth * scale, height: (firm ? 816 : 1056) * scale, overflow: 'hidden' }}
            >
              <iframe
                title="Document preview"
                ref={frame}
                src={import.meta.env.BASE_URL + 'notices/renderer.html'}
                style={{
                  width: pageWidth,
                  height: firm ? 816 : 1056,
                  transform: `scale(${scale})`,
                  transformOrigin: 'top left',
                }}
                onLoad={() => {
                  const api = (frame.current?.contentWindow as Window & { noticeRenderer?: Renderer })
                    ?.noticeRenderer;
                  if (api) setRenderer(api);
                  else setFailure('Preview unavailable. Reopen review.');
                }}
              />
            </div>
          </div>
          {mode !== 'message' && (
            <small>
              {preview?.count ?? 0} page(s) · US Letter {firm ? 'landscape' : 'portrait'} · Scroll inside the
              preview
            </small>
          )}
        </div>
        <div className="hud-panel ns-box">
          <h2>
            {all ? `${targets.length} ${firm ? 'mailing entries' : 'notices'}` : n.street || 'Selected draft'}
          </h2>
          {all ? (
            <ol className="ns-list">
              {targets.map((item, i) => (
                <li key={item.id}>
                  <button className="ns-link" onClick={() => edit(item)}>
                    {i + 1}. {item.street || 'Missing street'}
                  </button>
                  <small>
                    {item.tenant || 'Name needed'} ·{' '}
                    {firm ? safeFirmSender(item) || 'Sender needed' : money(total(item))}
                  </small>
                </li>
              ))}
            </ol>
          ) : (
            <p>
              {n.tenant} · {money(total(n))} due
            </p>
          )}
          {missing && invalid ? (
            <form
              className="ns-stack"
              key={invalid.id + missing}
              onSubmit={(e) => {
                e.preventDefault();
                const input = e.currentTarget.elements.namedItem('correction') as HTMLInputElement;
                const next = { ...invalid, [missing]: input.value };
                if (firmIssue(next) === missing) {
                  input.setCustomValidity('Enter a verified value.');
                  input.reportValidity();
                  return;
                }
                change(next);
              }}
            >
              <p role="alert">
                Entry {batch.notices.indexOf(invalid) + 1} of {targets.length} ·{' '}
                {invalid.street || 'Missing street'}
              </p>
              <label>
                {firmFields[missing]}
                <input
                  name="correction"
                  required
                  autoFocus
                  maxLength={2000}
                  onInput={(e) => e.currentTarget.setCustomValidity('')}
                  defaultValue={missing === 'firmSender' ? safeFirmSender({ owner: defaultNoticeOwner }) : ''}
                />
              </label>
              {missing === 'firmSender' && <small>Verify the sender for PO Box 7, Hillview, KY 40129.</small>}
              <button type="submit">
                {missing === 'firmSender' ? 'Confirm sender and continue' : 'Apply and continue'}
              </button>
            </form>
          ) : (
            invalid && (
              <p role="alert">
                Draft {batch.notices.indexOf(invalid) + 1} · {Object.values(issues(invalid))[0]}
              </p>
            )
          )}
          {mode === 'message' ? (
            <>
              <CopyControl
                key={n.id + 'body'}
                label="Copy message"
                value={disabled ? '' : (preview?.message ?? '')}
              />
              <small>{email.message}</small>
              {email.emails.length > 0 && <p>{email.emails.join('; ')}</p>}
              <CopyControl
                key={n.id + 'mail'}
                label="Copy tenant email"
                value={invalid ? '' : email.emails.join('; ')}
              />
            </>
          ) : (
            <>
              <button disabled={disabled} className="ns-primary" onClick={() => generate()}>
                <Download />
                {firm ? 'Download Firm Book PDF' : all ? 'Download batch ZIP' : 'Download property PDF'}
              </button>
              {!firm && (
                <button disabled={disabled} onClick={() => generate(true)}>
                  <Printer />
                  {all ? 'Print batch' : 'Print current'}
                </button>
              )}
            </>
          )}
          <button onClick={() => edit(invalid ?? n)}>
            <ArrowLeft />
            Edit {invalid ? 'flagged' : 'selected'} draft
          </button>
          <small role="status">{status || 'Local preparation only. Nothing is sent or filed.'}</small>
        </div>
      </div>
    </div>
  );
}
