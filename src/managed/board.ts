import type { Work } from './Workday';

export function taskAccess(work: Work | undefined, stale: boolean, day: string) {
  if (stale || (work && day !== work.day)) return 'Refresh required';
  if (work?.tasks) return 'Task editing on';
  if (work?.launchMode === 'keep' && !work.opened) return 'Task editing paused';
  return 'Tasks read-only';
}

// Older installations only know the archive/reverse opening workflow.
// Never substitute an archive for a pause or a resume.
export function boardAction(work: Work) {
  if (!work.opening) return;
  if (work.launchMode === 'keep') {
    if (work.opened) return 'close';
    if (work.closedBy) return 'resume';
    return;
  }
  if (work.launchMode === 'open') return work.opened ? 'restore' : undefined;
  if (work.launchMode === null && !work.cutoff && !work.opened) return 'keep';
  if (work.launchMode === undefined) {
    if (work.opened) return 'restore';
    if (!work.cutoff) return 'open';
  }
}

export const actions = {
  close: ['Pause task editing', 'Use during maintenance. Tasks, history and the V1 plan stay in place.'],
  keep: ['Enable task editing', 'Keep the existing tasks, history and V1 plan.'],
  resume: ['Resume task editing', 'Use after maintenance. The same tasks will be editable again.'],
  open: [
    'Archive the shared board',
    'Moves existing tasks to the archive. Only use for a planned board reset.',
  ],
  restore: ['Reverse the launch archive', 'Restores the tasks archived at launch. Use only for recovery.'],
} as const;
