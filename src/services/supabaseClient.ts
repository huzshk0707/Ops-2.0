import {
  mapSupabaseEvents,
  mapSupabaseMorningPlanHead,
  mapSupabaseProperty,
  mapSupabaseRenewal,
  mapSupabaseTask,
  mapSupabaseUnit,
  type RawMorningPlanHeadResponse,
  type RawSupabaseEventRow,
  type RawSupabasePropertyRow,
  type RawSupabaseRenewalRow,
  type RawSupabaseTaskRow,
  type RawSupabaseUnitRow,
} from './supabaseMappers';
import type {
  AuditEventRecord,
  BackendAuthSession,
  OpsTask,
  PropertyRecord,
  RenewalWatchItem,
  SodApprovalProof,
  StaffRole,
  UnitRecord,
  WorkActivityEvent,
} from '../types/ops';

export interface StagingEnvConfig {
  configured: boolean;
  url: string | null;
  endpointHost: string | null;
  anonKeyPresent: boolean;
  validationError: string | null;
  liveEnabled: false;
}

export interface StagingReadOnlySnapshot {
  tasks: OpsTask[];
  properties: PropertyRecord[];
  units: UnitRecord[];
  renewals: RenewalWatchItem[];
  activities: WorkActivityEvent[];
  auditEvents: AuditEventRecord[];
  sodApproval: SodApprovalProof | null;
  sodReadNote: string | null;
  fetchedAt: string;
}

export class StagingBackendError extends Error {
  readonly code:
    | 'unconfigured'
    | 'invalid_url'
    | 'invalid_credentials'
    | 'inactive_staff'
    | 'network_error'
    | 'rls_denied'
    | 'schema_error'
    | 'write_blocked_readonly';

  constructor(
    code: StagingBackendError['code'],
    message: string,
  ) {
    super(message);
    this.name = 'StagingBackendError';
    this.code = code;
  }
}

interface MemoryTokenState {
  accessToken: string;
  refreshToken: string | null;
  expiresAtMs: number;
  session: BackendAuthSession;
}

const REQUEST_TIMEOUT_MS = 15_000;

/**
 * Validates that a configured Supabase URL uses HTTPS (or localhost for local Supabase CLI testing)
 * and has no credentials, fragments, or javascript:/data: schemes.
 */
export function validateSupabaseEndpointUrl(rawUrl: string): { valid: true; origin: string; host: string } | { valid: false; reason: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { valid: false, reason: 'Staging Supabase URL is blank.' };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'Staging Supabase URL is malformed.' };
  }
  const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocal)) {
    return { valid: false, reason: 'Staging Supabase URL must use HTTPS.' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'Staging Supabase URL must not embed credentials.' };
  }
  return { valid: true, origin: parsed.origin, host: parsed.host };
}

/**
 * Inspects publishable Vite Staging env vars only (never service_role).
 * Live Operations remains strictly disabled in Phase 1.5.
 */
