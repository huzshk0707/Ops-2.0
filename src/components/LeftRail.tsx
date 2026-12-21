import {
  Building2,
  Landmark,
  Compass,
  Database,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  KeyRound,
  LayoutList,
  Map,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Users,
} from 'lucide-react';
import type { BackendConnectionState, OperatingMode, OpsModuleId, ShiftStage, WorkspaceMode } from '../types/ops';

interface LeftRailProps {
  stage: ShiftStage;
  workspaceMode: WorkspaceMode;
  activeModule: OpsModuleId;
  activeTaskCode: string | null;
  pausedCount: number;
  parkedCount: number;
  pendingIntakeCount: number;
  privateAccess?: string;
  operatingMode: OperatingMode;
  backendState: BackendConnectionState;
  onSelectStage: (stage: ShiftStage) => void;
  onSelectFullList: () => void;
  onSelectModule: (mod: OpsModuleId) => void;
  onOpenBackendModal: () => void;
  onResetDemo: () => void;
}

const STAGES: Array<{ id: ShiftStage; label: string; index: string }> = [
  { id: 'boot', label: 'Boot', index: '01' },
  { id: 'scan', label: 'Scan', index: '02' },
  { id: 'focus', label: 'Focus', index: '03' },
  { id: 'debrief', label: 'Debrief', index: '04' },
];

const MODULES: Array<{ id: OpsModuleId; label: string; icon: typeof FileText }> = [
  { id: 'notices', label: 'Notices', icon: FileText },
  { id: 'renewals', label: 'Leases & Renewals', icon: FileCheck2 },
  { id: 'new-lease', label: 'Prepare New Lease', icon: FileSpreadsheet },
  { id: 'leasing', label: 'Listings & Leads', icon: Users },
  { id: 'portfolio', label: 'Portfolio', icon: Building2 },
  { id: 'finance', label: 'Financial Schedule', icon: Landmark },
  { id: 'secure-vault', label: 'Secure Vault', icon: KeyRound },
];

