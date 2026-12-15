import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  CheckCircle2,
  ClipboardList,
  Clock,
  Edit3,
  History,
  ShieldCheck,
  X,
} from 'lucide-react';
import { planArchiveOrRestoreTask, planTaskEdit } from '../domain/v1Contracts';
import type {
  AuditEventRecord,
  OpsTask,
  PriorityLevel,
  TaskStatus,
  WaitingParty,
  WorkActivityEvent,
} from '../types/ops';
import type { V1TaskUpdatePatchInput } from '../services/v1WriteTransport';

type DrawerTab = 'edit' | 'work' | 'history';

export interface RecordWorkSubmission {
  taskId: string;
  performer: string;
  workDate: string;
  summary: string;
  minutes: number | null;
  durationBasis: WorkActivityEvent['durationBasis'];
  evidenceExcerpt: string;
}

interface TaskInspectorDrawerProps {
  open: boolean;
  initialTab?: DrawerTab;
  task: OpsTask | null;
  easternDay: string;
  activities: WorkActivityEvent[];
  auditEvents: AuditEventRecord[];
  isReadOnly: boolean;
  native?: boolean;verifiedPerformer?:string|null;
  isStagingWriteTest: boolean;
  busy?: boolean;
  statusBanner?: { kind: 'success' | 'error' | 'warning'; text: string } | null;
  onClose: () => void;
  onSaveEdit: (task: OpsTask, patch: V1TaskUpdatePatchInput) => Promise<void> | void;
  onRecordWork: (submission: RecordWorkSubmission) => Promise<void> | void;
  onArchiveOrRestore: (task: OpsTask, action: 'archive' | 'restore', reason: string) => Promise<void> | void;
}

