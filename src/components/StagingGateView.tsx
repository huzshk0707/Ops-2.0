import { useState } from 'react';
import { AlertTriangle, ArrowLeft, Database, Lock, RefreshCw, ShieldCheck, Wrench } from 'lucide-react';
import type { BackendConnectionState } from '../types/ops';
import type { StagingEnvConfig } from '../services/supabaseClient';

interface StagingGateViewProps {
  operatingMode: 'staging_readonly' | 'staging_write_test';
  backendState: BackendConnectionState;
  stagingConfig: StagingEnvConfig;
  onSignInStaging: (
    email: string,
    password: string,
    targetMode: 'staging_readonly' | 'staging_write_test',
  ) => Promise<void>;
  onRetrySnapshot: () => Promise<void>;
  onSwitchToDemo: () => void;
  onOpenParityAudit: () => void;
}

/**
 * Rendered whenever Operating Mode is `staging_readonly` or `staging_write_test` and no verified
 * Staging snapshot is loaded. Enforces zero silent fallback to fictional demo data.
 */
export function StagingGateView({
  operatingMode,
  backendState,
  stagingConfig,
  onSignInStaging,
  onRetrySnapshot,
  onSwitchToDemo,
  onOpenParityAudit,
}: StagingGateViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isWriteTest = operatingMode === 'staging_write_test';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setSubmitting(true);
    const pwd = password;
    setPassword('');
    try {
      await onSignInStaging(email.trim(), pwd, operatingMode);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-labelledby="staging-gate-heading"
      data-testid="staging-zero-fallback-gate"
      className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-2xl flex-col justify-center px-6 py-12"
    >
      <div className="hud-panel-accent rounded-2xl p-7 space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-xs font-medium tracking-[0.14em] text-[#38BDF8]">
              {isWriteTest ? <Wrench className="h-3.5 w-3.5 text-emerald-400" /> : <Database className="h-3.5 w-3.5" />}
              <span>
                {isWriteTest
                  ? 'STAGING WRITE-TEST · DEDICATED EDITOR SIGN-IN GATE'
                  : 'STAGING / TEST BACKEND · READ-ONLY GATE'}
              </span>
            </p>
            <h1 id="staging-gate-heading" className="mt-2 font-display text-2xl font-semibold text-slate-100">
              {backendState.errorCode === 'production_blocked'
                ? 'Production Host Blocked — Staging Only'
                : isWriteTest && !stagingConfig.writeTestEnabled
                  ? 'Staging Write-Test Is Disabled by Default'
                  : !stagingConfig.configured
                    ? 'Staging Supabase Not Configured'
                    : backendState.status === 'error'
                      ? 'Staging Connection Failed — No Demo Fallback'
                      : backendState.status === 'connecting'
                        ? 'Verifying Staging Staff Session…'
                        : isWriteTest
                          ? 'Explicit Editor Sign-In Required for Write-Test'
                          : 'Authorized Staff Sign-In Required'}
            </h1>
            <p className="mt-1.5 text-sm text-slate-400">
              Fictional synthetic data is strictly withheld while Staging mode is active. Only the dedicated Staging project (
              <code className="text-slate-200">plfzlbuoqqxfckslfrev.supabase.co</code>) is permitted; Production (
              <code className="text-slate-300">wjdzaexhhjsjtdgxivyw</code>) is hard-blocked.
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-700 bg-[#0A111D] px-2.5 py-1 text-[11px] font-medium text-slate-300">
            <Lock className={`h-3 w-3 ${isWriteTest ? 'text-emerald-400' : 'text-[#38BDF8]'}`} />
            {isWriteTest ? 'Write-Test' : 'Read-Only'}
          </span>
        </div>

        {backendState.errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-amber-500/35 bg-amber-500/8 p-4 text-xs text-amber-100"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-amber-300">
                Staging Diagnostic ({backendState.errorCode ?? 'error'})
              </p>
              <p className="leading-relaxed">{backendState.errorMessage}</p>
            </div>
          </div>
        )}

        {!stagingConfig.configured || (isWriteTest && !stagingConfig.writeTestEnabled) ? (
          <div className="rounded-xl border border-slate-800 bg-[#080E18] p-4 space-y-3 text-xs text-slate-300">
            <p className="font-medium text-slate-200">
              Configure the pinned Staging publishable client variables in{' '}
              <code className="text-[#38BDF8]">.env.local</code>:
            </p>
            <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-[#05080F] p-3 font-mono-tabular text-[11px] text-slate-300">
{`VITE_SUPABASE_STAGING_URL="https://plfzlbuoqqxfckslfrev.supabase.co"
VITE_SUPABASE_STAGING_ANON_KEY="<staging-publishable-anon-key>"
VITE_SUPABASE_STAGING_WRITE_TEST_ENABLED="${isWriteTest ? 'true' : 'false'}"`}
            </pre>
            <ul className="space-y-1 text-[11px] text-slate-400">
              <li className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                Strict host allowlist: permits only plfzlbuoqqxfckslfrev.supabase.co (blocks wjdzaexhhjsjtdgxivyw and service_role keys).
              </li>
              <li className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                {isWriteTest
                  ? 'Reviewed RPC writes only (ops_task_intake, ops_task_update_v1, ops_task_set_archived, ops_morning_plan) with independent readback verification.'
                  : 'Reads ops_tasks, properties, units, renewal_cases, ops_events, and ops_morning_plan (action: "head" only).'}
              </li>
              <li className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                Verifies active staff_memberships RLS before rendering any record; zero silent fallback.
              </li>
            </ul>
          </div>
        ) : backendState.session ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#080E18] p-4 text-xs">
            <span className="text-slate-300">
              Authenticated as <strong>{backendState.session.email}</strong> ({backendState.session.staffRole}) on{' '}
              <code className="text-emerald-300">{stagingConfig.endpointHost}</code>
            </span>
            <button
              type="button"
              onClick={() => void onRetrySnapshot()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-[#041320] hover:bg-[#5CC3FA]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Snapshot Fetch
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 rounded-xl border border-slate-800 bg-[#080E18] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <span>
                Verified Staging Host:{' '}
                <span className="font-mono-tabular text-emerald-300">{stagingConfig.endpointHost}</span>
              </span>
              <span className="font-mono-tabular text-[11px] text-slate-500">
                {isWriteTest ? 'Read-only sessions are never promoted' : 'Production host hard-blocked'}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="gate-staging-email" className="block text-xs font-medium text-slate-300 mb-1">
                  {isWriteTest ? 'Dedicated Staging Editor Email' : 'Authorized Staff Email'}
                </label>
                <input
                  id="gate-staging-email"
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#060A11] px-3 py-2 text-sm text-slate-100 focus:border-[#38BDF8] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="gate-staging-password" className="block text-xs font-medium text-slate-300 mb-1">
                  Password
                </label>
                <input
                  id="gate-staging-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#060A11] px-3 py-2 text-sm text-slate-100 focus:border-[#38BDF8] focus:outline-none"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={submitting || !email.trim() || !password}
              className="w-full rounded-lg bg-[#38BDF8] px-4 py-2.5 text-sm font-semibold text-[#041320] transition-colors hover:bg-[#5CC3FA] disabled:opacity-45"
            >
              {submitting
                ? 'Signing In & Verifying Staff Role…'
                : isWriteTest
                  ? 'Sign In & Load Staging Write-Test Snapshot'
                  : 'Sign In & Load Read-Only Staging Snapshot'}
            </button>
          </form>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-4">
          <button
            type="button"
            onClick={onSwitchToDemo}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0D1524] px-4 py-2 text-xs font-medium text-slate-200 hover:border-[#38BDF8]/50 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Switch Explicitly to Synthetic Demo
          </button>
          <button
            type="button"
            onClick={onOpenParityAudit}
            className="text-xs font-medium text-[#38BDF8] hover:underline"
          >
            Inspect V1 Backend Audit &amp; Parity Matrix →
          </button>
        </div>
      </div>
    </section>
  );
}