export function LeftRail({
  stage,
  workspaceMode,
  activeModule,
  activeTaskCode,
  pausedCount,
  parkedCount,
  pendingIntakeCount,
  privateAccess,
  operatingMode,
  backendState,
  onSelectStage,
  onSelectFullList,
  onSelectModule,
  onOpenBackendModal,
  onResetDemo,
}: LeftRailProps) {
  const isCommandDeck = activeModule === 'command-deck';
  const isStagingWriteTest = operatingMode === 'staging_write_test';
  const isStaging = operatingMode === 'staging_readonly' || isStagingWriteTest;
  const isStagingConnected =
    isStaging &&
    (backendState.status === 'connected_readonly' || backendState.status === 'connected_write_test');

  return (
    <aside
      aria-label="Workspace navigation"
      className="ops-rail flex w-60 shrink-0 flex-col border-r border-slate-800/80 bg-chrome/95 select-none"
    >
      {/* Brand Wordmark */}
      <div className="flex h-16 items-center gap-3 border-b border-slate-800/80 px-5">
        <span
          aria-hidden="true"
          className="ops-crest flex h-7 w-7 items-center justify-center rounded-md border border-action/35 bg-action/10 text-action"
        >
          <Compass className="h-4 w-4" />
        </span>
        <span className="font-display text-sm font-semibold tracking-[0.06em] text-slate-100 whitespace-nowrap shrink-0">
          OAKTOWN OPS
        </span>
      </div>

      {/* Scrollable Nav Body */}
      <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
        {/* Command Deck Stages */}
        <div>
          <p className="px-2.5 pb-2 text-[11px] font-medium tracking-wider text-slate-400">
            Command Deck
          </p>
          <div className="space-y-1">
            {STAGES.map((item) => {
              const active = isCommandDeck && workspaceMode === 'deck' && stage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onSelectStage(item.id)}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2.5 text-left text-sm transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-action/12 text-[#F8FAFC] ring-1 ring-action/35'
                      : 'text-slate-300 hover:bg-slate-800/55 hover:text-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <span
                      className={`font-mono-tabular text-xs ${
                        active ? 'text-action' : 'text-slate-500'
                      }`}
                    >
                      {item.index}
                    </span>
                    <span className="font-medium">{item.label}</span>
                  </span>
                  {item.id === 'scan' && pendingIntakeCount > 0 && (
                    <span className="font-mono-tabular text-xs text-slate-400">
                      {pendingIntakeCount}
                    </span>
                  )}
                  {item.id === 'focus' && pausedCount > 0 && (
                    <span className="font-mono-tabular text-xs text-amber-400">
                      {pausedCount} paused
                    </span>
                  )}
                </button>
              );
            })}

            <button
              type="button"
              aria-current={isCommandDeck && workspaceMode === 'full-list' ? 'page' : undefined}
              onClick={onSelectFullList}
              className={`mt-2 flex w-full items-center justify-between rounded-lg px-2.5 py-2.5 text-left text-sm transition-colors whitespace-nowrap ${
                isCommandDeck && workspaceMode === 'full-list'
                  ? 'bg-action/12 text-[#F8FAFC] ring-1 ring-action/35'
                  : 'text-slate-300 hover:bg-slate-800/55 hover:text-slate-100'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <LayoutList className="h-4 w-4 text-slate-400" />
                <span className="font-medium">Full List &amp; Bulk</span>
              </span>
            </button>
          </div>
        </div>

        {/* Linked Operational Modules */}
        <div>
          <div className="flex items-center justify-between px-2.5 pb-2">
            <p className="text-[11px] font-medium tracking-wider text-slate-400">
              Operations
            </p>
            {activeTaskCode && (
              <span className="font-mono-tabular text-[11px] text-action/90">
                {activeTaskCode}
              </span>
            )}
          </div>
          <div className="space-y-1">
            {MODULES.map((mod) => {
              const Icon = mod.icon;
              const active = activeModule === mod.id;
              return (
                <button
                  key={mod.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onSelectModule(mod.id)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-left text-sm transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-action/12 text-[#F8FAFC] ring-1 ring-action/35'
                      : 'text-slate-300 hover:bg-slate-800/55 hover:text-slate-100'
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-action' : 'text-slate-400'}`} />
                  <span className="truncate font-medium">{mod.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Roadmap, Parity & Governance */}
        <div>
          <p className="px-2.5 pb-2 text-[11px] font-medium tracking-wider text-slate-400">
            Evolution
          </p>
          <button
            type="button"
            aria-current={activeModule === 'roadmap' ? 'page' : undefined}
            onClick={() => onSelectModule('roadmap')}
            className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-left text-sm transition-colors whitespace-nowrap ${
              activeModule === 'roadmap'
                ? 'bg-action/12 text-[#F8FAFC] ring-1 ring-action/35'
                : 'text-slate-300 hover:bg-slate-800/55 hover:text-slate-100'
            }`}
          >
            <Map className={`h-4 w-4 shrink-0 ${activeModule === 'roadmap' ? 'text-action' : 'text-slate-400'}`} />
            <span className="truncate font-medium">Parity &amp; Roadmap</span>
          </button>
        </div>
      </nav>

      {/* Explicit Operating Mode Footer */}
      <div className="border-t border-slate-800/80 p-3.5 text-xs">
        <div className="rounded-lg border border-slate-800 bg-panel p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            {isStagingConnected && isStagingWriteTest ? (
              <span className="flex items-center gap-1.5 text-emerald-300 font-medium truncate">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Staging Write-Test</span>
              </span>
            ) : isStagingConnected ? (
              <span className="flex items-center gap-1.5 text-emerald-300 font-medium truncate">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                <span className="whitespace-normal">{privateAccess ? 'Private · ' + privateAccess : 'Staging Read-Only'}</span>
              </span>
            ) : isStaging ? (
              <span className="flex items-center gap-1.5 text-action font-medium truncate">
                <Database className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  {isStagingWriteTest ? 'Staging Write-Test' : 'Staging Backend'}
                </span>
              </span>
            ) : (
              <span className="flex items-center gap-1.5 text-amber-300 font-medium truncate">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Synthetic Demo Mode</span>
              </span>
            )}
          </div>
          <p className="text-[11px] leading-relaxed text-slate-400 truncate">
            {isStagingConnected && backendState.session
              ? privateAccess ? `${backendState.recordCounts.tasks} tasks` : `${backendState.session.email} · ${backendState.recordCounts.tasks} tasks`
              : isStaging
                ? 'Auth/config required · No demo fallback'
                : `Fictional data only · Local preview · ${parkedCount} parked`}
          </p>
          <div className="flex items-center justify-between pt-1 gap-2">
            <button
              type="button"
              onClick={onOpenBackendModal}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-action hover:text-highlight transition-colors whitespace-nowrap"
            >
              <SlidersHorizontal className="h-3 w-3" />
              {backendState.endpointHost==='Native staff'?'Refresh records':'Switch mode'}
            </button>
            {!isStaging && (
              <button
                type="button"
                onClick={onResetDemo}
                className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200 transition-colors whitespace-nowrap"
                title="Reset synthetic demo data and timers"
              >
                <RotateCcw className="h-3 w-3" />
                Reset demo
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}

// Keep unused icon import guard clean if needed
export { Sparkles };