export function getStagingEnvConfig(
  envOverride?: Record<string, string | undefined>,
): StagingEnvConfig {
  const metaEnv =
    envOverride ??
    (typeof import.meta !== 'undefined' && (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ? (import.meta as unknown as { env: Record<string, string | undefined> }).env
      : {});

  const rawUrl = (metaEnv.VITE_SUPABASE_STAGING_URL ?? '').trim();
  const anonKey = (metaEnv.VITE_SUPABASE_STAGING_ANON_KEY ?? '').trim();

  if (!rawUrl || !anonKey) {
    return {
      configured: false,
      url: null,
      endpointHost: null,
      anonKeyPresent: Boolean(anonKey),
      validationError: null,
      liveEnabled: false,
    };
  }

  const check = validateSupabaseEndpointUrl(rawUrl);
  if (!check.valid) {
    return {
      configured: false,
      url: null,
      endpointHost: null,
      anonKeyPresent: true,
      validationError: check.reason,
      liveEnabled: false,
    };
  }

  return {
    configured: true,
    url: check.origin,
    endpointHost: check.host,
    anonKeyPresent: true,
    validationError: null,
    liveEnabled: false,
  };
}

/**
 * Authenticated, strictly READ-ONLY Staging Supabase client modeled directly on Oaktown-ops V1 `cloud.js`
 * and `ops-task-reader.js`:
 * - Tokens are kept strictly in JavaScript memory (never written to localStorage/sessionStorage).
 * - Verifies active `staff_memberships` row before exposing any operational records.
 * - Hard-blocks all write mutations during Phase 1.5.
 * - Never silently falls back to synthetic/fictional data on error.
 */
export class OaktownStagingReadOnlyClient {
  private tokenState: MemoryTokenState | null = null;
  private readonly getEnv: () => Record<string, string | undefined>;
  private readonly fetchFn: typeof fetch;

  constructor(options?: {
    env?: Record<string, string | undefined>;
    fetchImpl?: typeof fetch;
  }) {
    this.getEnv = () =>
      options?.env ??
      (typeof import.meta !== 'undefined' && (import.meta as unknown as { env?: Record<string, string | undefined> }).env
        ? (import.meta as unknown as { env: Record<string, string | undefined> }).env
        : {});
    this.fetchFn = options?.fetchImpl ?? ((...args) => fetch(...args));
  }

  getSession(): BackendAuthSession | null {
    return this.tokenState?.session ?? null;
  }

  getConfig(): StagingEnvConfig {
    return getStagingEnvConfig(this.getEnv());
  }

  /**
   * Phase 1.5 Read-Only Hard Guard:
   * Any attempted write in Staging Read-Only mode fails closed immediately.
   */
  assertReadOnlyWriteBlocked(operation: string): never {
    throw new StagingBackendError(
      'write_blocked_readonly',
      `Write blocked (${operation}): Staging backend connection is strictly read-only during Phase 1.5 verification.`,
    );
  }

  private requireCredentials(): { url: string; anonKey: string } {
    const env = this.getEnv();
    const config = getStagingEnvConfig(env);
    if (config.validationError) {
      throw new StagingBackendError('invalid_url', config.validationError);
    }
    const anonKey = (env.VITE_SUPABASE_STAGING_ANON_KEY ?? '').trim();
    if (!config.configured || !config.url || !anonKey) {
      throw new StagingBackendError(
        'unconfigured',
        'Staging Supabase environment variables (VITE_SUPABASE_STAGING_URL and VITE_SUPABASE_STAGING_ANON_KEY) are not configured. No fictional fallback data will be shown.',
      );
    }
    return { url: config.url, anonKey };
  }

  private async requestJson<T>(
    path: string,
    options: {
      method: 'GET' | 'POST';
      body?: unknown;
      accessToken?: string;
      allowReadOnlyRpc?: boolean;
    },
  ): Promise<T> {
    if (options.method === 'POST') {
      const isAuthPath = path.startsWith('/auth/v1/token') || path === '/auth/v1/logout';
      const isReadOnlyPlanRpc = options.allowReadOnlyRpc && path === '/rest/v1/rpc/ops_morning_plan';
      if (!isAuthPath && !isReadOnlyPlanRpc) {
        this.assertReadOnlyWriteBlocked(`POST ${path}`);
      }
    }

    const { url, anonKey } = this.requireCredentials();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const headers: Record<string, string> = {
        apikey: anonKey,
        Accept: 'application/json',
      };
      if (options.accessToken) {
        headers.Authorization = `Bearer ${options.accessToken}`;
      }
      if (options.body !== undefined) {
        headers['Content-Type'] = 'application/json';
      }

      const response = await this.fetchFn(`${url}${path}`, {
        method: options.method,
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });

      const text = await response.text();
      let parsed: unknown = null;
      if (text) {
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = { message: text };
        }
      }

      if (!response.ok) {
        const errObj = (parsed ?? {}) as { msg?: string; message?: string; error_description?: string };
        const detail = errObj.error_description || errObj.msg || errObj.message || `HTTP ${response.status}`;
        if (response.status === 400 || response.status === 401) {
          throw new StagingBackendError('invalid_credentials', `Authentication rejected by Staging Supabase: ${detail}`);
        }
        if (response.status === 403) {
          throw new StagingBackendError('rls_denied', `Access denied by Supabase RLS policy: ${detail}`);
        }
        throw new StagingBackendError('network_error', `Staging Supabase request failed (${response.status}): ${detail}`);
      }

      return parsed as T;
    } catch (err) {
      if (err instanceof StagingBackendError) throw err;
      if ((err as { name?: string })?.name === 'AbortError') {
        throw new StagingBackendError('network_error', 'Staging Supabase request timed out after 15 seconds.');
      }
      throw new StagingBackendError(
        'network_error',
        `Unable to reach Staging Supabase: ${err instanceof Error ? err.message : 'Network failure'}`,
      );
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * Signs in authorized staff via Staging Supabase Auth and verifies active `staff_memberships`
   * matching V1 `cloud.js` lines 35–38.
   */
  async signInStaff(email: string, password: string): Promise<BackendAuthSession> {
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      throw new StagingBackendError('invalid_credentials', 'Enter both your authorized staff email and password.');
    }

    const authResp = await this.requestJson<{
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      user?: { id?: string; email?: string };
    }>('/auth/v1/token?grant_type=password', {
      method: 'POST',
      body: { email: cleanEmail, password },
    });

    if (!authResp.access_token) {
      throw new StagingBackendError('invalid_credentials', 'Staging Auth did not return a valid session token.');
    }

    const who = await this.requestJson<{ id?: string; email?: string }>('/auth/v1/user', {
      method: 'GET',
      accessToken: authResp.access_token,
    });

    if (!who.id) {
      throw new StagingBackendError('invalid_credentials', 'Unable to verify authenticated user identity.');
    }

    const memberships = await this.requestJson<Array<{ role?: string; is_active?: boolean }>>(
      `/rest/v1/staff_memberships?select=role,is_active&user_id=eq.${encodeURIComponent(who.id)}&limit=1`,
      {
        method: 'GET',
        accessToken: authResp.access_token,
      },
    );

    const membership = Array.isArray(memberships) ? memberships[0] : null;
    const role = (membership?.role ?? '').toLowerCase();
    const isValidRole = role === 'admin' || role === 'editor' || role === 'viewer';

    if (!membership || membership.is_active !== true || !isValidRole) {
      this.tokenState = null;
      throw new StagingBackendError(
        'inactive_staff',
        'Account is signed in, but no active Oaktown staff_memberships record was found. Staging access denied.',
      );
    }

    const session: BackendAuthSession = {
      userId: who.id,
      email: who.email ?? cleanEmail,
      staffRole: role as StaffRole,
      isActive: true,
      verifiedAt: new Date().toISOString(),
      mode: 'staging_readonly',
    };

    this.tokenState = {
      accessToken: authResp.access_token,
      refreshToken: authResp.refresh_token ?? null,
      expiresAtMs: Date.now() + (authResp.expires_in ?? 3600) * 1000,
      session,
    };

    return session;
  }

  async signOutStaff(): Promise<void> {
    const token = this.tokenState?.accessToken ?? null;
    this.tokenState = null;
    if (!token) return;
    try {
      await this.requestJson('/auth/v1/logout', {
        method: 'POST',
        accessToken: token,
      });
    } catch {
      // Memory session is already cleared; ignore remote logout network failure
    }
  }

  /**
   * Keyset-paginated read of `public.ops_tasks` mirroring V1 `ops-task-reader.js`
   * (max 10 pages / 10,000 rows safety cap).
   */
  private async fetchAllTasks(accessToken: string): Promise<RawSupabaseTaskRow[]> {
    const select =
      'id,property_id,unit_id,lease_id,renewal_case_id,workflow_key,task_title,status,priority,assigned_label,due_at,completed_at,notes,intake_details,archived_at,created_at,updated_at';
    const all: RawSupabaseTaskRow[] = [];
    let afterId: string | null = null;

    for (let page = 0; page < 10; page++) {
      const cursorParam: string = afterId ? `&id=gt.${encodeURIComponent(afterId)}` : '';
      const rows: RawSupabaseTaskRow[] = await this.requestJson<RawSupabaseTaskRow[]>(
        `/rest/v1/ops_tasks?select=${select}&order=id.asc&limit=1000${cursorParam}`,
        { method: 'GET', accessToken },
      );
      if (!Array.isArray(rows)) {
        throw new StagingBackendError('schema_error', 'Unexpected ops_tasks response format from Staging Supabase.');
      }
      all.push(...rows);
      if (rows.length < 1000) break;
      const lastRow = rows[rows.length - 1];
      afterId = lastRow?.id ?? null;
      if (!afterId) break;
    }

    return all;
  }

  /**
   * Retrieves tasks, properties, units, renewals, audit events, and approved SOD records
   * strictly read-only after staff authentication.
   */
  async fetchReadOnlySnapshot(easternWorkDate: string): Promise<StagingReadOnlySnapshot> {
    if (!this.tokenState?.accessToken) {
      throw new StagingBackendError('invalid_credentials', 'Sign in with an authorized staff account before reading Staging records.');
    }
    const token = this.tokenState.accessToken;

    const [rawTasks, rawProperties, rawUnits, rawRenewals, rawEvents] = await Promise.all([
      this.fetchAllTasks(token),
      this.requestJson<RawSupabasePropertyRow[]>(
        '/rest/v1/properties?select=id,portfolio_id,street_address,unit,city,state,postal_code,landlord_entity,portfolio_state,updated_at&order=street_address.asc&limit=1000',
        { method: 'GET', accessToken: token },
      ),
      this.requestJson<RawSupabaseUnitRow[]>(
        '/rest/v1/units?select=id,property_id,unit_code,unit_label,unit_class,occupancy_status,managed_by,verification_status&order=unit_code.asc&limit=1000',
        { method: 'GET', accessToken: token },
      ),
      this.requestJson<RawSupabaseRenewalRow[]>(
        '/rest/v1/renewal_cases?select=id,property_id,unit_id,lease_id,oak_record_id,category,current_status,action_status,signature_status,turbo_tenant_status,next_action,action_owner_label,recorded_end,is_applicable&limit=1000',
        { method: 'GET', accessToken: token },
      ),
      this.requestJson<RawSupabaseEventRow[]>(
        '/rest/v1/ops_events?select=id,entity_type,entity_id,event_type,actor_id,occurred_at,summary,event_metadata&order=occurred_at.desc&limit=250',
        { method: 'GET', accessToken: token },
      ),
    ]);

    // Read-only approved SOD check via V1 `ops_morning_plan` RPC (`action: 'head'`)
    let sodApproval: SodApprovalProof | null = null;
    let sodReadNote: string | null = null;
    try {
      const headResp = await this.requestJson<RawMorningPlanHeadResponse>(
        '/rest/v1/rpc/ops_morning_plan',
        {
          method: 'POST',
          accessToken: token,
          allowReadOnlyRpc: true,
          body: { action: 'head', payload: { work_date: easternWorkDate } },
        },
      );
      sodApproval = mapSupabaseMorningPlanHead(headResp);
      if (!sodApproval) {
        sodReadNote = `No approved SOD record found for Eastern date ${easternWorkDate}.`;
      }
    } catch (err) {
      if (err instanceof StagingBackendError && (err.code === 'invalid_credentials' || err.code === 'rls_denied')) {
        throw err;
      }
      sodReadNote = 'ops_morning_plan RPC unavailable on this staging snapshot; SOD approval shown as unverified.';
    }

    const properties = rawProperties.map(mapSupabaseProperty);
    const units = rawUnits.map(mapSupabaseUnit);
    const propertyMap = new Map(properties.map((p) => [p.id, p]));
    const unitMap = new Map(units.map((u) => [u.id, u]));

    const auditCountMap = new Map<string, number>();
    for (const ev of rawEvents) {
      if (ev.entity_id) {
        auditCountMap.set(ev.entity_id, (auditCountMap.get(ev.entity_id) ?? 0) + 1);
      }
    }

    const tasks = rawTasks
      .filter((row) => !row.archived_at)
      .map((row) => mapSupabaseTask(row, propertyMap, unitMap, auditCountMap));

    const taskMap = new Map(tasks.map((t) => [t.id, t]));
    const renewals = rawRenewals
      .map((row) => mapSupabaseRenewal(row, propertyMap, unitMap, tasks, easternWorkDate))
      .filter((item): item is RenewalWatchItem => Boolean(item));

    const { auditEvents, activities } = mapSupabaseEvents(rawEvents, taskMap);

    return {
      tasks,
      properties,
      units,
      renewals,
      activities,
      auditEvents,
      sodApproval,
      sodReadNote,
      fetchedAt: new Date().toISOString(),
    };
  }
}

export const stagingSupabaseClient = new OaktownStagingReadOnlyClient();