export function TaskInspectorDrawer({
  open,
  initialTab = 'edit',
  task,
  easternDay,
  activities,
  auditEvents,
  isReadOnly,
  native,verifiedPerformer,
  isStagingWriteTest,
  busy = false,
  statusBanner = null,
  onClose,
  onSaveEdit,
  onRecordWork,
  onArchiveOrRestore,
}: TaskInspectorDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>(initialTab);

  // Edit state
  const [title, setTitle] = useState('');
  const [status, setStatus] = useState<TaskStatus>('pending');
  const [priorityLevel, setPriorityLevel] = useState<PriorityLevel>(2);
  const [assignedLabel, setAssignedLabel] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [nextAction, setNextAction] = useState('');
  const [notes, setNotes] = useState('');
  const [waitingOn, setWaitingOn] = useState<'' | WaitingParty>('');
  const [blockedReason, setBlockedReason] = useState('');
  const [editConfirm, setEditConfirm] = useState(false);

  // Record work state
  const [performer, setPerformer] = useState(native?verifiedPerformer??'':'Huzy');
  const [workDate, setWorkDate] = useState(easternDay);
  const [durationBasis, setDurationBasis] = useState<WorkActivityEvent['durationBasis']>('reported');
  const [minutesInput, setMinutesInput] = useState('15');
  const [workSummary, setWorkSummary] = useState('');
  const [workEvidence, setWorkEvidence] = useState('');

  // Archive / Restore state
  const [archiveReason, setArchiveReason] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, task?.id]);

  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setStatus(task.status);
    setPriorityLevel(task.priorityLevel);
    setAssignedLabel(task.assignedLabel ?? '');
    setDueDate(task.dueDate ?? '');
    setFollowUpDate(task.followUpDate ?? '');
    setNextAction(task.nextAction);
    setNotes(task.notes ?? '');
    setWaitingOn(task.waitingOn ?? '');
    setBlockedReason(task.blockedReason ?? '');
    setEditConfirm(false);
    setWorkDate(easternDay);
    setArchiveReason('');
    setLocalError(null);
  }, [task, easternDay]);

  const plannedEdit = useMemo(() => {
    if (!task || task.archived) return { ok: false as const, plan: null, error: null };
    try {
      const plan = planTaskEdit(task, {
        title,
        status,
        priorityLevel,
        nextAction,
        dueDate: dueDate || null,
        followUpDate: followUpDate || null,
        waitingOn: waitingOn || null,
        blockedReason: blockedReason || null,
      });
      return { ok: true as const, plan, error: null };
    } catch (err) {
      return {
        ok: false as const,
        plan: null,
        error: err instanceof Error ? err.message : 'Unable to plan task edit',
      };
    }
  }, [task, title, status, priorityLevel, nextAction, dueDate, followUpDate, waitingOn, blockedReason]);

  const hasNonCoreDiff = useMemo(() => {
    if (!task) return false;
    return (
      (assignedLabel.trim() || null) !== (task.assignedLabel ?? null) ||
      (notes.trim() || null) !== (task.notes ?? null)
    );
  }, [task, assignedLabel, notes]);

  const taskActivities = useMemo(
    () => (task ? activities.filter((a) => a.taskId === task.id) : []),
    [activities, task],
  );
  const taskAuditEvents = useMemo(
    () => (task ? auditEvents.filter((e) => e.entityId === task.id) : []),
    [auditEvents, task],
  );

  if (!open || !task) return null;

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (isReadOnly) {
      setLocalError('Read-only mode blocks task edits.');
      return;
    }
    if (task.archived) {
      setLocalError('Restore this archived task before editing.');
      return;
    }
    if (!plannedEdit.ok && !hasNonCoreDiff) {
      setLocalError(plannedEdit.error ?? 'Change at least one field before saving.');
      return;
    }
    if (!editConfirm) {
      setLocalError('Confirm that you reviewed the field diff before saving.');
      return;
    }
    await onSaveEdit(task, {
      title: title.trim(),
      status,
      priorityLevel,
      assignedLabel: assignedLabel.trim() || null,
      dueDate: dueDate || null,
      followUpDate: followUpDate || null,
      nextAction: nextAction.trim() || null,
      notes: notes.trim() || null,
    });
  };

  const handleWorkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (isReadOnly) {
      setLocalError('Read-only mode blocks recording work.');
      return;
    }
    if (task.archived) {
      setLocalError('Restore this archived task before recording work.');
      return;
    }
    if (!workSummary.trim()) {
      setLocalError('Describe the work performed before saving.');
      return;
    }
    const parsedMinutes =
      durationBasis === 'not_provided' ? null : Number.parseFloat(minutesInput);
    if (
      durationBasis !== 'not_provided' &&
      (parsedMinutes === null || !Number.isFinite(parsedMinutes) || parsedMinutes < 0 || parsedMinutes > 1440)
    ) {
      setLocalError('Enter a valid duration between 0 and 1,440 minutes, or choose "Duration not provided".');
      return;
    }
    await onRecordWork({
      taskId: task.id,
      performer,
      workDate,
      summary: workSummary.trim(),
      minutes: parsedMinutes,
      durationBasis,
      evidenceExcerpt: workEvidence.trim() || workSummary.trim(),
    });
    setWorkSummary('');
    setWorkEvidence('');
  };

  const handleArchiveAction = async () => {
    setLocalError(null);
    if (isReadOnly) {
      setLocalError('Read-only mode blocks archive/restore.');
      return;
    }
    const action: 'archive' | 'restore' = task.archived ? 'restore' : 'archive';
    try {
      planArchiveOrRestoreTask(task, action, archiveReason);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Provide a review reason first.');
      return;
    }
    await onArchiveOrRestore(task, action, archiveReason.trim());
    setArchiveReason('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Reviewed Task Inspector"
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-xl flex-col border-l border-slate-800 bg-[#070C14] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 px-6 py-4">
          <div className="min-w-0">
            <p className="font-mono-tabular text-[11px] text-[#38BDF8]">
              {task.code} · {task.archived ? 'ARCHIVED (STATUS PRESERVED)' : task.status.toUpperCase()} · v{task.updatedAt}
            </p>
            <h2 className="mt-0.5 truncate font-display text-base font-semibold text-slate-100">
              {task.title}
              {native&&<small className="block break-all">{task.sourceNote}</small>}
            </h2>
            <p className="text-[11px] text-slate-400">
              {[task.propertyLabel, task.unitLabel].filter(Boolean).join(' ') || 'Property unlinked'} ·{' '}
              {isStagingWriteTest ? 'Staging Write-Test (Readback Verified)' : isReadOnly ? (native ? 'Private · Read-only' : 'Staging Read-Only') : native?'Private · Reviewed edits':'Synthetic Demo'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close task inspector"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sub-Navigation */}
        <div className="flex items-center gap-1 border-b border-slate-800 px-6 py-2.5 text-xs">
          {(
            [
              { id: 'edit', label: 'Edit Details', icon: Edit3 },
              { id: 'work', label: 'Record Work', icon: Clock },
              { id: 'history', label: `History & ${task.archived ? 'Restore' : 'Archive'}`, icon: History },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setLocalError(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors ${
                  tab === item.id
                    ? 'bg-[#38BDF8]/16 text-slate-100 ring-1 ring-[#38BDF8]/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {statusBanner && (
            <div
              role="status"
              className={`rounded-lg border p-3 text-xs ${
                statusBanner.kind === 'success'
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                  : statusBanner.kind === 'warning'
                    ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                    : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
              }`}
            >
              {statusBanner.text}
            </div>
          )}

          {localError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
              <span>{localError}</span>
            </div>
          )}

          {tab === 'edit' && (
            <form onSubmit={handleEditSubmit} className="space-y-4">
              {task.archived && (
                <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200">
                  This task is archived. Switch to <strong>History &amp; Restore</strong> to restore it before editing.
                </div>
              )}

              <div>
                <label htmlFor="edit-task-title" className="block text-[11px] font-medium text-slate-400 mb-1">
                  Task Title *
                </label>
                <input
                  id="edit-task-title"
                  type="text"
                  maxLength={200}
                  disabled={Boolean(task.archived) || isReadOnly}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#0A111D] px-3 py-2 text-sm text-slate-100 focus:border-[#38BDF8] focus:outline-none disabled:opacity-55"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-task-status" className="block text-[11px] font-medium text-slate-400 mb-1">
                    Status
                  </label>
                  <select
                    id="edit-task-status"
                    disabled={Boolean(task.archived) || isReadOnly}
                    value={status}
                    onChange={(e) => setStatus(e.target.value as TaskStatus)}
                    className="w-full rounded-lg border border-slate-700 bg-[#0A111D] px-3 py-2 text-xs text-slate-100 focus:border-[#38BDF8] focus:outline-none disabled:opacity-55"
                  >
                    <option value="pending">Pending</option>
                    <option value="in_progress">In progress</option>
                    <option value="waiting">Waiting</option>
                    <option value="blocked">Blocked</option>
                    <option value="completed">Completed</option>
                    <option value="deferred">Deferred</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="edit-task-priority" className="block text-[11px] font-medium text-slate-400 mb-1">
                    Priority
                  </label>
                  <select
                    id="edit-task-priority"
                    disabled={Boolean(task.archived) || isReadOnly}
                    value={priorityLevel}
                    onChange={(e) => setPriorityLevel(Number(e.target.value) as PriorityLevel)}
                    className="w-full rounded-lg border border-slate-700 bg-[#0A111D] px-3 py-2 text-xs text-slate-100 focus:border-[#38BDF8] focus:outline-none disabled:opacity-55"
                  >
                    <option value={1}>Level 1 (Urgent)</option>
                    <option value={2}>Level 2 (High)</option>
                    <option value={3}>Level 3 (Normal)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="edit-task-due" className="block text-[11px] font-medium text-slate-400 mb-1">
                    Due Date (ET)
                  </label>
                  <input
                    id="edit-task-due"
                    type="date"
                    disabled={Boolean(task.archived) || isReadOnly}
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#0A111D] px-2.5 py-2 text-xs text-slate-100 focus:border-[#38BDF8] focus:outline-none disabled:opacity-55"
                  />
                </div>
                <div>
                  <label htmlFor="edit-task-followup" className="block text-[11px] font-medium text-slate-400 mb-1">
                    Follow-Up (ET)
                  </label>
                  <input
                    id="edit-task-followup"
                    type="date"
                    disabled={Boolean(task.archived) || isReadOnly}
                    value={followUpDate}
                    onChange={(e) => setFollowUpDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#0A111D] px-2.5 py-2 text-xs text-slate-100 focus:border-[#38BDF8] focus:outline-none disabled:opacity-55"
                  />
                </div>
                <div>
                  <label htmlFor="edit-task-assignee" className="block text-[11px] font-medium text-slate-400 mb-1">
                    Assigned Label
                  </label>
                  <input
                    id="edit-task-assignee"
                    type="text"
                    maxLength={120}
                    disabled={Boolean(task.archived) || isReadOnly}
                    value={assignedLabel}
                    onChange={(e) => setAssignedLabel(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#0A111D] px-2.5 py-2 text-xs text-slate-100 focus:border-[#38BDF8] focus:outline-none disabled:opacity-55"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="edit-task-next-action" className="block text-[11px] font-medium text-slate-400 mb-1">
                  Next Action
                </label>
                <textarea
                  id="edit-task-next-action"
                  rows={2}
                  maxLength={1000}
                  disabled={Boolean(task.archived) || isReadOnly}
                  value={nextAction}
                  onChange={(e) => setNextAction(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#0A111D] px-3 py-2 text-xs text-slate-100 focus:border-[#38BDF8] focus:outline-none disabled:opacity-55"
                />
              </div>

              <div>
                <label htmlFor="edit-task-notes" className="block text-[11px] font-medium text-slate-400 mb-1">
                  Notes
                </label>
                <textarea
                  id="edit-task-notes"
                  rows={2}
                  maxLength={2500}
                  disabled={Boolean(task.archived) || isReadOnly}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional operational notes"
                  className="w-full rounded-lg border border-slate-700 bg-[#0A111D] px-3 py-2 text-xs text-slate-100 focus:border-[#38BDF8] focus:outline-none disabled:opacity-55"
                />
              </div>

              {(status === 'waiting' || status === 'blocked') && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-lg border border-amber-500/25 bg-amber-500/5 p-3">
                  <div>
                    <label htmlFor="edit-waiting-on" className="block text-[11px] font-medium text-amber-300 mb-1">
                      Waiting On Party
                    </label>
                    <select
                      id="edit-waiting-on"
                      disabled={Boolean(task.archived) || isReadOnly}
                      value={waitingOn}
                      onChange={(e) => setWaitingOn(e.target.value as '' | WaitingParty)}
                      className="w-full rounded-lg border border-slate-700 bg-[#060A11] px-2.5 py-1.5 text-xs text-slate-100"
                    >
                      <option value="">Select party…</option>
                      <option value="Leslie">Leslie</option>
                      <option value="Garry">Garry</option>
                      <option value="Tenant">Tenant</option>
                      <option value="Vendor">Vendor</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="edit-blocked-reason" className="block text-[11px] font-medium text-amber-300 mb-1">
                      Dependency / Blocked Reason
                    </label>
                    <input
                      id="edit-blocked-reason"
                      type="text"
                      disabled={Boolean(task.archived) || isReadOnly}
                      value={blockedReason}
                      onChange={(e) => setBlockedReason(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-[#060A11] px-2.5 py-1.5 text-xs text-slate-100"
                    />
                  </div>
                </div>
              )}

              {/* Exact Diff Preview */}
              {(plannedEdit.ok || hasNonCoreDiff) && (
                <div className="rounded-lg border border-slate-800 bg-[#0A111D] p-3 text-xs space-y-1.5">
                  <p className="flex items-center gap-1.5 font-medium text-[#38BDF8]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Reviewed Diff (expected_updated_at: {task.updatedAt})
                  </p>
                  <p className="text-slate-300">
                    Changed fields:{' '}
                    {[
                      ...(plannedEdit.plan?.changedFields ?? []),
                      ...(hasNonCoreDiff ? ['assignedLabel/notes'] : []),
                    ].join(', ')}
                  </p>
                </div>
              )}

              {!task.archived && !isReadOnly && (
                <>
                  <label className="flex items-start gap-2 rounded-lg border border-slate-800 bg-[#0A111D] p-3 text-xs text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editConfirm}
                      onChange={(e) => setEditConfirm(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-[#38BDF8]"
                    />
                    <span>I reviewed the exact task changes and expected version before saving.</span>
                  </label>
                  <button
                    type="submit"
                    disabled={busy || !editConfirm || (!plannedEdit.ok && !hasNonCoreDiff)}
                    className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 text-xs font-semibold text-[#041320] hover:bg-[#5CC3FA] disabled:opacity-45"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>{busy ? 'Saving & Verifying Readback…' : 'Save Reviewed Task Edit'}</span>
                  </button>
                </>
              )}
            </form>
          )}

          {tab === 'work' && (
            <form onSubmit={handleWorkSubmit} className="space-y-4">
              <div className="rounded-lg border border-slate-800 bg-[#0A111D] p-3 text-xs text-slate-300">
                Recorded work requires explicit performer attribution and Eastern business date. Personal EOD includes only verified work for the selected performer.
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="work-performer" className="block text-[11px] font-medium text-slate-400 mb-1">
                    Performer Attribution *
                  </label>
                  <select
                    id="work-performer"
                    disabled={!!native||Boolean(task.archived) || isReadOnly}
                    value={performer}
                    onChange={(e) => setPerformer(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#0A111D] px-3 py-2 text-xs text-slate-100"
                  >
                    {native?<option value={verifiedPerformer??""}>{verifiedPerformer??"Performer verification required"}</option>:<><option value="Huzy">Huzy (included in personal EOD)</option>
                    <option value="Leslie">Leslie (excluded from Huzy EOD)</option>
                    <option value="Garry">Garry (excluded from Huzy EOD)</option></>}
                  </select>
                </div>
                <div>
                  <label htmlFor="work-date" className="block text-[11px] font-medium text-slate-400 mb-1">
                    Work Date (Eastern) *
                  </label>
                  <input
                    id="work-date"
                    type="date"
                    disabled={Boolean(task.archived) || isReadOnly}
                    value={workDate}
                    onChange={(e) => setWorkDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#0A111D] px-3 py-2 text-xs text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="work-duration-basis" className="block text-[11px] font-medium text-slate-400 mb-1">
                    Duration Basis
                  </label>
                  <select
                    id="work-duration-basis"
                    disabled={Boolean(task.archived) || isReadOnly}
                    value={durationBasis}
                    onChange={(e) => setDurationBasis(e.target.value as WorkActivityEvent['durationBasis'])}
                    className="w-full rounded-lg border border-slate-700 bg-[#0A111D] px-3 py-2 text-xs text-slate-100"
                  >
                    <option value="reported">Reported time</option>
                    <option value="user_estimate">User estimate</option>
                    <option value="not_provided">Duration not provided</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="work-minutes" className="block text-[11px] font-medium text-slate-400 mb-1">
                    Minutes (0–1440)
                  </label>
                  <input
                    id="work-minutes"
                    type="number"
                    min={0}
                    max={1440}
                    disabled={durationBasis === 'not_provided' || Boolean(task.archived) || isReadOnly}
                    value={durationBasis === 'not_provided' ? '' : minutesInput}
                    onChange={(e) => setMinutesInput(e.target.value)}
                    placeholder="Not provided"
                    className="w-full rounded-lg border border-slate-700 bg-[#0A111D] px-3 py-2 text-xs text-slate-100 disabled:opacity-45"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="work-summary" className="block text-[11px] font-medium text-slate-400 mb-1">
                  Work Performed Summary *
                </label>
                <textarea
                  id="work-summary"
                  required
                  rows={3}
                  disabled={Boolean(task.archived) || isReadOnly}
                  value={workSummary}
                  onChange={(e) => setWorkSummary(e.target.value)}
                  placeholder="Exact factual summary of the work completed…"
                  className="w-full rounded-lg border border-slate-700 bg-[#0A111D] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#38BDF8] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="work-evidence" className="block text-[11px] font-medium text-slate-400 mb-1">
                  Source Evidence Note (optional; defaults to summary)
                </label>
                <input
                  id="work-evidence"
                  type="text"
                  disabled={Boolean(task.archived) || isReadOnly}
                  value={workEvidence}
                  onChange={(e) => setWorkEvidence(e.target.value)}
                  placeholder="e.g., REI Hub check + draft saved"
                  className="w-full rounded-lg border border-slate-700 bg-[#0A111D] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
                />
              </div>

              <button
                type="submit"
                disabled={busy || Boolean(task.archived) || isReadOnly || !workSummary.trim()}
                className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 text-xs font-semibold text-[#041320] hover:bg-[#5CC3FA] disabled:opacity-45"
              >
                <ClipboardList className="h-4 w-4" />
                <span>{busy ? 'Recording Work & Verifying…' : `Record Work for ${performer}`}</span>
              </button>
            </form>
          )}

          {tab === 'history' && (
            <div className="space-y-5">
              {/* Single-Task Reviewed Archive / Restore Panel */}
              <div className="rounded-xl border border-slate-800 bg-[#0A111D] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-200">
                    {task.archived ? 'Restore Archived Task' : 'Archive Task (Non-Destructive)'}
                  </p>
                  <span className="font-mono-tabular text-[11px] text-slate-400">
                    Status preserved: {task.status}
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  {task.archived
                    ? 'Restoring clears archived_at while preserving this task’s exact saved status and full audit history.'
                    : 'Archiving hides this task from active Focus queues without deleting data or changing its saved status.'}
                </p>
                {!isReadOnly && (
                  <>
                    <input
                      type="text"
                      value={archiveReason}
                      onChange={(e) => setArchiveReason(e.target.value)}
                      placeholder={
                        task.archived
                          ? 'Review reason to restore (e.g., Reopened for follow-up)'
                          : 'Review reason to archive (e.g., Duplicate fictional test task)'
                      }
                      aria-label="Archive or restore review reason"
                      className="w-full rounded-lg border border-slate-700 bg-[#060A11] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#38BDF8] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={busy || !archiveReason.trim()}
                      onClick={() => void handleArchiveAction()}
                      className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold disabled:opacity-45 ${
                        task.archived
                          ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/30'
                          : 'bg-amber-500/15 border border-amber-400/40 text-amber-200 hover:bg-amber-500/25'
                      }`}
                    >
                      {task.archived ? <ArchiveRestore className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                      <span>
                        {busy
                          ? 'Verifying Readback…'
                          : task.archived
                            ? 'Confirm Restore from Archive'
                            : 'Confirm Archive Task'}
                      </span>
                    </button>
                  </>
                )}
              </div>

              {/* Recorded Work Entries */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Recorded Work ({taskActivities.length})
                </h3>
                {taskActivities.length === 0 ? (
                  <p className="text-xs text-slate-500">No attributed work entries recorded for this task yet.</p>
                ) : (
                  <ul className="space-y-2">
                    {taskActivities.map((act) => (
                      <li key={act.id} className="rounded-lg border border-slate-800 bg-[#0A111D] p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span className="font-medium text-slate-200">{act.performer} · {act.workDate}</span>
                          <span className="font-mono-tabular">
                            {act.minutes === null ? 'duration not provided' : `${act.minutes}m (${act.durationBasis})`}
                          </span>
                        </div>
                        <p className="text-slate-300">{act.summary}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Audit Events */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Audit Journal ({taskAuditEvents.length})
                </h3>
                {taskAuditEvents.length === 0 ? (
                  <p className="text-xs text-slate-500">No backend ops_events rows loaded for this task.</p>
                ) : (
                  <ul className="space-y-2">
                    {taskAuditEvents.map((ev) => (
                      <li key={ev.id} className="rounded-lg border border-slate-800 bg-[#0A111D] p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span className="font-mono-tabular text-[#38BDF8]">{ev.eventType}</span>
                          <span className="font-mono-tabular">{ev.occurredAt}</span>
                        </div>
                        {ev.summary && <p className="text-slate-300">{ev.summary}</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
