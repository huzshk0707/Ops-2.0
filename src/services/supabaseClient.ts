import { isValidIsoDate } from '../domain/v1Parity';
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
  CollectionDiagnostic,
  OpsTask,
  PropertyRecord,
  RenewalWatchItem,
  SodApprovalProof,
  SodHeadStatus,
  StaffRole,
  StagingCollectionDiagnostics,
  StagingErrorCode,
  UnitRecord,
  WorkActivityEvent,
} from '../types/ops';

/**
 * Phase 1B / 1C-A Strict Staging Host Pinning:
 * Only the dedicated Oaktown staging Supabase project is permitted.
 * Production (`wjdzaexhhjsjtdgxivyw`) and all other hosts fail closed.
 */
export const ALLOWED_STAGING_PROJECT_REF = 'plfzlbuoqqxfckslfrev';
export const ALLOWED_STAGING_HOST = `${ALLOWED_STAGING_PROJECT_REF}.supabase.co`;
export const ALLOWED_STAGING_ORIGIN = `https://${ALLOWED_STAGING_HOST}`;
export const BLOCKED_PRODUCTION_PROJECT_REF = 'wjdzaexhhjsjtdgxivyw';
export const BLOCKED_PRODUCTION_HOST = `${BLOCKED_PRODUCTION_PROJECT_REF}.supabase.co`;

export const STAGING_WRITE_TEST_DEFAULT_ENABLED = false;

export type StagingClientMode = 'staging_readonly' | 'staging_write_test';

export interface StagingEnvConfig {
  configured: boolean;
  url: string | null;
  endpointHost: string | null;
  hostVerified: boolean;
  anonKeyPresent: boolean;
  writeTestEnabled: boolean;
  validationError: string | null;
  validationErrorCode: null | 'unconfigured' | 'invalid_url' | 'production_blocked' | 'invalid_key';
  liveEnabled: false;
}

export interface StagingReadOnlySnapshot {
  tasks: OpsTask[];
  archivedTasks: OpsTask[];
  properties: PropertyRecord[];
  units: UnitRecord[];
  renewals: RenewalWatchItem[];
  cases?: RawSupabaseRenewalRow[];
  activities: WorkActivityEvent[];
  auditEvents: AuditEventRecord[];
  sodApproval: SodApprovalProof | null;
  sodHeadStatus: SodHeadStatus;
  sodReadNote: string | null;
  diagnostics: StagingCollectionDiagnostics;
  fetchedAt: string;
}

export class StagingBackendError extends Error {
  readonly code: StagingErrorCode;
  readonly httpStatus?: number;
  readonly pgCode?: string;

  constructor(
    code: StagingErrorCode,
    message: string,
    httpStatus?: number,
    pgCode?: string,
  ) {
    super(message);
    this.name = 'StagingBackendError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.pgCode = pgCode;
  }
}

interface MemoryTokenState {
  accessToken: string;
  refreshToken: string | null;
  expiresAtMs: number;
  session: BackendAuthSession;
}

const REQUEST_TIMEOUT_MS = 15_000;
const DEFAULT_PAGE_SIZE = 1000;
const DEFAULT_MAX_PAGES = 10;
const DEFAULT_EVENTS_PAGE_SIZE = 250;
const DEFAULT_EVENTS_MAX_PAGES = 4;

const ALLOWED_GET_PREFIXES = [
  '/auth/v1/user',
  '/rest/v1/staff_memberships',
  '/rest/v1/ops_tasks',
  '/rest/v1/properties',
  '/rest/v1/units',
  '/rest/v1/renewal_cases',
  '/rest/v1/ops_events',
] as const;

/**
 * Validates that a configured Staging Supabase URL resolves EXCLUSIVELY to the dedicated
 * Oaktown staging origin (`https://plfzlbuoqqxfckslfrev.supabase.co`).
 * Explicitly blocks production (`wjdzaexhhjsjtdgxivyw`), arbitrary Supabase projects,
 * insecure HTTP, embedded credentials, paths/query strings, and malformed URLs.
 */
export function validateSupabaseEndpointUrl(
  rawUrl: string,
):
  | { valid: true; origin: string; host: string; projectRef: typeof ALLOWED_STAGING_PROJECT_REF }
  | { valid: false; code: 'invalid_url' | 'production_blocked'; reason: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, code: 'invalid_url', reason: 'Staging Supabase URL is blank.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, code: 'invalid_url', reason: 'Staging Supabase URL is malformed.' };
  }
  if (parsed.username || parsed.password) {
    return {
      valid: false,
      code: 'invalid_url',
      reason: 'Staging Supabase URL must not embed credentials.',
    };
  }
  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      code: 'invalid_url',
      reason: 'Staging Supabase URL must use HTTPS.',
    };
  }
  const hostLower = parsed.host.toLowerCase();
  if (
    hostLower === BLOCKED_PRODUCTION_HOST ||
    hostLower.includes(BLOCKED_PRODUCTION_PROJECT_REF)
  ) {
    return {
      valid: false,
      code: 'production_blocked',
      reason: `Production Supabase host (${BLOCKED_PRODUCTION_HOST}) is strictly blocked in Staging Read-Only mode. Configure ${ALLOWED_STAGING_ORIGIN} only.`,
    };
  }
  if (hostLower !== ALLOWED_STAGING_HOST) {
    return {
      valid: false,
      code: 'invalid_url',
      reason: `Unapproved Supabase host (${parsed.host}). Phase 1B Staging Read-Only only permits ${ALLOWED_STAGING_ORIGIN}.`,
    };
  }
  if ((parsed.pathname && parsed.pathname !== '/') || parsed.search || parsed.hash) {
    return {
      valid: false,
      code: 'invalid_url',
      reason: `Staging Supabase URL must be the bare origin ${ALLOWED_STAGING_ORIGIN} with no extra path or query string.`,
    };
  }
  return {
    valid: true,
    origin: ALLOWED_STAGING_ORIGIN,
    host: ALLOWED_STAGING_HOST,
    projectRef: ALLOWED_STAGING_PROJECT_REF,
  };
}

