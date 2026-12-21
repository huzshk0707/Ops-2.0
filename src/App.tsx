import { taskAccess } from './managed/board';
import {assess,proposalPayload,type Proposal} from './tools/proposals';
import {toolSession, MANAGED_TOOLS_AVAILABLE,complete,type Managed} from './tools/managed';
import type {NoticeSource} from './notices/NoticeStudio';
import { createBridge, demoOperations } from './tools/operations';
import { demoCases } from './tools/LeaseTools';
import { useEffect, useMemo, useState, useRef } from 'react';
import { RefreshCw, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { BackendModeModal } from './components/BackendModeModal';
import { BootStage } from './components/BootStage';
import { CommandPalette } from './components/CommandPalette';
import { PersonalDebrief, PlanReminder, usePersonalDraft } from './managed/PersonalDebrief';
import { DebriefStage } from './components/DebriefStage';
import { FocusStage } from './components/FocusStage';
import { FullListView } from './components/FullListView';
import { IntakeReviewModal, type IntakeCaptureSubmission } from './components/IntakeReviewModal';
import { LeftRail } from './components/LeftRail';
import { purgeDraft, warnBeforeReload } from './notices/drafts';
import { demoDirectory } from './tools/propertyModel';
import { LinkedModuleShell } from './components/LinkedModuleShell';
import { ParkItModal } from './components/ParkItModal';
import { RoadmapView } from './components/RoadmapView';
import { ScanStage } from './components/ScanStage';
import { SodReviewModal } from './components/SodReviewModal';
import { StagingGateView } from './components/StagingGateView';
import { TaskInspectorDrawer, type RecordWorkSubmission } from './components/TaskInspectorDrawer';
import { TopBar } from './components/TopBar';
import {
  buildSodApprovalProof,
  createUndoSnapshot,
  formatDualClocks,
  getEffectiveElapsedSeconds,
  hasRecordedDependency,
  isTaskActive,
  pauseAndSwitchToUrgent,
  resumePausedTask,
  sortFocusQueue,
} from './domain/opsEngine';
import {
  assertToolActionPreservesActiveTask,
  buildFocusToolReturnContext,
  planArchiveOrRestoreTask,
  planTaskEdit,
  type FocusToolReturnContext,
  type PlanReviewV1,
} from './domain/v1Contracts';
import {
  planFocusAction,
  SOD_RECURRING_CONSTANTS,
  validateOperatingModeTransition,
  validateUndoConcurrency,
} from './domain/v1Parity';
import { createInitialSyntheticDemoState, DEMO_INTERRUPTIONS } from './services/demoData';
import {
  clearPersistedDeckState,
  loadPersistedDeckState,
  savePersistedDeckState,
} from './services/persistence';
import {
  PRIVATE_STAGING_PREVIEW,
  StagingBackendError,
  stagingSupabaseClient,
  type StagingReadOnlySnapshot,
} from './services/supabaseClient';
import {
  buildFocusActionIntakePayload,
  buildMorningPlanDraftV1,
  buildTaskIntakeCreatePayload,buildTaskUpdateV1Changes,
  buildWorkActivityIntakePayload,
  generateSafeBatchRef,
  stagingWriteTransport,
  type V1TaskUpdatePatchInput,
  type WriteExecutionOptions,
} from './services/v1WriteTransport';
import type {
  AuditEventRecord,
  BackendConnectionState,
  CommandDeckState,
  LinkedToolModule,
  OperatingMode,
  OpsModuleId,
  OpsTask,
  ShiftStage,
  WaitingParty,
  WorkspaceMode,
} from './types/ops';

function microIsoNow(atMs: number = Date.now()): string {
  const base = new Date(atMs).toISOString(); // e.g. 2026-12-12T20:00:00.123Z
  return base.replace(/Z$/, '000Z');
}

function privateDeckState(): CommandDeckState {
  return {
    ...createInitialSyntheticDemoState(),
    tasks: [], renewals: [], activities: [], intakeProposals: [],
    approvedQueueIds: [], activeTaskId: null, parkedItems: [],
    tomorrowPriorities: [], shiftStreak: 0,
  };
}

type NativeDeck = {
  debrief?: import('./managed/debrief').DebriefIO;
  work?: import('./managed/Workday').Work;
  commands: import('./managed/Workday').Commands;
  controls: import('react').ReactNode;
  boardSettings?: import('react').ReactNode;
  stale: boolean;
  snapshot: StagingReadOnlySnapshot;
  session: NonNullable<BackendConnectionState['session']>;
  extensions: Partial<NoticeSource>;
  finance: import('./finance/Schedule').Session;
  refresh: () => void;
  logout: () => void;
};

export default function App({native}: {native?:NativeDeck}) {
  const [state, setState] = useState<CommandDeckState>(() => {
    if(native) return {...privateDeckState(),stage:'scan',workspaceMode:'deck',activeModule:'command-deck'};
    const loaded = PRIVATE_STAGING_PREVIEW ? privateDeckState() : loadPersistedDeckState();
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const requestedStage = params.get('stage');
      if (
        requestedStage === 'boot' ||
        requestedStage === 'scan' ||
        requestedStage === 'focus' ||
        requestedStage === 'debrief'
      ) {
        return { ...loaded, activeModule: 'command-deck', workspaceMode: 'deck', stage: requestedStage };
      }
      if (params.get('autostart') === '1') {
        return { ...loaded, activeModule: 'command-deck', workspaceMode: 'deck', stage: 'focus' };
      }
      if (PRIVATE_STAGING_PREVIEW && window.location.search === '?view=secure-vault') {
        return { ...loaded, activeModule: 'secure-vault', workspaceMode: 'deck' };
      }
      if (params.get('view') === 'full-list') {
        return { ...loaded, activeModule: 'command-deck', workspaceMode: 'full-list' };
      }
    }
    return loaded;
  });

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [parkItOpen, setParkItOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [backendModalOpen, setBackendModalOpen] = useState(false);

  // Phase 1C-A Reviewed Execution Modals & Drawers
  const [billDraft, setBillDraft]=useState('');
  const [extensions,extend]=useState<Partial<NoticeSource>>(native?.extensions ?? {});
  const toolsRef=useRef<Managed|null>(null);
  const [intakeModalOpen, setIntakeModalOpen] = useState(false);
  const [intakeBusy, setIntakeBusy] = useState(false);
  const [intakeError, setIntakeError] = useState<string | null>(null);

  const [sodModalOpen, setSodModalOpen] = useState(false);
  const [sodBusy, setSodBusy] = useState(false);
  const [sodError, setSodError] = useState<string | null>(null);
  const [pendingServerSodReview, setPendingServerSodReview] = useState<PlanReviewV1 | null>(null);

  const [inspectedTaskId, setInspectedTaskId] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<'edit' | 'work' | 'history'>('edit');
  const [inspectorBusy, setInspectorBusy] = useState(false);
  const [inspectorBanner, setInspectorBanner] = useState<{
    kind: 'success' | 'error' | 'warning';
    text: string;
  } | null>(null);

  // Local demo audit events (Staging uses snap.auditEvents)
  const [localAuditEvents, setLocalAuditEvents] = useState<AuditEventRecord[]>([]);

  // Focus-to-tool return context preservation (never completes or drops active task)
  const [focusReturnContext, setFocusReturnContext] = useState<FocusToolReturnContext | null>(null);

  // Operator feedback banner (read-only guards, verified saves, unknown/conflict reconciliation)
  const [feedbackBanner, setFeedbackBanner] = useState<{
    kind: 'info' | 'warning' | 'success' | 'error';
    text: string;
    needsReconcile?: boolean;
  } | null>(null);

  const stagingConfig = useMemo(() => stagingSupabaseClient.getConfig(), []);
  const [operations] = useState(demoOperations);
  const demoTasks = useRef(state.tasks);
  demoTasks.current = state.tasks;
  const bridge = createBridge(
    operations,
    () => demoTasks.current,
    (tasks, queue) => {
      const append = (old: OpsTask[]) => [...old, ...tasks.filter((t) => !old.some((x) => x.id === t.id))];
      demoTasks.current = append(demoTasks.current);
      setState((prev) => ({
        ...prev,
        tasks: append(prev.tasks),
        approvedQueueIds: queue
          ? Array.from(new Set([tasks[0].id, ...prev.approvedQueueIds]))
          : prev.approvedQueueIds,
      }));
    },
  );
  const [journal] = useState<unknown[]>([]);
  const [finance] = useState(() => native?.finance ?? ({} as import('./finance/Schedule').Session));
  const [directory, updateDirectory] = useState(demoDirectory);
  const [watchId, selectWatch] = useState<string>();
  const [noticeUnit, selectNoticeUnit] = useState<string>();
  useEffect(() => {
    window.addEventListener('beforeunload', warnBeforeReload);
    return () => window.removeEventListener('beforeunload', warnBeforeReload);
  }, []);
  const [operatingMode, setOperatingMode] = useState<OperatingMode>(
    native || PRIVATE_STAGING_PREVIEW ? 'staging_readonly' : 'synthetic_demo',
  );
  const [stagingSnapshot, setStagingSnapshot] = useState<StagingReadOnlySnapshot | null>(native?.snapshot ?? null);
  const [backendState, setBackendState] = useState<BackendConnectionState>(() => native ? {
    mode:'staging_readonly', status:'connected_readonly', endpointHost:'Native staff',
    hostVerified:true,writeTestEnabled:false,session:native.session,errorCode:null,errorMessage:null,
    lastSyncedAt:native.snapshot.fetchedAt,collections:null,sodHeadStatus:'unverified',sodReadNote:null,
    recordCounts:{tasks:native.snapshot.tasks.length,properties:native.snapshot.properties.length,
      units:native.snapshot.units.length,renewals:native.snapshot.renewals.length,
      events:native.snapshot.auditEvents.length,sodApprovals:0},
  } : ({
    mode: operatingMode,
    status: PRIVATE_STAGING_PREVIEW ? 'unauthenticated' : 'demo',
    endpointHost: stagingConfig.endpointHost,
    hostVerified: stagingConfig.hostVerified,
    writeTestEnabled: stagingConfig.writeTestEnabled,
    session: null,
    errorCode: null,
    errorMessage: null,
    lastSyncedAt: null,
    recordCounts: { tasks: 0, properties: 0, units: 0, renewals: 0, events: 0, sodApprovals: 0 },
    collections: null,
    sodHeadStatus: 'unverified',
    sodReadNote: null,
  }));

  // Live 1-second clock + timer tick
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Persist synthetic demo shift state across refreshes
  useEffect(() => {
    if (!native && !PRIVATE_STAGING_PREVIEW) savePersistedDeckState(state);
  }, [state]);

  // Sync Low-Stimulation mode onto document root
  useEffect(() => {
    document.documentElement.dataset.lowStim = String(state.lowStim);
  }, [state.lowStim]);

  // Global keyboard shortcuts: Cmd/Ctrl+K (Palette), P (Park It), Escape (Close modals)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setParkItOpen(false);
        setPaletteOpen((v) => !v);
        return;
      }
      if (e.key === 'Escape') {
        setPaletteOpen(false);
        setParkItOpen(false);
        setMobileNavOpen(false);
        setBackendModalOpen(false);
        setIntakeModalOpen(false);
        setSodModalOpen(false);
        setInspectedTaskId(null);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      const typing = tag === 'input' || tag === 'textarea' || tag === 'select';
      if (!typing && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setPaletteOpen(false);
        setParkItOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const clocks = useMemo(() => formatDualClocks(new Date(nowMs)), [nowMs]);
  const easternDay = clocks.eastern.isoDate;

  const isStagingWriteTest = operatingMode === 'staging_write_test';
  const isStagingReadOnly = operatingMode === 'staging_readonly';
  const isStagingMode = isStagingReadOnly || isStagingWriteTest;
  useEffect(()=>{selectWatch(undefined);selectNoticeUnit(undefined);return ()=>{purgeDraft()}},[operatingMode,backendState.session?.userId]);
  // Local notes and review state belong to one private staff session.
  useEffect(() => {
    if (!PRIVATE_STAGING_PREVIEW) return;
    setState(previous => ({
      ...(operatingMode === 'synthetic_demo' ? createInitialSyntheticDemoState() : privateDeckState()),
      stage: previous.stage,
      lowStim: previous.lowStim,
    }));
    setParkItOpen(false);
    setFocusReturnContext(null);
    setIntakeModalOpen(false);
    setInspectedTaskId(null);
    setSodModalOpen(false);
    setPendingServerSodReview(null);
    setFeedbackBanner(null);
  }, [operatingMode, backendState.session?.userId]);

  function endLocalSession(){
    stagingSupabaseClient.forgetSession();
    stagingWriteTransport.resetSessionCache();
    toolsRef.current?.close();extend({});setBillDraft('');purgeDraft();
    setStagingSnapshot(null);setIntakeModalOpen(false);setSodModalOpen(false);setInspectedTaskId(null);
    setBackendState(prev=>({...prev,status:'unauthenticated',session:null,collections:null,errorMessage:'Session expired or access denied. Sign in again.'}));
  }
  useEffect(()=>{
    if(native||!isStagingMode||!backendState.session)return;
    const timer=setTimeout(endLocalSession,Math.max(0,stagingSupabaseClient.expiresAt()-Date.now()));
    return ()=>clearTimeout(timer);
  },[backendState.session,operatingMode]);
  const isStagingConnected =
    isStagingMode &&
    ((isStagingReadOnly && backendState.status === 'connected_readonly') ||
      (isStagingWriteTest && backendState.status === 'connected_write_test')) &&
    Boolean(stagingSnapshot);
  const showStagingGate = isStagingMode && !isStagingConnected;

  const snapshotIsPartial = useMemo(() => {
    if (!backendState.collections) return false;
    return Object.values(backendState.collections).some(
      (c) => c.truncated || c.status === 'partial' || c.status === 'permission_denied' || c.status === 'unavailable',
    );
  }, [backendState.collections]);

  const roleAllowsWriteTest =
    backendState.session?.staffRole === 'editor' || backendState.session?.staffRole === 'admin';

  const canWriteInCurrentMode = useMemo(() => {
    if (operatingMode === 'synthetic_demo') return true;
    if (isStagingReadOnly) return false;
    if (isStagingWriteTest) {
      return (
        isStagingConnected &&
        stagingConfig.writeTestEnabled &&
        roleAllowsWriteTest &&
        !snapshotIsPartial
      );
    }
    return false;
  }, [
    operatingMode,
    isStagingReadOnly,
    isStagingWriteTest,
    isStagingConnected,
    stagingConfig.writeTestEnabled,
    roleAllowsWriteTest,
    snapshotIsPartial,
  ]);

  const work = native?.work;
  const personalDraft = usePersonalDraft(
    native && work?.tasks && work.performer ? JSON.stringify([native.session.userId, work.performer, work.day]) : '',
    work?.day ?? '', native?.debrief,
  );
  const [settingsOpen, showSettings] = useState(false);
  const privateAccess = native ? taskAccess(work, native.stale || snapshotIsPartial, easternDay) : undefined;
  const writing = !!work?.tasks && !native?.stale && !snapshotIsPartial && work.day === easternDay;
  const sodTicket = useRef('');
  useEffect(() => {
    if (!native) return;
    const next = native.snapshot;
    setStagingSnapshot(next);
    setBackendState((prev) => ({
      ...prev,
      lastSyncedAt: next.fetchedAt,
      sodHeadStatus: next.sodHeadStatus,
      recordCounts: {
        ...prev.recordCounts,
        tasks: next.tasks.length,
        events: next.auditEvents.length,
        sodApprovals: Number(!!next.sodApproval),
      },
    }));
    setState((prev) => {
      if (!native.work?.tasks)
        return {
          ...prev,
          tasks: [],
          activeTaskId: null,
          timerRunning: false,
          timerStartedAtMs: null,
          pausedStack: [],
          approvedQueueIds: [],
          sodApproval: null,
        };
      const old = new Map(prev.tasks.map((t) => [t.id, t]));
      const queue = next.sodApproval?.approvedQueueIds ?? [];
      const tasks = next.tasks.map((t) => ({ ...t, elapsedSeconds: old.get(t.id)?.elapsedSeconds ?? 0 }));
      const eligible = sortFocusQueue(tasks, easternDay);
      const valid = (id: string | null) => eligible.some((t) => t.id === id);
      const first = queue.find(valid) ?? eligible[0]?.id ?? null;
      const id =
        prev.sodApproval?.eventId !== next.sodApproval?.eventId || !valid(prev.activeTaskId)
          ? first
          : prev.activeTaskId;
      const same = !!id && id === prev.activeTaskId;
      return {
        ...prev,
        tasks,
        activeTaskId: id,
        approvedQueueIds: queue,
        sodApproval: next.sodApproval,
        timerRunning: same && prev.timerRunning,
        timerStartedAtMs: same ? prev.timerStartedAtMs : null,
        pausedStack: prev.pausedStack.filter((e) => valid(e.taskId) && e.taskId !== id),
      };
    });
  }, [native?.snapshot]);
  // Data source boundary: NEVER fall back to fictional demo tasks while in any Staging mode.
  const effectiveTasks = useMemo(
    () => {
      if (!isStagingMode) return state.tasks;
      const canonical = stagingSnapshot?.tasks ?? [];
      if (!work?.tasks) return canonical;
      const times = new Map(state.tasks.map(t=>[t.id,t.elapsedSeconds]));
      return canonical.map(t=>({...t,elapsedSeconds:times.get(t.id)??0}));
    },
    [isStagingMode, stagingSnapshot, state.tasks,work?.tasks],
  );
  const effectiveArchivedTasks = useMemo(
    () => (isStagingMode ? (stagingSnapshot?.archivedTasks ?? []) : state.tasks.filter((t) => t.archived)),
    [isStagingMode, stagingSnapshot, state.tasks,work?.tasks],
  );
  const effectiveRenewals = useMemo(
    () => (isStagingMode ? (stagingSnapshot?.renewals ?? []) : state.renewals),
    [isStagingMode, stagingSnapshot, state.renewals],
  );
  const effectiveActivities = useMemo(
    () => (isStagingMode ? (stagingSnapshot?.activities ?? []) : state.activities),
    [isStagingMode, stagingSnapshot, state.activities],
  );
  const effectiveAuditEvents = useMemo(
    () => (isStagingMode ? (stagingSnapshot?.auditEvents ?? []) : localAuditEvents),
    [isStagingMode, stagingSnapshot, localAuditEvents],
  );
  const effectiveIntakeProposals = useMemo(
    () => (isStagingMode ? [] : state.intakeProposals),
    [isStagingMode, state.intakeProposals],
  );
  const effectiveSodApproval = isStagingMode ? (stagingSnapshot?.sodApproval ?? null) : state.sodApproval;

  const inspectedTask = useMemo(() => {
    if (!inspectedTaskId) return null;
    return (
      effectiveTasks.find((t) => t.id === inspectedTaskId) ??
      effectiveArchivedTasks.find((t) => t.id === inspectedTaskId) ??
      null
    );
  }, [inspectedTaskId, effectiveTasks, effectiveArchivedTasks]);

  const activeTask = useMemo(() => {
    const found = effectiveTasks.find(
      (t) => t.id === state.activeTaskId && isTaskActive(t) && !hasRecordedDependency(t),
    );
    if (found) return found;
    if (isStagingConnected) {
      return sortFocusQueue(effectiveTasks, easternDay)[0] ?? null;
    }
    return null;
  }, [effectiveTasks, state.activeTaskId, isStagingConnected, easternDay]);

  const effectiveElapsedSeconds = useMemo(() => {
    if (!activeTask) return 0;
    return getEffectiveElapsedSeconds(
      activeTask.elapsedSeconds,
      state.timerRunning,
      state.timerStartedAtMs,
      nowMs,
    );
  }, [activeTask, state.timerRunning, state.timerStartedAtMs, nowMs]);

  const orderedFocusQueue = useMemo(() => {
    const activeActionable = sortFocusQueue(effectiveTasks, easternDay);
    if (isStagingMode&&!work?.tasks) return activeActionable;
    const prioritized = state.approvedQueueIds
      .map((id) => activeActionable.find((t) => t.id === id))
      .filter((t): t is OpsTask => Boolean(t));
    const remainder = activeActionable.filter((t) => !state.approvedQueueIds.includes(t.id));
    return [...prioritized, ...remainder];
  }, [effectiveTasks, isStagingMode, state.approvedQueueIds, easternDay]);

  const nextTwoTasks = useMemo(
    () => orderedFocusQueue.filter((t) => t.id !== activeTask?.id).slice(0, 2),
    [orderedFocusQueue, activeTask?.id],
  );

  const pausedEntries = useMemo(
    () =>
      (isStagingMode&&!work?.tasks ? [] : state.pausedStack)
        .map((entry) => {
          const task = effectiveTasks.find((t) => t.id === entry.taskId);
          return task ? { entry, task } : null;
        })
        .filter((item): item is { entry: (typeof state.pausedStack)[number]; task: OpsTask } => Boolean(item)),
    [isStagingMode, state.pausedStack, effectiveTasks],
  );

  const metrics = useMemo(() => {
    const active = effectiveTasks.filter((t) => isTaskActive(t));
    const urgentCount = active.filter(
      (t) => !hasRecordedDependency(t) && (t.priorityLevel === 1 || (t.dueDate && t.dueDate <= easternDay)),
    ).length;
    const waitingLeslieCount = active.filter((t) => t.waitingOn === 'Leslie').length;
    const waitingGarryCount = active.filter((t) => t.waitingOn === 'Garry').length;
    const pendingIntakeCount = effectiveIntakeProposals.filter((p) => p.status === 'pending_review').length;
    const completedTonightCount = effectiveTasks.filter(
      (t) =>
        t.status === 'completed' &&
        t.eodCompletion?.completedBy === 'Huzy' &&
        t.eodCompletion.workDate === easternDay,
    ).length;
    const openParkedCount = state.parkedItems.filter((p) => !p.resolved).length;
    return {
      urgentCount,
      waitingLeslieCount,
      waitingGarryCount,
      pendingIntakeCount,
      completedTonightCount,
      openParkedCount,
    };
  }, [effectiveTasks, effectiveIntakeProposals, state.parkedItems, easternDay]);

  const buildWriteOptions = (requestRef?: string): WriteExecutionOptions => {
    const propertyMap = new Map((stagingSnapshot?.properties ?? []).map((p) => [p.id, p]));
    const unitMap = new Map((stagingSnapshot?.units ?? []).map((u) => [u.id, u]));
    return {
      snapshotPartial: snapshotIsPartial,
      requestRef,
      propertyMap,
      unitMap,
    };
  };

  // --- Operating Mode & Staging Handlers ---

  const guardMutationAccess = (actionLabel: string): boolean => {
    if (operatingMode === 'synthetic_demo') return false;
    if (isStagingReadOnly) {
      setFeedbackBanner({
        kind: 'warning',
        text: native ? actionLabel + ' is unavailable in private read-only mode.' : `Read-only protection: "${actionLabel}" is disabled while viewing Staging Read-Only (zero database writes).`,
      });
      return true;
    }
    if (isStagingWriteTest) {
      if (!stagingConfig.writeTestEnabled) {
        setFeedbackBanner({
          kind: 'warning',
          text: `Staging Write-Test is OFF by default. "${actionLabel}" is blocked.`,
        });
        return true;
      }
      if (!roleAllowsWriteTest) {
        setFeedbackBanner({
          kind: 'warning',
          text: `Viewer role denied (42501): "${actionLabel}" requires an active Staging Editor or Admin account.`,
        });
        return true;
      }
      if (snapshotIsPartial) {
        setFeedbackBanner({
          kind: 'warning',
          text: `Partial snapshot detected: refresh a complete Staging snapshot before running "${actionLabel}".`,
          needsReconcile: true,
        });
        return true;
      }
      return false;
    }
    setFeedbackBanner({
      kind: 'error',
      text: `Blocked: "${actionLabel}" cannot run in the current mode.`,
    });
    return true;
  };

  const handleSelectOperatingMode = async (requested: OperatingMode) => {
    if(!allowToolExit())return;
    setFeedbackBanner(null);
    setPendingServerSodReview(null);
    const check = validateOperatingModeTransition(requested, {
      writeTestEnabled: stagingConfig.writeTestEnabled,
    });
    if (!check.allowed) {
      setBackendState((prev) => ({
        ...prev,
        errorCode: requested === 'staging_write_test' ? 'write_test_disabled' : 'live_disabled',
        errorMessage: check.reason ?? 'Requested operating mode is disabled.',
      }));
      return;
    }

    if(requested!==operatingMode&&!purgeDraft(true))return;
    // Switching modes ALWAYS invalidates in-flight requests and resets write-transport caches.
    toolsRef.current?.close();extend({});setBillDraft('');
    stagingSupabaseClient.invalidateInFlight();
    stagingWriteTransport.resetSessionCache();

    // Critical safety invariant: NEVER silently promote a read-only session into write-test!
    const existingSession = stagingSupabaseClient.getSession();
    if (
      existingSession &&
      (PRIVATE_STAGING_PREVIEW || requested === 'staging_write_test' || requested === 'staging_readonly') &&
      existingSession.mode !== requested
    ) {
      toolsRef.current?.close();extend({});setBillDraft('');
      await stagingSupabaseClient.signOutStaff();
    }

    setOperatingMode(requested);
    if (requested === 'synthetic_demo') {
      setStagingSnapshot(null);
      setBackendState((prev) => ({
        ...prev,
        mode: 'synthetic_demo',
        status: 'demo',
        session: null,
        hostVerified: stagingConfig.hostVerified,
        writeTestEnabled: stagingConfig.writeTestEnabled,
        errorCode: null,
        errorMessage: null,
        collections: null,
        sodHeadStatus: 'unverified',
        sodReadNote: null,
      }));
      return;
    }

    const currentSession = stagingSupabaseClient.getSession();
    const sessionMatchesMode = Boolean(currentSession && currentSession.mode === requested);

    if (!stagingConfig.configured) {
      setStagingSnapshot(null);
      setBackendState({
        mode: requested,
        status: 'unconfigured',
        endpointHost: stagingConfig.endpointHost,
        hostVerified: false,
        writeTestEnabled: stagingConfig.writeTestEnabled,
        session: null,
        errorCode: stagingConfig.validationErrorCode ?? 'unconfigured',
        errorMessage:
          stagingConfig.validationError ??
          'Staging Supabase variables (VITE_SUPABASE_STAGING_URL and VITE_SUPABASE_STAGING_ANON_KEY) are not configured. No fictional fallback data is loaded.',
        lastSyncedAt: null,
        recordCounts: { tasks: 0, properties: 0, units: 0, renewals: 0, events: 0, sodApprovals: 0 },
        collections: null,
        sodHeadStatus: 'unverified',
        sodReadNote: null,
      });
    } else if (sessionMatchesMode && stagingSnapshot) {
      setBackendState((prev) => ({
        ...prev,
        mode: requested,
        status: requested === 'staging_write_test' ? 'connected_write_test' : 'connected_readonly',
        hostVerified: stagingConfig.hostVerified,
        writeTestEnabled: stagingConfig.writeTestEnabled,
        session: currentSession,
        errorCode: null,
        errorMessage: null,
      }));
    } else {
      setStagingSnapshot(null);
      setBackendState({
        mode: requested,
        status: 'unauthenticated',
        endpointHost: stagingConfig.endpointHost,
        hostVerified: stagingConfig.hostVerified,
        writeTestEnabled: stagingConfig.writeTestEnabled,
        session: sessionMatchesMode ? currentSession : null,
        errorCode: null,
        errorMessage: null,
        lastSyncedAt: null,
        recordCounts: { tasks: 0, properties: 0, units: 0, renewals: 0, events: 0, sodApprovals: 0 },
        collections: null,
        sodHeadStatus: 'unverified',
        sodReadNote: null,
      });
    }
  };

  const loadStagingSnapshot = async (
    modeOverride?: 'staging_readonly' | 'staging_write_test',
  ) => {
    const activeStagingMode: 'staging_readonly' | 'staging_write_test' =
      modeOverride ?? (operatingMode === 'staging_write_test' ? 'staging_write_test' : 'staging_readonly');
    setBackendState((prev) => ({
      ...prev,
      mode: activeStagingMode,
      status: 'connecting',
      hostVerified: stagingConfig.hostVerified,
      writeTestEnabled: stagingConfig.writeTestEnabled,
      errorCode: null,
      errorMessage: null,
    }));
    try {
      toolsRef.current?.close();extend({});
      const epoch=stagingSupabaseClient.getSessionEpoch();
      const snap = await stagingSupabaseClient.fetchReadOnlySnapshot(easternDay);
      if(MANAGED_TOOLS_AVAILABLE && complete(snap)){
        const tools=toolSession(stagingSupabaseClient,snap,{
          denied:endLocalSession,
          directoryChanged(directory){extend(prev=>({...prev,directory}));},
          imported(){void loadStagingSnapshot(activeStagingMode)},
          priority(title){setBillDraft(title);setIntakeError(null);setIntakeModalOpen(true);return true}
        });
        toolsRef.current=tools;
        try{
          const data=await tools.connect();
          if(toolsRef.current!==tools)return;
          extend({...data,managed:tools,bridge:tools.bridge});
        }catch{
          tools.close();
          setFeedbackBanner({kind:'warning',text:'Linked records unavailable. Verify recipients manually. Refresh before making changes.'});
        }
      }
      if(stagingSupabaseClient.getSessionEpoch()!==epoch)return;
      setStagingSnapshot(snap);
      setBackendState({
        mode: activeStagingMode,
        status: activeStagingMode === 'staging_write_test' ? 'connected_write_test' : 'connected_readonly',
        endpointHost: stagingConfig.endpointHost,
        hostVerified: stagingConfig.hostVerified,
        writeTestEnabled: stagingConfig.writeTestEnabled,
        session: stagingSupabaseClient.getSession(),
        errorCode: null,
        errorMessage: null,
        lastSyncedAt: snap.fetchedAt,
        recordCounts: {
          tasks: snap.tasks.length,
          properties: snap.properties.length,
          units: snap.units.length,
          renewals: snap.renewals.length,
          events: snap.auditEvents.length,
          sodApprovals: snap.sodApproval ? 1 : 0,
        },
        collections: snap.diagnostics,
        sodHeadStatus: snap.sodHeadStatus,
        sodReadNote: snap.sodReadNote,
      });
    } catch (err) {
      if (err instanceof StagingBackendError && err.code === 'session_superseded') {
        return;
      }
      setStagingSnapshot(null);
      const isTyped = err instanceof StagingBackendError;
      setBackendState((prev) => ({
        ...prev,
        mode: activeStagingMode,
        status: 'error',
        hostVerified: stagingConfig.hostVerified,
        writeTestEnabled: stagingConfig.writeTestEnabled,
        session: stagingSupabaseClient.getSession(),
        errorCode: isTyped ? err.code : 'network_error',
        errorMessage: err instanceof Error ? err.message : 'Failed to load Staging snapshot.',
        recordCounts: { tasks: 0, properties: 0, units: 0, renewals: 0, events: 0, sodApprovals: 0 },
        collections: null,
        sodHeadStatus: 'unverified',
        sodReadNote: null,
      }));
    }
  };

  const handleSignInStaging = async (
    email: string,
    password: string,
    targetMode: 'staging_readonly' | 'staging_write_test',
  ) => {
    setOperatingMode(targetMode);
    setPendingServerSodReview(null);
    stagingWriteTransport.resetSessionCache();
    setBackendState((prev) => ({
      ...prev,
      mode: targetMode,
      status: 'connecting',
      hostVerified: stagingConfig.hostVerified,
      writeTestEnabled: stagingConfig.writeTestEnabled,
      errorCode: null,
      errorMessage: null,
    }));
    try {
      await stagingSupabaseClient.signInStaffForMode(email, password, targetMode);
      await loadStagingSnapshot(targetMode);
    } catch (err) {
      if (err instanceof StagingBackendError && err.code === 'session_superseded') {
        return;
      }
      setStagingSnapshot(null);
      const isTyped = err instanceof StagingBackendError;
      setBackendState({
        mode: targetMode,
        status: 'error',
        endpointHost: stagingConfig.endpointHost,
        hostVerified: stagingConfig.hostVerified,
        writeTestEnabled: stagingConfig.writeTestEnabled,
        session: null,
        errorCode: isTyped ? err.code : 'network_error',
        errorMessage: err instanceof Error ? err.message : 'Staging staff sign-in failed.',
        lastSyncedAt: null,
        recordCounts: { tasks: 0, properties: 0, units: 0, renewals: 0, events: 0, sodApprovals: 0 },
        collections: null,
        sodHeadStatus: 'unverified',
        sodReadNote: null,
      });
    }
  };

  const handleSignOutStaging = async () => {
    if(!allowToolExit())return;
    if(!purgeDraft(true))return;
    stagingWriteTransport.resetSessionCache();
    setPendingServerSodReview(null);
    toolsRef.current?.close();extend({});setBillDraft('');
    await stagingSupabaseClient.signOutStaff();
    setStagingSnapshot(null);
    setBackendState({
      mode: operatingMode,
      status: isStagingMode ? 'unauthenticated' : 'demo',
      endpointHost: stagingConfig.endpointHost,
      hostVerified: stagingConfig.hostVerified,
      writeTestEnabled: stagingConfig.writeTestEnabled,
      session: null,
      errorCode: null,
      errorMessage: null,
      lastSyncedAt: null,
      recordCounts: { tasks: 0, properties: 0, units: 0, renewals: 0, events: 0, sodApprovals: 0 },
      collections: null,
      sodHeadStatus: 'unverified',
      sodReadNote: null,
    });
  };

  // --- Navigation & Focus-to-Tool Preservation ---

  const freezeCurrentTimerIntoTasks = (prev: CommandDeckState, atMs: number): OpsTask[] => {
    if (!prev.activeTaskId || !prev.timerRunning) return prev.tasks;
    return prev.tasks.map((t) =>
      t.id === prev.activeTaskId
        ? {
            ...t,
            elapsedSeconds: getEffectiveElapsedSeconds(
              t.elapsedSeconds,
              prev.timerRunning,
              prev.timerStartedAtMs,
              atMs,
            ),
          }
        : t,
    );
  };

  const allowToolExit=()=>!document.querySelector('iframe[data-unsaved=true], .finance[data-unsaved=true]')||
    confirm('Leaving clears the open tool’s unsaved fields. Cancel to finish or download first. Continue?');
  const handleSelectStage = (stage: ShiftStage) => {
    if(!allowToolExit())return;
    setMobileNavOpen(false);
    setState((prev) => ({
      ...prev,
      activeModule: 'command-deck',
      workspaceMode: 'deck',
      stage,
    }));
  };

  const handleSelectWorkspaceMode = (mode: WorkspaceMode) => {
    if(!allowToolExit())return;
    setMobileNavOpen(false);
    setState((prev) => ({
      ...prev,
      activeModule: 'command-deck',
      workspaceMode: mode,
    }));
  };

  const handleSelectModule = (mod: OpsModuleId) => {
    if(!allowToolExit())return;
    selectNoticeUnit(undefined);selectWatch(undefined);
    setMobileNavOpen(false);
    if (mod !== 'command-deck' && mod !== 'roadmap' && activeTask) {
      setFocusReturnContext(
        buildFocusToolReturnContext(
          activeTask,
          mod as LinkedToolModule,
          effectiveElapsedSeconds,
        ),
      );
    }
    setState((prev) => ({
      ...prev,
      activeModule: mod,
    }));
  };

  const handleReturnToFocusFromTool = () => {
    if (focusReturnContext) {
      if(!allowToolExit())return;
      const current = effectiveTasks.find((t) => t.id === focusReturnContext.taskId);
      if (current) {
        try {
          assertToolActionPreservesActiveTask(focusReturnContext, current);
        } catch {
          // Never auto-complete on return
        }
      }
      setState((prev) => ({
        ...prev,
        activeTaskId: focusReturnContext.taskId,
        activeModule: 'command-deck',
        workspaceMode: 'deck',
        stage: 'focus',
      }));
      setFocusReturnContext(null);
      return;
    }
    handleSelectStage('focus');
  };

  const handleToggleTimer = () => {
    const atMs = Date.now();
    setState((prev) => {
      if (!prev.activeTaskId) return prev;
      if (prev.timerRunning) {
        return {
          ...prev,
          tasks: freezeCurrentTimerIntoTasks(prev, atMs),
          timerRunning: false,
          timerStartedAtMs: null,
        };
      }
      return {
        ...prev,
        timerRunning: true,
        timerStartedAtMs: atMs,
        tasks: prev.tasks.map((t) =>
          t.id === prev.activeTaskId && t.status === 'pending' ? { ...t, status: 'in_progress' } : t,
        ),
      };
    });
  };

  const handleSwitchToTask = (targetTaskId: string, reason = 'Switched task manually') => {
    if(native && !orderedFocusQueue.some(t=>t.id===targetTaskId)){
      setFeedbackBanner({kind:'warning',text:'Resolve the task dependency or restore the task before focusing.'});
      return;
    }
    const atMs = Date.now();
    setState((prev) => {
      const target = prev.tasks.find((t) => t.id === targetTaskId);
      if (!target) return prev;
      if (prev.activeTaskId === targetTaskId) {
        return { ...prev, activeModule: 'command-deck', workspaceMode: 'deck', stage: 'focus' };
      }
      const switched = pauseAndSwitchToUrgent({
        tasks: prev.tasks,
        activeTaskId: prev.activeTaskId,
        timerRunning: prev.timerRunning,
        timerStartedAtMs: prev.timerStartedAtMs,
        pausedStack: prev.pausedStack,
        urgentTask: { ...target, status: 'in_progress', waitingOn: null, blockedReason: null },
        reason,
        nowMs: atMs,
      });
      return {
        ...prev,
        ...switched,
        activeModule: 'command-deck',
        workspaceMode: 'deck',
        stage: 'focus',
        approvedQueueIds: native||prev.approvedQueueIds.includes(targetTaskId)
          ? prev.approvedQueueIds
          : [targetTaskId, ...prev.approvedQueueIds],
      };
    });
  };

  const handleSimulateInterruption = () => {
    setState((prev) => {
      const next = DEMO_INTERRUPTIONS[prev.interruptionDemoIndex % DEMO_INTERRUPTIONS.length];
      return {
        ...prev,
        activeModule: 'command-deck',
        workspaceMode: 'deck',
        stage: 'focus',
        pendingInterruption: { ...next, id: `${next.id}-${Date.now()}` },
        interruptionDemoIndex: prev.interruptionDemoIndex + 1,
      };
    });
  };

  const handlePauseAndSwitchInterruption = () => {
    const atMs = Date.now();
    setState((prev) => {
      const incoming = prev.pendingInterruption;
      if (!incoming) return prev;
      const newTaskId = `task-int-${atMs}`;
      const urgentTask: OpsTask = {
        id: newTaskId,
        code: `URG-${String(atMs).slice(-3)}`,
        title: incoming.taskTitle,
        nextAction: incoming.nextAction,
        priorityLevel: 1,
        status: 'in_progress',
        workflowModule: incoming.workflowModule,
        propertyLabel: incoming.propertyLabel,
        unitLabel: incoming.unitLabel,
        recipientLabel: null,
        recordedAmountCents: null,
        dueDate: easternDay,
        waitingOn: null,
        waitingSinceHours: null,
        blockedReason: null,
        updatedAt: microIsoNow(atMs),
        elapsedSeconds: 0,
        externalLinks: [{ label: 'REI Hub', system: 'REI Hub', url: 'https://app.reihub.net/' }],
        sourceNote: `Urgent interruption from ${incoming.sender}`,
        sopId: incoming.sopId,
      };

      const switched = pauseAndSwitchToUrgent({
        tasks: prev.tasks,
        activeTaskId: prev.activeTaskId,
        timerRunning: prev.timerRunning,
        timerStartedAtMs: prev.timerStartedAtMs,
        pausedStack: prev.pausedStack,
        urgentTask,
        reason: incoming.headline,
        nowMs: atMs,
      });

      return {
        ...prev,
        ...switched,
        pendingInterruption: null,
        approvedQueueIds: [newTaskId, ...prev.approvedQueueIds],
      };
    });
  };

  const handleQueueInterruption = () => {
    const atMs = Date.now();
    setState((prev) => {
      const incoming = prev.pendingInterruption;
      if (!incoming) return prev;
      const newTaskId = `task-int-${atMs}`;
      const queuedTask: OpsTask = {
        id: newTaskId,
        code: `URG-${String(atMs).slice(-3)}`,
        title: incoming.taskTitle,
        nextAction: incoming.nextAction,
        priorityLevel: 1,
        status: 'pending',
        workflowModule: incoming.workflowModule,
        propertyLabel: incoming.propertyLabel,
        unitLabel: incoming.unitLabel,
        recipientLabel: null,
        recordedAmountCents: null,
        dueDate: easternDay,
        waitingOn: null,
        waitingSinceHours: null,
        blockedReason: null,
        updatedAt: microIsoNow(atMs),
        elapsedSeconds: 0,
        externalLinks: [],
        sourceNote: `Queued from ${incoming.sender} interruption`,
        sopId: incoming.sopId,
      };
      return {
        ...prev,
        tasks: [queuedTask, ...prev.tasks],
        approvedQueueIds: [...prev.approvedQueueIds, newTaskId],
        pendingInterruption: null,
      };
    });
  };

  const handleParkInterruption = () => {
    setState((prev) => {
      const incoming = prev.pendingInterruption;
      if (!incoming) return prev;
      return {
        ...prev,
        pendingInterruption: null,
        parkedItems: [
          {
            id: `park-${Date.now()}`,
            text: `${incoming.headline}: ${incoming.detail}`,
            sourceStage: 'focus',
            linkedTaskCode: activeTask?.code ?? null,
            capturedAt: new Date().toISOString(),
            persistenceStatus: 'saved_local_preview',
            resolved: false,
          },
          ...prev.parkedItems,
        ],
      };
    });
  };

  const handleResumePaused = (targetTaskId?: string) => {
    const atMs = Date.now();
    setState((prev) => {
      const resumed = resumePausedTask({
        tasks: prev.tasks,
        activeTaskId: prev.activeTaskId,
        timerRunning: prev.timerRunning,
        timerStartedAtMs: prev.timerStartedAtMs,
        pausedStack: prev.pausedStack,
        targetTaskId,
        nowMs: atMs,
      });
      return {
        ...prev,
        ...resumed,
        activeModule: 'command-deck',
        workspaceMode: 'deck',
        stage: 'focus',
      };
    });
  };

  const advanceToNextTaskId = (
    tasks: OpsTask[],
    approvedQueueIds: string[],
    excludeId: string,
  ): string | null => {
    const active = sortFocusQueue(tasks, easternDay).filter((t) => t.id !== excludeId);
    for (const qId of approvedQueueIds) {
      if (qId !== excludeId && active.some((t) => t.id === qId)) return qId;
    }
    return active[0]?.id ?? null;
  };

  const appendLocalAudit = (entityId: string, eventType: string, summary: string) => {
    setLocalAuditEvents((prev) => [
      {
        id: `evt-local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        entityType: 'task',
        entityId,
        eventType,
        actorId: 'huzy-demo',
        performer: 'Huzy',
        occurredAt: microIsoNow(),
        summary,
        receiptId: null,
      },
      ...prev,
    ]);
  };

  // --- Phase 1C-A Reviewed Execution Handlers ---

  const handleOpenInspector = (
    taskId: string,
    tab: 'edit' | 'work' | 'history' = 'edit',
  ) => {
    setInspectorBanner(null);
    setInspectorTab(tab);
    setInspectedTaskId(taskId);
  };

  const reviewedRefs=useRef(new Set<string>());
  const saveProposal=async (row:Proposal)=>{
    if (native && writing) {
      const check = assess(row, [...effectiveTasks, ...effectiveArchivedTasks]);
      if (check.blocked) throw Error(check.blocked);
      const payload = proposalPayload(row, easternDay, crypto.randomUUID(), generateSafeBatchRef('proposal'));
      await native.commands.review('proposal', {
        ref: row.ref,
        payload,
        description: row.operation === 'create' ? row.description : undefined,
        lease: row.operation === 'create' ? row.leaseId : undefined,
      });
      return 'Saved and verified · ' + row.ref;
    }
    if(guardMutationAccess('Review proposal')) throw Error('Refresh your authorized session.');
    const result=assess(row,[...effectiveTasks,...effectiveArchivedTasks]);
    if(result.blocked)throw Error(result.blocked);
    const ref='rentals_'+easternDay.replaceAll('-','')+'_'+row.ref;
    const scoped=[operatingMode,backendState.session?.userId,ref].join('/');
    if(reviewedRefs.current.has(scoped))throw Error('Already submitted. Check task history before retrying.');
    reviewedRefs.current.add(scoped);
    if(isStagingWriteTest){
      setIntakeBusy(true);
      try{
        const res=await stagingWriteTransport.executeTaskIntakeSave(
          (session,batch)=>proposalPayload(row,easternDay,session,batch),buildWriteOptions(ref));
        if(res.status!=='verified'||!res.readbackVerified)throw Error(res.message);
        await loadStagingSnapshot('staging_write_test');
        return 'Saved and verified · '+ref;
      }finally{setIntakeBusy(false)}
    }
    const id=row.operation==='update'?row.taskId:crypto.randomUUID();
    const evidence=row.source+' · '+row.excerpt;
    const updatedAt=microIsoNow(Date.now());
    if(row.operation==='update'){
      setState(prev=>({...prev,tasks:prev.tasks.map(t=>t.id!==id?t:{...t,nextAction:row.nextAction,updatedAt,sourceNote:evidence})}));
    }else{
      const task:OpsTask={id,code:'CAP-'+id.slice(0,8),title:row.title,nextAction:row.nextAction,
        priorityLevel:row.priority,status:row.waiting?'waiting':'pending',workflowModule:'portfolio',propertyLabel:null,unitLabel:null,
        recipientLabel:null,recordedAmountCents:null,dueDate:row.due??null,followUpDate:row.followUp??null,assignedLabel:null,
        waitingOn:row.waiting??null,waitingSinceHours:null,blockedReason:row.reason??null,updatedAt,elapsedSeconds:0,
        externalLinks:[],sourceNote:evidence,sopId:'sop-portfolio-ops'};
      setState(prev=>({...prev,tasks:[task,...prev.tasks]}));
    }
    appendLocalAudit(id,'task_intake_reviewed','Fictional review · '+ref+' · '+row.kind+' · '+row.source);
    return 'Saved in Synthetic Demo · '+ref;
  };

  const handleSubmitReviewedIntake = async (submission: IntakeCaptureSubmission) => {
    if (native && writing) {
      setIntakeBusy(true);
      setIntakeError(null);
      try {
        if (submission.propertyLabel || submission.unitLabel)
          throw Error('Use the proposal packet with confirmed UUIDs to link a property or unit.');
        const payload = buildTaskIntakeCreatePayload({
          ...submission,
          workDate: easternDay,
          sessionId: crypto.randomUUID(),
          batchRef: submission.requestRef,
        });
        await native.commands.review('proposal', { ref: submission.requestRef, payload });
        setIntakeModalOpen(false);
        setBillDraft('');
      } catch (e) {
        setIntakeError((e as Error).message);
      } finally {
        setIntakeBusy(false);
      }
      return;
    }
    if (guardMutationAccess('Reviewed Intake Capture')) return;
    setIntakeError(null);

    if (isStagingWriteTest) {
      setIntakeBusy(true);
      try {
        const res = await stagingWriteTransport.executeTaskIntakeSave(
          (sessionId, batchRef) =>
            buildTaskIntakeCreatePayload({
              sessionId,
              batchRef,
              workDate: easternDay,
              title: submission.title,
              nextAction: submission.nextAction,
              priorityLevel: submission.priorityLevel,
              assignedLabel: submission.assignedLabel,
              dueDate: submission.dueDate,
              followUpDate: submission.followUpDate,
              waitingOn: submission.waitingOn,
              blockedReason: submission.blockedReason,
              sourceKind: submission.sourceKind,
              sourceLabel: submission.sourceLabel,
              evidenceExcerpt: submission.evidenceExcerpt,
            }),
          buildWriteOptions(submission.requestRef),
        );
        if (res.status === 'verified' && res.readbackVerified) {
          await loadStagingSnapshot('staging_write_test');
          setIntakeModalOpen(false);setBillDraft('');
          setFeedbackBanner({
            kind: 'success',
            text: res.message,
          });
        } else {
          setIntakeError(res.message);
          if (res.status === 'unknown_reconcile_required') {
            setFeedbackBanner({
              kind: 'warning',
              text: res.message,
              needsReconcile: true,
            });
          }
        }
      } finally {
        setIntakeBusy(false);
      }
      return;
    }

    // Synthetic Demo local reviewed intake
    const atMs = Date.now();
    const atIso = microIsoNow(atMs);
    const newId = `task-cap-${atMs}`;
    const newCode = `CAP-${String(atMs).slice(-4)}`;
    const newTask: OpsTask = {
      id: newId,
      code: newCode,
      taskCode: newCode,
      title: submission.title,
      nextAction: submission.nextAction ?? 'Review captured evidence and confirm next step',
      priorityLevel: submission.priorityLevel,
      status: submission.waitingOn ? 'waiting' : 'pending',
      workflowModule: 'portfolio',
      propertyLabel: submission.propertyLabel,
      unitLabel: submission.unitLabel,
      recipientLabel: null,
      recordedAmountCents: null,
      dueDate: submission.dueDate,
      followUpDate: submission.followUpDate,
      assignedLabel: submission.assignedLabel,
      waitingOn: submission.waitingOn,
      waitingSinceHours: submission.waitingOn ? 0 : null,
      blockedReason: submission.blockedReason,
      updatedAt: atIso,
      elapsedSeconds: 0,
      externalLinks: [],
      sourceNote: `${submission.sourceLabel}: ${submission.evidenceExcerpt}`,
      sopId: 'sop-portfolio-ops',
    };
    setState((prev) => ({
      ...prev,
      tasks: [newTask, ...prev.tasks],
      approvedQueueIds: submission.waitingOn ? prev.approvedQueueIds : [newId, ...prev.approvedQueueIds],
    }));
    appendLocalAudit(newId, 'task_intake_reviewed', `Captured ${newCode} (${submission.requestRef})`);
    setIntakeModalOpen(false);
    setFeedbackBanner({
      kind: 'success',
      text: `Reviewed task ${newCode} captured in Synthetic Demo (${submission.requestRef}).`,
    });
  };

  const reviewed = async (kind: string, body: () => unknown, inspector = false, after?: () => void) => {
    const banner = inspector ? setInspectorBanner : setFeedbackBanner;
    if (inspector) setInspectorBusy(true);
    try {
      if (!native || !writing) throw Error('Refresh before continuing.');
      await native.commands.review(kind, body());
      after?.();
      banner({ kind: 'success', text: 'Saved and verified against current records.' });
    } catch (e) {
      banner({ kind: 'error', text: (e as Error).message });
    } finally {
      if (inspector) setInspectorBusy(false);
    }
  };
  function nativeFocus(
    task: OpsTask,
    fields: Omit<
      Parameters<typeof buildFocusActionIntakePayload>[0],
      'task' | 'sessionId' | 'batchRef' | 'workDate'
    >,
  ) {
    return reviewed(
      'focus',
      () => {
        if (fields.actionKind === 'complete' && !work?.performer)
          throw Error('Completion is held until performer attribution is verified.');
        const payload = buildFocusActionIntakePayload({
          task,
          sessionId: crypto.randomUUID(),
          batchRef: generateSafeBatchRef('focus'),
          workDate: easternDay,
          ...fields,
          performer: work?.performer ?? undefined,
        });
        return { payload };
      },
      false,
      () => {
        if (fields.actionKind !== 'defer') return;
        const next = nextTwoTasks[0]?.id ?? null;
        setState((prev) => ({
          ...prev,
          activeTaskId: next,
          stage: next ? 'focus' : 'scan',
          timerRunning: false,
          timerStartedAtMs: null,
          pausedStack: prev.pausedStack.filter((entry) => entry.taskId !== next),
        }));
      },
    );
  }
  const handleSaveTaskEdit = async (task: OpsTask, patch: V1TaskUpdatePatchInput) => {
    if(writing)return reviewed('edit',()=>({id:task.id,version:task.updatedAt,changes:buildTaskUpdateV1Changes(task,patch)}),true);
    if (guardMutationAccess('Save Task Edit')) return;
    setInspectorBanner(null);

    if (isStagingWriteTest) {
      setInspectorBusy(true);
      try {
        const res = await stagingWriteTransport.executeTaskUpdateV1(task, patch, buildWriteOptions());
        if (res.status === 'verified' && res.readbackVerified) {
          await loadStagingSnapshot('staging_write_test');
          setInspectorBanner({ kind: 'success', text: res.message });
          setFeedbackBanner({ kind: 'success', text: res.message });
        } else {
          setInspectorBanner({
            kind: res.status === 'unknown_reconcile_required' ? 'warning' : 'error',
            text: res.message,
          });
          if (res.status === 'unknown_reconcile_required' || res.errorCode === 'conflict_stale_version') {
            setFeedbackBanner({
              kind: 'warning',
              text: res.message,
              needsReconcile: true,
            });
          }
        }
      } finally {
        setInspectorBusy(false);
      }
      return;
    }

    // Synthetic Demo local reviewed edit via planTaskEdit
    try {
      const corePatch = {
        title: patch.title,
        status: patch.status,
        priorityLevel: patch.priorityLevel,
        dueDate: patch.dueDate,
        followUpDate: patch.followUpDate,
        nextAction: patch.nextAction ?? undefined,
      };
      const extraChangedFields: string[] = [];
      if (patch.assignedLabel !== undefined && patch.assignedLabel !== (task.assignedLabel ?? null)) {
        extraChangedFields.push('assignedLabel');
      }
      if (patch.notes !== undefined && patch.notes !== (task.notes ?? null)) {
        extraChangedFields.push('notes');
      }
      let changedFields: string[] = [];
      try {
        const planned = planTaskEdit(task, corePatch);
        changedFields = [...planned.changedFields, ...extraChangedFields];
      } catch (err) {
        if (
          extraChangedFields.length > 0 &&
          err instanceof Error &&
          err.message.includes('No task fields changed')
        ) {
          changedFields = [...extraChangedFields];
        } else {
          throw err;
        }
      }
      const atIso = microIsoNow();
      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === task.id
            ? {
                ...t,
                title: patch.title ?? t.title,
                status: patch.status ?? t.status,
                priorityLevel: patch.priorityLevel ?? t.priorityLevel,
                assignedLabel: patch.assignedLabel !== undefined ? patch.assignedLabel : t.assignedLabel,
                dueDate: patch.dueDate !== undefined ? patch.dueDate : t.dueDate,
                followUpDate: patch.followUpDate !== undefined ? patch.followUpDate : t.followUpDate,
                nextAction: patch.nextAction !== undefined ? (patch.nextAction ?? '') : t.nextAction,
                notes: patch.notes !== undefined ? patch.notes : t.notes,
                updatedAt: atIso,
              }
            : t,
        ),
      }));
      appendLocalAudit(
        task.id,
        'task_updated_from_today',
        `Updated ${changedFields.length} field(s): ${changedFields.join(', ')}`,
      );
      setInspectorBanner({
        kind: 'success',
        text: `Saved reviewed edit to ${task.code} (${changedFields.join(', ')}).`,
      });
    } catch (err) {
      setInspectorBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to save task edit.',
      });
    }
  };

  const handleRecordWork = async (submission: RecordWorkSubmission) => {
    if(writing)return reviewed('work',()=>{
      const task=effectiveTasks.find(t=>t.id===submission.taskId);
      if(!task||!work?.performer||work.day!==submission.workDate)throw Error('Verify performer and Eastern date first.');
      return {id:task.id,version:task.updatedAt,payload:buildWorkActivityIntakePayload({...submission,task,performer:work.performer,
        sessionId:crypto.randomUUID(),batchRef:generateSafeBatchRef('work')})};
    },true);
    if (guardMutationAccess('Record Work Activity')) return;
    const task = effectiveTasks.find((t) => t.id === submission.taskId);
    if (!task) return;
    setInspectorBanner(null);

    if (isStagingWriteTest) {
      setInspectorBusy(true);
      try {
        const res = await stagingWriteTransport.executeTaskIntakeSave(
          (sessionId, batchRef) =>
            buildWorkActivityIntakePayload({
              sessionId,
              batchRef,
              workDate: submission.workDate,
              task,
              performer: submission.performer,
              summary: submission.summary,
              minutes: submission.minutes,
              durationBasis: submission.durationBasis,
              evidenceExcerpt: submission.evidenceExcerpt,
            }),
          buildWriteOptions(),
        );
        if (res.status === 'verified' && res.readbackVerified) {
          await loadStagingSnapshot('staging_write_test');
          setInspectorBanner({ kind: 'success', text: res.message });
          setFeedbackBanner({ kind: 'success', text: res.message });
        } else {
          setInspectorBanner({
            kind: res.status === 'unknown_reconcile_required' ? 'warning' : 'error',
            text: res.message,
          });
        }
      } finally {
        setInspectorBusy(false);
      }
      return;
    }

    // Synthetic Demo local work activity recording (explicit performer attribution!)
    const atIso = microIsoNow();
    setState((prev) => ({
      ...prev,
      activities: [
        {
          id: `act-work-${Date.now()}`,
          taskId: task.id,
          taskCode: task.code,
          performer: submission.performer,
          workDate: submission.workDate,
          label: `${[task.propertyLabel, task.unitLabel].filter(Boolean).join(' ') || task.code} · ${task.title}`,
          summary: submission.summary,
          minutes: submission.durationBasis === 'not_provided' ? null : submission.minutes,
          durationBasis: submission.durationBasis,
          occurredAt: atIso,
        },
        ...prev.activities,
      ],
    }));
    appendLocalAudit(
      task.id,
      'task_work_recorded',
      `Recorded work by ${submission.performer} on ${submission.workDate}: ${submission.summary}`,
    );
    setInspectorBanner({
      kind: 'success',
      text: `Recorded work activity for ${submission.performer} on ${submission.workDate}.`,
    });
  };

  const handleArchiveOrRestoreTask = async (
    task: OpsTask,
    action: 'archive' | 'restore',
    reason: string,
  ) => {
    if(writing)return reviewed('archive',()=>({id:task.id,version:task.updatedAt,archive:action==='archive',reason}),true);
    if (guardMutationAccess(action === 'archive' ? 'Archive Task' : 'Restore Task')) return;
    setInspectorBanner(null);

    if (isStagingWriteTest) {
      setInspectorBusy(true);
      try {
        const res = await stagingWriteTransport.executeTaskSetArchived(
          task,
          action === 'archive',
          buildWriteOptions(),
        );
        if (res.status === 'verified' && res.readbackVerified) {
          await loadStagingSnapshot('staging_write_test');
          setInspectorBanner({ kind: 'success', text: res.message });
          setFeedbackBanner({ kind: 'success', text: res.message });
        } else {
          setInspectorBanner({
            kind: res.status === 'unknown_reconcile_required' ? 'warning' : 'error',
            text: res.message,
          });
          if (res.status === 'unknown_reconcile_required' || res.errorCode === 'conflict_stale_version') {
            setFeedbackBanner({
              kind: 'warning',
              text: res.message,
              needsReconcile: true,
            });
          }
        }
      } finally {
        setInspectorBusy(false);
      }
      return;
    }

    // Synthetic Demo local archive/restore (preserves saved status and audit history)
    try {
      const effectiveReason =
        reason.trim() || (action === 'archive' ? 'Archived via reviewed Task Inspector' : 'Restored via reviewed Archived view');
      const planned = planArchiveOrRestoreTask(task, action, effectiveReason);
      const atIso = microIsoNow();
      setState((prev) => {
        const updatedTasks = prev.tasks.map((t) =>
          t.id === task.id
            ? {
                ...t,
                archived: planned.resultingArchived,
                archivedAt: planned.resultingArchived ? atIso : null,
                status: planned.resultingStatus,
                updatedAt: atIso,
              }
            : t,
        );
        const nextActive =
          planned.resultingArchived && prev.activeTaskId === task.id
            ? advanceToNextTaskId(updatedTasks, prev.approvedQueueIds, task.id)
            : prev.activeTaskId;
        return {
          ...prev,
          tasks: updatedTasks,
          activeTaskId: nextActive,
        };
      });
      appendLocalAudit(
        task.id,
        action === 'archive' ? 'task_archived' : 'task_restored',
        `${action === 'archive' ? 'Archived' : 'Restored'} ${task.code} (status preserved: ${planned.resultingStatus}) — ${planned.reason}`,
      );
      setInspectorBanner({
        kind: 'success',
        text: `${action === 'archive' ? 'Archived' : 'Restored'} ${task.code} while preserving saved status "${planned.resultingStatus}".`,
      });
    } catch (err) {
      setInspectorBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to archive/restore task.',
      });
    }
  };

  const handleCompleteTask = async (summary: string) => {
    if(writing&&activeTask)return nativeFocus(activeTask,{actionKind:'complete',completionSummary:summary});
    if (guardMutationAccess('Mark Done')) return;
    if (!activeTask) return;

    if (isStagingWriteTest) {
      const res = await stagingWriteTransport.executeTaskIntakeSave(
        (sessionId, batchRef) =>
          buildFocusActionIntakePayload({
            sessionId,
            batchRef,
            workDate: easternDay,
            task: activeTask,
            actionKind: 'complete',
            performer: 'Huzy',
            completionSummary: summary,
          }),
        buildWriteOptions(),
      );
      if (res.status === 'verified' && res.readbackVerified) {
        const atMs = Date.now();
        setState((prev) => ({
          ...prev,
          undoSnapshot: createUndoSnapshot(activeTask, 'complete', res.auditEventId ?? null, atMs),
        }));
        await loadStagingSnapshot('staging_write_test');
        setFeedbackBanner({ kind: 'success', text: res.message });
      } else {
        setFeedbackBanner({
          kind: res.status === 'unknown_reconcile_required' ? 'warning' : 'error',
          text: res.message,
          needsReconcile: res.status === 'unknown_reconcile_required' || res.errorCode === 'conflict_stale_version',
        });
      }
      return;
    }

    const atMs = Date.now();
    const atIso = microIsoNow(atMs);
    setState((prev) => {
      const current = prev.tasks.find((t) => t.id === prev.activeTaskId);
      if (!current) return prev;
      const finalElapsed = getEffectiveElapsedSeconds(
        current.elapsedSeconds,
        prev.timerRunning,
        prev.timerStartedAtMs,
        atMs,
      );
      const minutes = Math.max(1, Math.round(finalElapsed / 60));
      const activityId = `act-huzy-${atMs}`;

      const updatedTasks = prev.tasks.map((t) =>
        t.id === current.id
          ? {
              ...t,
              status: 'completed' as const,
              elapsedSeconds: finalElapsed,
              updatedAt: atIso,
              completionSummary: summary,
              eodCompletion: {
                completedBy: 'Huzy',
                workDate: easternDay,
                summary,
                completedAt: atIso,
              },
            }
          : t,
      );

      const undoSnapshot = {
        ...createUndoSnapshot(current, 'complete', activityId, atMs),
        expectedUpdatedAt: atIso,
      };

      const nextActiveId =
        prev.pausedStack.length > 0
          ? prev.pausedStack[0].taskId
          : advanceToNextTaskId(updatedTasks, prev.approvedQueueIds, current.id);

      const nextPausedStack =
        prev.pausedStack.length > 0 && nextActiveId === prev.pausedStack[0].taskId
          ? prev.pausedStack.slice(1)
          : prev.pausedStack;

      return {
        ...prev,
        tasks: updatedTasks,
        activeTaskId: nextActiveId,
        timerRunning: false,
        timerStartedAtMs: null,
        pausedStack: nextPausedStack,
        undoSnapshot,
        activities: [
          {
            id: activityId,
            taskId: current.id,
            taskCode: current.code,
            performer: 'Huzy',
            workDate: easternDay,
            label: `${[current.propertyLabel, current.unitLabel].filter(Boolean).join(' ') || current.code} · ${current.title}`,
            summary,
            minutes: finalElapsed > 0 ? minutes : null,
            durationBasis: finalElapsed > 0 ? 'reported' : 'not_provided',
            occurredAt: atIso,
          },
          ...prev.activities,
        ],
      };
    });
  };

  const handleSetWaitingOn = async (party: WaitingParty, reason: string) => {
    if(writing&&activeTask)return nativeFocus(activeTask,{actionKind:'waiting',waitingOn:party,blockedReason:reason});
    if (guardMutationAccess(`Mark Waiting on ${party}`)) return;
    if (!activeTask) return;

    if (isStagingWriteTest) {
      const res = await stagingWriteTransport.executeTaskIntakeSave(
        (sessionId, batchRef) =>
          buildFocusActionIntakePayload({
            sessionId,
            batchRef,
            workDate: easternDay,
            task: activeTask,
            actionKind: 'waiting',
            waitingOn: party,
            blockedReason: reason,
          }),
        buildWriteOptions(),
      );
      if (res.status === 'verified' && res.readbackVerified) {
        setState((prev) => ({
          ...prev,
          undoSnapshot: createUndoSnapshot(activeTask, 'waiting', null, Date.now()),
        }));
        await loadStagingSnapshot('staging_write_test');
        setFeedbackBanner({ kind: 'success', text: res.message });
      } else {
        setFeedbackBanner({
          kind: res.status === 'unknown_reconcile_required' ? 'warning' : 'error',
          text: res.message,
          needsReconcile: res.status === 'unknown_reconcile_required' || res.errorCode === 'conflict_stale_version',
        });
      }
      return;
    }

    const atMs = Date.now();
    const atIso = microIsoNow(atMs);
    setState((prev) => {
      const current = prev.tasks.find((t) => t.id === prev.activeTaskId);
      if (!current) return prev;
      const frozenElapsed = getEffectiveElapsedSeconds(
        current.elapsedSeconds,
        prev.timerRunning,
        prev.timerStartedAtMs,
        atMs,
      );
      const updatedTasks = prev.tasks.map((t) =>
        t.id === current.id
          ? {
              ...t,
              status: 'waiting' as const,
              waitingOn: party,
              waitingSinceHours: 0,
              blockedReason: reason,
              elapsedSeconds: frozenElapsed,
              updatedAt: atIso,
            }
          : t,
      );
      return {
        ...prev,
        tasks: updatedTasks,
        activeTaskId: advanceToNextTaskId(updatedTasks, prev.approvedQueueIds, current.id),
        timerRunning: false,
        timerStartedAtMs: null,
        undoSnapshot: {
          ...createUndoSnapshot(current, 'waiting', null, atMs),
          expectedUpdatedAt: atIso,
        },
      };
    });
  };

  const handleDeferTask = async (followUpDate: string, note: string) => {
    if(writing&&activeTask)return nativeFocus(activeTask,{actionKind:'defer',deferDate:followUpDate});
    if (guardMutationAccess('Defer Task')) return;
    if (!activeTask) return;

    // Validate with V1 focus action contract (preserves dueDate and saved status!)
    try {
      planFocusAction(activeTask, 'defer', { date: followUpDate }, easternDay);
    } catch (err) {
      setFeedbackBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Invalid defer date.',
      });
      return;
    }

    if (isStagingWriteTest) {
      const res = await stagingWriteTransport.executeTaskIntakeSave(
        (sessionId, batchRef) =>
          buildFocusActionIntakePayload({
            sessionId,
            batchRef,
            workDate: easternDay,
            task: activeTask,
            actionKind: 'defer',
            deferDate: followUpDate,
          }),
        buildWriteOptions(),
      );
      if (res.status === 'verified' && res.readbackVerified) {
        setState((prev) => ({
          ...prev,
          undoSnapshot: createUndoSnapshot(activeTask, 'defer', null, Date.now()),
        }));
        await loadStagingSnapshot('staging_write_test');
        setFeedbackBanner({ kind: 'success', text: res.message });
      } else {
        setFeedbackBanner({
          kind: res.status === 'unknown_reconcile_required' ? 'warning' : 'error',
          text: res.message,
          needsReconcile: res.status === 'unknown_reconcile_required' || res.errorCode === 'conflict_stale_version',
        });
      }
      return;
    }

    const atMs = Date.now();
    const atIso = microIsoNow(atMs);
    setState((prev) => {
      const current = prev.tasks.find((t) => t.id === prev.activeTaskId);
      if (!current) return prev;
      const frozenElapsed = getEffectiveElapsedSeconds(
        current.elapsedSeconds,
        prev.timerRunning,
        prev.timerStartedAtMs,
        atMs,
      );
      const updatedTasks = prev.tasks.map((t) =>
        t.id === current.id
          ? {
              ...t,
              // V1 parity: defer sets future Eastern followUpDate while preserving dueDate & status!
              followUpDate,
              notes: note ? `${t.notes ? `${t.notes}\n` : ''}Deferred to ${followUpDate}: ${note}` : t.notes,
              elapsedSeconds: frozenElapsed,
              updatedAt: atIso,
            }
          : t,
      );
      return {
        ...prev,
        tasks: updatedTasks,
        activeTaskId: advanceToNextTaskId(updatedTasks, prev.approvedQueueIds, current.id),
        timerRunning: false,
        timerStartedAtMs: null,
        undoSnapshot: {
          ...createUndoSnapshot(current, 'defer', null, atMs),
          expectedUpdatedAt: atIso,
        },
      };
    });
    appendLocalAudit(
      activeTask.id,
      'task_intake_reviewed',
      `Deferred follow-up to ${followUpDate} (due date & status preserved)`,
    );
  };

  const handleUndoLastAction = async () => {
    const snap = state.undoSnapshot;
    if (!snap) return;
    if (Date.now() >= snap.expiresAtMs) {
      setState((prev) => ({ ...prev, undoSnapshot: null }));
      setFeedbackBanner({
        kind: 'warning',
        text: 'The 120-second Undo window expired. Use Inspect / Edit to make a reviewed change.',
      });
      return;
    }

    if (isStagingWriteTest) {
      if (guardMutationAccess('120-Second Undo')) return;
      const latestTask = effectiveTasks.find((t) => t.id === snap.taskId);
      if (!latestTask) return;
      const res = await stagingWriteTransport.executeTaskIntakeSave(
        (sessionId, batchRef) =>
          buildFocusActionIntakePayload({
            sessionId,
            batchRef,
            workDate: easternDay,
            task: latestTask,
            actionKind: 'undo',
            undoTarget: {
              previousStatus: snap.previousTask.status,
              previousWaitingOn: snap.previousTask.waitingOn,
              previousBlockedReason: snap.previousTask.blockedReason,
              previousFollowUpDate: snap.previousTask.followUpDate ?? null,
              reversingKind: snap.actionKind,
            },
          }),
        buildWriteOptions(),
      );
      if (res.status === 'verified' && res.readbackVerified) {
        setState((prev) => ({ ...prev, undoSnapshot: null, activeTaskId: snap.taskId }));
        await loadStagingSnapshot('staging_write_test');
        setFeedbackBanner({ kind: 'success', text: res.message });
      } else {
        setFeedbackBanner({
          kind: 'warning',
          text: res.message,
          needsReconcile: true,
        });
      }
      return;
    }

    const latestLocal = state.tasks.find((t) => t.id === snap.taskId) ?? null;
    if (latestLocal) {
      const check = validateUndoConcurrency(latestLocal, snap, Date.now());
      if (!check.ok) {
        setFeedbackBanner({ kind: 'warning', text: check.reason });
        return;
      }
    }

    setState((prev) => {
      const s = prev.undoSnapshot;
      if (!s || Date.now() >= s.expiresAtMs) return { ...prev, undoSnapshot: null };
      return {
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === s.taskId ? s.previousTask : t)),
        activities: s.addedActivityId
          ? prev.activities.filter((a) => a.id !== s.addedActivityId)
          : prev.activities,
        activeTaskId: s.taskId,
        timerRunning: false,
        timerStartedAtMs: null,
        undoSnapshot: null,
      };
    });
  };

  const handleNextTask = () => {
    if (!activeTask) return;
    const next = nextTwoTasks[0];
    if (next) {
      if (isStagingMode&&!work?.tasks) {
        setState((prev) => ({ ...prev, activeTaskId: next.id }));
      } else {
        handleSwitchToTask(next.id, 'Moved to next queued task');
      }
    }
  };

  const handleApproveIntake = (proposalId: string, mode: 'merge' | 'create') => {
    const atIso = microIsoNow();
    setState((prev) => {
      const prop = prev.intakeProposals.find((p) => p.id === proposalId);
      if (!prop) return prev;

      const updatedProposals = prev.intakeProposals.map((p) =>
        p.id === proposalId
          ? { ...p, status: mode === 'merge' ? ('merged' as const) : ('approved' as const) }
          : p,
      );

      if (mode === 'merge' && prop.matchedTaskId) {
        return {
          ...prev,
          intakeProposals: updatedProposals,
          tasks: prev.tasks.map((t) =>
            t.id === prop.matchedTaskId
              ? {
                  ...t,
                  nextAction: `${t.nextAction} [${prop.code}: ${prop.proposedAction}]`,
                  updatedAt: atIso,
                }
              : t,
          ),
        };
      }

      const newId = `task-in-${Date.now()}`;
      const newTask: OpsTask = {
        id: newId,
        code: `OPS-${String(Date.now()).slice(-4)}`,
        title: prop.title,
        nextAction: prop.proposedAction,
        priorityLevel: prop.priorityLevel,
        status: 'pending',
        workflowModule:
          prop.category === 'Notice'
            ? 'notices'
            : prop.category === 'Renewal'
              ? 'renewals'
              : 'portfolio',
        propertyLabel: prop.propertyLabel,
        unitLabel: prop.unitLabel,
        recipientLabel: prop.recipientLabel,
        recordedAmountCents: prop.depositUnverified ? null : prop.reportedAmountCents,
        dueDate: prop.requestedDueDate,
        waitingOn: null,
        waitingSinceHours: null,
        blockedReason: null,
        updatedAt: atIso,
        elapsedSeconds: 0,
        externalLinks: [],
        sourceNote: `Approved from ${prop.source} (${prop.code})`,
        sopId: prop.category === 'Notice' ? 'sop-notices-delinquency' : 'sop-portfolio-ops',
      };

      return {
        ...prev,
        intakeProposals: updatedProposals,
        tasks: [newTask, ...prev.tasks],
        approvedQueueIds: [newId, ...prev.approvedQueueIds],
      };
    });
  };

  const handleParkIntake = (proposalId: string) => {
    setState((prev) => {
      const prop = prev.intakeProposals.find((p) => p.id === proposalId);
      if (!prop) return prev;
      return {
        ...prev,
        intakeProposals: prev.intakeProposals.map((p) =>
          p.id === proposalId ? { ...p, status: 'parked' as const } : p,
        ),
        parkedItems: [
          {
            id: `park-${Date.now()}`,
            text: `${prop.code}: ${prop.title} — ${prop.proposedAction}`,
            sourceStage: 'scan',
            linkedTaskCode: null,
            capturedAt: new Date().toISOString(),
            persistenceStatus: 'saved_local_preview',
            resolved: false,
          },
          ...prev.parkedItems,
        ],
      };
    });
  };

  const handleDismissIntake = (proposalId: string) => {
    setState((prev) => ({
      ...prev,
      intakeProposals: prev.intakeProposals.map((p) =>
        p.id === proposalId ? { ...p, status: 'dismissed' as const } : p,
      ),
    }));
  };

  // --- Reviewed SOD Prepare -> Review -> Approve Flow ---

  const handleOpenSodOrFocus = () => {
    if (effectiveSodApproval) {
      handleSelectStage('focus');
      return;
    }
    if (!writing&&guardMutationAccess('Approve SOD')) return;
    setSodError(null);
    setPendingServerSodReview(null);
    setSodModalOpen(true);
  };

  const handlePrepareServerSodReview = async (params: {
    greeting: 'normal' | 'weekend';
    extras: string;
    selectedTasks: OpsTask[];
    draftText: string;
  }) => {
    if (!writing&&guardMutationAccess('Prepare SOD Review')) return;
    setSodError(null);
    setSodBusy(true);
    try {
      const draft = buildMorningPlanDraftV1({
        workDate: easternDay,
        revision: (effectiveSodApproval?.revision ?? 0) + 1,
        text: params.draftText,
        selectedTasks: params.selectedTasks,
        greeting: params.greeting,
        extras: params.extras,
        constants: SOD_RECURRING_CONSTANTS.map((c) => ({ id: c.id, text: c.text })),
        planId: effectiveSodApproval?.planId,
      });
      if(native&&writing){
        const t=await native.commands.prepare('sod',{plan:draft,previous:work?.previous});
        sodTicket.current=t.ticket;
        setPendingServerSodReview(t.body as unknown as PlanReviewV1);
        return;
      }
      const res = await stagingWriteTransport.prepareAndReviewMorningPlan({
        draft,
        expectedApprovalId: effectiveSodApproval?.eventId ?? null,
        options: buildWriteOptions(generateSafeBatchRef('sod')),
      });
      if (res.status === 'verified' && res.receipt) {
        setPendingServerSodReview(res.receipt);
      } else {
        setSodError(res.message);
      }
    } catch (err) {
      setSodError(err instanceof Error ? err.message : 'Unable to prepare SOD review.');
    } finally {
      setSodBusy(false);
    }
  };

  const handleConfirmSodApproval = async (params: {
    greeting: 'normal' | 'weekend';
    extras: string;
    selectedTasks: OpsTask[];
    draftText: string;
    confirmationInput: string;
  }) => {
    if (!writing&&guardMutationAccess('Approve SOD')) return;
    setSodError(null);

    if (native && writing) {
      if (!pendingServerSodReview || !sodTicket.current) return;
      setSodBusy(true);
      try {
        await native.commands.approve(sodTicket.current, params.confirmationInput);
        sodTicket.current = '';
        setPendingServerSodReview(null);
        setSodModalOpen(false);
        handleSelectStage('focus');
      } catch (e) {
        setSodError((e as Error).message);
      } finally {
        setSodBusy(false);
      }
      return;
    }
    if (isStagingWriteTest) {
      if (!pendingServerSodReview) {
        setSodError('Prepare the server SOD review first before approving.');
        return;
      }
      setSodBusy(true);
      try {
        const res = await stagingWriteTransport.approveMorningPlan({
          review: pendingServerSodReview,
          workDate: easternDay,
          confirmationInput: params.confirmationInput,
          options: buildWriteOptions(),
        });
        if (res.status === 'verified' && res.readbackVerified) {
          await loadStagingSnapshot('staging_write_test');
          setPendingServerSodReview(null);
          setSodModalOpen(false);
          setFeedbackBanner({ kind: 'success', text: res.message });
          handleSelectStage('focus');
        } else {
          setSodError(res.message);
          if (res.status === 'unknown_reconcile_required' || res.errorCode === 'conflict_stale_version') {
            setFeedbackBanner({ kind: 'warning', text: res.message, needsReconcile: true });
          }
        }
      } finally {
        setSodBusy(false);
      }
      return;
    }

    // Synthetic Demo local reviewed SOD approval
    setState((prev) => {
      const reviewedCount = prev.intakeProposals.filter((p) => p.status !== 'pending_review').length;
      const proof = {
        ...buildSodApprovalProof({
          workDate: easternDay,
          approvedQueueIds: params.selectedTasks.map(t=>t.id),
          intakeReviewedCount: reviewedCount,
        }),
        planText: params.draftText,
        revision: (prev.sodApproval?.revision ?? 0) + 1,
      };
      const firstActive =
        prev.activeTaskId &&
        prev.tasks.some((t) => t.id === prev.activeTaskId && isTaskActive(t) && !hasRecordedDependency(t))
          ? prev.activeTaskId
          : orderedFocusQueue[0]?.id ?? null;

      return {
        ...prev,
        approvedQueueIds: params.selectedTasks.map(t=>t.id),
        sodApproval: proof,
        activeTaskId: firstActive,
        activeModule: 'command-deck',
        workspaceMode: 'deck',
        stage: 'focus',
      };
    });
    setSodModalOpen(false);
    setFeedbackBanner({
      kind: 'success',
      text: `SOD plan for ${easternDay} reviewed and approved natively.`,
    });
  };

  const handleAddParked = (text: string) => {
    setState((prev) => ({
      ...prev,
      parkedItems: [
        {
          id: `park-${Date.now()}`,
          text,
          sourceStage: prev.activeModule === 'command-deck' ? prev.stage : prev.activeModule,
          linkedTaskCode: activeTask?.code ?? null,
          capturedAt: new Date().toISOString(),
          persistenceStatus: 'saved_local_preview',
          resolved: false,
        },
        ...prev.parkedItems,
      ],
    }));
  };

  const handleToggleResolveParked = (id: string) => {
    setState((prev) => ({
      ...prev,
      parkedItems: prev.parkedItems.map((item) =>
        item.id === id ? { ...item, resolved: !item.resolved } : item,
      ),
    }));
  };

  const handleRecordModuleProgress = (note: string) => {
    const atIso = microIsoNow();
    setState((prev) => ({
      ...prev,
      activities: [
        {
          id: `act-mod-${Date.now()}`,
          taskId: activeTask?.id ?? null,
          taskCode: activeTask?.code ?? 'OPS',
          performer: 'Huzy',
          workDate: easternDay,
          label: activeTask ? `${activeTask.code} · Verification Checkpoint` : 'Module Checkpoint',
          summary: note,
          minutes: null,
          durationBasis: 'not_provided',
          occurredAt: atIso,
        },
        ...prev.activities,
      ],
    }));
  };

  const handleResetDemo = () => {
    if (native || (PRIVATE_STAGING_PREVIEW && isStagingMode)) return;
    if (!PRIVATE_STAGING_PREVIEW) clearPersistedDeckState();
    setLocalAuditEvents([]);
    setFeedbackBanner(null);
    setState(createInitialSyntheticDemoState(new Date()));
  };

  return (
    <div className="ops-frame flex min-h-screen bg-canvas text-[#F1F5F9]">
      {/* Desktop Left Rail */}
      <div className="hidden lg:flex">
        <LeftRail
          privateAccess={privateAccess}
          stage={state.stage}
          workspaceMode={state.workspaceMode}
          activeModule={state.activeModule}
          activeTaskCode={activeTask?.code ?? null}
          pausedCount={pausedEntries.length}
          parkedCount={metrics.openParkedCount}
          pendingIntakeCount={metrics.pendingIntakeCount}
          operatingMode={operatingMode}
          backendState={backendState}
          onSelectStage={handleSelectStage}
          onSelectFullList={() => handleSelectWorkspaceMode('full-list')}
          onSelectModule={handleSelectModule}
          onOpenBackendModal={native?.refresh ?? (() => setBackendModalOpen(true))}
          onResetDemo={handleResetDemo}
        />
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-black/70 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        >
          <div className="relative flex" onClick={(e) => e.stopPropagation()}>
            <LeftRail
              privateAccess={privateAccess}
              stage={state.stage}
              workspaceMode={state.workspaceMode}
              activeModule={state.activeModule}
              activeTaskCode={activeTask?.code ?? null}
              pausedCount={pausedEntries.length}
              parkedCount={metrics.openParkedCount}
              pendingIntakeCount={metrics.pendingIntakeCount}
              operatingMode={operatingMode}
              backendState={backendState}
              onSelectStage={handleSelectStage}
              onSelectFullList={() => handleSelectWorkspaceMode('full-list')}
              onSelectModule={handleSelectModule}
              onOpenBackendModal={() => {
                setMobileNavOpen(false);
                if(native) native.refresh(); else setBackendModalOpen(true);
              }}
              onResetDemo={handleResetDemo}
            />
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation menu"
              className="m-3 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-panel text-slate-200 border border-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Workspace Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          clocks={clocks}
          stage={state.stage}
          workspaceMode={state.workspaceMode}
          activeModule={state.activeModule}
          lowStim={state.lowStim}
          parkedCount={metrics.openParkedCount}
          hasPendingInterruption={Boolean(state.pendingInterruption)}
          onToggleWorkspaceMode={handleSelectWorkspaceMode}
          onToggleLowStim={() => setState((prev) => ({ ...prev, lowStim: !prev.lowStim }))}
          onOpenParkIt={() => setParkItOpen(true)}
          onOpenPalette={() => setPaletteOpen(true)}
          onSimulateInterruption={native ? undefined : handleSimulateInterruption}
          onToggleMobileNav={() => setMobileNavOpen((v) => !v)}
        />

        {/* Staging Connected Strip */}
        {!native && isStagingConnected && backendState.session && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-500/20 bg-emerald-500/8 px-6 py-2 text-xs text-emerald-200">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
              <span>
                <strong>{isStagingWriteTest ? 'Staging Write-Test' : 'Staging Read-Only'}</strong> (
                {backendState.endpointHost}) · {backendState.session.email} ({backendState.session.staffRole})
                · {backendState.recordCounts.tasks} tasks · {backendState.recordCounts.properties} properties
                · {backendState.recordCounts.units} units · {backendState.recordCounts.renewals} renewals ·
                SOD: {backendState.sodHeadStatus}
              </span>
              {snapshotIsPartial && (
                <span className="font-mono-tabular text-[11px] text-amber-300">
                  (Partial/degraded collection — writes blocked until complete snapshot)
                </span>
              )}
              {isStagingWriteTest && !roleAllowsWriteTest && (
                <span className="font-mono-tabular text-[11px] text-amber-300">
                  (Viewer role — writes denied)
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setBackendModalOpen(true)}
              className="font-medium text-emerald-300 hover:underline whitespace-nowrap"
            >
              Inspect diagnostics
            </button>
          </div>
        )}
        {native && (
          <>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-slate-800 bg-panel px-5 py-2 text-sm">
              <strong data-testid="task-access" className="mr-auto flex items-center gap-2 text-action">
                <ShieldCheck size={16} /> Private · {privateAccess}
              </strong>
              {privateAccess === 'Refresh required' && (
                <span role="alert" className="text-amber-300">
                  {native.stale ? 'Records changed' : snapshotIsPartial ? 'Incomplete records' : 'New Eastern day'}
                </span>
              )}
              <button onClick={native.refresh}>Refresh records</button>
              <button aria-expanded={settingsOpen} aria-controls="native-board-settings"
                onClick={() => showSettings(!settingsOpen)}>
                {settingsOpen ? 'Close settings' : 'Board settings'}
              </button>
              <button onClick={native.logout}>Sign out</button>
            </div>
            <div id="native-board-settings" hidden={!settingsOpen}
              className="max-h-[48vh] overflow-auto border-b border-slate-700 bg-panel px-5 py-3 text-sm">
              <p className="text-slate-300">
                {native.session.email} · {native.session.staffRole} · {native.snapshot.tasks.length} tasks ·{' '}
                {native.snapshot.properties.length} properties · {native.snapshot.units.length} units ·{' '}
                {native.snapshot.cases?.length ?? '—'} renewal cases
              </p>
              <div className="my-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-300">
                <span>Property edits · {native.extensions.saveNativeProperty ? 'On' : 'Off'}</span>
                <span>Lead records · {native.extensions.records ? 'Available' : 'No access'}</span>
                <span>Finance · {native.finance.book ? 'Connected' : native.extensions.financeState === 'disconnected' ? 'Disconnected' : 'Unavailable'}</span>
                <span>Vault · {native.extensions.vaultSearch ? 'Search available' : 'Disconnected'}</span>
              </div>
              {native.boardSettings ?? <p>View only. Ask the board owner for editing access.</p>}
            </div>
          </>
        )}
        {native?.controls}
        {/* Execution / Guard / Reconciliation Feedback Strip */}
        {feedbackBanner && (
          <div
            role="status"
            data-testid="execution-feedback-banner"
            className={`flex flex-wrap items-center justify-between gap-3 border-b px-6 py-2 text-xs ${
              feedbackBanner.kind === 'success'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                : feedbackBanner.kind === 'error'
                  ? 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {feedbackBanner.kind === 'success' ? (
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>{feedbackBanner.text}</span>
            </div>
            <div className="flex items-center gap-3">
              {feedbackBanner.needsReconcile && isStagingMode && (
                <button
                  type="button"
                  onClick={native?.refresh ?? (() => void loadStagingSnapshot())}
                  className="inline-flex items-center gap-1 rounded border border-amber-400/40 px-2.5 py-1 text-[11px] font-medium text-amber-100 hover:bg-amber-500/20"
                >
                  <RefreshCw className="h-3 w-3" />
                  Refresh &amp; Reconcile
                </button>
              )}
              <button
                type="button"
                onClick={() => setFeedbackBanner(null)}
                className="text-slate-300 hover:text-white"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <main className="hud-ambient-grid flex-1 overflow-x-hidden overflow-y-auto">
          {state.activeModule === 'roadmap' ? (
            <RoadmapView
              privateAccess={privateAccess}
              operatingMode={operatingMode}
              backendState={backendState}
              onOpenBackendModal={native?.refresh ?? (() => setBackendModalOpen(true))}
            />
          ) : showStagingGate ? (
            <StagingGateView
              operatingMode={isStagingWriteTest ? 'staging_write_test' : 'staging_readonly'}
              backendState={backendState}
              stagingConfig={stagingConfig}
              onSignInStaging={handleSignInStaging}
              onRetrySnapshot={() => loadStagingSnapshot()}
              onSwitchToDemo={() => void handleSelectOperatingMode('synthetic_demo')}
              onOpenParityAudit={() => handleSelectModule('roadmap')}
            />
          ) : state.activeModule !== 'command-deck' ? (
            <LinkedModuleShell
              moduleId={state.activeModule as LinkedToolModule}
              inspect={handleOpenInspector}
              finance={finance}
              onFinance={(id) => { finance.selected = id; handleSelectModule('finance'); }}
              onNotice={(id) => {
                handleSelectModule('notices');
                selectNoticeUnit(id);
              }}
              source={
                isStagingMode
                  ? {
                      watchId,
                      selectedUnit: noticeUnit,
                      version: stagingSnapshot?.fetchedAt,
                      tasks: stagingSnapshot?.tasks,
                      cases: stagingSnapshot?.cases,
                      storageKey: backendState.session?.userId
                        ? 'ops.notices.staging.' + backendState.session.userId
                        : '',
                      directory: stagingSnapshot,
                      ...(native?.extensions??extensions),
                      partial: snapshotIsPartial,
                      noticeStale: native?.stale || (!!work && work.day !== easternDay),
                    }
                  : {
                      storageKey: 'ops.notices.demo',
                      demo: true,
                      bridge,
                      references: [],
                      journal,
                      tasks: state.tasks,
                      watchId,
                      cases: demoCases(state.renewals),
                      directory,
                      update: updateDirectory,
                      selectedUnit: noticeUnit,
                    }
              }
              boundTask={activeTask}
              onReturnToFocus={handleReturnToFocusFromTool}
              onRecordModuleProgress={(note) => {
                if (guardMutationAccess('Record Module Checkpoint')) return;
                handleRecordModuleProgress(note);
              }}
            />
          ) : state.workspaceMode === 'full-list' ? (
            <FullListView
              tasks={effectiveTasks}
              archivedTasks={effectiveArchivedTasks}
              approvedQueueIds={state.approvedQueueIds}
              activeTaskId={activeTask?.id ?? null}
              onFocusTask={(id) => {
                if (isStagingMode&&!work?.tasks) {
                  setState((prev) => ({
                    ...prev,
                    activeTaskId: id,
                    activeModule: 'command-deck',
                    workspaceMode: 'deck',
                    stage: 'focus',
                  }));
                  return;
                }
                handleSwitchToTask(id, 'Focused from Full List');
              }}
              onInspectTask={(id) => handleOpenInspector(id, 'edit')}
              onRestoreTask={(task) =>
                void handleArchiveOrRestoreTask(task, 'restore', 'Restored from Full List')
              }
              onBulkAddToQueue={(ids) => {
                if (guardMutationAccess('Bulk Queue Update')) return;
                setState((prev) => ({
                  ...prev,
                  approvedQueueIds: Array.from(new Set([...ids, ...prev.approvedQueueIds])),
                }));
              }}
              onBulkSetWaiting={(ids, party) => {
                if (guardMutationAccess(`Bulk Waiting on ${party}`)) return;
                setState((prev) => ({
                  ...prev,
                  tasks: prev.tasks.map((t) =>
                    ids.includes(t.id)
                      ? {
                          ...t,
                          status: 'waiting',
                          waitingOn: party,
                          waitingSinceHours: 0,
                          blockedReason: `Marked Waiting on ${party} via Bulk Mode`,
                        }
                      : t,
                  ),
                }));
              }}
              onBulkDefer={(ids) => {
                if (guardMutationAccess('Bulk Defer')) return;
                setState((prev) => ({
                  ...prev,
                  tasks: prev.tasks.map((t) => (ids.includes(t.id) ? { ...t, status: 'deferred' } : t)),
                }));
              }}
              onReturnToDeck={() => handleSelectWorkspaceMode('deck')}
            />
          ) : state.stage === 'boot' ? (
            <BootStage
              clocks={clocks}
              urgentCount={metrics.urgentCount}
              waitingLeslieCount={metrics.waitingLeslieCount}
              waitingGarryCount={metrics.waitingGarryCount}
              renewalDueCount={effectiveRenewals.length}
              pendingIntakeCount={metrics.pendingIntakeCount}
              completedTonightCount={metrics.completedTonightCount}
              parkedCount={metrics.openParkedCount}
              shiftStreak={state.shiftStreak}
              activeTask={activeTask}
              pausedTop={pausedEntries[0] ?? null}
              onBeginScan={() => handleSelectStage('scan')}
              onResumeFocus={() => handleSelectStage('focus')}
              onOpenFullList={() => handleSelectWorkspaceMode('full-list')}
            />
          ) : state.stage === 'scan' ? (
            <ScanStage
              staff={!!native}
              personalPlan={work?.tasks && work.performer && work.day===easternDay && !native?.stale
                ? <PlanReminder day={work.day} model={personalDraft} open={()=>handleSelectStage('debrief')}/> : undefined}
              easternDay={easternDay}
              tasks={effectiveTasks}
              approvedQueueIds={state.approvedQueueIds}
              intakeProposals={effectiveIntakeProposals}
              renewals={effectiveRenewals}
              sodApproval={effectiveSodApproval}
              canWrite={writing||canWriteInCurrentMode}
              onOpenIntakeCapture={() => {
                if (!writing&&guardMutationAccess('Capture / Intake')) return;
                setIntakeError(null);
                setIntakeModalOpen(true);
              }}
              onInspectTask={(id) => handleOpenInspector(id, 'edit')}
              onApproveIntake={(id, mode) => {
                if (guardMutationAccess('Approve Intake')) return;
                handleApproveIntake(id, mode);
              }}
              onParkIntake={handleParkIntake}
              onDismissIntake={(id) => {
                if (guardMutationAccess('Dismiss Intake')) return;
                handleDismissIntake(id);
              }}
              onToggleQueueMembership={(taskId) => {
                if(writing&&effectiveSodApproval){setSodError(null);setPendingServerSodReview(null);setSodModalOpen(true);return}
                if (!writing&&guardMutationAccess('Modify SOD Queue')) return;
                setState((prev) => ({
                  ...prev,
                  approvedQueueIds: prev.approvedQueueIds.includes(taskId)
                    ? prev.approvedQueueIds.filter((id) => id !== taskId)
                    : [taskId, ...prev.approvedQueueIds],
                }));
              }}
              onJumpToFocusTask={(id) => {
                if (isStagingMode&&!work?.tasks) {
                  setState((prev) => ({
                    ...prev,
                    activeTaskId: id,
                    activeModule: 'command-deck',
                    workspaceMode: 'deck',
                    stage: 'focus',
                  }));
                  return;
                }
                handleSwitchToTask(id, 'Focused directly from Scan');
              }}
              onResolveWaiting={(taskId) => {
                if(writing){
                  const t=effectiveTasks.find(t=>t.id===taskId);
                  if(t)void nativeFocus(t,{actionKind:'undo',undoTarget:{previousStatus:'pending',previousWaitingOn:null,previousBlockedReason:null,previousFollowUpDate:t.followUpDate??null,reversingKind:'waiting'}});
                  return;
                }
                if (guardMutationAccess('Clear Waiting Status')) return;
                setState((prev) => ({
                  ...prev,
                  tasks: prev.tasks.map((t) =>
                    t.id === taskId
                      ? {
                          ...t,
                          status: 'pending',
                          waitingOn: null,
                          waitingSinceHours: null,
                          blockedReason: null,
                        }
                      : t,
                  ),
                  approvedQueueIds: prev.approvedQueueIds.includes(taskId)
                    ? prev.approvedQueueIds
                    : [taskId, ...prev.approvedQueueIds],
                }));
              }}
              onOpenModuleForTask={(mod, taskId, caseId) => {
                selectWatch(caseId);
                setFocusReturnContext(null);
                setState((prev) => ({
                  ...prev,
                  activeTaskId: taskId ?? prev.activeTaskId,
                  activeModule: mod,
                }));
              }}
              onRevisePlan={writing&&effectiveSodApproval?()=>{setSodError(null);setPendingServerSodReview(null);setSodModalOpen(true)}:undefined}
              onApproveSodAndFocus={handleOpenSodOrFocus}
            />
          ) : state.stage === 'focus' ? (
            <FocusStage
              verifiedPerformer={native?work?.performer??null:undefined} knowledgeManaged={isStagingMode}
              nowMs={nowMs}
              easternDay={easternDay}
              activeTask={activeTask}
              effectiveElapsedSeconds={effectiveElapsedSeconds}
              timerRunning={state.timerRunning}
              focusBlockMinutes={state.focusBlockMinutes}
              pausedEntries={pausedEntries}
              pendingInterruption={isStagingMode ? null : state.pendingInterruption}
              nextTwoTasks={nextTwoTasks}
              completedTonightCount={metrics.completedTonightCount}
              shiftStreak={state.shiftStreak}
              undoSnapshot={isStagingReadOnly ? null : state.undoSnapshot}
              onToggleTimer={handleToggleTimer}
              onChangeFocusBlock={(mins) => setState((prev) => ({ ...prev, focusBlockMinutes: mins }))}
              onCompleteTask={(summary) => void handleCompleteTask(summary)}
              onSetWaitingOn={(party, reason) => void handleSetWaitingOn(party, reason)}
              onDeferTask={(followUpDate, note) => void handleDeferTask(followUpDate, note)}
              onParkCurrent={() => setParkItOpen(true)}
              onNextTask={handleNextTask}
              onSwitchToTask={(id) => {
                if (isStagingMode&&!work?.tasks) {
                  setState((prev) => ({ ...prev, activeTaskId: id }));
                  return;
                }
                handleSwitchToTask(id, 'Paused to handle upcoming task');
              }}
              onPauseAndSwitchInterruption={handlePauseAndSwitchInterruption}
              onQueueInterruption={handleQueueInterruption}
              onParkInterruption={handleParkInterruption}
              onResumePaused={handleResumePaused}
              onUndoLastAction={() => void handleUndoLastAction()}
              onOpenLinkedModule={handleSelectModule}
              onOpenDebrief={() => handleSelectStage('debrief')}
              onInspectTask={(id, tab) => handleOpenInspector(id, tab ?? 'edit')}
            />
          ) : (
            native && work?.tasks && work.performer ? <PersonalDebrief
              key={work.day+work.performer}
              day={work.day} performer={work.performer} entries={effectiveActivities}
              model={personalDraft} stale={!writing}
            /> :native ? <p className="p-6"  role="status">EOD unavailable until performer attribution is verified.</p> : <DebriefStage
              easternDay={easternDay}
              tasks={effectiveTasks}
              activities={effectiveActivities}
              parkedItems={state.parkedItems}
              tomorrowPriorities={state.tomorrowPriorities}
              onAddTomorrowPriority={(text) =>
                setState((prev) => ({ ...prev, tomorrowPriorities: [...prev.tomorrowPriorities, text] }))
              }
              onRemoveTomorrowPriority={(idx) =>
                setState((prev) => ({
                  ...prev,
                  tomorrowPriorities: prev.tomorrowPriorities.filter((_, i) => i !== idx),
                }))
              }
              onResolveParked={handleToggleResolveParked}
            />
          )}
        </main>
      </div>

      {/* Global Overlays */}
      <CommandPalette
        open={paletteOpen}
        tasks={effectiveTasks}
        activeTaskCode={activeTask?.code ?? null}
        onClose={() => setPaletteOpen(false)}
        onSelectStage={handleSelectStage}
        onSelectFullList={() => handleSelectWorkspaceMode('full-list')}
        onSelectModule={handleSelectModule}
        onFocusTask={(id) => {
          if (isStagingMode&&!work?.tasks) {
            setState((prev) => ({
              ...prev,
              activeTaskId: id,
              activeModule: 'command-deck',
              workspaceMode: 'deck',
              stage: 'focus',
            }));
            return;
          }
          handleSwitchToTask(id, 'Focused via Command Palette');
        }}
        onOpenParkIt={() => setParkItOpen(true)}
        onSimulateInterruption={native ? undefined : handleSimulateInterruption}
      />

      <ParkItModal
        key={[operatingMode, backendState.session?.userId].join('-')}
        memoryOnly={!!native || PRIVATE_STAGING_PREVIEW}
        open={parkItOpen}
        activeTaskCode={activeTask?.code ?? null}
        parkedItems={state.parkedItems}
        onClose={() => setParkItOpen(false)}
        onAddParked={handleAddParked}
        onToggleResolved={handleToggleResolveParked}
      />

      {!native && <BackendModeModal
        open={backendModalOpen}
        operatingMode={operatingMode}
        backendState={backendState}
        stagingConfig={stagingConfig}
        onClose={() => setBackendModalOpen(false)}
        onSelectMode={(mode) => void handleSelectOperatingMode(mode)}
        onSignInStaging={handleSignInStaging}
        onRefreshStaging={() => loadStagingSnapshot()}
        onSignOutStaging={handleSignOutStaging}
      />}

      {/* Phase 1C-A Reviewed Execution Overlays */}
      <IntakeReviewModal native={!!native} saveProposal={saveProposal} key={[operatingMode,backendState.session?.userId,billDraft,intakeModalOpen].join("-")} reminder={billDraft}
        open={intakeModalOpen}
        easternDay={easternDay}
        existingTasks={[...effectiveTasks,...effectiveArchivedTasks]}
        isStagingWriteTest={writing||isStagingWriteTest}
        busy={intakeBusy}
        errorMessage={intakeError}
        onClose={() => {setBillDraft('');setIntakeModalOpen(false)}}
        onSubmitReviewedIntake={handleSubmitReviewedIntake}
      />

      <SodReviewModal key={[operatingMode,backendState.session?.userId,sodModalOpen,easternDay].join('-')}
        open={sodModalOpen}
        easternDay={easternDay}
        tasks={effectiveTasks}
        approvedQueueIds={state.approvedQueueIds}
        existingSodApproval={effectiveSodApproval}
        isStagingWriteTest={writing||isStagingWriteTest}
        pendingServerReview={pendingServerSodReview}
        busy={sodBusy}
        errorMessage={sodError}
        onClose={() => {
          if(native&&sodTicket.current)void native.commands.cancel(sodTicket.current).catch(()=>{});
          sodTicket.current='';setSodModalOpen(false);
        }}
        onPrepareServerReview={handlePrepareServerSodReview}
        onConfirmApprove={handleConfirmSodApproval}
      />

      <TaskInspectorDrawer
        open={Boolean(inspectedTask)}
        initialTab={inspectorTab}
        task={inspectedTask}
        easternDay={easternDay}
        activities={effectiveActivities}
        auditEvents={effectiveAuditEvents}
        native={!!native}
        verifiedPerformer={work?.performer} isReadOnly={!writing&&!canWriteInCurrentMode}
        isStagingWriteTest={isStagingWriteTest}
        busy={inspectorBusy}
        statusBanner={inspectorBanner}
        onClose={() => setInspectedTaskId(null)}
        onSaveEdit={handleSaveTaskEdit}
        onRecordWork={handleRecordWork}
        onArchiveOrRestore={handleArchiveOrRestoreTask}
      />
    </div>
  );
}
