import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CalendarClock,
  Check,
  ClipboardList,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  History,
  Inbox,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import {
  buildTimesheetLine,
  detectMissingFieldFlags,
  formatDurationCompact,
  formatDurationWords,
  isUndoAvailable,
} from '../domain/opsEngine';
import { getSopById } from '../services/knowledgeCache';
import type {
  OpsModuleId,
  OpsTask,
  PausedTaskEntry,
  PendingInterruption,
  UndoSnapshot,
  WaitingParty,
} from '../types/ops';
import { SopRail } from './SopRail';
import { BRAIN_MODULES } from '../services/brainRead';

interface FocusStageProps {
  verifiedPerformer?:string|null;
  nowMs: number;
  easternDay: string;
  activeTask: OpsTask | null;
  knowledgeManaged?: boolean;
  effectiveElapsedSeconds: number;
  timerRunning: boolean;
  focusBlockMinutes: number;
  pausedEntries: Array<{ entry: PausedTaskEntry; task: OpsTask }>;
  pendingInterruption: PendingInterruption | null;
  nextTwoTasks: OpsTask[];
  completedTonightCount: number;
  shiftStreak: number;
  undoSnapshot: UndoSnapshot | null;
  onToggleTimer: () => void;
  onChangeFocusBlock: (mins: number) => void;
  onCompleteTask: (summary: string) => void;
  onSetWaitingOn: (party: WaitingParty, reason: string) => void;
  onDeferTask: (followUpDate: string, note: string) => void;
  onParkCurrent: () => void;
  onNextTask: () => void;
  onSwitchToTask: (taskId: string) => void;
  onPauseAndSwitchInterruption: () => void;
  onQueueInterruption: () => void;
  onParkInterruption: () => void;
  onResumePaused: (taskId?: string) => void;
  onUndoLastAction: () => void;
  onOpenLinkedModule: (mod: OpsModuleId) => void;
  onOpenDebrief: () => void;
  onInspectTask?: (taskId: string, initialTab?: 'edit' | 'work' | 'history') => void;
}

const WAITING_PARTIES: WaitingParty[] = ['Leslie', 'Garry', 'Tenant', 'Vendor'];

const MODULE_CTA_LABELS: Record<string, string> = {
  notices: 'Open in Notices',
  renewals: 'Open in Leases & Renewals',
  'new-lease': 'Open in Prepare New Lease',
  leasing: 'Open in Listings & Leads',
  portfolio: 'Open in Portfolio',
  'secure-vault': 'Open in Secure Vault',
};

function nextIsoDay(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + 1));
  return dt.toISOString().slice(0, 10);
}

