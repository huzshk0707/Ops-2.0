import {ProposalReview} from './ProposalReview';
import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, FilePlus2, ShieldCheck, X } from 'lucide-react';
import { validateTaskIntakeProposal } from '../domain/v1Contracts';
import { generateSafeBatchRef } from '../services/v1WriteTransport';
import type { OpsTask, PriorityLevel, WaitingParty } from '../types/ops';

export interface IntakeCaptureSubmission {
  requestRef: string;
  title: string;
  nextAction: string | null;
  priorityLevel: PriorityLevel;
  assignedLabel: string | null;
  dueDate: string | null;
  followUpDate: string | null;
  waitingOn: WaitingParty | null;
  blockedReason: string | null;
  sourceKind: 'text' | 'email' | 'voice' | 'image';
  sourceLabel: string;
  evidenceExcerpt: string;
  propertyLabel: string | null;
  unitLabel: string | null;
}

interface IntakeReviewModalProps {
  native?:boolean;
  saveProposal:(row:import('../tools/proposals').Proposal)=>Promise<string>;
  reminder?:string;
  open: boolean;
  easternDay: string;
  existingTasks: OpsTask[];
  isStagingWriteTest: boolean;
  busy?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onSubmitReviewedIntake: (submission: IntakeCaptureSubmission) => Promise<void> | void;
}

