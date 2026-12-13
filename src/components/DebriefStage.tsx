import { useMemo, useState } from 'react';
import { Check, Copy, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { buildPersonalEodReport, hasRecordedDependency, isTaskActive } from '../domain/opsEngine';
import type { OpsTask, ParkedItem, WorkActivityEvent } from '../types/ops';

interface DebriefStageProps {
  easternDay: string;
  tasks: OpsTask[];
  activities: WorkActivityEvent[];
  parkedItems: ParkedItem[];
  tomorrowPriorities: string[];
  onAddTomorrowPriority: (text: string) => void;
  onRemoveTomorrowPriority: (index: number) => void;
  onResolveParked: (id: string) => void;
}

export function DebriefStage({
  easternDay,
  tasks,
  activities,
  parkedItems,
  tomorrowPriorities,
  onAddTomorrowPriority,
  onRemoveTomorrowPriority,
  onResolveParked,
}: DebriefStageProps) {
  const [includeTime, setIncludeTime] = useState(true);
  const [newPriority, setNewPriority] = useState('');
  const [customDraft, setCustomDraft] = useState<string | null>(null);
  const [copiedEod, setCopiedEod] = useState(false);
  const [copiedSod, setCopiedSod] = useState(false);

  const waitingCarryover = useMemo(
    () =>
      tasks
        .filter((t) => isTaskActive(t) && hasRecordedDependency(t))
        .map((t) => `${t.code} (${[t.propertyLabel, t.unitLabel].filter(Boolean).join(' ')}): Waiting on ${t.waitingOn} — ${t.blockedReason ?? t.nextAction}`),
    [tasks],
  );

  const openParked = useMemo(
    () => parkedItems.filter((item) => !item.resolved),
    [parkedItems],
  );

  const eod = useMemo(
    () =>
      buildPersonalEodReport({
        events: activities,
        tasks,
        workDate: easternDay,
        performer: 'Huzy',
        includeTime,
        nextDayPriorities: tomorrowPriorities,
        pendingItems: waitingCarryover,
        updates: openParked.map((p) => `Parked follow-up: ${p.text}`),
      }),
    [activities, tasks, easternDay, includeTime, tomorrowPriorities, waitingCarryover, openParked],
  );

  const sodDraftText = useMemo(() => {
    const lines = [
      `Start-of-Tomorrow Plan — Prepared ${easternDay} (Eastern)`,
      '',
      'Top Priorities:',
      ...(tomorrowPriorities.length ? tomorrowPriorities.map((p, i) => `${i + 1}. ${p}`) : ['1. Review incoming Brain intake']),
      '',
      'Waiting On Carryover:',
      ...(waitingCarryover.length ? waitingCarryover.map((w) => `- ${w}`) : ['- None']),
    ];
    return lines.join('\n');
  }, [easternDay, tomorrowPriorities, waitingCarryover]);

  const activeEodText = customDraft ?? eod.text;

  const copyText = async (text: string, which: 'eod' | 'sod') => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Ignore restricted clipboard environments
    }
    if (which === 'eod') {
      setCopiedEod(true);
      setTimeout(() => setCopiedEod(false), 2000);
    } else {
      setCopiedSod(true);
      setTimeout(() => setCopiedSod(false), 2000);
    }
  };

  return (
    <section aria-labelledby="debrief-heading" className="mx-auto max-w-6xl px-6 py-8 space-y-6">
      {/* Header + Single Primary CTA */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-[0.14em] text-[#38BDF8]">
            STAGE 04 · SHIFT DEBRIEF &amp; PERSONAL EOD
          </p>
          <h1 id="debrief-heading" className="mt-1.5 font-display text-2xl font-semibold text-slate-100">
            Review end-of-day handoff (manual copy only)
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Compiled strictly from Huzy’s attributed work on Eastern date {easternDay} · Never auto-sends.
          </p>
        </div>

        <button
          type="button"
          onClick={() => copyText(activeEodText, 'eod')}
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#38BDF8] px-5 text-sm font-semibold text-[#041320] transition-colors hover:bg-[#5CC3FA] whitespace-nowrap shrink-0"
        >
          {copiedEod ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          <span>{copiedEod ? 'EOD Copied to Clipboard' : 'Copy EOD Report'}</span>
        </button>
      </div>

      {/* Attribution Safeguard Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0A111D] px-4 py-3 text-xs">
        <div className="flex items-center gap-2 text-slate-200">
          <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>
            Performer attribution: <strong>Huzy</strong> · {eod.actionCount} personal entries ·{' '}
            <span className="text-amber-300">
              {eod.excludedOtherStaffCount} entries by Leslie &amp; Garry automatically excluded
            </span>
          </span>
        </div>

        <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={includeTime}
            onChange={(e) => {
              setIncludeTime(e.target.checked);
              setCustomDraft(null);
            }}
            className="h-4 w-4 accent-[#38BDF8]"
          />
          <span>Include recorded time ({eod.reportedMinutes + eod.estimatedMinutes}m)</span>
        </label>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.25fr_0.9fr] items-start">
        {/* Left: Editable EOD Plain-Text Preview */}
        <div className="hud-panel rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-100">
              End-of-Day Email Draft
            </h2>
            {customDraft !== null && (
              <button
                type="button"
                onClick={() => setCustomDraft(null)}
                className="text-xs text-[#38BDF8] hover:underline"
              >
                Reset to auto-compiled draft
              </button>
            )}
          </div>
          <textarea
            aria-label="Editable end-of-day report draft"
            value={activeEodText}
            onChange={(e) => setCustomDraft(e.target.value)}
            rows={20}
            className="w-full rounded-lg border border-slate-800 bg-[#070C14] p-4 font-mono-tabular text-xs leading-relaxed text-slate-200 focus:border-[#38BDF8] focus:outline-none"
          />
        </div>

        {/* Right: Start-of-Tomorrow Queue + Parked Items */}
        <div className="space-y-5">
          <div className="hud-panel rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-slate-100">
                Start-of-Tomorrow Queue
              </h2>
              <button
                type="button"
                onClick={() => copyText(sodDraftText, 'sod')}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-700 px-3 text-xs text-slate-200 hover:border-[#38BDF8]/40 whitespace-nowrap"
              >
                {copiedSod ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedSod ? 'Copied' : 'Copy SOD'}</span>
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newPriority.trim()) return;
                onAddTomorrowPriority(newPriority.trim());
                setNewPriority('');
                setCustomDraft(null);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value)}
                placeholder="Add priority for next shift…"
                aria-label="Add next shift priority"
                className="flex-1 rounded-lg border border-slate-800 bg-[#080E18] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#38BDF8] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!newPriority.trim()}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-700 px-3 text-xs font-medium text-slate-200 hover:border-[#38BDF8]/40 disabled:opacity-40 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </form>

            <ul className="space-y-2">
              {tomorrowPriorities.map((item, idx) => (
                <li
                  key={idx}
                  className="flex items-start justify-between gap-3 rounded-lg border border-slate-800/90 bg-[#0A111D] px-3 py-2.5 text-xs text-slate-200"
                >
                  <span className="leading-relaxed">{item}</span>
                  <button
                    type="button"
                    onClick={() => {
                      onRemoveTomorrowPriority(idx);
                      setCustomDraft(null);
                    }}
                    aria-label={`Remove priority: ${item}`}
                    className="text-slate-500 hover:text-rose-400 shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="hud-panel rounded-xl p-5 space-y-3">
            <h2 className="font-display text-base font-semibold text-slate-100">
              Parked Items Review ({openParked.length})
            </h2>
            {openParked.length === 0 ? (
              <p className="text-xs text-slate-500">All parked distractions cleared.</p>
            ) : (
              <ul className="space-y-2">
                {openParked.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-start justify-between gap-3 rounded-lg border border-slate-800/90 bg-[#0A111D] px-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="text-slate-200">{item.text}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Captured in {item.sourceStage}
                        {item.linkedTaskCode ? ` · ${item.linkedTaskCode}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onResolveParked(item.id);
                        setCustomDraft(null);
                      }}
                      className="shrink-0 rounded border border-slate-700 px-2.5 py-1 text-[11px] text-slate-300 hover:border-emerald-500/40 hover:text-emerald-300"
                    >
                      Clear
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
