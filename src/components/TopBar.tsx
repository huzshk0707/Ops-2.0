import { ThemePicker } from '../themes/Appearance';
import { Command, EyeOff, Inbox, Menu, Zap } from 'lucide-react';
import type { DualClockReading } from '../domain/opsEngine';
import type { OpsModuleId, ShiftStage, WorkspaceMode } from '../types/ops';

interface TopBarProps {
  clocks: DualClockReading;
  stage: ShiftStage;
  workspaceMode: WorkspaceMode;
  activeModule: OpsModuleId;
  lowStim: boolean;
  parkedCount: number;
  hasPendingInterruption: boolean;
  onToggleWorkspaceMode: (mode: WorkspaceMode) => void;
  onToggleLowStim: () => void;
  onOpenParkIt: () => void;
  onOpenPalette: () => void;
  onSimulateInterruption?: () => void;
  onToggleMobileNav: () => void;
}

const STAGE_LABELS: Record<ShiftStage, string> = {
  boot: 'Boot',
  scan: 'Scan',
  focus: 'Focus',
  debrief: 'Debrief',
};

const MODULE_LABELS: Record<OpsModuleId, string> = {
  'command-deck': 'Command Deck',
  notices: 'Notices',
  renewals: 'Leases & Renewals',
  'new-lease': 'Prepare New Lease',
  leasing: 'Listings & Leads',
  portfolio: 'Portfolio',
  finance: 'Financial Schedule',
  'secure-vault': 'Secure Vault',
  roadmap: 'Parity & Roadmap',
};

export function TopBar({
  clocks,
  stage,
  workspaceMode,
  activeModule,
  lowStim,
  parkedCount,
  hasPendingInterruption,
  onToggleWorkspaceMode,
  onToggleLowStim,
  onOpenParkIt,
  onOpenPalette,
  onSimulateInterruption,
  onToggleMobileNav,
}: TopBarProps) {
  const breadcrumb =
    activeModule === 'command-deck'
      ? workspaceMode === 'full-list'
        ? 'Command Deck / Full List & Bulk'
        : `Command Deck / ${STAGE_LABELS[stage]}`
      : `Operations / ${MODULE_LABELS[activeModule]}`;

  return (
    <header className="ops-header flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-800/80 bg-chrome/90 px-4 lg:px-6 backdrop-blur-md">
      {/* Left: Mobile nav button + Contextual Breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onToggleMobileNav}
          aria-label="Toggle navigation sidebar"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-800 text-slate-300 hover:bg-slate-800/70 lg:hidden shrink-0"
        >
          <Menu className="h-4 w-4" />
        </button>
        <span className="hidden sm:inline truncate text-sm font-medium text-slate-100 whitespace-nowrap">
          {breadcrumb}
        </span>
      </div>

      {/* Right: Live Dual Eastern/IST Clocks + Workspace Controls */}
      <div className="flex items-center gap-2 shrink-0">
        {/* Dual Clocks */}
        <div
          aria-label="Eastern and India shift clocks"
          className="hidden md:flex items-center gap-2.5 rounded-lg border border-slate-800/90 bg-control px-2.5 py-1.5 text-xs whitespace-nowrap"
        >
          <div className="flex items-center gap-1.5">
            <span className="text-slate-400">{clocks.eastern.zone}</span>
            <time className="font-mono-tabular font-medium text-slate-100">
              {clocks.eastern.time}
            </time>
          </div>
          <span aria-hidden="true" className="text-slate-700">
            /
          </span>
          <div className="flex items-center gap-1.5">
            <span className="text-slate-400">IST</span>
            <time className="font-mono-tabular font-medium text-action">
              {clocks.india.time}
            </time>
          </div>
        </div>

        {/* Deck vs Full List segmented switch */}
        <div
          role="group"
          aria-label="View mode"
          className="hidden sm:flex items-center rounded-lg border border-slate-800 bg-control p-0.5"
        >
          <button
            type="button"
            onClick={() => onToggleWorkspaceMode('deck')}
            aria-pressed={activeModule === 'command-deck' && workspaceMode === 'deck'}
            className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeModule === 'command-deck' && workspaceMode === 'deck'
                ? 'bg-action/18 text-slate-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Deck
          </button>
          <button
            type="button"
            onClick={() => onToggleWorkspaceMode('full-list')}
            aria-pressed={activeModule === 'command-deck' && workspaceMode === 'full-list'}
            className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeModule === 'command-deck' && workspaceMode === 'full-list'
                ? 'bg-action/18 text-slate-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Full List
          </button>
        </div>

        {/* Simulate Interruption button (Demo mode helper so reviewer can test pause/switch/resume anytime) */}
        {onSimulateInterruption && <button
          type="button"
          onClick={onSimulateInterruption}
          aria-label="Test Interruption"
          disabled={hasPendingInterruption}
          title="Test incoming urgent interruption workflow (demo preview)"
          className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/8 px-2.5 text-xs font-medium text-amber-300 transition-colors hover:bg-amber-500/15 disabled:opacity-45 whitespace-nowrap shrink-0"
        >
          <Zap className="h-3.5 w-3.5" />
          <span className="hidden min-[1440px]:inline">Test Interruption</span>
        </button>}

        {/* Park It quick capture */}
        <button
          type="button"
          onClick={onOpenParkIt}
          className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-800 bg-control px-2.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-700 hover:text-white whitespace-nowrap shrink-0"
        >
          <Inbox className="h-3.5 w-3.5 text-slate-400" />
          <span>Park It</span>
          {parkedCount > 0 && (
            <span className="font-mono-tabular text-slate-400">({parkedCount})</span>
          )}
        </button>

        <ThemePicker />

        {/* Low-Stimulation toggle */}
        <button
          type="button"
          onClick={onToggleLowStim}
          aria-label={lowStim ? 'Low-Stim On' : 'Low-Stim'}
          aria-pressed={lowStim}
          title="Turn off motion, glow, and blur for low-stimulation eye comfort"
          className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            lowStim
              ? 'border-action/40 bg-action/14 text-slate-100'
              : 'border-slate-800 bg-control text-slate-300 hover:border-slate-700 hover:text-white'
          }`}
        >
          <EyeOff className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{lowStim ? 'Low-Stim On' : 'Low-Stim'}</span>
        </button>

        {/* Cmd+K Command Palette */}
        <button
          type="button"
          onClick={onOpenPalette}
          aria-keyshortcuts="Control+k Meta+k"
          className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-800 bg-control px-2.5 text-xs font-medium text-slate-300 transition-colors hover:border-slate-700 hover:text-white whitespace-nowrap shrink-0"
        >
          <Command className="h-3.5 w-3.5" />
          <span className="sr-only">Open command palette</span>
          <span className="hidden sm:inline font-mono-tabular text-[11px] text-slate-400">Ctrl+K</span>
        </button>
      </div>
    </header>
  );
}