function decodeBase64UrlJson(segment: string): Record<string, unknown> | null {
  try {
    const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + '='.repeat(padLen);
    const decoded =
      typeof atob === 'function'
        ? atob(padded)
        : Buffer.from(padded, 'base64').toString('utf8');
    const parsed = JSON.parse(decoded);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Validates that the configured publishable/anon key is not a `service_role` key
 * and (when structured as a JWT) targets the dedicated staging project `plfzlbuoqqxfckslfrev`.
 */
export function validatePublishableAnonKey(
  rawKey: string,
): { valid: true } | { valid: false; code: 'invalid_key' | 'production_blocked'; reason: string } {
  const key = rawKey.trim();
  if (!key) {
    return { valid: false, code: 'invalid_key', reason: 'Staging publishable anon key is missing.' };
  }
  if (key.startsWith('sb_secret_')) {
    return {
      valid: false,
      code: 'invalid_key',
      reason: 'Secret/service-role keys are forbidden in browser configuration. Use the Staging publishable anon key only.',
    };
  }
  const parts = key.split('.');
  if (parts.length === 3) {
    const payload = decodeBase64UrlJson(parts[1]);
    if (payload) {
      const role = typeof payload.role === 'string' ? payload.role.toLowerCase() : '';
      const ref = typeof payload.ref === 'string' ? payload.ref.toLowerCase() : '';
      if (role && role !== 'anon') {
        return {
          valid: false,
          code: 'invalid_key',
          reason: `Forbidden Supabase key role "${role}". Only the publishable anon key is allowed in client code.`,
        };
      }
      if (ref === BLOCKED_PRODUCTION_PROJECT_REF) {
        return {
          valid: false,
          code: 'production_blocked',
          reason: `Production Supabase key (${BLOCKED_PRODUCTION_PROJECT_REF}) is strictly blocked in Staging mode.`,
        };
      }
      if (ref && ref !== ALLOWED_STAGING_PROJECT_REF) {
        return {
          valid: false,
          code: 'invalid_key',
          reason: `Supabase key project ref "${ref}" does not match dedicated Staging (${ALLOWED_STAGING_PROJECT_REF}).`,
        };
      }
    }
  }
  return { valid: true };
}

const V1_TASK_UPDATE_REQUIRED_KEYS = [
  'property_id',
  'unit_id',
  'lease_id',
  'renewal_case_id',
  'task_title',
  'status',
  'priority',
  'assigned_label',
  'due_date',
  'follow_up_date',
  'next_action',
  'notes',
] as const;

const ALLOWED_NATIVE_MORNING_PLAN_ACTIONS = new Set([
  'head',
  'prepare',
  'review',
  'approve',
  'status',
  'pending',
  'get',
  'list',
]);

const ALLOWED_TASK_INTAKE_ACTIONS = new Set(['new', 'sessions', 'state', 'save']);

/**
 * Strict outbound Staging request guard:
 * - Verifies exact allowed Staging origin (`https://plfzlbuoqqxfckslfrev.supabase.co`)
 * - Blocks all non-GET/POST methods (`PATCH`, `PUT`, `DELETE`, etc.) in ALL modes
 * - Requires authenticated JWT for every operational endpoint (zero anonymous reads or writes)
 * - In `staging_readonly` (default): allows `POST /rest/v1/rpc/ops_morning_plan` ONLY with
 *   `{ action: "head", payload: { work_date: "YYYY-MM-DD" } }` and blocks every write RPC
 * - In `staging_write_test` (explicitly opt-in ONLY): additionally permits ONLY exact validated
 *   V1 reviewed RPCs (`ops_task_intake`, `ops_task_update_v1`, `ops_task_set_archived`, and native
 *   staff `ops_morning_plan` actions) while keeping direct table writes and OAuth/MCP agent actions blocked
 */
export function guardStagingRequest(params: {
  origin: string;
  method: string;
  path: string;
  body?: unknown;
  hasAccessToken: boolean;
  mode?: StagingClientMode;
}): { allowed: true } | { allowed: false; code: StagingBackendError['code']; reason: string } {
  const mode: StagingClientMode = params.mode ?? 'staging_readonly';
  const hostCheck = validateSupabaseEndpointUrl(params.origin);
  if (!hostCheck.valid) {
    return { allowed: false, code: hostCheck.code, reason: hostCheck.reason };
  }

  const method = params.method.toUpperCase();
  const rawPath = params.path.trim();
  const [pathname, query = ''] = rawPath.split('?');

  if (!pathname.startsWith('/') || pathname.includes('..') || pathname.includes('//')) {
    return {
      allowed: false,
      code: 'write_blocked_readonly',
      reason: `Blocked malformed Staging request path (${rawPath}).`,
    };
  }

  if (method === 'GET') {
    if (!params.hasAccessToken) {
      return {
        allowed: false,
        code: 'invalid_credentials',
        reason: `Anonymous read blocked (${pathname}): sign in with an authorized staff account first.`,
      };
    }
    const isAllowedGet = ALLOWED_GET_PREFIXES.some((prefix) => pathname === prefix);
    if (!isAllowedGet) {
      return {
        allowed: false,
        code: 'write_blocked_readonly',
        reason: `Blocked unapproved Staging GET endpoint (${pathname}).`,
      };
    }
    return { allowed: true };
  }

  if (method === 'POST') {
    if (pathname === '/auth/v1/token') {
      const searchParams = new URLSearchParams(query);
      if (searchParams.get('grant_type') !== 'password') {
        return {
          allowed: false,
          code: 'write_blocked_readonly',
          reason: 'Only password staff sign-in grant_type is allowed on /auth/v1/token.',
        };
      }
      return { allowed: true };
    }

    if (pathname === '/auth/v1/logout') {
      if (!params.hasAccessToken) {
        return {
          allowed: false,
          code: 'invalid_credentials',
          reason: 'Cannot call /auth/v1/logout without an active session token.',
        };
      }
      return { allowed: true };
    }

    if (params.hasAccessToken && pathname===rawPath && params.body &&
        typeof params.body==='object' && !Array.isArray(params.body)) {
      const body=params.body as Record<string,unknown>;
      const keys=Object.keys(body).sort().join(',');
      if (['/rest/v1/rpc/ops_directory_snapshot','/rest/v1/rpc/ops_lease_references',
        '/rest/v1/rpc/ops_bill_reminders'].includes(pathname) && !keys) return {allowed:true};
      if (pathname==='/rest/v1/rpc/ops_renewal_history' && keys==='p_case,p_id') return {allowed:true};
      if (pathname==='/rest/v1/rpc/ops_knowledge_read' && keys==='p_module' &&
          typeof body.p_module==='string' &&
          ['notices','renewals','new-lease','leasing','portfolio','maintenance','inspections','accounting'].includes(body.p_module)) return {allowed:true};
      if (mode==='staging_write_test' && pathname==='/rest/v1/rpc/ops_tool_review' &&
          keys==='p_action,p_input,p_request_ref,p_reviewed' &&
          typeof body.p_action==='string' &&
          (body.p_reviewed===true ? ['property','renewal','bill','import'].includes(body.p_action)
           : body.p_reviewed===false && ['receipt','preview'].includes(body.p_action))) return {allowed:true};
    }
    if (pathname === '/rest/v1/rpc/ops_morning_plan') {
      if (!params.hasAccessToken) {
        return {
          allowed: false,
          code: 'invalid_credentials',
          reason: 'Anonymous ops_morning_plan call blocked: authenticated staff session required.',
        };
      }
      if (!params.body || typeof params.body !== 'object' || Array.isArray(params.body)) {
        return {
          allowed: false,
          code: 'write_blocked_readonly',
          reason: 'Blocked ops_morning_plan RPC: structured JSON body required.',
        };
      }
      const bodyObj = params.body as Record<string, unknown>;
      const topKeys = Object.keys(bodyObj);
      if (topKeys.some((k) => k !== 'action' && k !== 'payload')) {
        return {
          allowed: false,
          code: 'write_blocked_readonly',
          reason: 'Blocked ops_morning_plan RPC: unexpected top-level payload keys.',
        };
      }
      const action = typeof bodyObj.action === 'string' ? bodyObj.action : '';
      if (mode === 'staging_readonly') {
        if (action !== 'head') {
          return {
            allowed: false,
            code: 'write_blocked_readonly',
            reason: `Blocked ops_morning_plan action "${action}": only read-only action "head" is permitted in Staging Read-Only mode.`,
          };
        }
      } else {
        if (!ALLOWED_NATIVE_MORNING_PLAN_ACTIONS.has(action)) {
          return {
            allowed: false,
            code: 'write_blocked_readonly',
            reason: `Blocked ops_morning_plan action "${action}": only native staff review actions are permitted in Staging Write-Test mode (agent/OAuth actions remain blocked).`,
          };
        }
      }

      const inner = bodyObj.payload;
      if (!inner || typeof inner !== 'object' || Array.isArray(inner)) {
        return {
          allowed: false,
          code: 'write_blocked_readonly',
          reason: `Blocked ops_morning_plan(${action}): structured payload object is required.`,
        };
      }
      const innerObj = inner as Record<string, unknown>;
      if (action === 'head') {
        const innerKeys = Object.keys(innerObj);
        if (
          innerKeys.length !== 1 ||
          innerKeys[0] !== 'work_date' ||
          typeof innerObj.work_date !== 'string' ||
          !isValidIsoDate(innerObj.work_date)
        ) {
          return {
            allowed: false,
            code: 'write_blocked_readonly',
            reason: 'Blocked ops_morning_plan(head): payload must contain only a valid YYYY-MM-DD work_date.',
          };
        }
      }
      if (action === 'approve') {
        if (
          innerObj.reviewed !== true ||
          typeof innerObj.proposal_id !== 'string' ||
          typeof innerObj.review_token !== 'string' ||
          innerObj.confirmation !== `APPROVE ${innerObj.proposal_id}`
        ) {
          return {
            allowed: false,
            code: 'validation_failed',
            reason: 'Blocked ops_morning_plan(approve): exact reviewed=true, review_token, and APPROVE <proposal_id> confirmation required.',
          };
        }
      }
      return { allowed: true };
    }

    if (mode === 'staging_write_test') {
      if (!params.hasAccessToken) {
        return {
          allowed: false,
          code: 'invalid_credentials',
          reason: `Anonymous write RPC blocked (${pathname}): authenticated active Editor/Admin session required.`,
        };
      }

      if (pathname === '/rest/v1/rpc/ops_task_update_v1') {
        if (!params.body || typeof params.body !== 'object' || Array.isArray(params.body)) {
          return { allowed: false, code: 'validation_failed', reason: 'ops_task_update_v1 requires a JSON object body.' };
        }
        const b = params.body as Record<string, unknown>;
        const keys = Object.keys(b);
        if (
          keys.length !== 3 ||
          !keys.includes('p_task') ||
          !keys.includes('p_expected_updated_at') ||
          !keys.includes('p_changes') ||
          typeof b.p_task !== 'string' ||
          typeof b.p_expected_updated_at !== 'string' ||
          !b.p_changes ||
          typeof b.p_changes !== 'object' ||
          Array.isArray(b.p_changes)
        ) {
          return {
            allowed: false,
            code: 'validation_failed',
            reason: 'ops_task_update_v1 requires exact keys (p_task, p_expected_updated_at, p_changes).',
          };
        }
        const changes = b.p_changes as Record<string, unknown>;
        const changeKeys = Object.keys(changes);
        const exact12 =
          changeKeys.length === V1_TASK_UPDATE_REQUIRED_KEYS.length &&
          V1_TASK_UPDATE_REQUIRED_KEYS.every((k) => Object.prototype.hasOwnProperty.call(changes, k));
        if (!exact12) {
          return {
            allowed: false,
            code: 'validation_failed',
            reason: 'ops_task_update_v1 p_changes must contain the exact 12 V1 fields with no extra or missing keys.',
          };
        }
        return { allowed: true };
      }

      if (pathname === '/rest/v1/rpc/ops_task_set_archived') {
        if (!params.body || typeof params.body !== 'object' || Array.isArray(params.body)) {
          return { allowed: false, code: 'validation_failed', reason: 'ops_task_set_archived requires a JSON object body.' };
        }
        const b = params.body as Record<string, unknown>;
        const keys = Object.keys(b);
        if (
          keys.length !== 3 ||
          typeof b.p_task !== 'string' ||
          typeof b.p_expected_updated_at !== 'string' ||
          typeof b.p_archived !== 'boolean'
        ) {
          return {
            allowed: false,
            code: 'validation_failed',
            reason: 'ops_task_set_archived requires exact keys (p_task, p_expected_updated_at, p_archived boolean).',
          };
        }
        return { allowed: true };
      }

      if (pathname === '/rest/v1/rpc/ops_task_intake') {
        if (!params.body || typeof params.body !== 'object' || Array.isArray(params.body)) {
          return { allowed: false, code: 'validation_failed', reason: 'ops_task_intake requires a JSON object body.' };
        }
        const b = params.body as Record<string, unknown>;
        const keys = Object.keys(b);
        if (keys.some((k) => k !== 'p_action' && k !== 'p_session' && k !== 'p_payload')) {
          return { allowed: false, code: 'validation_failed', reason: 'ops_task_intake received unexpected parameter keys.' };
        }
        const pAction = typeof b.p_action === 'string' ? b.p_action : '';
        if (!ALLOWED_TASK_INTAKE_ACTIONS.has(pAction)) {
          return { allowed: false, code: 'validation_failed', reason: `Unsupported ops_task_intake action "${pAction}".` };
        }
        if (pAction === 'save') {
          const payload = b.p_payload as Record<string, unknown> | undefined;
          const exp = payload?.export as Record<string, unknown> | undefined;
          if (
            typeof b.p_session !== 'string' ||
            !payload ||
            payload.reviewed !== true ||
            !exp ||
            exp.schema_version !== 'oaktown.task-intake.v1' ||
            exp.timezone !== 'America/New_York'
          ) {
            return {
              allowed: false,
              code: 'validation_failed',
              reason: 'ops_task_intake(save) requires reviewed=true and a valid oaktown.task-intake.v1 America/New_York envelope.',
            };
          }
        }
        return { allowed: true };
      }
    }

    return {
      allowed: false,
      code: 'write_blocked_readonly',
      reason:
        mode === 'staging_write_test'
          ? `Blocked unapproved Staging POST endpoint (${pathname}): only reviewed V1 task/plan RPCs are permitted; direct table writes remain blocked.`
          : `Write/RPC blocked (POST ${pathname}): Staging connection is strictly read-only.`,
    };
  }

  return {
    allowed: false,
    code: 'write_blocked_readonly',
    reason: `Write method blocked (${method} ${pathname}): direct table mutations are never permitted.`,
  };
}

/**
 * Inspects publishable Vite Staging env vars only (never service_role).
 * Staging Write-Test mode is OFF by default (`VITE_SUPABASE_STAGING_WRITE_TEST_ENABLED !== 'true'`).
 * Live Operations remains strictly disabled.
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
  const requestedWriteTest =
    (metaEnv.VITE_SUPABASE_STAGING_WRITE_TEST_ENABLED ?? '').trim().toLowerCase() === 'true';

  if (!rawUrl || !anonKey) {
    return {
      configured: false,
      url: null,
      endpointHost: null,
      hostVerified: false,
      anonKeyPresent: Boolean(anonKey),
      writeTestEnabled: false,
      validationError: null,
      validationErrorCode: 'unconfigured',
      liveEnabled: false,
    };
  }

  const urlCheck = validateSupabaseEndpointUrl(rawUrl);
  if (!urlCheck.valid) {
    return {
      configured: false,
      url: null,
      endpointHost: null,
      hostVerified: false,
      anonKeyPresent: true,
      writeTestEnabled: false,
      validationError: urlCheck.reason,
      validationErrorCode: urlCheck.code,
      liveEnabled: false,
    };
  }

  const keyCheck = validatePublishableAnonKey(anonKey);
  if (!keyCheck.valid) {
    return {
      configured: false,
      url: null,
      endpointHost: urlCheck.host,
      hostVerified: false,
      anonKeyPresent: true,
      writeTestEnabled: false,
      validationError: keyCheck.reason,
      validationErrorCode: keyCheck.code,
      liveEnabled: false,
    };
  }

  return {
    configured: true,
    url: urlCheck.origin,
    endpointHost: urlCheck.host,
    hostVerified: true,
    anonKeyPresent: true,
    writeTestEnabled: requestedWriteTest,
    validationError: null,
    validationErrorCode: null,
    liveEnabled: false,
  };
}

/**
 * Authenticated, strictly READ-ONLY Staging Supabase client modeled directly on Oaktown-ops V1 `cloud.js`
 * and `ops-task-reader.js`:
 * - Pinned exclusively to dedicated Staging (`https://plfzlbuoqqxfckslfrev.supabase.co`); prod fails closed.
 * - Tokens kept strictly in JavaScript memory (never written to localStorage/sessionStorage).
 * - Monotonic `sessionEpoch` discards stale in-flight responses after logout, permission loss, or mode switch.
 * - Verifies active `staff_memberships` row before exposing any operational records.
 * - Bounded keyset pagination across all collections with explicit complete/partial/empty/permission_denied/unavailable diagnostics.
 * - Hard-blocks all write mutations and unapproved RPCs via `guardStagingRequest`.
 */
export class OaktownStagingReadOnlyClient {
  private tokenState: MemoryTokenState | null = null;
  private sessionEpoch = 0;
  private readonly getEnv: () => Record<string, string | undefined>;
  private readonly fetchFn: typeof fetch;
  private readonly pageSize: number;
  private readonly maxPages: number;
  private readonly eventsPageSize: number;
  private readonly eventsMaxPages: number;

  constructor(options?: {
    env?: Record<string, string | undefined>;
    fetchImpl?: typeof fetch;
    pageSize?: number;
    maxPages?: number;
    eventsPageSize?: number;
    eventsMaxPages?: number;
  }) {
    this.getEnv = () =>
      options?.env ??
      (typeof import.meta !== 'undefined' && (import.meta as unknown as { env?: Record<string, string | undefined> }).env
        ? (import.meta as unknown as { env: Record<string, string | undefined> }).env
        : {});
    this.fetchFn = options?.fetchImpl ?? ((...args) => fetch(...args));
    this.pageSize = options?.pageSize ?? DEFAULT_PAGE_SIZE;
    this.maxPages = options?.maxPages ?? DEFAULT_MAX_PAGES;
    this.eventsPageSize = options?.eventsPageSize ?? DEFAULT_EVENTS_PAGE_SIZE;
    this.eventsMaxPages = options?.eventsMaxPages ?? DEFAULT_EVENTS_MAX_PAGES;
  }

  getSession(): BackendAuthSession | null {
    return this.tokenState?.session ?? null;
  }

  forgetSession(){this.tokenState=null;this.invalidateInFlight()}

  expiresAt() { return this.tokenState?.expiresAtMs ?? 0; }

  getSessionEpoch(): number {
    return this.sessionEpoch;
  }

  getConfig(): StagingEnvConfig {
    return getStagingEnvConfig(this.getEnv());
  }

  /**
   * Invalidates any active session epoch so stale in-flight fetches cannot commit
   * after mode switch, logout, or permission loss.
   */
  invalidateInFlight(): number {
    this.sessionEpoch += 1;
    return this.sessionEpoch;
  }

  /**
   * Phase 1B Read-Only Hard Guard:
   * Any attempted write in Staging Read-Only mode fails closed immediately.
   */
  assertReadOnlyWriteBlocked(operation: string): never {
    throw new StagingBackendError(
      'write_blocked_readonly',
      `Write blocked (${operation}): Staging backend connection is strictly read-only during Phase 1B verification.`,
    );
  }

  private assertEpochCurrent(startedEpoch: number) {
    if (startedEpoch !== this.sessionEpoch) {
      throw new StagingBackendError(
        'session_superseded',
        'Staging session changed or signed out while request was in flight; stale response discarded.',
      );
    }
  }

  private requireCredentials(): { url: string; anonKey: string } {
    const env = this.getEnv();
    const config = getStagingEnvConfig(env);
    if (config.validationError) {
      throw new StagingBackendError(
        config.validationErrorCode === 'production_blocked'
          ? 'production_blocked'
          : config.validationErrorCode === 'invalid_key'
            ? 'invalid_key'
            : 'invalid_url',
        config.validationError,
      );
    }
    const anonKey = (env.VITE_SUPABASE_STAGING_ANON_KEY ?? '').trim();
    if (!config.configured || !config.url || !anonKey) {
      throw new StagingBackendError(
        'unconfigured',
        `Staging Supabase environment variables (VITE_SUPABASE_STAGING_URL="${ALLOWED_STAGING_ORIGIN}" and VITE_SUPABASE_STAGING_ANON_KEY) are not configured. No fictional fallback data will be shown.`,
      );
    }
    return { url: config.url, anonKey };
  }

  /**
   * Returns the current memory-only access token ONLY for guarded Staging transport calls.
   */
  getActiveAccessToken(): string | null {
    return this.tokenState?.accessToken ?? null;
  }

  /**
   * Executes a guarded Staging request with fail-closed redirect protection, host pinning,
   * session-epoch validation, and PostgreSQL SQLSTATE error mapping.
   */
  async requestJson<T>(
    path: string,
    options: {
      method: string;
      body?: unknown;
      accessToken?: string;
      expectedEpoch?: number;
      mode?: StagingClientMode;
    },
  ): Promise<T> {
    const { url, anonKey } = this.requireCredentials();
    const requestMode: StagingClientMode = options.mode ?? 'staging_readonly';
    if (requestMode === 'staging_write_test' && !this.getConfig().writeTestEnabled) {
      throw new StagingBackendError(
        'write_test_disabled',
        'Staging Write-Test mode is OFF by default. Enable VITE_SUPABASE_STAGING_WRITE_TEST_ENABLED=true only during authorized Phase 1C-B testing.',
      );
    }

    if (path.startsWith('/rest/v1/rpc/') && /^ops_(tool_review|directory_snapshot|lease_references|bill_reminders|renewal_history|knowledge_read)$/.test(path.slice(13))) {
      const session = this.getSession();
      if (!session?.isActive || session.mode!==requestMode || this.expiresAt()<=Date.now() ||
          options.expectedEpoch!==this.sessionEpoch || options.accessToken!==this.getActiveAccessToken() ||
          (path.endsWith('ops_tool_review') && session.staffRole==='viewer'))
        throw new StagingBackendError('inactive_staff','A current, authorized staff session is required.');
    }
    const guard = guardStagingRequest({
      origin: url,
      method: options.method,
      path,
      body: options.body,
      hasAccessToken: Boolean(options.accessToken),
      mode: requestMode,
    });
    if (!guard.allowed) {
      throw new StagingBackendError(guard.code, guard.reason);
    }

    if (options.expectedEpoch !== undefined) {
      this.assertEpochCurrent(options.expectedEpoch);
    }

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
        method: options.method.toUpperCase(),
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        redirect: 'error',
        signal: controller.signal,
      });

      // Fail closed on HTTP 3xx or cross-origin redirect even if a custom fetch ignores `redirect: 'error'`
      if (
        response.redirected ||
        (response.status >= 300 && response.status < 400) ||
        (response.url && new URL(response.url).origin !== ALLOWED_STAGING_ORIGIN)
      ) {
        throw new StagingBackendError(
          'redirect_blocked',
          `Staging request redirected away from pinned origin (${ALLOWED_STAGING_ORIGIN}); blocked fail-closed.`,
          response.status,
        );
      }

      if (options.expectedEpoch !== undefined) {
        this.assertEpochCurrent(options.expectedEpoch);
      }

      const text = await response.text();
      if (options.expectedEpoch !== undefined) this.assertEpochCurrent(options.expectedEpoch);
      let parsed: unknown = null;
      if (text) {
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = { message: text };
        }
      }

      if (!response.ok) {
        const errObj = (parsed ?? {}) as {
          code?: string;
          msg?: string;
          message?: string;
          error_description?: string;
        };
        const pgCode = typeof errObj.code === 'string' ? errObj.code : undefined;
        const detail = errObj.error_description || errObj.msg || errObj.message || `HTTP ${response.status}`;

        if (pgCode === '40001' || response.status === 409) {
          throw new StagingBackendError(
            'conflict_stale_version',
            `Version conflict (${pgCode ?? response.status}): ${detail}`,
            response.status,
            pgCode,
          );
        }
        if (pgCode === '42501') {
          throw new StagingBackendError(
            'rls_denied',
            `Server authorization denied (${pgCode}): ${detail}`,
            response.status,
            pgCode,
          );
        }
        if (pgCode === '22023') {
          throw new StagingBackendError(
            'validation_failed',
            `Server validation rejected payload (${pgCode}): ${detail}`,
            response.status,
            pgCode,
          );
        }
        if (response.status === 401) {
          throw new StagingBackendError(
            'invalid_credentials',
            `Authentication rejected by Staging Supabase: ${detail}`,
            response.status,
            pgCode,
          );
        }
        if (response.status === 403) {
          throw new StagingBackendError(
            'rls_denied',
            `Access denied by Supabase RLS policy: ${detail}`,
            response.status,
            pgCode,
          );
        }
        if (response.status === 400 && path.startsWith('/auth/v1/token')) {
          throw new StagingBackendError(
            'invalid_credentials',
            `Authentication rejected by Staging Supabase: ${detail}`,
            response.status,
            pgCode,
          );
        }
        if (response.status === 400 || response.status === 404) {
          throw new StagingBackendError(
            'schema_error',
            `Staging endpoint or column unavailable (${response.status}): ${detail}`,
            response.status,
            pgCode,
          );
        }
        throw new StagingBackendError(
          'network_error',
          `Staging Supabase request failed (${response.status}): ${detail}`,
          response.status,
          pgCode,
        );
      }

      return parsed as T;
    } catch (err) {
      if (err instanceof StagingBackendError) throw err;
      if ((err as { name?: string })?.name === 'AbortError') {
        throw new StagingBackendError('network_error', 'Staging Supabase request timed out after 15 seconds.');
      }
      if (err instanceof TypeError && /redirect/i.test(err.message)) {
        throw new StagingBackendError(
          'redirect_blocked',
          `Staging HTTP redirect blocked fail-closed: ${err.message}`,
        );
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
   * Signs in authorized staff via Staging Supabase Auth and verifies active `staff_memberships`.
   * Defaults strictly to `staging_readonly` and NEVER silently promotes a read-only session.
   */
  async signInStaff(email: string, password: string): Promise<BackendAuthSession> {
    return this.signInStaffForMode(email, password, 'staging_readonly');
  }

  async signInStaffForMode(
    email: string,
    password: string,
    targetMode: StagingClientMode,
  ): Promise<BackendAuthSession> {
    if (targetMode === 'staging_write_test' && !this.getConfig().writeTestEnabled) {
      throw new StagingBackendError(
        'write_test_disabled',
        'Staging Write-Test mode is OFF by default. Enable VITE_SUPABASE_STAGING_WRITE_TEST_ENABLED=true only during authorized Phase 1C-B Staging verification.',
      );
    }
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      throw new StagingBackendError('invalid_credentials', 'Enter both your authorized staff email and password.');
    }

    const startedEpoch = ++this.sessionEpoch;
    this.tokenState = null;

    const authResp = await this.requestJson<{
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      user?: { id?: string; email?: string };
    }>('/auth/v1/token?grant_type=password', {
      method: 'POST',
      body: { email: cleanEmail, password },
      expectedEpoch: startedEpoch,
      mode: targetMode,
    });

    if (!authResp.access_token) {
      throw new StagingBackendError('invalid_credentials', 'Staging Auth did not return a valid session token.');
    }

    const who = await this.requestJson<{ id?: string; email?: string }>('/auth/v1/user', {
      method: 'GET',
      accessToken: authResp.access_token,
      expectedEpoch: startedEpoch,
      mode: targetMode,
    });

    if (!who.id) {
      throw new StagingBackendError('invalid_credentials', 'Unable to verify authenticated user identity.');
    }

    const memberships = await this.requestJson<Array<{ role?: string; is_active?: boolean }>>(
      `/rest/v1/staff_memberships?select=role,is_active&user_id=eq.${encodeURIComponent(who.id)}&limit=1`,
      {
        method: 'GET',
        accessToken: authResp.access_token,
        expectedEpoch: startedEpoch,
        mode: targetMode,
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

    this.assertEpochCurrent(startedEpoch);

    const session: BackendAuthSession = {
      userId: who.id,
      email: who.email ?? cleanEmail,
      staffRole: role as StaffRole,
      isActive: true,
      verifiedAt: new Date().toISOString(),
      mode: targetMode,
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
    this.sessionEpoch += 1;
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
   * Keyset-paginated read of `public.ops_tasks` mirroring V1 `ops-task-reader.js`:
   * - Requests full column set including `task_code`, `parent_task_id`, `assigned_user_id`
   * - Falls back cleanly on 400/404 if a legacy staging DB lacks `task_code`/`parent_task_id`
   * - Verifies strictly increasing cursor IDs and rejects duplicate rows across pages
   * - Marks `status: 'partial'`, `truncated: true` if page cap is reached with a full page
   */
  private async fetchAllTasks(
    accessToken: string,
    startedEpoch: number,
  ): Promise<{ rows: RawSupabaseTaskRow[]; diagnostic: CollectionDiagnostic }> {
    const fullSelect =
      'id,task_code,parent_task_id,task_title,status,priority,due_at,intake_details,assigned_label,assigned_user_id,property_id,unit_id,tenancy_id,lease_id,renewal_case_id,notes,workflow_key,updated_at,completed_at,archived_at';
    const legacySelect = fullSelect.replace('id,task_code,parent_task_id,', 'id,');

    let select = fullSelect;
    let legacyFallbackUsed = false;

    for (let attempt = 0; attempt < 2; attempt++) {
      const all: RawSupabaseTaskRow[] = [];
      const seen = new Set<string>();
      let afterId: string | null = null;
      let pagesFetched = 0;
      let truncated = false;
      let retryWithLegacy = false;

      for (let page = 0; page < this.maxPages; page++) {
        this.assertEpochCurrent(startedEpoch);
        const cursorParam = afterId ? `&id=gt.${encodeURIComponent(afterId)}` : '';
        let rows: RawSupabaseTaskRow[];
        try {
          rows = await this.requestJson<RawSupabaseTaskRow[]>(
            `/rest/v1/ops_tasks?select=${select}&order=id.asc&limit=${this.pageSize}${cursorParam}`,
            { method: 'GET', accessToken, expectedEpoch: startedEpoch },
          );
        } catch (err) {
          if (
            select === fullSelect &&
            err instanceof StagingBackendError &&
            err.code === 'schema_error' &&
            (err.httpStatus === 400 || err.httpStatus === 404)
          ) {
            select = legacySelect;
            legacyFallbackUsed = true;
            retryWithLegacy = true;
            break;
          }
          throw err;
        }

        pagesFetched += 1;
        if (!Array.isArray(rows) || rows.some((r) => !r || typeof r.id !== 'string' || !r.id)) {
          throw new StagingBackendError('schema_error', 'Unexpected ops_tasks response format from Staging Supabase.');
        }

        for (const row of rows) {
          if (seen.has(row.id) || (afterId !== null && row.id <= afterId)) {
            throw new StagingBackendError(
              'schema_error',
              'ops_tasks pages changed or returned duplicate IDs while loading. Refresh to retry.',
            );
          }
          seen.add(row.id);
          all.push(row);
          afterId = row.id;
        }

        if (rows.length < this.pageSize) {
          break;
        }
        if (page === this.maxPages - 1) {
          truncated = true;
        }
      }

      if (retryWithLegacy) continue;

      return {
        rows: all,
        diagnostic: {
          collection: 'ops_tasks',
          status: truncated ? 'partial' : all.length === 0 ? 'empty' : 'complete',
          totalReturned: all.length,
          pagesFetched,
          truncated,
          legacyFallbackUsed,
          errorCode: null,
          errorMessage: truncated
            ? `Reached page cap (${this.maxPages} pages / ${all.length} rows); snapshot is partial.`
            : null,
        },
      };
    }

    throw new StagingBackendError('schema_error', 'Unable to read ops_tasks from Staging Supabase.');
  }

  /**
   * Generic bounded keyset-paginated table reader (`order=id.asc`) with explicit
   * complete / partial / empty / permission_denied / unavailable diagnostics.
   */
  private async fetchKeysetCollection<TRow extends { id: string }>(params: {
    collection: 'properties' | 'units' | 'renewal_cases';
    select: string;
    accessToken: string;
    startedEpoch: number;
  }): Promise<{ rows: TRow[]; diagnostic: CollectionDiagnostic }> {
    const all: TRow[] = [];
    const seen = new Set<string>();
    let afterId: string | null = null;
    let pagesFetched = 0;
    let truncated = false;

    for (let page = 0; page < this.maxPages; page++) {
      this.assertEpochCurrent(params.startedEpoch);
      const cursorParam: string = afterId ? `&id=gt.${encodeURIComponent(afterId)}` : '';
      const rows: TRow[] = await this.requestJson<TRow[]>(
        `/rest/v1/${params.collection}?select=${params.select}&order=id.asc&limit=${this.pageSize}${cursorParam}`,
        { method: 'GET', accessToken: params.accessToken, expectedEpoch: params.startedEpoch },
      );
      pagesFetched += 1;
      if (!Array.isArray(rows) || rows.some((r) => !r || typeof r.id !== 'string' || !r.id)) {
        throw new StagingBackendError(
          'schema_error',
          `Unexpected ${params.collection} response format from Staging Supabase.`,
        );
      }
      for (const row of rows) {
        if (seen.has(row.id) || (afterId !== null && row.id <= afterId)) {
          throw new StagingBackendError(
            'schema_error',
            `${params.collection} pages changed while loading. Refresh to retry.`,
          );
        }
        seen.add(row.id);
        all.push(row);
        afterId = row.id;
      }
      if (rows.length < this.pageSize) break;
      if (page === this.maxPages - 1) truncated = true;
    }

    return {
      rows: all,
      diagnostic: {
        collection: params.collection,
        status: truncated ? 'partial' : all.length === 0 ? 'empty' : 'complete',
        totalReturned: all.length,
        pagesFetched,
        truncated,
        errorCode: null,
        errorMessage: truncated
          ? `Reached page cap (${this.maxPages} pages / ${all.length} rows); collection is partial.`
          : null,
      },
    };
  }

  /**
   * Bounded pagination for `public.ops_events` (newest first via deterministic offset pages),
   * visibly flagging `status: 'partial'`, `truncated: true` when the bounded audit window is full.
   */
  private async fetchBoundedEvents(
    accessToken: string,
    startedEpoch: number,
  ): Promise<{ rows: RawSupabaseEventRow[]; diagnostic: CollectionDiagnostic }> {
    const all: RawSupabaseEventRow[] = [];
    const seen = new Set<string>();
    let pagesFetched = 0;
    let truncated = false;

    for (let page = 0; page < this.eventsMaxPages; page++) {
      this.assertEpochCurrent(startedEpoch);
      const offset = page * this.eventsPageSize;
      const rows = await this.requestJson<RawSupabaseEventRow[]>(
        `/rest/v1/ops_events?select=id,entity_type,entity_id,event_type,actor_id,occurred_at,summary,event_metadata&order=occurred_at.desc,id.desc&limit=${this.eventsPageSize}&offset=${offset}`,
        { method: 'GET', accessToken, expectedEpoch: startedEpoch },
      );
      pagesFetched += 1;
      if (!Array.isArray(rows)) {
        throw new StagingBackendError('schema_error', 'Unexpected ops_events response format from Staging Supabase.');
      }
      for (const row of rows) {
        if (row?.id && !seen.has(row.id)) {
          seen.add(row.id);
          all.push(row);
        }
      }
      if (rows.length < this.eventsPageSize) break;
      if (page === this.eventsMaxPages - 1) truncated = true;
    }

    return {
      rows: all,
      diagnostic: {
        collection: 'ops_events',
        status: truncated ? 'partial' : all.length === 0 ? 'empty' : 'complete',
        totalReturned: all.length,
        pagesFetched,
        truncated,
        errorCode: null,
        errorMessage: truncated
          ? `Loaded most recent ${all.length} audit events (bounded ${this.eventsMaxPages}-page window); older events not fetched.`
          : null,
      },
    };
  }

  /**
   * Retrieves tasks, properties, units, renewals, audit events, and approved SOD records
   * strictly read-only after staff authentication.
   * Rejects stale responses if session signs out or changes mid-flight.
   */
  async fetchReadOnlySnapshot(easternWorkDate: string): Promise<StagingReadOnlySnapshot> {
    if (!this.tokenState?.accessToken) {
      throw new StagingBackendError(
        'invalid_credentials',
        'Sign in with an authorized staff account before reading Staging records.',
      );
    }
    if (!isValidIsoDate(easternWorkDate)) {
      throw new StagingBackendError('schema_error', 'A valid Eastern YYYY-MM-DD work date is required.');
    }

    const token = this.tokenState.accessToken;
    const startedEpoch = this.sessionEpoch;

    const wrapAuxiliary = async <TRow>(
      collection: CollectionDiagnostic['collection'],
      fn: () => Promise<{ rows: TRow[]; diagnostic: CollectionDiagnostic }>,
    ): Promise<{ rows: TRow[]; diagnostic: CollectionDiagnostic }> => {
      try {
        return await fn();
      } catch (err) {
        if (err instanceof StagingBackendError) {
          if (err.code === 'session_superseded' || err.code === 'invalid_credentials') {
            throw err;
          }
          if (err.code === 'rls_denied') {
            return {
              rows: [],
              diagnostic: {
                collection,
                status: 'permission_denied',
                totalReturned: 0,
                pagesFetched: 0,
                truncated: false,
                errorCode: err.code,
                errorMessage: err.message,
              },
            };
          }
          return {
            rows: [],
            diagnostic: {
              collection,
              status: 'unavailable',
              totalReturned: 0,
              pagesFetched: 0,
              truncated: false,
              errorCode: err.code,
              errorMessage: err.message,
            },
          };
        }
        return {
          rows: [],
          diagnostic: {
            collection,
            status: 'unavailable',
            totalReturned: 0,
            pagesFetched: 0,
            truncated: false,
            errorCode: 'network_error',
            errorMessage: err instanceof Error ? err.message : `Unable to load ${collection}.`,
          },
        };
      }
    };

    // Primary ops_tasks read fails closed on RLS/auth/network errors (zero silent fallback).
    const tasksPromise = this.fetchAllTasks(token, startedEpoch);
    const propertiesPromise = wrapAuxiliary('properties', () =>
      this.fetchKeysetCollection<RawSupabasePropertyRow>({
        collection: 'properties',
        select: 'id,portfolio_id,street_address,unit,city,state,postal_code,landlord_entity,portfolio_state,updated_at',
        accessToken: token,
        startedEpoch,
      }),
    );
    const unitsPromise = wrapAuxiliary('units', () =>
      this.fetchKeysetCollection<RawSupabaseUnitRow>({
        collection: 'units',
        select: 'id,property_id,unit_code,unit_label,unit_class,occupancy_status,managed_by,verification_status',
        accessToken: token,
        startedEpoch,
      }),
    );
    const renewalsPromise = wrapAuxiliary('renewal_cases', () =>
      this.fetchKeysetCollection<RawSupabaseRenewalRow>({
        collection: 'renewal_cases',
        select: 'id,property_id,unit_id,tenancy_id,lease_id,oak_record_id,category,current_status,action_status,signature_status,turbo_tenant_status,next_action,action_owner_label,recorded_end,is_applicable,recorded_start,verification_flags,fixed_offer_raw,m2m_offer_raw,source_details',
        accessToken: token,
        startedEpoch,
      }),
    );
    const eventsPromise = wrapAuxiliary('ops_events', () =>
      this.fetchBoundedEvents(token, startedEpoch),
    );

    const [tasksRes, propsRes, unitsRes, renewalsRes, eventsRes] = await Promise.all([
      tasksPromise,
      propertiesPromise,
      unitsPromise,
      renewalsPromise,
      eventsPromise,
    ]);

    this.assertEpochCurrent(startedEpoch);

    // Read-only approved SOD check via V1 `ops_morning_plan` RPC (`action: 'head'`)
    // Explicitly distinguishes `approved`, `empty`, `permission_denied`, and `unavailable`.
    let sodApproval: SodApprovalProof | null = null;
    let sodHeadStatus: SodHeadStatus = 'empty';
    let sodReadNote: string | null = null;
    try {
      const headResp = await this.requestJson<RawMorningPlanHeadResponse>(
        '/rest/v1/rpc/ops_morning_plan',
        {
          method: 'POST',
          accessToken: token,
          expectedEpoch: startedEpoch,
          body: { action: 'head', payload: { work_date: easternWorkDate } },
        },
      );
      sodApproval = mapSupabaseMorningPlanHead(headResp);
      if (sodApproval) {
        sodHeadStatus = 'approved';
        sodReadNote = null;
      } else {
        sodHeadStatus = 'empty';
        sodReadNote = `No approved SOD record found for Eastern date ${easternWorkDate}.`;
      }
    } catch (err) {
      if (err instanceof StagingBackendError) {
        if (err.code === 'session_superseded' || err.code === 'invalid_credentials') {
          throw err;
        }
        if (err.code === 'rls_denied') {
          sodHeadStatus = 'permission_denied';
          sodReadNote = `ops_morning_plan(head) denied by RLS: ${err.message}`;
        } else {
          sodHeadStatus = 'unavailable';
          sodReadNote = `ops_morning_plan(head) unavailable (${err.code}): ${err.message}`;
        }
      } else {
        sodHeadStatus = 'unavailable';
        sodReadNote = 'ops_morning_plan(head) failed unexpectedly; SOD approval status is unavailable (not empty).';
      }
    }

    this.assertEpochCurrent(startedEpoch);

    const properties = propsRes.rows
      .map(mapSupabaseProperty)
      .sort((a, b) => a.streetAddress.localeCompare(b.streetAddress));
    const units = unitsRes.rows
      .map(mapSupabaseUnit)
      .sort((a, b) => (a.unitCode ?? a.unitLabel ?? '').localeCompare(b.unitCode ?? b.unitLabel ?? ''));
    const propertyMap = new Map(properties.map((p) => [p.id, p]));
    const unitMap = new Map(units.map((u) => [u.id, u]));

    const auditCountMap = new Map<string, number>();
    for (const ev of eventsRes.rows) {
      if (ev.entity_id) {
        auditCountMap.set(ev.entity_id, (auditCountMap.get(ev.entity_id) ?? 0) + 1);
      }
    }

    const mappedTasks = tasksRes.rows.map((row) =>
      mapSupabaseTask(row, propertyMap, unitMap, auditCountMap),
    );
    const tasks = mappedTasks.filter((t) => !t.archived);
    const archivedTasks = mappedTasks.filter((t) => t.archived);

    const taskMap = new Map(mappedTasks.map((t) => [t.id, t]));
    const renewals = renewalsRes.rows
      .map((row) => mapSupabaseRenewal(row, propertyMap, unitMap, tasks, easternWorkDate))
      .filter((item): item is RenewalWatchItem => Boolean(item));

    const { auditEvents, activities } = mapSupabaseEvents(eventsRes.rows, taskMap);

    return {
      tasks,
      archivedTasks,
      properties,
      units,
      renewals,
      cases:renewalsRes.rows,
      activities,
      auditEvents,
      sodApproval,
      sodHeadStatus,
      sodReadNote,
      diagnostics: {
        ops_tasks: tasksRes.diagnostic,
        properties: propsRes.diagnostic,
        units: unitsRes.diagnostic,
        renewal_cases: renewalsRes.diagnostic,
        ops_events: eventsRes.diagnostic,
      },
      fetchedAt: new Date().toISOString(),
    };
  }
}

// Only the private loopback launcher defines this flag. Ordinary Vite builds
// cannot enable the connection with a URL, storage value or .env setting.
declare const __OAKTOWN_PRIVATE_PREVIEW__: boolean;
export const PRIVATE_STAGING_PREVIEW =
  import.meta.env?.MODE === 'private-staging' &&
  typeof __OAKTOWN_PRIVATE_PREVIEW__ !== 'undefined' && __OAKTOWN_PRIVATE_PREVIEW__ === true;

function previewEnvironment() {
  if (!PRIVATE_STAGING_PREVIEW) return undefined;
  const tag = document.querySelector<HTMLMetaElement>('meta[name="oaktown-staging-key"]');
  const key = tag?.content ?? '';
  tag?.remove();
  return {
    VITE_SUPABASE_STAGING_URL: ALLOWED_STAGING_ORIGIN,
    VITE_SUPABASE_STAGING_ANON_KEY: key,
    VITE_SUPABASE_STAGING_WRITE_TEST_ENABLED: import.meta.env.VITE_SUPABASE_STAGING_WRITE_TEST_ENABLED,
  };
}

export const stagingSupabaseClient = new OaktownStagingReadOnlyClient({ env: previewEnvironment() });
