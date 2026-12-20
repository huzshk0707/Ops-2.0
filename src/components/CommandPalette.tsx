import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Command, Search, X } from 'lucide-react';
import type { OpsModuleId, OpsTask, ShiftStage } from '../types/ops';

interface CommandPaletteProps {
  open: boolean;
  tasks: OpsTask[];
  activeTaskCode: string | null;
  onClose: () => void;
  onSelectStage: (stage: ShiftStage) => void;
  onSelectFullList: () => void;
  onSelectModule: (mod: OpsModuleId) => void;
  onFocusTask: (taskId: string) => void;
  onOpenParkIt: () => void;
  onSimulateInterruption?: () => void;
}

interface PaletteEntry {
  id: string;
  group: string;
  label: string;
  meta: string;
  run: () => void;
}

export function CommandPalette({
  open,
  tasks,
  activeTaskCode,
  onClose,
  onSelectStage,
  onSelectFullList,
  onSelectModule,
  onFocusTask,
  onOpenParkIt,
  onSimulateInterruption,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const entries = useMemo<PaletteEntry[]>(() => {
    const core: PaletteEntry[] = [
      { id: 'st-boot', group: 'Command Deck', label: '01 · Boot (Shift Open)', meta: 'Shift greeting & status', run: () => onSelectStage('boot') },
      { id: 'st-scan', group: 'Command Deck', label: '02 · Scan (Triage & SOD Approval)', meta: 'Intake, Waiting On, Renewals', run: () => onSelectStage('scan') },
      { id: 'st-focus', group: 'Command Deck', label: '03 · Focus (Single-Task Cockpit)', meta: 'Arc-Reactor timer & timesheet', run: () => onSelectStage('focus') },
      { id: 'st-debrief', group: 'Command Deck', label: '04 · Debrief (Personal EOD)', meta: 'Huzy-attributed EOD & tomorrow queue', run: () => onSelectStage('debrief') },
      { id: 'mode-bulk', group: 'Command Deck', label: 'Full List & Bulk Operations', meta: 'Multi-select & full table view', run: onSelectFullList },
      { id: 'act-park', group: 'Quick Actions', label: 'Park It — Capture distraction', meta: 'Shortcut: P', run: onOpenParkIt },
      ...(onSimulateInterruption ? [{ id: 'act-int', group: 'Quick Actions', label: 'Simulate incoming urgent interruption', meta: 'Test pause & switch flow', run: onSimulateInterruption }] : []),
      { id: 'mod-notices', group: 'Operations (Task-Linked)', label: 'Open Notices', meta: activeTaskCode ? `Bound to ${activeTaskCode}` : 'Unit picker, CSV & Firm Book', run: () => onSelectModule('notices') },
      { id: 'mod-renewals', group: 'Operations (Task-Linked)', label: 'Open Leases & Renewals', meta: activeTaskCode ? `Bound to ${activeTaskCode}` : 'Renewal watch & 5-page PDF', run: () => onSelectModule('renewals') },
      { id: 'mod-newlease', group: 'Operations (Task-Linked)', label: 'Open Prepare New Lease', meta: activeTaskCode ? `Bound to ${activeTaskCode}` : 'Page 8 editor & deposit packet', run: () => onSelectModule('new-lease') },
      { id: 'mod-leasing', group: 'Operations (Task-Linked)', label: 'Open Listings, Leads & Applications', meta: activeTaskCode ? `Bound to ${activeTaskCode}` : 'Guided workflows', run: () => onSelectModule('leasing') },
      { id: 'mod-finance', group: 'Operations (Task-Linked)', label: 'Open Financial Schedule', meta: 'Property profiles and loans', run: () => onSelectModule('finance') },
      { id: 'mod-portfolio', group: 'Operations (Task-Linked)', label: 'Open Portfolio', meta: activeTaskCode ? `Bound to ${activeTaskCode}` : 'Unit-level directory', run: () => onSelectModule('portfolio') },
      { id: 'mod-vault', group: 'Operations (Task-Linked)', label: 'Open Secure Vault', meta: 'Search protected records by exact ID', run: () => onSelectModule('secure-vault') },
      { id: 'mod-roadmap', group: 'Evolution', label: 'Roadmap & Oaktown Brain Cache', meta: 'Inspections, Maintenance, Accounting', run: () => onSelectModule('roadmap') },
    ];

    const taskEntries: PaletteEntry[] = tasks
      .filter((t) => !t.archived && t.status !== 'completed')
      .map((t) => ({
        id: `task-${t.id}`,
        group: 'Jump to Task in Focus',
        label: `${t.code} · ${t.title}`,
        meta: [t.propertyLabel, t.unitLabel, t.waitingOn ? `Waiting on ${t.waitingOn}` : `L${t.priorityLevel}`]
          .filter(Boolean)
          .join(' · '),
        run: () => onFocusTask(t.id),
      }));

    return [...core, ...taskEntries];
  }, [
    tasks,
    activeTaskCode,
    onSelectStage,
    onSelectFullList,
    onSelectModule,
    onFocusTask,
    onOpenParkIt,
    onSimulateInterruption,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries.slice(0, 12);
    return entries
      .filter((e) => e.label.toLowerCase().includes(q) || e.meta.toLowerCase().includes(q) || e.group.toLowerCase().includes(q))
      .slice(0, 12);
  }, [entries, query]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 px-4 pt-20 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="hud-panel-accent w-full max-w-xl overflow-hidden rounded-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-slate-800 px-4 py-3.5">
          <Search className="h-4 w-4 text-[#38BDF8] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter' && filtered[0]) {
                filtered[0].run();
                onClose();
              }
            }}
            placeholder="Jump to stage, task-linked tool, or active task…"
            aria-label="Search commands and tasks"
            className="w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto py-2">
          {filtered.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-slate-400">
              No matching stage, tool, or task.
            </p>
          ) : (
            filtered.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  item.run();
                  onClose();
                }}
                className="flex w-full items-center justify-between gap-4 px-4 py-2.5 text-left transition-colors hover:bg-[#38BDF8]/10"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-100">{item.label}</p>
                  <p className="truncate text-xs text-slate-400">
                    {item.group} · {item.meta}
                  </p>
                </div>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              </button>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-800 bg-[#070C14]/80 px-4 py-2.5 text-[11px] text-slate-400">
          <span className="flex items-center gap-1.5">
            <Command className="h-3 w-3 text-[#38BDF8]" />
            Tools opened here remain bound to your active Focus task
          </span>
          <span className="font-mono-tabular">Esc to close</span>
        </div>
      </div>
    </div>
  );
}
