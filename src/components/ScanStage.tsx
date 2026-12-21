import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  ExternalLink,
  FilePlus2,
  GitMerge,
  ShieldCheck,
} from 'lucide-react';
import {
  detectMissingFieldFlags,
  hasRecordedDependency,
  isTaskActive,
  sliceDeckWindow,
  sortFocusQueue,
} from '../domain/opsEngine';
import type {
  IntakeProposal,
  OpsModuleId,
  OpsTask,
  PriorityLevel,
  RenewalWatchItem,
  SodApprovalProof,
  WaitingParty,
} from '../types/ops';

type ScanTab = 'intake' | 'priority' | 'waiting' | 'renewals';

interface ScanStageProps {
  staff?: boolean;
  personalPlan?: React.ReactNode;
  easternDay: string;
  tasks: OpsTask[];
  approvedQueueIds: string[];
  intakeProposals: IntakeProposal[];
  renewals: RenewalWatchItem[];
  sodApproval: SodApprovalProof | null;
  onApproveIntake: (proposalId: string, mode: 'merge' | 'create') => void;
  onParkIntake: (proposalId: string) => void;
  onDismissIntake: (proposalId: string) => void;
  onToggleQueueMembership: (taskId: string) => void;
  onJumpToFocusTask: (taskId: string) => void;
  onResolveWaiting: (taskId: string) => void;
  onOpenModuleForTask: (mod: OpsModuleId, taskId: string | null, caseId:string) => void;
  onRevisePlan?: () => void;
  onApproveSodAndFocus: () => void;
  onOpenIntakeCapture?: () => void;
  onInspectTask?: (taskId: string) => void;
  canWrite?: boolean;
}

const WAITING_PARTIES: Array<'All' | WaitingParty> = ['All', 'Leslie', 'Garry', 'Tenant', 'Vendor'];

