import { ArrowRight, History, LayoutList, Play } from 'lucide-react';
import { formatDurationWords } from '../domain/opsEngine';
import type { DualClockReading } from '../domain/opsEngine';
import type { OpsTask, PausedTaskEntry } from '../types/ops';

import { useAppearance } from '../themes/Appearance';
import { DoomBoot } from '../themes/DoomBoot';

export interface BootStageProps {
  clocks: DualClockReading;
  urgentCount: number;
  waitingLeslieCount: number;
  waitingGarryCount: number;
  renewalDueCount: number;
  pendingIntakeCount: number;
  completedTonightCount: number;
  parkedCount: number;
  shiftStreak: number;
  activeTask: OpsTask | null;
  pausedTop: { entry: PausedTaskEntry; task: OpsTask } | null;
  onBeginScan: () => void;
  onResumeFocus: () => void;
  onOpenFullList: () => void;
}

export function BootStage(props: BootStageProps) {
  return useAppearance() === 'doom' ? <DoomBoot {...props} /> : <ClassicBoot {...props} />;
}

function ClassicBoot({
  clocks,
  urgentCount,
  waitingLeslieCount,
  waitingGarryCount,
  renewalDueCount,
  pendingIntakeCount,
  completedTonightCount,
  parkedCount,
  shiftStreak,
  activeTask,
  pausedTop,
  onBeginScan,
  onResumeFocus,
  onOpenFullList,
}: BootStageProps) {
  const statusSegments = [
    `${urgentCount} urgent`,
    `${waitingLeslieCount} waiting on Leslie`,
    ...(waitingGarryCount > 0 ? [`${waitingGarryCount} waiting on Garry`] : []),
    `${renewalDueCount} renewals due`,
    `${pendingIntakeCount} intake pending`,
  ];

  return (
    <section
      aria-labelledby="boot-heading"
      className="mx-auto flex min-h-[calc(100vh-8rem)] max-w-3xl flex-col items-center justify-center px-6 py-12 text-center"
    >
      {/* Calm ambient hairline arc emblem */}
      <div
        aria-hidden="true"
        className="mb-8 flex h-16 w-16 items-center justify-center rounded-full border border-action/30 bg-badge"
      >
        <svg viewBox="0 0 64 64" className="h-12 w-12">
          <circle
            cx="32"
            cy="32"
            r="26"
            fill="none"
            stroke="rgba(56, 189, 248, 0.16)"
            strokeWidth="1.5"
          />
          <circle
            cx="32"
            cy="32"
            r="26"
            fill="none"
            stroke="#38BDF8"
            strokeWidth="2"
            strokeDasharray="48 116"
            strokeLinecap="round"
            className="hud-arc-orbit"
          />
          <circle
            cx="32"
            cy="32"
            r="14"
            fill="none"
            stroke="rgba(56, 189, 248, 0.35)"
            strokeWidth="1.25"
          />
          <circle cx="32" cy="32" r="3" fill="#38BDF8" />
        </svg>
      </div>

      <p className="text-xs font-medium tracking-[0.14em] text-action">
        STAGE 01 · SHIFT BOOT
      </p>

      <h1
        id="boot-heading"
        className="mt-3 font-display text-4xl font-semibold tracking-tight text-slate-100 sm:text-5xl"
      >
        {clocks.india.shiftGreeting}
      </h1>

      <p className="mt-4 font-mono-tabular text-sm text-slate-400">
        {clocks.india.date} · Shift 7:00 PM – 5:00 AM IST · Business Date {clocks.eastern.isoDate} ({clocks.eastern.zone})
      </p>

      {/* Single quiet status readout — zero pill badges */}
      <div className="mt-8 w-full max-w-2xl rounded-xl border border-slate-800/90 bg-[#0B121F]/90 px-6 py-4">
        <p className="text-base font-medium text-slate-100">
          {statusSegments.join('  ·  ')}
        </p>
        <p className="mt-1.5 text-xs text-slate-400 [text-wrap:balance]">
          Computed strictly from saved records · Unknown dates and amounts stay blank until verified
        </p>
      </div>

      {/* Preserved continuity banner when reloading mid-shift */}
      {pausedTop && (
        <div className="mt-4 flex w-full max-w-2xl items-center justify-between gap-4 rounded-xl border border-amber-500/30 bg-amber-500/8 px-5 py-3 text-left text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <History className="h-4 w-4 shrink-0 text-amber-300" />
            <span className="truncate text-amber-100">
              Paused task preserved: <strong>{pausedTop.task.title}</strong> · {formatDurationWords(pausedTop.entry.elapsedSeconds)}
            </span>
          </div>
          <button
            type="button"
            onClick={onResumeFocus}
            className="shrink-0 font-medium text-amber-300 hover:text-amber-200 whitespace-nowrap"
          >
            Open Focus →
          </button>
        </div>
      )}

      {/* Single Primary CTA */}
      <div className="mt-9 flex flex-col items-center gap-4">
        <button
          type="button"
          onClick={onBeginScan}
          className="inline-flex h-12 items-center gap-2.5 rounded-xl bg-action px-8 text-sm font-semibold text-action-ink transition-colors hover:bg-action-bright whitespace-nowrap"
        >
          <span>Begin Scan</span>
          <ArrowRight className="h-4 w-4" />
        </button>

        <div className="flex flex-wrap items-center justify-center gap-6 text-xs text-slate-400">
          {activeTask && (
            <button
              type="button"
              onClick={onResumeFocus}
              className="inline-flex items-center gap-1.5 text-slate-300 hover:text-action transition-colors whitespace-nowrap"
            >
              <Play className="h-3.5 w-3.5" />
              Resume Focus ({activeTask.code})
            </button>
          )}
          <button
            type="button"
            onClick={onOpenFullList}
            className="inline-flex items-center gap-1.5 text-slate-400 hover:text-slate-200 transition-colors whitespace-nowrap"
          >
            <LayoutList className="h-3.5 w-3.5" />
            Switch to Full List &amp; Bulk
          </button>
        </div>
      </div>

      {/* Quiet momentum strip */}
      <p className="mt-12 font-mono-tabular text-xs text-slate-500">
        Done tonight: {completedTonightCount} · Shift streak: {shiftStreak} nights · Parked items: {parkedCount}
      </p>
    </section>
  );
}
