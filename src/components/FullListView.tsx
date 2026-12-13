import { useMemo, useState } from 'react';
import { ArchiveRestore, ArrowLeft, CheckSquare, Edit3, ExternalLink, Search, Square } from 'lucide-react';
import { formatDurationWords } from '../domain/opsEngine';
import type { OpsTask, TaskStatus, WaitingParty } from '../types/ops';

interface FullListViewProps {
  tasks: OpsTask[];
  archivedTasks?: OpsTask[];
  approvedQueueIds: string[];
  activeTaskId: string | null;
  onFocusTask: (taskId: string) => void;
  onInspectTask?: (taskId: string) => void;
  onRestoreTask?: (task: OpsTask) => void;
  onBulkAddToQueue: (taskIds: string[]) => void;
  onBulkSetWaiting: (taskIds: string[], party: WaitingParty) => void;
  onBulkDefer: (taskIds: string[]) => void;
  onReturnToDeck: () => void;
}

export function FullListView({
  tasks,
  archivedTasks = [],
  approvedQueueIds,
  activeTaskId,
  onFocusTask,
  onInspectTask,
  onRestoreTask,
  onBulkAddToQueue,
  onBulkSetWaiting,
  onBulkDefer,
  onReturnToDeck,
}: FullListViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'waiting' | 'completed' | 'archived' | 'all'>('active');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);

  const combinedArchived = useMemo(() => {
    const map = new Map<string, OpsTask>();
    for (const t of tasks) {
      if (t.archived) map.set(t.id, t);
    }
    for (const t of archivedTasks) {
      map.set(t.id, { ...t, archived: true });
    }
    return Array.from(map.values());
  }, [tasks, archivedTasks]);

  const visibleTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const source = statusFilter === 'archived' ? combinedArchived : tasks.filter((t) => !t.archived);
    return source.filter((t) => {
      if (statusFilter === 'active' && (t.status === 'completed' || t.status === 'deferred')) return false;
      if (statusFilter === 'waiting' && t.status !== 'waiting' && t.status !== 'blocked' && !t.waitingOn) return false;
      if (statusFilter === 'completed' && t.status !== 'completed') return false;
      if (!q) return true;
      return (
        t.code.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        (t.propertyLabel ?? '').toLowerCase().includes(q) ||
        (t.unitLabel ?? '').toLowerCase().includes(q) ||
        (t.waitingOn ?? '').toLowerCase().includes(q)
      );
    });
  }, [tasks, combinedArchived, search, statusFilter]);

  const allSelected = visibleTasks.length > 0 && visibleTasks.every((t) => selectedIds.includes(t.id));

  const toggleAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(visibleTasks.map((t) => t.id));
    }
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const runBulk = (label: string, fn: () => void) => {
    if (selectedIds.length === 0) return;
    fn();
    setBulkNotice(`${label} applied to ${selectedIds.length} task${selectedIds.length > 1 ? 's' : ''}.`);
    setSelectedIds([]);
    setTimeout(() => setBulkNotice(null), 3000);
  };

  const statusText = (s: TaskStatus, waitingOn: WaitingParty | null) => {
    if (waitingOn) return `Waiting on ${waitingOn}`;
    if (s === 'in_progress') return 'In progress';
    if (s === 'completed') return 'Completed';
    if (s === 'deferred') return 'Deferred';
    if (s === 'blocked') return 'Blocked';
    return 'Open';
  };

  return (
    <section aria-labelledby="full-list-heading" className="mx-auto max-w-6xl px-6 py-8 space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-[0.14em] text-[#38BDF8]">
            PRESERVED FULL LIST &amp; BULK OPERATIONS
          </p>
          <h1 id="full-list-heading" className="mt-1.5 font-display text-2xl font-semibold text-slate-100">
            All Operations Tasks
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Full-width bulk triage retained alongside the 3-item Command Deck. No records duplicated.
          </p>
        </div>

        <button
          type="button"
          onClick={onReturnToDeck}
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#38BDF8]/40 bg-[#38BDF8]/12 px-4 text-xs font-semibold text-slate-100 hover:bg-[#38BDF8]/20 whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="h-3.5 w-3.5 text-[#38BDF8]" />
          <span>Return to Command Deck</span>
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by code, property, unit, Leslie, Garry…"
            aria-label="Search all tasks"
            className="h-10 w-full rounded-lg border border-slate-800 bg-[#0A111D] pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#38BDF8] focus:outline-none"
          />
        </div>

        <div role="group" aria-label="Task status filter" className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-800 bg-[#0A111D] p-1 text-xs">
          {(
            [
              { id: 'active', label: 'Active' },
              { id: 'waiting', label: 'Waiting On' },
              { id: 'completed', label: 'Completed' },
              { id: 'archived', label: `Archived (${combinedArchived.length})` },
              { id: 'all', label: 'All' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setStatusFilter(f.id);
                setSelectedIds([]);
              }}
              className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                statusFilter === f.id ? 'bg-[#38BDF8]/18 text-slate-100' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Reviewed Bulk Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0A111D] px-4 py-3 text-xs">
        <span className="font-mono-tabular text-slate-300">
          {selectedIds.length} selected · {visibleTasks.length} shown
        </span>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={selectedIds.length === 0}
            onClick={() => runBulk('Added to Focus Queue', () => onBulkAddToQueue(selectedIds))}
            className="h-8 rounded-md border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-3 font-medium text-slate-100 hover:bg-[#38BDF8]/20 disabled:opacity-35 whitespace-nowrap"
          >
            Add to Focus Queue
          </button>
          <button
            type="button"
            disabled={selectedIds.length === 0}
            onClick={() => runBulk('Marked Waiting on Leslie', () => onBulkSetWaiting(selectedIds, 'Leslie'))}
            className="h-8 rounded-md border border-slate-700 px-3 text-slate-200 hover:border-amber-500/40 disabled:opacity-35 whitespace-nowrap"
          >
            Waiting on Leslie
          </button>
          <button
            type="button"
            disabled={selectedIds.length === 0}
            onClick={() => runBulk('Marked Waiting on Garry', () => onBulkSetWaiting(selectedIds, 'Garry'))}
            className="h-8 rounded-md border border-slate-700 px-3 text-slate-200 hover:border-amber-500/40 disabled:opacity-35 whitespace-nowrap"
          >
            Waiting on Garry
          </button>
          <button
            type="button"
            disabled={selectedIds.length === 0}
            onClick={() => runBulk('Deferred selected tasks', () => onBulkDefer(selectedIds))}
            className="h-8 rounded-md border border-slate-700 px-3 text-slate-300 hover:border-slate-500 disabled:opacity-35 whitespace-nowrap"
          >
            Defer Selected
          </button>
        </div>
      </div>

      {bulkNotice && (
        <p role="status" className="text-xs text-emerald-300">
          {bulkNotice}
        </p>
      )}

      {/* High-Density Data Table */}
      <div className="hud-panel overflow-x-auto rounded-xl">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-800 text-xs font-medium text-slate-400">
              <th className="w-10 px-4 py-3">
                <button
                  type="button"
                  onClick={toggleAll}
                  aria-label={allSelected ? 'Deselect all visible tasks' : 'Select all visible tasks'}
                  className="text-slate-400 hover:text-slate-100"
                >
                  {allSelected ? <CheckSquare className="h-4 w-4 text-[#38BDF8]" /> : <Square className="h-4 w-4" />}
                </button>
              </th>
              <th className="px-3 py-3">Code</th>
              <th className="px-3 py-3">Task &amp; Property</th>
              <th className="px-3 py-3">Level</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-3 py-3">Due (ET)</th>
              <th className="px-3 py-3 text-right">Timer</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {visibleTasks.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-400">
                  No tasks match this filter.
                </td>
              </tr>
            ) : (
              visibleTasks.map((task) => {
                const checked = selectedIds.includes(task.id);
                const isFocused = activeTaskId === task.id;
                const inQueue = approvedQueueIds.includes(task.id);
                return (
                  <tr
                    key={task.id}
                    className={`transition-colors hover:bg-slate-800/35 ${
                      isFocused ? 'bg-[#38BDF8]/6' : ''
                    }`}
                  >
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleOne(task.id)}
                        aria-label={`Select ${task.code}`}
                        className="text-slate-400 hover:text-slate-100"
                      >
                        {checked ? <CheckSquare className="h-4 w-4 text-[#38BDF8]" /> : <Square className="h-4 w-4" />}
                      </button>
                    </td>
                    <td className="px-3 py-3 font-mono-tabular text-xs text-slate-300 whitespace-nowrap">
                      {task.code}
                    </td>
                    <td className="px-3 py-3 min-w-[260px]">
                      <p className="font-medium text-slate-100">{task.title}</p>
                      <p className="text-xs text-slate-400">
                        {[task.propertyLabel, task.unitLabel].filter(Boolean).join(' ') || 'Unassigned'}
                        {inQueue ? ' · In tonight’s queue' : ''}
                      </p>
                    </td>
                    <td className="px-3 py-3 font-mono-tabular text-xs text-slate-300 whitespace-nowrap">
                      L{task.priorityLevel}
                    </td>
                    <td className="px-3 py-3 text-xs whitespace-nowrap">
                      <span
                        className={
                          task.waitingOn
                            ? 'text-amber-300'
                            : task.status === 'completed'
                              ? 'text-emerald-300'
                              : 'text-slate-300'
                        }
                      >
                        {statusText(task.status, task.waitingOn)}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-mono-tabular text-xs text-slate-400 whitespace-nowrap">
                      {task.dueDate ?? '—'}
                    </td>
                    <td className="px-3 py-3 text-right font-mono-tabular text-xs text-slate-300 whitespace-nowrap">
                      {task.elapsedSeconds > 0 ? formatDurationWords(task.elapsedSeconds) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-3">
                        {onInspectTask && (
                          <button
                            type="button"
                            onClick={() => onInspectTask(task.id)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-300 hover:text-white"
                          >
                            <Edit3 className="h-3 w-3" />
                            <span>Inspect</span>
                          </button>
                        )}
                        {task.archived && onRestoreTask ? (
                          <button
                            type="button"
                            onClick={() => onRestoreTask(task)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-emerald-300 hover:text-emerald-200"
                          >
                            <ArchiveRestore className="h-3 w-3" />
                            <span>Restore</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onFocusTask(task.id)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#38BDF8] hover:text-[#72C9FA]"
                          >
                            <span>{isFocused ? 'In Focus' : 'Focus'}</span>
                            <ExternalLink className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
