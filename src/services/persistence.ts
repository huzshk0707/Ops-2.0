import type { CommandDeckState } from '../types/ops';
import { createInitialSyntheticDemoState } from './demoData';

export const STORAGE_KEY = 'oaktown-ops-command-deck-v1';

export interface SupabaseConnectionConfig {
  configured: boolean;
  url: string | null;
  mode: 'explicit_synthetic_demo' | 'live_auth_required';
  writeProtection: 'zero_production_writes_phase_1';
}

/**
 * Inspects publishable Vite env vars only (never service_role).
 * Hard rule: Never silently fall back to fictional data when live credentials are active;
 * Phase 1 runs explicitly in Synthetic Demo Mode with zero production writes.
 */
export function getSupabaseConnectionConfig(): SupabaseConnectionConfig {
  const metaEnv =
    typeof import.meta !== 'undefined' && (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ? (import.meta as unknown as { env: Record<string, string | undefined> }).env
      : {};
  const url = (metaEnv.VITE_SUPABASE_URL ?? '').trim() || null;
  const anonKey = (metaEnv.VITE_SUPABASE_ANON_KEY ?? '').trim() || null;
  const configured = Boolean(url && anonKey);

  return {
    configured,
    url,
    mode: configured ? 'live_auth_required' : 'explicit_synthetic_demo',
    writeProtection: 'zero_production_writes_phase_1',
  };
}

export function loadPersistedDeckState(now: Date = new Date()): CommandDeckState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createInitialSyntheticDemoState(now);
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialSyntheticDemoState(now);
    const parsed = JSON.parse(raw) as Partial<CommandDeckState>;
    if (parsed.schemaVersion !== 1 || !Array.isArray(parsed.tasks) || parsed.tasks.length === 0) {
      return createInitialSyntheticDemoState(now);
    }
    const base = createInitialSyntheticDemoState(now);
    return {
      ...base,
      ...parsed,
      schemaVersion: 1,
      dataMode: 'explicit_synthetic_demo',
    };
  } catch {
    return createInitialSyntheticDemoState(now);
  }
}

export function savePersistedDeckState(state: CommandDeckState): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...state,
        lastSavedAt: new Date().toISOString(),
      }),
    );
    return true;
  } catch {
    return false;
  }
}

export function clearPersistedDeckState(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}