export function ScanStage({
  staff = false,
  personalPlan,
  easternDay,
  tasks,
  approvedQueueIds,
  intakeProposals,
  renewals,
  sodApproval,
  onApproveIntake,
  onParkIntake,
  onDismissIntake,
  onToggleQueueMembership,
  onJumpToFocusTask,
  onResolveWaiting,
  onOpenModuleForTask,
  onRevisePlan,onApproveSodAndFocus,
  onOpenIntakeCapture,
  onInspectTask,
  canWrite = true,
}: ScanStageProps) {
  const [tab, setTab] = useState<ScanTab>(() => {
    if (!staff || intakeProposals.some(p => p.status === 'pending_review')) return 'intake';
    if (sortFocusQueue(tasks, easternDay).length) return 'priority';
    if (tasks.some(t => isTaskActive(t) && hasRecordedDependency(t))) return 'waiting';
    return renewals.length ? 'renewals' : 'priority';
  });
  const [page, setPage] = useState(0);
  const [levelFilter, setLevelFilter] = useState<'all' | PriorityLevel>('all');
  const [partyFilter, setPartyFilter] = useState<'All' | WaitingParty>('All');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showSodPreview, setShowSodPreview] = useState(false);

  const pendingIntake = useMemo(
    () => intakeProposals.filter((p) => p.status === 'pending_review'),
    [intakeProposals],
  );

  const actionableTasks = useMemo(() => {
    const sorted = sortFocusQueue(tasks, easternDay);
    if (levelFilter === 'all') return sorted;
    return sorted.filter((t) => t.priorityLevel === levelFilter);
  }, [tasks, easternDay, levelFilter]);

  const waitingTasks = useMemo(() => {
    const waiting = tasks.filter((t) => isTaskActive(t) && hasRecordedDependency(t));
    if (partyFilter === 'All') return waiting;
    return waiting.filter((t) => t.waitingOn === partyFilter);
  }, [tasks, partyFilter]);

  const switchTab = (next: ScanTab) => {
    setTab(next);
    setPage(0);
  };

  const intakeSlice = sliceDeckWindow(pendingIntake, page, 3);
  const prioritySlice = sliceDeckWindow(actionableTasks, page, 3);
  const waitingSlice = sliceDeckWindow(waitingTasks, page, 3);
  const renewalSlice = sliceDeckWindow(renewals, page, 3);

  const copyFollowUpDraft = async (task: OpsTask) => {
    const draft = `Hi ${task.waitingOn ?? 'team'}, checking in on ${task.code} (${[task.propertyLabel, task.unitLabel].filter(Boolean).join(' ') || 'property'}): ${task.blockedReason ?? task.nextAction}`;
    try {
      await navigator.clipboard.writeText(draft);
    } catch {
      // Fallback gracefully in restricted clipboard contexts
    }
    setCopiedId(task.id);
    setTimeout(() => setCopiedId((prev) => (prev === task.id ? null : prev)), 2000);
  };

  const activeSlice =
    tab === 'intake'
      ? intakeSlice
      : tab === 'priority'
        ? prioritySlice
        : tab === 'waiting'
          ? waitingSlice
          : renewalSlice;

  const activeTotal =
    tab === 'intake'
      ? pendingIntake.length
      : tab === 'priority'
        ? actionableTasks.length
        : tab === 'waiting'
          ? waitingTasks.length
          : renewals.length;

  return (
    <section aria-labelledby="scan-heading" className="mx-auto max-w-5xl px-6 py-8 space-y-6">
      {/* Header Row with Single Primary CTA */}
      <div className="scan-intro flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-[0.14em] text-action">
            STAGE 02 · SCAN &amp; SOD REVIEW
          </p>
          <h1 id="scan-heading" className="mt-1.5 font-display text-2xl font-semibold text-slate-100">
            {staff ? 'Review your queue' : 'Triage tonight’s queue — 3 items at a time'}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {staff ? `${actionableTasks.length} actionable · ${waitingTasks.length} waiting` : 'Review intake proposals, verify waiting-on dependencies, and lock your Start-of-Day plan.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onRevisePlan&&<button className="text-sm text-sky-300" onClick={onRevisePlan}>Revise SOD</button>}
          {onOpenIntakeCapture && (
            <button
              type="button"
              onClick={onOpenIntakeCapture}
              disabled={!canWrite}
              data-testid="open-intake-capture-btn"
              title={
                canWrite
                  ? 'Open reviewed manual task capture'
                  : 'Capture disabled in Read-Only mode'
              }
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-700/90 bg-panel px-4 text-xs font-medium text-slate-200 transition-colors hover:border-action/50 hover:text-white disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <FilePlus2 className="h-4 w-4 text-action" />
              <span>Capture / Intake</span>
            </button>
          )}
          <button
            type="button"
            onClick={onApproveSodAndFocus}
            data-testid="approve-sod-primary-btn"
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-action px-5 text-sm font-semibold text-action-ink transition-colors hover:bg-action-bright whitespace-nowrap shrink-0"
          >
            <span>{sodApproval ? 'Enter Focus' : 'Approve SOD & Enter Focus'}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
        {/* Decorative only. The visible range and total below remain authoritative. */}
        <div className="scan-instrument" aria-hidden="true">
          <div className="scan-lights" key={`${tab}-${page}-${levelFilter}-${partyFilter}`}>
            {[0, 1, 2].map((slot) => (
              <span key={slot} data-lit={slot < activeSlice.visible.length} />
            ))}
          </div>
        </div>
      </div>

      {personalPlan}
      {/* Native SOD Proof Status Bar */}
      <div className="rounded-xl border border-slate-800/90 bg-panel px-4 py-3 text-xs space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-slate-300">
            <ShieldCheck className={`h-4 w-4 shrink-0 ${sodApproval ? 'text-emerald-400' : 'text-action'}`} />
            {staff ? (
              <span>{sodApproval ? 'SOD approved' : 'SOD draft'} · {approvedQueueIds.length} queued · {easternDay} ET</span>
            ) : sodApproval ? (
              <span>
                SOD approved natively ({sodApproval.schemaVersion}) · {approvedQueueIds.length} queued · Proof{' '}
                <span className="font-mono-tabular text-slate-400">{sodApproval.contentHash.slice(0, 12)}</span>
              </span>
            ) : (
              <span>
                Draft SOD for {easternDay} ({approvedQueueIds.length} tasks queued) · Native staff approval required before lock
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            {sodApproval?.planText && (
              <button
                type="button"
                onClick={() => setShowSodPreview((v) => !v)}
                className="font-medium text-action hover:underline whitespace-nowrap"
              >
                {showSodPreview ? 'Hide approved SOD' : 'Preview approved SOD'}
              </button>
            )}
            {!staff && <span className="text-slate-500">Zero auto-sends · Updates existing tasks in place</span>}
          </div>
        </div>
        {showSodPreview && sodApproval?.planText && (
          <pre className="whitespace-pre-wrap rounded-lg border border-slate-800 bg-canvas p-3 font-mono-tabular text-[11px] leading-relaxed text-slate-200">
            {staff && <span>Proof · {sodApproval.schemaVersion} · {sodApproval.contentHash.slice(0,12)}{'\n'}</span>}
            {sodApproval.planText}
          </pre>
        )}
      </div>

      {/* Segmented Tabs */}
      <div
        role="tablist"
        aria-label="Scan triage sections"
        className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800 bg-panel p-1.5"
      >
        {(
          [
            { id: 'intake', label: `Intake Review (${pendingIntake.length})` },
            { id: 'priority', label: `Priority L1–L3 (${actionableTasks.length})` },
            { id: 'waiting', label: `Waiting On (${waitingTasks.length})` },
            { id: 'renewals', label: `Renewal Watch (${renewals.length})` },
          ] as Array<{ id: ScanTab; label: string }>
        ).map((item) => (
          <button
            key={item.id}
            role="tab"
            type="button"
            aria-selected={tab === item.id}
            onClick={() => switchTab(item.id)}
            className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === item.id
                ? 'bg-action/16 text-slate-100 ring-1 ring-action/30'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Sub-filters for Priority & Waiting On */}
      {tab === 'priority' && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-400">Priority filter:</span>
          {(['all', 1, 2, 3] as const).map((lvl) => (
            <button
              key={String(lvl)}
              type="button"
              onClick={() => {
                setLevelFilter(lvl);
                setPage(0);
              }}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                levelFilter === lvl
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {lvl === 'all' ? 'All levels' : `Level ${lvl}`}
            </button>
          ))}
        </div>
      )}

      {tab === 'waiting' && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-400">Waiting on:</span>
          {WAITING_PARTIES.map((party) => (
            <button
              key={party}
              type="button"
              onClick={() => {
                setPartyFilter(party);
                setPage(0);
              }}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                partyFilter === party
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {party}
            </button>
          ))}
        </div>
      )}

      {/* Window Cap Header (Max 3 Actionable Items) */}
      <div className="flex flex-wrap gap-2 items-center justify-between text-xs text-slate-400">
        <span>
          {activeTotal ? `${activeSlice.startNum}–${activeSlice.endNum} of ${activeTotal}` : 'No items in this view'}
        </span>
        {activeSlice.totalPages > 1 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={activeSlice.page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-800 px-2.5 text-slate-300 hover:bg-slate-800 disabled:opacity-35"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev 3
            </button>
            <span className="font-mono-tabular text-slate-400">
              {activeSlice.page + 1} / {activeSlice.totalPages}
            </span>
            <button
              type="button"
              disabled={activeSlice.page >= activeSlice.totalPages - 1}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-800 px-2.5 text-slate-300 hover:bg-slate-800 disabled:opacity-35"
            >
              Next 3
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Tab Content — Max 3 Cards Visible */}
      <div className="space-y-3" data-testid="scan-window-list">
        {tab === 'intake' && (
          <>
            {intakeSlice.visible.length === 0 ? (
              <div className="hud-panel rounded-xl p-8 text-center">
                <CheckCircle2 className="mx-auto h-6 w-6 text-emerald-400" />
                <p className="mt-2 text-sm font-medium text-slate-200">
                  Intake review clear
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  {staff ? 'Use Capture / Intake for a new task.' : 'All structured proposals from Brain intake have been reviewed.'}
                </p>
              </div>
            ) : (
              intakeSlice.visible.map((proposal) => {
                const matched = proposal.matchedTaskId
                  ? tasks.find((t) => t.id === proposal.matchedTaskId)
                  : null;
                const missingFields: string[] = [];
                if (!proposal.propertyLabel) missingFields.push('Property blank');
                if (!proposal.unitLabel) missingFields.push('Unit blank');
                if (!proposal.category) missingFields.push('Category blank');
                if (proposal.reportedAmountCents === null && proposal.category === 'Notice') {
                  missingFields.push('Balance blank — verify REI Hub');
                }
                return (
                  <article key={proposal.id} className="hud-panel rounded-xl p-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <p className="text-xs text-slate-400">
                          <span className="font-mono-tabular text-slate-300">{proposal.code}</span>
                          {' · '}
                          {proposal.source}
                          {' · '}
                          {proposal.receivedAtLabel}
                          {' · '}
                          Level {proposal.priorityLevel}
                          {' · '}
                          {[proposal.propertyLabel, proposal.unitLabel].filter(Boolean).join(' ') || 'Unassigned property'}
                        </p>
                        <h2 className="font-display text-base font-semibold text-slate-100">
                          {proposal.title}
                        </h2>
                        <p className="text-sm text-slate-300">{proposal.proposedAction}</p>
                      </div>
                    </div>

                    {/* Explicit Anti-Guessing & Deposit Flags */}
                    {(missingFields.length > 0 || proposal.depositUnverified) && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-amber-300">
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Flagged before approval:
                        </span>
                        {proposal.depositUnverified && (
                          <span>Deposit report only — funds NOT verified credited</span>
                        )}
                        {missingFields.map((flag) => (
                          <span key={flag}>· {flag}</span>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {matched ? (
                          <button
                            type="button"
                            onClick={() => onApproveIntake(proposal.id, 'merge')}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-action/40 bg-action/12 px-3.5 text-xs font-medium text-slate-100 hover:bg-action/20 whitespace-nowrap"
                          >
                            <GitMerge className="h-3.5 w-3.5 text-action" />
                            Update existing {matched.code}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onApproveIntake(proposal.id, 'create')}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-action/40 bg-action/12 px-3.5 text-xs font-medium text-slate-100 hover:bg-action/20 whitespace-nowrap"
                          >
                            <Check className="h-3.5 w-3.5 text-action" />
                            Approve into Queue
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onParkIntake(proposal.id)}
                          className="h-9 rounded-lg border border-slate-700/80 px-3 text-xs text-slate-300 hover:border-slate-600 hover:text-white whitespace-nowrap"
                        >
                          Park for later
                        </button>
                        <button
                          type="button"
                          onClick={() => onDismissIntake(proposal.id)}
                          className="h-9 px-2.5 text-xs text-slate-400 hover:text-slate-200 whitespace-nowrap"
                        >
                          Dismiss
                        </button>
                      </div>
                      {matched && (
                        <span className="text-[11px] text-slate-400">
                          Duplicate guard: matched open {matched.code}
                        </span>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </>
        )}

        {tab === 'priority' &&
          prioritySlice.visible.map((task) => {
            const inQueue = approvedQueueIds.includes(task.id);
            const flags = detectMissingFieldFlags(task);
            return (
              <article key={task.id} className="hud-panel rounded-xl p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-xs text-slate-400">
                      <span className="font-mono-tabular text-slate-300">{task.code}</span>
                      {' · '}
                      Level {task.priorityLevel}
                      {' · '}
                      {[task.propertyLabel, task.unitLabel].filter(Boolean).join(' ') || 'Unassigned'}
                      {task.dueDate ? ` · Due ${task.dueDate}` : ' · Undated actionable'}
                    </p>
                    <h2 className="font-display text-base font-semibold text-slate-100">
                      {task.title}
                    </h2>
                    <p className="text-sm text-slate-300">{task.nextAction}</p>
                  </div>
                </div>
                {flags.length > 0 && (
                  <p className="text-xs text-amber-300">
                    Flags: {flags.join(' · ')}
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleQueueMembership(task.id)}
                      className={`h-9 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                        inQueue
                          ? 'border-action/40 bg-action/12 text-slate-100'
                          : 'border-slate-700 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      {inQueue ? 'In Tonight’s Queue' : 'Add to Tonight’s Queue'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onJumpToFocusTask(task.id)}
                      className="h-9 rounded-lg border border-slate-700 px-3 text-xs text-slate-300 hover:text-white whitespace-nowrap"
                    >
                      Focus Now →
                    </button>
                    {onInspectTask && (
                      <button
                        type="button"
                        onClick={() => onInspectTask(task.id)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-800 px-3 text-xs text-slate-300 hover:border-slate-600 hover:text-white whitespace-nowrap"
                      >
                        <Edit3 className="h-3.5 w-3.5 text-slate-400" />
                        Inspect
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}

        {tab === 'waiting' &&
          (waitingSlice.visible.length === 0 ? (
            <div className="hud-panel rounded-xl p-8 text-center text-sm text-slate-400">
              No recorded waiting-on dependencies match this filter.
            </div>
          ) : (
            waitingSlice.visible.map((task) => (
              <article key={task.id} className="hud-panel rounded-xl p-5 space-y-3">
                <div className="space-y-1">
                  <p className="text-xs text-slate-400">
                    <span className="font-mono-tabular text-slate-300">{task.code}</span>
                    {' · '}
                    <span className="text-amber-300 font-medium">Waiting on {task.waitingOn}</span>
                    {task.waitingSinceHours !== null ? ` · ${task.waitingSinceHours}h elapsed` : ''}
                    {' · '}
                    {[task.propertyLabel, task.unitLabel].filter(Boolean).join(' ')}
                  </p>
                  <h2 className="font-display text-base font-semibold text-slate-100">
                    {task.title}
                  </h2>
                  <p className="text-sm text-slate-300">
                    {task.blockedReason ?? task.nextAction}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-3">
                  <button
                    type="button"
                    onClick={() => copyFollowUpDraft(task)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-700 px-3 text-xs text-slate-200 hover:border-action/40 whitespace-nowrap"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {copiedId === task.id ? 'Draft copied (manual send)' : 'Copy follow-up draft'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onResolveWaiting(task.id)}
                    className="h-9 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 text-xs font-medium text-emerald-300 hover:bg-emerald-500/18 whitespace-nowrap"
                  >
                    Dependency cleared → Queue
                  </button>
                  {onInspectTask && (
                    <button
                      type="button"
                      onClick={() => onInspectTask(task.id)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-800 px-3 text-xs text-slate-300 hover:border-slate-600 hover:text-white whitespace-nowrap"
                    >
                      <Edit3 className="h-3.5 w-3.5 text-slate-400" />
                      Inspect
                    </button>
                  )}
                </div>
              </article>
            ))
          ))}

        {tab === 'renewals' &&
          renewalSlice.visible.map((ren) => (
            <article key={ren.id} className="hud-panel rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs text-slate-400">
                  Lease ends <span className="font-mono-tabular text-slate-200">{ren.leaseEndDate}</span>
                  {' · '}
                  <span className={ren.daysRemaining <= 45 ? 'text-amber-300 font-medium' : 'text-slate-300'}>
                    {ren.daysRemaining} days left
                  </span>
                  {' · '}
                  {ren.status}
                </p>
                <h2 className="font-display text-base font-semibold text-slate-100">
                  {ren.propertyLabel} {ren.unitLabel}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onOpenModuleForTask('renewals', ren.linkedTaskId, ren.id)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-700 px-3.5 text-xs font-medium text-slate-200 hover:border-action/40 hover:text-white whitespace-nowrap"
              >
                <span>Open in Renewals</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </button>
            </article>
          ))}
      </div>
    </section>
  );
}
