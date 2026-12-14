import { useEffect, useRef, useState } from 'react';
import { Check, Inbox, X } from 'lucide-react';
import type { ParkedItem } from '../types/ops';

interface ParkItModalProps {
  open: boolean;
  memoryOnly?: boolean;
  activeTaskCode: string | null;
  parkedItems: ParkedItem[];
  onClose: () => void;
  onAddParked: (text: string) => void;
  onToggleResolved: (id: string) => void;
}

export function ParkItModal({
  open,
  memoryOnly = false,
  activeTaskCode,
  parkedItems,
  onClose,
  onAddParked,
  onToggleResolved,
}: ParkItModalProps) {
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setText('');
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  if (!open) return null;

  const openItems = parkedItems.filter((item) => !item.resolved);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = text.trim();
    if (!cleaned) return;
    onAddParked(cleaned);
    setText('');
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Park It distraction capture"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 px-4 pt-20 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="hud-panel-accent w-full max-w-lg rounded-xl p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[#38BDF8]">
              <Inbox className="h-3.5 w-3.5" />
              <span>Park It · Distraction Capture</span>
            </div>
            <h2 className="mt-1 font-display text-lg font-semibold text-slate-100">
              Drop it here and stay in Focus
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {memoryOnly ? 'Visible in Debrief until you reload, switch modes or sign out.'
                : 'Persists across reloads in local preview storage and surfaces automatically in Debrief.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Park It dialog"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-3">
          <label htmlFor="park-it-input" className="block text-xs font-medium text-slate-300">
            Quick note {activeTaskCode ? `· Linked context: ${activeTaskCode}` : ''}
          </label>
          <input
            ref={inputRef}
            id="park-it-input"
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="e.g., Check with Garry about Maple Crest keys tomorrow…"
            className="w-full rounded-lg border border-slate-700/90 bg-[#080E18] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#38BDF8] focus:outline-none"
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] text-slate-400">
              {text.trim() ? 'Unsaved draft — press Enter to save' : memoryOnly ? 'This session only' : 'Saved items persist across refreshes'}
            </span>
            <button
              type="submit"
              disabled={!text.trim()}
              className="rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-[#041320] transition-colors hover:bg-[#5CC3FA] disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              Park &amp; Keep Focusing
            </button>
          </div>
        </form>

        <div className="mt-6 border-t border-slate-800 pt-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Open parked items ({openItems.length})</span>
            <span>{memoryOnly ? 'Session notes' : 'Local preview cache'}</span>
          </div>
          {openItems.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">Nothing parked right now.</p>
          ) : (
            <ul className="mt-3 max-h-48 space-y-2 overflow-y-auto">
              {openItems.map((item) => (
                <li
                  key={item.id}
                  className="flex items-start justify-between gap-3 rounded-lg border border-slate-800/90 bg-[#0A111D] px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-sm text-slate-200">{item.text}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {item.linkedTaskCode ? `${item.linkedTaskCode} · ` : ''}
                      Saved locally · {item.sourceStage}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleResolved(item.id)}
                    aria-label={`Resolve parked item: ${item.text}`}
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-slate-700 px-2.5 text-xs text-slate-300 hover:border-emerald-500/40 hover:text-emerald-300"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Clear
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
