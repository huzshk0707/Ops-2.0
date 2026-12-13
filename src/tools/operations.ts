import { mapSupabaseTask, type RawSupabaseTaskRow } from '../services/supabaseMappers';
import type { OpsTask } from '../types/ops';
export function demoOperations() {
  return { occurrences: [], events: [], imports: new Map(), sources: new Map<string, RawSupabaseTaskRow>() };
}
export function createBridge(
  state: ReturnType<typeof demoOperations>,
  tasks: () => OpsTask[],
  commit: (tasks: OpsTask[], queue: boolean) => void,
) {
  const map = (r: RawSupabaseTaskRow) => ({
    ...mapSupabaseTask(r, new Map(), new Map(), new Map()),
    sourceNote: r.task_code ? 'Demo backlog · ' + r.task_code : 'Demo monthly reminder',
    assignedLabel: r.assigned_label ?? null,
  });
  return {
    state,
    tasks,
    priority(title: string) {
      const existing = tasks().find((t) => t.title === title && !t.archived && t.status !== 'completed');
      const task =
        existing ??
        map({
          id: crypto.randomUUID(),
          task_title: title,
          workflow_key: 'general',
          status: 'pending',
          priority: 'normal',
          updated_at: new Date().toISOString(),
        });
      commit([task], true);
      return true;
    },
    apply(rows: RawSupabaseTaskRow[]) {
      const mapped = rows.map(map);
      if (mapped.some((t) => tasks().some((x) => x.code === t.code))) throw Error('Task code conflict.');
      for (const row of rows) state.sources.set(row.id, structuredClone(row));
      commit(mapped, false);
    },
    read(codes: string[]) {
      return tasks()
        .filter((t) => codes.includes(t.code))
        .map((t) => ({
          id: t.id,
          task_code: t.code,
          status: t.status === map(state.sources.get(t.id)!).status ? t.rawStatus : t.status,
          assigned_user_id: t.assignedUserId,
          assigned_label: t.assignedLabel,
          parent_task_id: t.parentTaskId ?? null,
          intake_details: structuredClone(state.sources.get(t.id)?.intake_details),
        }));
    },
  };
}
export type Bridge = ReturnType<typeof createBridge>;
export interface Reference {
  id: string;
  source_name: string;
  drive_file_id: string;
  page_count: number;
  received_at: string;
  sha256: string;
}
export function driveUrl(id: string) {
  return /^[A-Za-z0-9_-]{10,200}$/.test(id) ? 'https://drive.google.com/file/d/' + id + '/view' : null;
}
