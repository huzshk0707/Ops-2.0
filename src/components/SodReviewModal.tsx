import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Copy, ShieldCheck, X } from 'lucide-react';
import {
  composeSodEmailDraft,
  getSelectableSodCandidates,
  SOD_RECURRING_CONSTANTS,
  sodLineFromTask,
} from '../domain/v1Parity';
import type { PlanReviewV1 } from '../domain/v1Contracts';
import type { OpsTask, SodApprovalProof } from '../types/ops';

interface SodReviewModalProps {
  open: boolean;
  easternDay: string;
  tasks: OpsTask[];
  approvedQueueIds: string[];
  existingSodApproval: SodApprovalProof | null;
  isStagingWriteTest: boolean;
  pendingServerReview: PlanReviewV1 | null;
  busy?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onPrepareServerReview?: (params: {
    greeting: 'normal' | 'weekend';
    extras: string;
    selectedTasks: OpsTask[];
    draftText: string;
  }) => Promise<void>;
  onConfirmApprove: (params: {
    greeting: 'normal' | 'weekend';
    extras: string;
    selectedTasks: OpsTask[];
    draftText: string;
    confirmationInput: string;
  }) => Promise<void> | void;
}

export function SodReviewModal({
  open,
  easternDay,
  tasks,
  approvedQueueIds,
  existingSodApproval,
  isStagingWriteTest,
  pendingServerReview,
  busy = false,
  errorMessage = null,
  onClose,
  onPrepareServerReview,
  onConfirmApprove,
}: SodReviewModalProps) {
  const [greeting, setGreeting] = useState<'normal' | 'weekend'>('normal');
  const [extras, setExtras] = useState('');
  const [confirmationInput, setConfirmationInput] = useState('');
  const [nativeReviewedCheck, setNativeReviewedCheck] = useState(false);
  const [copied, setCopied] = useState(false);

  const [picked,choose]=useState<string[]|null>(null);
  const selectedTasks = useMemo(() => {
    const candidates = getSelectableSodCandidates(tasks);
    if(picked)return candidates.filter(t=>picked.includes(t.id));
    const queued = candidates.filter((t) => approvedQueueIds.includes(t.id));
    return queued.length > 0 ? queued.slice(0, 8) : candidates.slice(0, 5);
  }, [tasks, approvedQueueIds,picked]);

  const draft = useMemo(() => {
    const selectedLines = selectedTasks
      .map((t) => {
        try {
          return sodLineFromTask(t);
        } catch {
          return null;
        }
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    try {
      return {
        ok: true as const,
        result: composeSodEmailDraft({
          workDate: easternDay,
          greeting,
          selected: selectedLines,
          extras,
          constants: SOD_RECURRING_CONSTANTS,
        }),
        error: null,
      };
    } catch (err) {
      return {
        ok: false as const,
        result: null,
        error: err instanceof Error ? err.message : 'Unable to compose SOD draft',
      };
    }
  }, [easternDay, greeting, selectedTasks, extras]);

  if (!open) return null;

  const expectedConfirmation = pendingServerReview?.confirmation ?? `APPROVE ${easternDay}`;

  const handleCopy = async () => {
    if (!draft.result) return;
    try {
      await navigator.clipboard.writeText(draft.result.text);
    } catch {
      // Ignore restricted clipboard environments
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Reviewed Start-of-Day Plan Approval"
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/75 px-4 py-10 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="hud-panel-accent w-full max-w-2xl rounded-2xl p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-medium tracking-[0.14em] text-[#38BDF8]">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>NATIVE STAFF SOD REVIEW &amp; APPROVAL</span>
            </p>
            <h2 className="mt-1 font-display text-lg font-semibold text-slate-100">
              Review Exact Start-of-Day Plan ({easternDay})
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Preserves established SOD wording, records selected task versions, and never auto-sends emails.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close SOD review dialog"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {(errorMessage || draft.error) && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
            <span>{errorMessage || draft.error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
          <div>
            <label htmlFor="sod-greeting" className="block text-[11px] font-medium text-slate-400 mb-1">
              Greeting Style
            </label>
            <select
              id="sod-greeting"
              value={greeting}
              disabled={busy||!!pendingServerReview} onChange={(e) => {setNativeReviewedCheck(false);setGreeting(e.target.value as 'normal' | 'weekend')}}
              className="w-full rounded-lg border border-slate-700 bg-[#060A11] px-3 py-2 text-xs text-slate-100"
            >
              <option value="normal">Standard weekday (&quot;Hope you&apos;re doing well!&quot;)</option>
              <option value="weekend">Post-weekend (&quot;Hope you had a good weekend!&quot;)</option>
            </select>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#080E18] px-3 py-2 flex flex-col justify-center">
            <span className="text-[11px] text-slate-400">Prior Approved SOD ID</span>
            <span className="font-mono-tabular text-xs text-slate-200 truncate">
              {existingSodApproval?.eventId ?? 'None (first approval for date)'}
            </span>
          </div>
        </div>

        <div>
          <label htmlFor="sod-extras" className="block text-[11px] font-medium text-slate-400 mb-1">
            Additional Manual Lines (optional — format &quot;Subject: Action&quot;)
          </label>
          <textarea
            id="sod-extras"
            rows={2}
            value={extras}
            disabled={busy||!!pendingServerReview} onChange={(e) => {setNativeReviewedCheck(false);setExtras(e.target.value)}}
            placeholder="e.g., Vendor Follow-Up: Confirm plumbing ETA for Unit 2B"
            className="w-full rounded-lg border border-slate-700 bg-[#060A11] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-200">
              Exact SOD Draft ({selectedTasks.length} linked tasks · private IDs excluded)
            </span>
            <button
              type="button"
              onClick={handleCopy}
              disabled={!draft.result}
              className="inline-flex items-center gap-1 rounded border border-slate-700 px-2.5 py-1 text-[11px] text-slate-300 hover:border-[#38BDF8]/40"
            >
              <Copy className="h-3 w-3" />
              <span>{copied ? 'Copied' : 'Copy plain text'}</span>
            </button>
          </div>
          <details className="my-2 text-sm"><summary>Choose tasks for today</summary>
          {getSelectableSodCandidates(tasks).map(t=>{
            const ids=selectedTasks.map(x=>x.id), selected=ids.includes(t.id);
            return <label key={t.id} className="block py-1"><input type="checkbox" disabled={busy||!!pendingServerReview||(!selected&&ids.length>=50)} checked={selected}
              onChange={()=>{choose(selected?ids.filter(id=>id!==t.id):[...ids,t.id]);setNativeReviewedCheck(false)}}/> {t.title} · {t.status}</label>
          })}</details>
          <pre
            data-testid="sod-draft-preview"
            className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-800 bg-[#050911] p-3.5 font-mono-tabular text-xs leading-relaxed text-slate-200"
          >
            {draft.result?.text ?? 'Fix draft validation errors above to preview SOD text.'}
          </pre>
        </div>

        {isStagingWriteTest ? (
          <div className="space-y-3 rounded-xl border border-[#38BDF8]/30 bg-[#091322] p-4 text-xs">
            {!pendingServerReview ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-slate-300">
                  Step 1: Prepare &amp; lock server review token via <code className="text-[#38BDF8]">ops_morning_plan(prepare → review)</code>.
                </span>
                <button
                  type="button"
                  disabled={busy || !draft.ok || !onPrepareServerReview}
                  onClick={() =>
                    draft.result &&
                    onPrepareServerReview?.({
                      greeting,
                      extras,
                      selectedTasks,
                      draftText: draft.result.text,
                    })
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 text-xs font-semibold text-[#041320] hover:bg-[#5CC3FA] disabled:opacity-45"
                >
                  {busy ? 'Preparing Server Review…' : 'Prepare Server Review'}
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-emerald-300 font-medium">
                  Step 2: Server review ready (proposal {pendingServerReview.proposal_id} · hash{' '}
                  {pendingServerReview.content_hash.slice(0, 12)})
                </p>
                <div>
                  <label htmlFor="sod-confirmation-input" className="block text-[11px] text-slate-300 mb-1">
                    Type exact confirmation: <code className="font-mono-tabular text-[#38BDF8]">{expectedConfirmation}</code>
                  </label>
                  <input
                    id="sod-confirmation-input"
                    type="text"
                    value={confirmationInput}
                    onChange={(e) => setConfirmationInput(e.target.value)}
                    placeholder={expectedConfirmation}
                    className="w-full rounded-lg border border-slate-700 bg-[#060A11] px-3 py-2 font-mono-tabular text-xs text-slate-100"
                  />
                </div>
                <button
                  type="button"
                  disabled={busy || confirmationInput.trim() !== expectedConfirmation || !draft.result}
                  onClick={() =>
                    draft.result &&
                    void onConfirmApprove({
                      greeting,
                      extras,
                      selectedTasks,
                      draftText: draft.result.text,
                      confirmationInput: confirmationInput.trim(),
                    })
                  }
                  className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 text-xs font-semibold text-[#041320] hover:bg-[#5CC3FA] disabled:opacity-45"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{busy ? 'Approving & Verifying Head Readback…' : 'Approve SOD & Verify Head Readback'}</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <label className="flex items-start gap-2.5 rounded-lg border border-slate-800 bg-[#0A111D] p-3 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={nativeReviewedCheck}
                onChange={(e) => setNativeReviewedCheck(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#38BDF8]"
              />
              <span>
                I reviewed the exact SOD draft text and selected task versions above. Record native approval (manual email copy only).
              </span>
            </label>
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="h-10 rounded-lg border border-slate-700 px-4 text-xs font-medium text-slate-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || !nativeReviewedCheck || !draft.result}
                onClick={() =>
                  draft.result &&
                  void onConfirmApprove({
                    greeting,
                    extras,
                    selectedTasks,
                    draftText: draft.result.text,
                    confirmationInput: expectedConfirmation,
                  })
                }
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#38BDF8] px-5 text-xs font-semibold text-[#041320] hover:bg-[#5CC3FA] disabled:opacity-45"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>Approve SOD &amp; Enter Focus</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
