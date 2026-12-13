import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Lock,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { LIVE_OPERATIONS_ENABLED } from '../domain/v1Parity';
import type { BackendConnectionState, OperatingMode } from '../types/ops';
import type { StagingEnvConfig } from '../services/supabaseClient';

interface BackendModeModalProps {
  open: boolean;
  operatingMode: OperatingMode;
  backendState: BackendConnectionState;
  stagingConfig: StagingEnvConfig;
  onClose: () => void;
  onSelectMode: (mode: OperatingMode) => void;
  onSignInStaging: (email: string, password: string) => Promise<void>;
  onRefreshStaging: () => Promise<void>;
  onSignOutStaging: () => Promise<void>;
}

export function BackendModeModal({
  open,
  operatingMode,
  backendState,
  stagingConfig,
  onClose,
  onSelectMode,
  onSignInStaging,
  onRefreshStaging,
  onSignOutStaging,
}: BackendModeModalProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleSubmitSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setSubmitting(true);
    const pwd = password;
    setPassword(''); // Clear password immediately from React state
    try {
      await onSignInStaging(email.trim(), pwd);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Operating Mode and Backend Connection"
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/75 px-4 py-12 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="hud-panel-accent w-full max-w-2xl rounded-xl p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium tracking-[0.14em] text-[#38BDF8]">
              PHASE 1B · OPERATING MODE &amp; STAGING READ-ONLY VERIFICATION
            </p>
            <h2 className="mt-1 font-display text-lg font-semibold text-slate-100">
              Select Operating Environment
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Explicit mode separation pins Staging strictly to plfzlbuoqqxfckslfrev.supabase.co, hard-blocks Production, and guarantees failed connections never silently fall back to fictional data.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close operating mode dialog"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Three Explicit Operating Mode Cards */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {/* Mode 1: Synthetic Demo */}
          <button
            type="button"
            onClick={() => onSelectMode('synthetic_demo')}
            aria-pressed={operatingMode === 'synthetic_demo'}
            className={`rounded-xl border p-4 text-left transition-colors space-y-2 ${
              operatingMode === 'synthetic_demo'
                ? 'border-[#38BDF8]/60 bg-[#38BDF8]/10'
                : 'border-slate-800 bg-[#0A111D] hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-300 shrink-0" />
              {operatingMode === 'synthetic_demo' && (
                <span className="font-mono-tabular text-[10px] font-semibold uppercase tracking-wider text-[#38BDF8]">
                  Active
                </span>
              )}
            </div>
            <p className="text-sm font-semibold text-slate-100">Synthetic Demo</p>
            <p className="text-[11px] leading-relaxed text-slate-400">
              Fictional preview records saved only in local browser storage. Zero Supabase traffic.
            </p>
          </button>

          {/* Mode 2: Staging / Test Backend */}
          <button
            type="button"
            onClick={() => onSelectMode('staging_readonly')}
            aria-pressed={operatingMode === 'staging_readonly'}
            className={`rounded-xl border p-4 text-left transition-colors space-y-2 ${
              operatingMode === 'staging_readonly'
                ? 'border-[#38BDF8]/60 bg-[#38BDF8]/10'
                : 'border-slate-800 bg-[#0A111D] hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <Database className="h-4 w-4 text-[#38BDF8] shrink-0" />
              {operatingMode === 'staging_readonly' && (
                <span className="font-mono-tabular text-[10px] font-semibold uppercase tracking-wider text-[#38BDF8]">
                  Active
                </span>
              )}
            </div>
            <p className="text-sm font-semibold text-slate-100">Staging / Test Backend</p>
            <p className="text-[11px] leading-relaxed text-slate-400">
              Authenticated read-only Supabase connection (staff_memberships RLS). Zero silent demo fallback.
            </p>
          </button>

          {/* Mode 3: Live Operations (Hard-Disabled) */}
          <button
            type="button"
            disabled={!LIVE_OPERATIONS_ENABLED}
            aria-disabled="true"
            title="Disabled until staging parity is verified and production cutover is approved"
            className="rounded-xl border border-slate-800/80 bg-[#080D16] p-4 text-left opacity-60 cursor-not-allowed space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <Lock className="h-4 w-4 text-slate-500 shrink-0" />
              <span className="font-mono-tabular text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Disabled
              </span>
            </div>
            <p className="text-sm font-semibold text-slate-300">Live Operations</p>
            <p className="text-[11px] leading-relaxed text-slate-500">
              Locked in Phase 1B. Production host (wjdzaexhhjsjtdgxivyw) is hard-blocked until Staging parity and operator sign-off are complete.
            </p>
          </button>
        </div>

        {/* Staging Read-Only Connection Details & Staff Auth */}
        {operatingMode === 'staging_readonly' && (
          <div className="rounded-xl border border-slate-800 bg-[#080E18] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
              <div>
                <p className="text-xs font-semibold text-slate-200">
                  Staging Supabase Read-Only Integration
                </p>
                <p className="font-mono-tabular text-[11px] text-slate-400">
                  {stagingConfig.configured
                    ? `Host verified: ${stagingConfig.endpointHost} · Publishable anon key validated`
                    : stagingConfig.validationErrorCode === 'production_blocked'
                      ? 'BLOCKED: Production host rejected — only plfzlbuoqqxfckslfrev.supabase.co is permitted'
                      : 'Not configured · Set VITE_SUPABASE_STAGING_URL and VITE_SUPABASE_STAGING_ANON_KEY'}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-700/90 bg-[#0D1524] px-2.5 py-1 text-[11px] font-medium text-slate-300">
                <ShieldCheck className="h-3.5 w-3.5 text-[#38BDF8]" />
                {stagingConfig.hostVerified ? 'Host Verified · Read-Only' : 'Read-Only Guard Active'}
              </span>
            </div>

            {backendState.errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-amber-500/35 bg-amber-500/8 p-3 text-xs text-amber-200"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-medium text-amber-300">
                    Staging Connection Blocked (Zero Silent Fallback)
                  </p>
                  <p className="leading-relaxed text-amber-100/90">{backendState.errorMessage}</p>
                </div>
              </div>
            )}

            {!stagingConfig.configured ? (
              <div className="space-y-2 text-xs text-slate-300">
                <p>
                  To test against your Staging Supabase project, define publishable environment variables in <code className="text-[#38BDF8]">.env.local</code> (never commit real credentials or <code className="text-amber-300">service_role</code> keys):
                </p>
                <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-[#05080F] p-3 font-mono-tabular text-[11px] text-slate-300">
{`VITE_SUPABASE_STAGING_URL="https://plfzlbuoqqxfckslfrev.supabase.co"
VITE_SUPABASE_STAGING_ANON_KEY="<staging-publishable-anon-key>"`}
                </pre>
                <p className="text-[11px] text-slate-400">
                  Only the dedicated Staging project is allowed. Fictional demo records are withheld while Staging mode is selected.
                </p>
              </div>
            ) : backendState.session ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/25 bg-emerald-500/6 px-3.5 py-2.5 text-xs">
                  <div className="flex items-center gap-2 text-emerald-300">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      Signed in as <strong>{backendState.session.email}</strong> ({backendState.session.staffRole} · active staff)
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void onRefreshStaging()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#0D1524] px-2.5 py-1.5 text-xs text-slate-200 hover:border-[#38BDF8]/50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Refresh snapshot
                    </button>
                    <button
                      type="button"
                      onClick={() => void onSignOutStaging()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#0D1524] px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign out
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 text-center">
                  {(
                    [
                      ['Tasks', backendState.recordCounts.tasks, backendState.collections?.ops_tasks.status ?? 'unverified'],
                      ['Properties', backendState.recordCounts.properties, backendState.collections?.properties.status ?? 'unverified'],
                      ['Units', backendState.recordCounts.units, backendState.collections?.units.status ?? 'unverified'],
                      ['Renewals', backendState.recordCounts.renewals, backendState.collections?.renewal_cases.status ?? 'unverified'],
                      ['Events', backendState.recordCounts.events, backendState.collections?.ops_events.status ?? 'unverified'],
                      ['SOD Head', backendState.recordCounts.sodApprovals, backendState.sodHeadStatus],
                    ] as const
                  ).map(([label, count, diagStatus]) => (
                    <div key={label} className="rounded-lg border border-slate-800 bg-[#0B121E] px-2 py-2 space-y-0.5">
                      <p className="font-mono-tabular text-sm font-semibold text-slate-100">{count}</p>
                      <p className="text-[10px] text-slate-400">{label}</p>
                      <p
                        className={`font-mono-tabular text-[9px] uppercase tracking-wider ${
                          diagStatus === 'complete' || diagStatus === 'approved'
                            ? 'text-emerald-300'
                            : diagStatus === 'empty'
                              ? 'text-slate-400'
                              : 'text-amber-300'
                        }`}
                      >
                        {diagStatus === 'partial' ? 'partial/trunc' : diagStatus}
                      </p>
                    </div>
                  ))}
                </div>
                {backendState.sodReadNote && (
                  <p className="text-[11px] text-amber-200/90">
                    SOD diagnostic: {backendState.sodReadNote}
                  </p>
                )}
              </div>
            ) : (
              <form onSubmit={handleSubmitSignIn} className="space-y-3">
                <p className="text-xs text-slate-300">
                  Sign in with an authorized Staging staff account (<code className="text-[#38BDF8]">public.staff_memberships.is_active = true</code>). Session tokens remain in memory only.
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="staging-email" className="block text-[11px] font-medium text-slate-400 mb-1">
                      Staff Email
                    </label>
                    <input
                      id="staging-email"
                      type="email"
                      autoComplete="username"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="staff@example.com"
                      className="w-full rounded-lg border border-slate-700 bg-[#060A11] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#38BDF8] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="staging-password" className="block text-[11px] font-medium text-slate-400 mb-1">
                      Password
                    </label>
                    <input
                      id="staging-password"
                      type="password"
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className="w-full rounded-lg border border-slate-700 bg-[#060A11] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#38BDF8] focus:outline-none"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="text-[11px] text-slate-400">
                    Read-only SELECT &amp; <code className="text-slate-300">ops_morning_plan</code> (<code className="text-slate-300">action: &quot;head&quot;</code> only).
                  </span>
                  <button
                    type="submit"
                    disabled={submitting || !email.trim() || !password}
                    className="rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-[#041320] transition-colors hover:bg-[#5CC3FA] disabled:opacity-45"
                  >
                    {submitting ? 'Verifying Staff Access…' : 'Sign In to Staging (Read-Only)'}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        <div className="flex items-center justify-between border-t border-slate-800/80 pt-3 text-[11px] text-slate-400">
          <span>Oaktown Ops V2 · V1 production remains untouched &amp; operational</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 bg-[#0D1524] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-600 hover:text-white"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