export function FocusStage({verifiedPerformer,
  nowMs,
  easternDay,
  activeTask,
  knowledgeManaged = false,
  effectiveElapsedSeconds,
  timerRunning,
  focusBlockMinutes,
  pausedEntries,
  pendingInterruption,
  nextTwoTasks,
  completedTonightCount,
  shiftStreak,
  undoSnapshot,
  onToggleTimer,
  onChangeFocusBlock,
  onCompleteTask,
  onSetWaitingOn,
  onDeferTask,
  onParkCurrent,
  onNextTask,
  onSwitchToTask,
  onPauseAndSwitchInterruption,
  onQueueInterruption,
  onParkInterruption,
  onResumePaused,
  onUndoLastAction,
  onOpenLinkedModule,
  onOpenDebrief,
  onInspectTask,
}: FocusStageProps) {
  const [timesheetMode, setTimesheetMode] = useState<'START' | 'STOP'>('START');
  const [copiedTimesheet, setCopiedTimesheet] = useState(false);
  const [waitingPickerOpen, setWaitingPickerOpen] = useState(false);
  const [waitingReason, setWaitingReason] = useState('');
  const [completeDrawerOpen, setCompleteDrawerOpen] = useState(false);
  const [completionSummary, setCompletionSummary] = useState('');
  const [deferDrawerOpen, setDeferDrawerOpen] = useState(false);
  const [deferDate, setDeferDate] = useState(() => nextIsoDay(easternDay));
  const [deferNote, setDeferNote] = useState('');
  const [deferError, setDeferError] = useState<string | null>(null);

  const undoActive = isUndoAvailable(undoSnapshot, nowMs);
  const undoSecondsLeft = undoSnapshot
    ? Math.max(0, Math.ceil((undoSnapshot.expiresAtMs - nowMs) / 1000))
    : 0;

  const guidanceModule = BRAIN_MODULES.find(module => module === activeTask?.rawWorkflowKey)
    ?? activeTask?.workflowModule ?? 'unavailable';
  const sop = useMemo(() => getSopById(activeTask?.sopId), [activeTask?.sopId]);
  const missingFlags = useMemo(
    () => (activeTask ? detectMissingFieldFlags(activeTask) : []),
    [activeTask],
  );

  const timesheetLine = useMemo(() => {
    if (!activeTask) return '';
    return buildTimesheetLine(timesheetMode, activeTask, effectiveElapsedSeconds, new Date(nowMs));
  }, [activeTask, timesheetMode, effectiveElapsedSeconds, nowMs]);

  const handleCopyTimesheet = async () => {
    if (!timesheetLine) return;
    try {
      await navigator.clipboard.writeText(timesheetLine);
    } catch {
      // Ignore restricted clipboard environments
    }
    setCopiedTimesheet(true);
    setTimeout(() => setCopiedTimesheet(false), 1800);
  };

  // Arc-Reactor SVG ring progress (wraps smoothly per focus block)
  const blockSeconds = focusBlockMinutes * 60;
  const progressRatio = Math.min(1, (effectiveElapsedSeconds % blockSeconds) / blockSeconds || (effectiveElapsedSeconds > 0 ? 1 : 0));
  const radius = 84;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - progressRatio);

  if (!activeTask) {
    return (
      <section className="mx-auto max-w-3xl px-6 py-16 text-center space-y-5">
        <p className="text-xs font-medium tracking-[0.14em] text-emerald-400">
          STAGE 03 · FOCUS QUEUE CLEAR
        </p>
        <h1 className="font-display text-3xl font-semibold text-slate-100">
          All queued focus tasks are complete
        </h1>
        <p className="text-sm text-slate-400">
          {completedTonightCount} completed tonight · Ready to review your personal EOD report in Debrief.
        </p>
        {pausedEntries.length > 0 && (
          <div className="mx-auto max-w-lg rounded-xl border border-amber-500/30 bg-amber-500/8 p-4 text-left">
            <p className="text-xs font-medium text-amber-300">
              {pausedEntries.length} paused task still waiting on your stack
            </p>
            <button
              type="button"
              onClick={() => onResumePaused(pausedEntries[0].entry.taskId)}
              className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-lg bg-action px-4 text-xs font-semibold text-action-ink"
            >
              Resume {pausedEntries[0].task.title}
            </button>
          </div>
        )}
        <div>
          <button
            type="button"
            onClick={onOpenDebrief}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-action px-6 text-sm font-semibold text-action-ink hover:bg-action-bright"
          >
            <span>Go to Shift Debrief</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="focus-task-title" className="mx-auto max-w-6xl px-6 py-6 space-y-5">
      {/* Top Momentum Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 max-sm:[&>span:first-child]:w-full max-sm:[&>span:nth-child(2)]:hidden">
          <span className="font-medium tracking-[0.14em] text-action">STAGE 03 · FOCUS</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular text-slate-200">Done tonight: {completedTonightCount}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular text-slate-300">{shiftStreak}-night streak</span>
        </div>
        <span className="text-slate-500">State &amp; timer auto-saved across browser refreshes</span>
      </div>

      {/* 120-Second Safe Undo Banner */}
      {undoActive && undoSnapshot && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-100"
        >
          <span>
            Recorded <strong>{undoSnapshot.actionKind}</strong> for{' '}
            <span className="font-mono-tabular">{undoSnapshot.taskCode}</span> ({undoSnapshot.taskTitle}) with explicit Huzy attribution.
          </span>
          <button
            type="button"
            onClick={onUndoLastAction}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 font-medium text-emerald-200 hover:bg-emerald-500/25 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Undo ({undoSecondsLeft}s)
          </button>
        </div>
      )}

      {/* Paused / Interrupted Task Stack Resume Banner */}
      {pausedEntries.length > 0 && (
        <div
          data-testid="paused-resume-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-action/30 bg-inset px-4 py-3 text-xs"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <History className="h-4 w-4 shrink-0 text-action" />
            <div className="min-w-0">
              <p className="truncate text-slate-100">
                Paused task preserved:{' '}
                <strong>{pausedEntries[0].task.title}</strong>{' '}
                <span className="font-mono-tabular text-action">
                  · {formatDurationWords(pausedEntries[0].entry.elapsedSeconds)}
                </span>
              </p>
              <p className="truncate text-[11px] text-slate-400">
                {pausedEntries[0].entry.reason}
                {pausedEntries.length > 1 ? ` · +${pausedEntries.length - 1} more paused` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onResumePaused(pausedEntries[0].entry.taskId)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-action/40 bg-action/12 px-3.5 text-xs font-medium text-slate-100 hover:bg-action/22 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5 text-action" />
            Resume previous task
          </button>
        </div>
      )}

      {/* Main Desktop 2-Column Stage: Focus Cockpit + Versioned SOP Rail */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_312px] items-start">
        <div className="min-w-0 space-y-5">
          {/* Interruption-Friendly Incoming Card (Mirrors User's Attached Reference Design) */}
          {pendingInterruption && (
            <div
              role="region"
              aria-label="New urgent interruption"
              data-testid="interruption-card"
              className="rounded-xl border border-slate-700/90 bg-elevated p-6 shadow-lg space-y-4"
            >
              <div className="space-y-1.5">
                <p className="flex items-center gap-2 text-xs font-semibold tracking-wider text-amber-400">
                  <Bell className="h-4 w-4" />
                  <span>NEW INTERRUPTION</span>
                </p>
                <h2 className="font-display text-xl font-semibold text-slate-100">
                  {pendingInterruption.headline}
                </h2>
                <p className="text-sm text-slate-300">{pendingInterruption.detail}</p>
                <p className="text-xs text-slate-400">
                  Your current task ({activeTask.title} ·{' '}
                  <span className="font-mono-tabular text-action">
                    {formatDurationWords(effectiveElapsedSeconds)}
                  </span>
                  ) and timer will be preserved.
                </p>
              </div>

              <button
                type="button"
                onClick={onPauseAndSwitchInterruption}
                className="flex h-12 w-full items-center justify-center rounded-xl bg-action px-5 text-sm font-semibold text-action-ink transition-colors hover:bg-highlight"
              >
                Pause &amp; switch task
              </button>

              <div className="grid grid-cols-2 gap-3 pt-0.5 text-center">
                <button
                  type="button"
                  onClick={onQueueInterruption}
                  className="h-10 rounded-lg text-sm font-medium text-slate-200 transition-colors hover:bg-slate-800/70"
                >
                  Add to queue
                </button>
                <button
                  type="button"
                  onClick={onParkInterruption}
                  className="h-10 rounded-lg text-sm font-medium text-slate-200 transition-colors hover:bg-slate-800/70"
                >
                  Park for later
                </button>
              </div>

              <p className="flex items-center gap-2 border-t border-slate-800/90 pt-3 text-xs text-slate-400">
                <History className="h-3.5 w-3.5 shrink-0" />
                <span>Resume previous task without losing progress</span>
              </p>
            </div>
          )}

          {/* Primary Single-Task Arc-Reactor Cockpit */}
          <article className="hud-panel-accent rounded-2xl p-6 lg:p-8 space-y-6">
            <div className="flex flex-col gap-8 md:flex-row md:items-center">
              {/* Left: Arc-Reactor Progress Ring & Timer */}
              <div className="flex flex-col items-center shrink-0">
                <div className="focus-clock relative flex h-48 w-48 items-center justify-center">
                  <svg viewBox="0 0 200 200" className="h-48 w-48 -rotate-90">
                    {/* Outer subtle tactical ring */}
                    <circle
                      cx="100"
                      cy="100"
                      r="93"
                      fill="none"
                      stroke="var(--timer-track, rgba(56, 189, 248, 0.14))"
                      strokeWidth="1"
                      strokeDasharray="6 10"
                      className={timerRunning ? 'hud-arc-orbit' : ''}
                    />
                    {/* Base track */}
                    <circle
                      cx="100"
                      cy="100"
                      r={radius}
                      fill="none"
                      stroke="rgba(148, 163, 184, 0.14)"
                      strokeWidth="6"
                    />
                    {/* Progress Arc */}
                    <circle
                      cx="100"
                      cy="100"
                      r={radius}
                      fill="none"
                      stroke="var(--color-action)"
                      strokeWidth="6"
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      strokeDashoffset={strokeDashoffset}
                      className="transition-[stroke-dashoffset] duration-300"
                    />
                    {/* Inner hairline */}
                    <circle
                      cx="100"
                      cy="100"
                      r="71"
                      fill="none"
                      stroke="var(--timer-track, rgba(56, 189, 248, 0.2))"
                      strokeWidth="1"
                    />
                  </svg>

                  {/* Center Readout */}
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="text-[11px] font-medium text-slate-400">
                      {timerRunning ? 'In progress' : 'Paused'}
                    </span>
                    <span
                      data-testid="focus-timer-readout"
                      className="mt-1 font-mono-tabular text-3xl font-semibold text-slate-100"
                    >
                      {formatDurationCompact(effectiveElapsedSeconds)}
                    </span>
                    <button
                      type="button"
                      onClick={onToggleTimer}
                      aria-label={timerRunning ? 'Pause task timer' : 'Start task timer'}
                      className="mt-2.5 inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-700/90 bg-badge px-3 text-xs font-medium text-slate-200 hover:border-action/50 hover:text-white"
                    >
                      {timerRunning ? <Pause className="h-3.5 w-3.5 text-action" /> : <Play className="h-3.5 w-3.5 text-action" />}
                      <span>{timerRunning ? 'Pause' : 'Start'}</span>
                    </button>
                  </div>
                </div>

                {/* Focus block interval selector */}
                <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-400">
                  <span>Block:</span>
                  {[25, 45, 60].map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => onChangeFocusBlock(mins)}
                      className={`rounded px-2 py-0.5 font-mono-tabular transition-colors ${
                        focusBlockMinutes === mins
                          ? 'bg-action/16 text-action'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {mins}m
                    </button>
                  ))}
                </div>
              </div>

              {/* Right: Current Task Core Details */}
              <div className="flex-1 min-w-0 space-y-4">
                <div className="space-y-1.5">
                  <p className="text-xs text-slate-400">
                    <span className="font-mono-tabular text-action font-medium">{activeTask.code}</span>
                    {' · '}
                    Level {activeTask.priorityLevel}
                    {' · '}
                    {[activeTask.propertyLabel, activeTask.unitLabel].filter(Boolean).join(' ') || 'Property unconfirmed'}
                    {activeTask.dueDate ? ` · Due ${activeTask.dueDate}` : ''}
                  </p>
                  <h1
                    id="focus-task-title"
                    className="font-display text-2xl font-semibold text-slate-100 sm:text-[26px] leading-snug"
                  >
                    {activeTask.title}
                  </h1>
                  <p className="text-sm leading-relaxed text-slate-300">
                    {activeTask.nextAction}
                  </p>
                </div>

                {/* Explicit Anti-Guessing Missing Field Flags */}
                {missingFlags.length > 0 && (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/8 px-3.5 py-2.5 text-xs text-amber-200 space-y-1">
                    <p className="flex items-center gap-1.5 font-medium text-amber-300">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      Verify blank fields before acting (never guessed):
                    </p>
                    <p className="text-amber-100/90">{missingFlags.join(' · ')}</p>
                  </div>
                )}

                {/* Linked Ops Tool + External Deep Links */}
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onOpenLinkedModule(activeTask.workflowModule)}
                    className="inline-flex h-10 items-center gap-2 rounded-lg border border-action/35 bg-action/10 px-3.5 text-xs font-medium text-slate-100 hover:bg-action/18 whitespace-nowrap"
                  >
                    <span>{MODULE_CTA_LABELS[activeTask.workflowModule] ?? 'Open Linked Tool'}</span>
                    <ExternalLink className="h-3.5 w-3.5 text-action" />
                  </button>

                  {onInspectTask && (
                    <>
                      <button
                        type="button"
                        data-testid="focus-inspect-edit-btn"
                        onClick={() => onInspectTask(activeTask.id, 'edit')}
                        className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-700/90 bg-panel px-3 text-xs font-medium text-slate-200 hover:border-action/40 hover:text-white whitespace-nowrap"
                      >
                        <Edit3 className="h-3.5 w-3.5 text-slate-400" />
                        <span>Inspect / Edit</span>
                      </button>
                      <button
                        type="button"
                        data-testid="focus-record-work-btn"
                        onClick={() => onInspectTask(activeTask.id, 'work')}
                        className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-700/90 bg-panel px-3 text-xs font-medium text-slate-200 hover:border-action/40 hover:text-white whitespace-nowrap"
                      >
                        <ClipboardList className="h-3.5 w-3.5 text-slate-400" />
                        <span>Record Work</span>
                      </button>
                    </>
                  )}

                  {activeTask.externalLinks.map((link) => (
                    <a
                      key={link.label}
                      href={link.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-800 bg-panel px-3 text-xs text-slate-300 hover:border-slate-700 hover:text-white whitespace-nowrap"
                    >
                      <span>{link.label}</span>
                      <ExternalLink className="h-3 w-3 text-slate-400" />
                    </a>
                  ))}
                </div>
              </div>
            </div>

            {/* One-Line Copy-Paste Timesheet Strip */}
            <div className="rounded-xl border border-slate-800/90 bg-overlay px-4 py-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3 min-w-0">
                <div role="group" aria-label="Timesheet string mode" className="flex shrink-0 rounded-md border border-slate-800 bg-panel p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setTimesheetMode('START')}
                    className={`rounded px-2 py-1 font-mono-tabular font-medium ${
                      timesheetMode === 'START' ? 'bg-action/18 text-action' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    START
                  </button>
                  <button
                    type="button"
                    onClick={() => setTimesheetMode('STOP')}
                    className={`rounded px-2 py-1 font-mono-tabular font-medium ${
                      timesheetMode === 'STOP' ? 'bg-action/18 text-action' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    STOP
                  </button>
                </div>
                <code
                  data-testid="timesheet-string"
                  className="truncate font-mono-tabular text-xs text-slate-200"
                >
                  {timesheetLine}
                </code>
              </div>

              <button
                type="button"
                onClick={handleCopyTimesheet}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-slate-700 px-3 text-xs font-medium text-slate-200 hover:border-action/40 whitespace-nowrap"
              >
                {copiedTimesheet ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedTimesheet ? 'Copied' : 'Copy line'}</span>
              </button>
            </div>

            {/* Optional inline completion attribution confirmation (Huzy + Eastern date) */}
            {completeDrawerOpen && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onCompleteTask(
                    completionSummary.trim() || `Completed ${activeTask.title} (${formatDurationWords(effectiveElapsedSeconds)}).`,
                  );
                  setCompletionSummary('');
                  setCompleteDrawerOpen(false);
                }}
                className="rounded-xl border border-action/30 bg-inset p-4 space-y-3"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-200">
                    {verifiedPerformer===undefined?"Record completion for Huzy’s EOD (120s Undo protected)":verifiedPerformer?"Record completion for "+verifiedPerformer:"Performer verification required"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCompleteDrawerOpen(false)}
                    className="text-slate-400 hover:text-slate-200"
                  >
                    Cancel
                  </button>
                </div>
                <input
                  type="text"
                  value={completionSummary}
                  onChange={(e) => setCompletionSummary(e.target.value)}
                  placeholder={`Summary for EOD (default: Completed ${activeTask.title})`}
                  aria-label="Completion summary for personal EOD"
                  className="w-full rounded-lg border border-slate-700 bg-well px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-action focus:outline-none"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-action px-4 text-xs font-semibold text-action-ink hover:bg-action-bright"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Confirm Done &amp; Log to EOD
                  </button>
                </div>
              </form>
            )}

            {/* Inline Waiting-On Party Picker (Leslie, Garry, Tenant, Vendor) */}
            {waitingPickerOpen && (
              <div className="rounded-xl border border-amber-500/30 bg-panel p-4 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-amber-200">Move task to Waiting On…</span>
                  <button
                    type="button"
                    onClick={() => setWaitingPickerOpen(false)}
                    className="text-slate-400 hover:text-slate-200"
                  >
                    Cancel
                  </button>
                </div>
                <input
                  type="text"
                  value={waitingReason}
                  onChange={(e) => setWaitingReason(e.target.value)}
                  placeholder="Optional dependency note (e.g., awaiting written rent confirmation)"
                  aria-label="Waiting on dependency note"
                  className="w-full rounded-lg border border-slate-700 bg-overlay px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                />
                <div className="flex flex-wrap items-center gap-2">
                  {WAITING_PARTIES.map((party) => (
                    <button
                      key={party}
                      type="button"
                      onClick={() => {
                        onSetWaitingOn(party, waitingReason.trim() || `Waiting on ${party} response`);
                        setWaitingReason('');
                        setWaitingPickerOpen(false);
                      }}
                      className="h-9 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 text-xs font-medium text-amber-200 hover:bg-amber-500/20"
                    >
                      Waiting on {party}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Inline Defer Picker (V1 parity: sets future Eastern follow_up_date, preserves due_date & status) */}
            {deferDrawerOpen && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!deferDate || deferDate <= easternDay) {
                    setDeferError(`Follow-up date must be after today (${easternDay} ET).`);
                    return;
                  }
                  setDeferError(null);
                  onDeferTask(deferDate, deferNote.trim());
                  setDeferNote('');
                  setDeferDrawerOpen(false);
                }}
                className="rounded-xl border border-action/30 bg-inset p-4 space-y-3"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-200">
                    Defer follow-up (preserves due date &amp; saved status · 120s Undo protected)
                  </span>
                  <button
                    type="button"
                    onClick={() => setDeferDrawerOpen(false)}
                    className="text-slate-400 hover:text-slate-200"
                  >
                    Cancel
                  </button>
                </div>
                {deferError && (
                  <p role="alert" className="text-xs text-amber-300">
                    {deferError}
                  </p>
                )}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="focus-defer-date" className="block text-[11px] text-slate-400 mb-1">
                      Follow-Up Date (Eastern, after {easternDay})
                    </label>
                    <input
                      id="focus-defer-date"
                      type="date"
                      required
                      min={nextIsoDay(easternDay)}
                      value={deferDate}
                      onChange={(e) => setDeferDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-well px-3 py-2 font-mono-tabular text-xs text-slate-100 focus:border-action focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="focus-defer-note" className="block text-[11px] text-slate-400 mb-1">
                      Optional Defer Note
                    </label>
                    <input
                      id="focus-defer-note"
                      type="text"
                      value={deferNote}
                      onChange={(e) => setDeferNote(e.target.value)}
                      placeholder="e.g., Recheck after Monday bank post"
                      className="w-full rounded-lg border border-slate-700 bg-well px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-action focus:outline-none"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-action px-4 text-xs font-semibold text-action-ink hover:bg-action-bright"
                  >
                    <CalendarClock className="h-3.5 w-3.5" />
                    Confirm Defer to {deferDate}
                  </button>
                </div>
              </form>
            )}

            {/* Action Bar: Exactly ONE Primary Arc Cyan Button + Quiet Secondary Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-5">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={verifiedPerformer===null}
                  onClick={() => {
                    setWaitingPickerOpen(false);
                    setDeferDrawerOpen(false);
                    setCompleteDrawerOpen((v) => !v);
                  }}
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-action px-6 text-sm font-semibold text-action-ink transition-colors hover:bg-action-bright whitespace-nowrap shrink-0"
                >
                  <Check className="h-4 w-4" />
                  <span>{verifiedPerformer===null?'Completion held · verify performer':'Mark Done'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCompleteDrawerOpen(false);
                    setDeferDrawerOpen(false);
                    setWaitingPickerOpen((v) => !v);
                  }}
                  className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-slate-700/90 px-4 text-xs font-medium text-slate-200 hover:border-slate-600 hover:text-white whitespace-nowrap shrink-0"
                >
                  <Clock className="h-3.5 w-3.5 text-slate-400" />
                  <span>Waiting on…</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCompleteDrawerOpen(false);
                    setWaitingPickerOpen(false);
                    setDeferDate(nextIsoDay(easternDay));
                    setDeferError(null);
                    setDeferDrawerOpen((v) => !v);
                  }}
                  className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-slate-700/90 px-4 text-xs font-medium text-slate-300 hover:border-slate-600 hover:text-white whitespace-nowrap shrink-0"
                >
                  <CalendarClock className="h-3.5 w-3.5 text-slate-400" />
                  <span>Defer</span>
                </button>

                <button
                  type="button"
                  onClick={onParkCurrent}
                  className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-slate-700/90 px-4 text-xs font-medium text-slate-300 hover:border-slate-600 hover:text-white whitespace-nowrap shrink-0"
                >
                  <Inbox className="h-3.5 w-3.5 text-slate-400" />
                  <span>Park it</span>
                </button>
              </div>

              <button
                type="button"
                onClick={onNextTask}
                className="inline-flex h-11 items-center gap-1.5 px-3 text-xs font-medium text-slate-300 hover:text-action whitespace-nowrap shrink-0"
              >
                <span>Next task</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </article>

          {/* Strictly Next 2 Upcoming Tasks Only — Dimmed */}
          <div className="space-y-2.5 pt-1" data-testid="up-next-two">
            <p className="text-xs font-medium text-slate-500">
              Up next (next 2 only — click to pause current &amp; switch)
            </p>
            {nextTwoTasks.length === 0 ? (
              <p className="text-xs text-slate-500">
                No additional tasks queued after this one.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {nextTwoTasks.slice(0, 2).map((task) => (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => onSwitchToTask(task.id)}
                    className="group flex flex-col items-start rounded-xl border border-slate-800/70 bg-panel/70 p-4 text-left opacity-70 transition-all hover:border-slate-700 hover:opacity-100"
                  >
                    <span className="font-mono-tabular text-[11px] text-slate-400">
                      {task.code} · Level {task.priorityLevel} · {[task.propertyLabel, task.unitLabel].filter(Boolean).join(' ')}
                    </span>
                    <span className="mt-1 text-sm font-medium text-slate-200 group-hover:text-white line-clamp-1">
                      {task.title}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Pinned Versioned Oaktown Brain SOP Rail */}
        <SopRail sop={sop} managed={knowledgeManaged} moduleId={guidanceModule} taskId={activeTask?.id} />
      </div>
    </section>
  );
}