export function IntakeReviewModal({
  native,saveProposal, reminder="",open,
  easternDay,
  existingTasks,
  isStagingWriteTest,
  busy = false,
  errorMessage = null,
  onClose,
  onSubmitReviewedIntake,
}: IntakeReviewModalProps) {
  const [batch, toggleBatch]=useState(false);
  const [requestRef, setRequestRef] = useState(() => generateSafeBatchRef('intake'));
  const [sourceKind, setSourceKind] = useState<'text' | 'email' | 'voice' | 'image'>('text');
  const [sourceLabel, setSourceLabel] = useState(reminder?'Monthly reminder':'Manual staff intake note');
  const [evidenceExcerpt, setEvidenceExcerpt] = useState(reminder);
  const [title, setTitle] = useState(reminder);
  const [nextAction, setNextAction] = useState('');
  const [priorityLevel, setPriorityLevel] = useState<PriorityLevel>(2);
  const [assignedLabel, setAssignedLabel] = useState('Huzy');
  const [propertyLabel, setPropertyLabel] = useState('');
  const [unitLabel, setUnitLabel] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [waitingOn, setWaitingOn] = useState<'' | WaitingParty>('');
  const [blockedReason, setBlockedReason] = useState('');
  const [reviewedConfirm, setReviewedConfirm] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const validationPreview = useMemo(() => {
    if (!title.trim() || !sourceLabel.trim() || !evidenceExcerpt.trim()) {
      return { valid: false as const, error: null, duplicates: [] as string[], missing: [] as string[] };
    }
    try {
      const checked = validateTaskIntakeProposal(
        {
          requestRef,
          title,
          sourceLabel,
          sourceNote: evidenceExcerpt,
          nextAction: nextAction.trim() || null,
          priorityLevel,
          dueSchedule: dueDate
            ? { date: dueDate, time: null, timezone: 'America/New_York', original_text: dueDate }
            : null,
          followUpSchedule: followUpDate
            ? { date: followUpDate, time: null, timezone: 'America/New_York', original_text: followUpDate }
            : null,
          waitingOn: waitingOn || null,
          blockedReason: blockedReason.trim() || null,
        },
        existingTasks,
      );
      return {
        valid: true as const,
        error: null,
        duplicates: checked.duplicateOfTaskIds,
        missing: checked.missingExplicitFields,
      };
    } catch (err) {
      return {
        valid: false as const,
        error: err instanceof Error ? err.message : 'Invalid intake proposal',
        duplicates: [] as string[],
        missing: [] as string[],
      };
    }
  }, [
    requestRef,
    title,
    sourceLabel,
    evidenceExcerpt,
    nextAction,
    priorityLevel,
    dueDate,
    followUpDate,
    waitingOn,
    blockedReason,
    existingTasks,
  ]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!reviewedConfirm) {
      setLocalError('Confirm that you reviewed the exact task fields and source evidence before saving.');
      return;
    }
    if (!validationPreview.valid) {
      setLocalError(validationPreview.error ?? 'Complete required title, source label, and evidence excerpt.');
      return;
    }

    await onSubmitReviewedIntake({
      requestRef,
      title: title.trim(),
      nextAction: nextAction.trim() || null,
      priorityLevel,
      assignedLabel: assignedLabel.trim() || null,
      dueDate: dueDate || null,
      followUpDate: followUpDate || null,
      waitingOn: waitingOn || null,
      blockedReason: blockedReason.trim() || null,
      sourceKind,
      sourceLabel: sourceLabel.trim(),
      evidenceExcerpt: evidenceExcerpt.trim(),
      propertyLabel: propertyLabel.trim() || null,
      unitLabel: unitLabel.trim() || null,
    });

    // A successful save closes the dialog. Preserve the exact draft/ref on rejection.
    if(isStagingWriteTest){setReviewedConfirm(false);return;}
    // Reset for next capture
    setRequestRef(generateSafeBatchRef('intake'));
    setTitle('');
    setNextAction('');
    setEvidenceExcerpt('');
    setPropertyLabel('');
    setUnitLabel('');
    setDueDate('');
    setFollowUpDate('');
    setWaitingOn('');
    setBlockedReason('');
    setReviewedConfirm(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Reviewed Task Capture and Intake"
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
              <FilePlus2 className="h-3.5 w-3.5" />
              <span>REVIEWED TASK CAPTURE &amp; INTAKE</span>
            </p>
            <h2 className="mt-1 font-display text-lg font-semibold text-slate-100">
              Review &amp; Save New Operational Task
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Manual review only (zero automated Gmail intake). Unconfirmed dates, properties, or balances remain blank.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close capture intake dialog"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <button type="button" className="text-sm text-sky-300" disabled={busy} onClick={()=>toggleBatch(!batch)}>{batch?'Back to single task':'Review ChatGPT proposals'}</button>
        <div hidden={!batch}><ProposalReview native={native} tasks={existingTasks} day={easternDay} save={saveProposal}/></div>
        <div hidden={batch}>
        {(localError || errorMessage || validationPreview.error) && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
            <span>{localError || errorMessage || validationPreview.error}</span>
          </div>
        )}

        <form onChangeCapture={()=>setReviewedConfirm(false)} onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="intake-source-kind" className="block text-[11px] font-medium text-slate-400 mb-1">
                Source Channel
              </label>
              <select
                id="intake-source-kind"
                value={sourceKind}
                onChange={(e) => setSourceKind(e.target.value as 'text' | 'email' | 'voice' | 'image')}
                className="w-full rounded-lg border border-slate-700 bg-[#060A11] px-3 py-2 text-xs text-slate-100 focus:border-[#38BDF8] focus:outline-none"
              >
                <option value="text">Manual text / SMS</option>
                <option value="email">Pasted email excerpt</option>
                <option value="voice">Call / voice note</option>
                <option value="image">Image / photo note</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="intake-source-label" className="block text-[11px] font-medium text-slate-400 mb-1">
                Source Attribution Label *
              </label>
              <input
                id="intake-source-label"
                type="text"
                required
                value={sourceLabel}
                onChange={(e) => setSourceLabel(e.target.value)}
                placeholder="e.g., Text from Garry · 10:15 PM IST"
                className="w-full rounded-lg border border-slate-700 bg-[#060A11] px-3 py-2 text-xs text-slate-100 focus:border-[#38BDF8] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="intake-evidence" className="block text-[11px] font-medium text-slate-400 mb-1">
              Verbatim Source Evidence Excerpt *
            </label>
            <textarea
              id="intake-evidence"
              required
              rows={2}
              value={evidenceExcerpt}
              onChange={(e) => setEvidenceExcerpt(e.target.value)}
              placeholder="Paste the exact message, call note, or instruction that justifies this task…"
              className="w-full rounded-lg border border-slate-700 bg-[#060A11] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#38BDF8] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="intake-title" className="block text-[11px] font-medium text-slate-400 mb-1">
                Task Title * (max 200 chars)
              </label>
              <input
                id="intake-title"
                type="text"
                required
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Concise operational task title"
                className="w-full rounded-lg border border-slate-700 bg-[#060A11] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#38BDF8] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="intake-priority" className="block text-[11px] font-medium text-slate-400 mb-1">
                Priority Level
              </label>
              <select
                id="intake-priority"
                value={priorityLevel}
                onChange={(e) => setPriorityLevel(Number(e.target.value) as PriorityLevel)}
                className="w-full rounded-lg border border-slate-700 bg-[#060A11] px-3 py-2 text-sm text-slate-100 focus:border-[#38BDF8] focus:outline-none"
              >
                <option value={1}>Level 1 (Urgent)</option>
                <option value={2}>Level 2 (High)</option>
                <option value={3}>Level 3 (Normal)</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="intake-next-action" className="block text-[11px] font-medium text-slate-400 mb-1">
              Concrete Next Action
            </label>
            <input
              id="intake-next-action"
              type="text"
              maxLength={1000}
              value={nextAction}
              onChange={(e) => setNextAction(e.target.value)}
              placeholder="Leave blank if unconfirmed — never guessed"
              className="w-full rounded-lg border border-slate-700 bg-[#060A11] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#38BDF8] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="intake-property" className="block text-[11px] font-medium text-slate-400 mb-1">
                Property (blank if unknown)
              </label>
              <input
                id="intake-property"
                type="text"
                value={propertyLabel}
                onChange={(e) => setPropertyLabel(e.target.value)}
                placeholder="e.g., 412 Elmwood Ave"
                className="w-full rounded-lg border border-slate-700 bg-[#060A11] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#38BDF8] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="intake-unit" className="block text-[11px] font-medium text-slate-400 mb-1">
                Unit (blank if unknown)
              </label>
              <input
                id="intake-unit"
                type="text"
                value={unitLabel}
                onChange={(e) => setUnitLabel(e.target.value)}
                placeholder="e.g., Unit 2B"
                className="w-full rounded-lg border border-slate-700 bg-[#060A11] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#38BDF8] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="intake-assignee" className="block text-[11px] font-medium text-slate-400 mb-1">
                Assigned Label
              </label>
              <input
                id="intake-assignee"
                type="text"
                maxLength={120}
                value={assignedLabel}
                onChange={(e) => setAssignedLabel(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#060A11] px-3 py-2 text-xs text-slate-100 focus:border-[#38BDF8] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="intake-due" className="block text-[11px] font-medium text-slate-400 mb-1">
                Due Date (Eastern)
              </label>
              <input
                id="intake-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#060A11] px-3 py-2 text-xs text-slate-100 focus:border-[#38BDF8] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="intake-followup" className="block text-[11px] font-medium text-slate-400 mb-1">
                Follow-Up Date (Eastern)
              </label>
              <input
                id="intake-followup"
                type="date"
                value={followUpDate}
                onChange={(e) => setFollowUpDate(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#060A11] px-3 py-2 text-xs text-slate-100 focus:border-[#38BDF8] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="intake-waiting" className="block text-[11px] font-medium text-slate-400 mb-1">
                Waiting On (optional)
              </label>
              <select
                id="intake-waiting"
                value={waitingOn}
                onChange={(e) => setWaitingOn(e.target.value as '' | WaitingParty)}
                className="w-full rounded-lg border border-slate-700 bg-[#060A11] px-3 py-2 text-xs text-slate-100 focus:border-[#38BDF8] focus:outline-none"
              >
                <option value="">None (Actionable)</option>
                <option value="Leslie">Leslie</option>
                <option value="Garry">Garry</option>
                <option value="Tenant">Tenant</option>
                <option value="Vendor">Vendor</option>
              </select>
            </div>
          </div>

          {waitingOn && (
            <div>
              <label htmlFor="intake-blocked-reason" className="block text-[11px] font-medium text-amber-300 mb-1">
                Explicit Waiting / Dependency Reason *
              </label>
              <input
                id="intake-blocked-reason"
                type="text"
                required
                value={blockedReason}
                onChange={(e) => setBlockedReason(e.target.value)}
                placeholder={`Why is this waiting on ${waitingOn}?`}
                className="w-full rounded-lg border border-amber-500/40 bg-[#060A11] px-3 py-2 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
              />
            </div>
          )}

          {/* Duplicate & Missing-Field Review Summary */}
          <div className="rounded-xl border border-slate-800 bg-[#080E18] p-3.5 text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-slate-300">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <ShieldCheck className="h-3.5 w-3.5 text-[#38BDF8]" />
                Immutable Batch Ref: <code className="font-mono-tabular text-slate-200">{requestRef}</code>
              </span>
              <span className="font-mono-tabular text-[11px] text-slate-400">
                Work Date (ET): {easternDay} · {isStagingWriteTest ? 'ops_task_intake(save)' : 'Local Demo Review'}
              </span>
            </div>
            {validationPreview.duplicates.length > 0 && (
              <p className="text-amber-300">
                Duplicate check: matches {validationPreview.duplicates.length} open task(s) with the same title. Verify before creating another record.
              </p>
            )}
            {validationPreview.missing.length > 0 && (
              <p className="text-slate-400">
                Unconfirmed fields left blank: {validationPreview.missing.join(', ')}.
              </p>
            )}
          </div>

          <label className="flex items-start gap-2.5 rounded-lg border border-slate-800 bg-[#0A111D] p-3 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={reviewedConfirm}
              onChange={(e) => setReviewedConfirm(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#38BDF8]"
            />
            <span>
              I reviewed the exact task fields and verbatim source evidence above. Save this task without inventing missing details.
            </span>
          </label>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-800/80 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-lg border border-slate-700 px-4 text-xs font-medium text-slate-300 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !reviewedConfirm || !validationPreview.valid}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 text-xs font-semibold text-[#041320] hover:bg-[#5CC3FA] disabled:opacity-45"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{busy ? 'Saving & Verifying Readback…' : 'Confirm & Save Reviewed Task'}</span>
            </button>
          </div>
        </form></div>
      </div>
    </div>
  );
}
