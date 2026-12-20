import { isValidIsoDate } from '../domain/v1Parity';
import type { WorkActivityEvent } from '../types/ops';

export const frequencies = {
  daily: 'Daily',
  weekly: 'Weekly · fixed day',
  flexible: 'Weekly · choose each week',
  monthly: 'Monthly · fixed date',
  once: 'One-time priority',
};
export type Plan = {
  id: string;
  title: string;
  kind: keyof typeof frequencies;
  date: string;
  // Only flexible weeks need an explicit choice for the following week.
  next?: string;
};
export type Draft = { comments: Record<string, string>; notes: string; plans: Plan[] };
export type Saved = { revision: number; day: string; content: Draft };
export type DebriefIO = (day: string, change?: { revision: number; content: Draft }) => Promise<Saved>;
export const blank = (): Draft => ({ comments: {}, notes: '', plans: [] });

// Date-only Eastern days. Never add elapsed hours to a local midnight.
export function shift(day: string, days: number) {
  if (!isValidIsoDate(day)) throw Error('Invalid calendar date.');
  const d = new Date(day + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
const weekday = (day: string) => new Date(day + 'T00:00:00Z').getUTCDay();
export const monday = (day: string) => shift(day, -((weekday(day) + 6) % 7));

export function matches(plan: Plan, day: string) {
  if (day < plan.date) return false;
  switch (plan.kind) {
    case 'daily':
      return true;
    case 'weekly':
      return weekday(day) === weekday(plan.date);
    case 'flexible':
      return day === plan.date || day === plan.next;
    case 'monthly':
      return day.slice(8) === plan.date.slice(8);
    case 'once':
      return day === plan.date;
  }
}
export function needsDate(plan: Plan, day: string) {
  const week = monday(day);
  return plan.kind === 'flexible' && monday(plan.date) < week && (!plan.next || monday(plan.next) < week);
}
export function due(plans: Plan[], day: string) {
  return plans
    .filter((p) => matches(p, day))
    .sort((a, b) => Number(a.kind === 'once') - Number(b.kind === 'once'));
}

export function personal(entries: WorkActivityEvent[], performer: string, day: string) {
  return entries
    .filter((a) => a.workDate === day && a.performer === performer)
    .sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt) || a.id.localeCompare(b.id));
}
export function duration(a: WorkActivityEvent) {
  return a.minutes === null
    ? ''
    : ' · ' + a.minutes + ' min' + (a.durationBasis === 'user_estimate' ? ' estimated' : '');
}
export function report(entries: WorkActivityEvent[], performer: string, day: string, draft: Draft) {
  const rows = personal(entries, performer, day).map((a) => {
    const comment = draft.comments[a.id]?.trim() || a.summary;
    return '- ' + a.label + duration(a) + '\n  ' + comment.replaceAll('\n', '\n  ');
  });
  return [
    'Personal EOD · ' + performer + ' · ' + day + ' ET',
    rows.join('\n') || 'No work recorded.',
    draft.notes.trim(),
  ]
    .filter(Boolean)
    .join('\n\n');
}
export function handoff(eod: string, day: string, plans: Plan[]) {
  const tomorrow = shift(day, 1);
  const lines = due(plans, tomorrow).map((p) => '- ' + p.title + ' (' + frequencies[p.kind] + ')');
  const undecided = plans.filter((p) => needsDate(p, tomorrow)).map((p) => '- ' + p.title);
  return [
    eod,
    'Plan for ' + tomorrow + ' ET',
    lines.join('\n') || 'No scheduled items.',
    undecided.length ? 'Choose a day this week before scheduling\n' + undecided.join('\n') : '',
    'Search existing tasks first. List scheduled repeats first, then one-time priorities and explicit unfinished follow-ups. Link matching open tasks. Suggest only missing work for my review. Keep completed work out unless a new occurrence is scheduled. Ask about unclear dates. Do not change or archive tasks.',
  ]
    .filter(Boolean)
    .join('\n\n');
}
