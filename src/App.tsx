import { useEffect, useMemo, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { BackendModeModal } from './components/BackendModeModal';
import { BootStage } from './components/BootStage';
import { CommandPalette } from './components/CommandPalette';
import { DebriefStage } from './components/DebriefStage';
import { FocusStage } from './components/FocusStage';
import { FullListView } from './components/FullListView';
import { LeftRail } from './components/LeftRail';
import { LinkedModuleShell } from './components/LinkedModuleShell';
import { ParkItModal } from './components/ParkItModal';
import { RoadmapView } from './components/RoadmapView';
import { ScanStage } from './components/ScanStage';
import { StagingGateView } from './components/StagingGateView';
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
import { validateOperatingModeTransition } from './domain/v1Parity';
import { createInitialSyntheticDemoState, DEMO_INTERRUPTIONS } from './services/demoData';
import {
  clearPersistedDeckState,
  loadPersistedDeckState,
  savePersistedDeckState,
} from './services/persistence';
import {
  StagingBackendError,
  stagingSupabaseClient,
  type StagingReadOnlySnapshot,
} from './services/supabaseClient';
import type {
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

export default function App() {
  const [state, setState] = useState<CommandDeckState>(() => {
    const loaded = loadPersistedDeckState();
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const requestedStage = params.get('stage');
      if (requestedStage === 'boot' || requestedStage === 'scan' || requestedStage === 'focus' || requestedStage === 'debrief') {
        return { ...loaded, activeModule: 'command-deck', workspaceMode: 'deck', stage: requestedStage };
      }
      if (params.get('autostart') === '1') {
        return { ...loaded, activeModule: 'command-deck', workspaceMode: 'deck', stage: 'focus' };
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
  const [readOnlyNotice, setReadOnlyNotice] = useState<string | null>(null);

  const stagingConfig = useMemo(() => stagingSupabaseClient.getConfig(), []);
  const [operatingMode, setOperatingMode] = useState<OperatingMode>('synthetic_demo');
  const [stagingSnapshot, setStagingSnapshot] = useState<StagingReadOnlySnapshot | null>(null);
  const [backendState, setBackendState] = useState<BackendConnectionState>(() => ({
    mode: 'synthetic_demo',
    status: 'demo',
    endpointHost: stagingConfig.endpointHost,
    hostVerified: stagingConfig.hostVerified,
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

  // Persist every shift state update across refreshes and accidental browser closures
  useEffect(() => {
    savePersistedDeckState(state);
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

  const isStagingMode = operatingMode === 'staging_readonly';
  const isStagingConnected = isStagingMode && backendState.status === 'connected_readonly' && Boolean(stagingSnapshot);
  const showStagingGate = isStagingMode && !isStagingConnected;

  // Data source boundary: NEVER fall back to fictional demo tasks while in Staging mode.
  const effectiveTasks = useMemo(
    () => (isStagingMode ? (stagingSnapshot?.tasks ?? []) : state.tasks),
    [isStagingMode, stagingSnapshot, state.tasks],
  );
  const effectiveRenewals = useMemo(
    () => (isStagingMode ? (stagingSnapshot?.renewals ?? []) : state.renewals),
    [isStagingMode, stagingSnapshot, state.renewals],
  );
  const effectiveActivities = useMemo(
    () => (isStagingMode ? (stagingSnapshot?.activities ?? []) : state.activities),
    [isStagingMode, stagingSnapshot, state.activities],
  );
  const effectiveIntakeProposals = useMemo(
    () => (isStagingMode ? [] : state.intakeProposals),
    [isStagingMode, state.intakeProposals],
  );
  const effectiveSodApproval = isStagingMode ? (stagingSnapshot?.sodApproval ?? null) : state.sodApproval;

  const activeTask = useMemo(() => {
    const found = effectiveTasks.find((t) => t.id === state.activeTaskId && isTaskActive(t) && !hasRecordedDependency(t));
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
    if (isStagingMode) return activeActionable;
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
      (isStagingMode ? [] : state.pausedStack)
        .map((entry) => {
          const task = effectiveTasks.find((t) => t.id === entry.taskId);
          return task ? { entry, task } : null;
        })
        .filter((item): item is { entry: (typeof state.pausedStack)[number]; task: OpsTask } => Boolean(item)),
    [isStagingMode, state.pausedStack, effectiveTasks],
  );

  const metrics = useMemo(() => {
    const active = effectiveTasks.filter((t) => isTaskActive(t));
    const urgentCount = active.filter((t) => !hasRecordedDependency(t) && (t.priorityLevel === 1 || (t.dueDate && t.dueDate <= easternDay))).length;
    const waitingLeslieCount = active.filter((t) => t.waitingOn === 'Leslie').length;
    const waitingGarryCount = active.filter((t) => t.waitingOn === 'Garry').length;
    const pendingIntakeCount = effectiveIntakeProposals.filter((p) => p.status === 'pending_review').length;
    const completedTonightCount = effectiveTasks.filter(
      (t) => t.status === 'completed' && t.eodCompletion?.completedBy === 'Huzy' && t.eodCompletion.workDate === easternDay,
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

  // --- Operating Mode & Staging Read-Only Handlers ---

  const guardStagingWrite = (actionLabel: string): boolean => {
    if (!isStagingMode) return false;
    setReadOnlyNotice(
      `Read-only protection: "${actionLabel}" is disabled while viewing Staging Supabase in Phase 1B (zero database writes).`,
    );
    return true;
  };

  const handleSelectOperatingMode = (requested: OperatingMode) => {
    setReadOnlyNotice(null);
    const check = validateOperatingModeTransition(requested);
    if (!check.allowed) {
      setBackendState((prev) => ({
        ...prev,
        errorCode: 'live_disabled',
        errorMessage: check.reason ?? 'Live Operations is disabled in Phase 1B.',
      }));
      return;
    }

    setOperatingMode(requested);
    if (requested === 'synthetic_demo') {
      // Invalidate any in-flight staging requests so late responses can never overwrite demo state
      stagingSupabaseClient.invalidateInFlight();
      setStagingSnapshot(null);
      setBackendState((prev) => ({
        ...prev,
        mode: 'synthetic_demo',
        status: 'demo',
        hostVerified: stagingConfig.hostVerified,
        errorCode: null,
        errorMessage: null,
        collections: null,
        sodHeadStatus: 'unverified',
        sodReadNote: null,
      }));
      return;
    }

    // Staging / Test Backend (Read-Only): never display demo tasks; require config + pinned host + staff auth
    const existingSession = stagingSupabaseClient.getSession();
    if (!stagingConfig.configured) {
      setStagingSnapshot(null);
      setBackendState({
        mode: 'staging_readonly',
        status: 'unconfigured',
        endpointHost: stagingConfig.endpointHost,
        hostVerified: false,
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
    } else if (existingSession && stagingSnapshot) {
      setBackendState((prev) => ({
        ...prev,
        mode: 'staging_readonly',
        status: 'connected_readonly',
        hostVerified: stagingConfig.hostVerified,
        session: existingSession,
        errorCode: null,
        errorMessage: null,
      }));
    } else {
      setStagingSnapshot(null);
      setBackendState({
        mode: 'staging_readonly',
        status: 'unauthenticated',
        endpointHost: stagingConfig.endpointHost,
        hostVerified: stagingConfig.hostVerified,
        session: existingSession,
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

  const loadStagingSnapshot = async () => {
    setBackendState((prev) => ({
      ...prev,
      mode: 'staging_readonly',
      status: 'connecting',
      hostVerified: stagingConfig.hostVerified,
      errorCode: null,
      errorMessage: null,
    }));
    try {
      const snap = await stagingSupabaseClient.fetchReadOnlySnapshot(easternDay);
      setStagingSnapshot(snap);
      setBackendState({
        mode: 'staging_readonly',
        status: 'connected_readonly',
        endpointHost: stagingConfig.endpointHost,
        hostVerified: stagingConfig.hostVerified,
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
        // Stale in-flight response discarded cleanly after logout or mode switch
        return;
      }
      setStagingSnapshot(null);
      const isTyped = err instanceof StagingBackendError;
      setBackendState((prev) => ({
        ...prev,
        mode: 'staging_readonly',
        status: 'error',
        hostVerified: stagingConfig.hostVerified,
        session: stagingSupabaseClient.getSession(),
        errorCode: isTyped ? err.code : 'network_error',
        errorMessage: err instanceof Error ? err.message : 'Failed to load Staging read-only snapshot.',
        recordCounts: { tasks: 0, properties: 0, units: 0, renewals: 0, events: 0, sodApprovals: 0 },
        collections: null,
        sodHeadStatus: 'unverified',
        sodReadNote: null,
      }));
    }
  };

  const handleSignInStaging = async (email: string, password: string) => {
    setOperatingMode('staging_readonly');
    setBackendState((prev) => ({
      ...prev,
      mode: 'staging_readonly',
      status: 'connecting',
      hostVerified: stagingConfig.hostVerified,
      errorCode: null,
      errorMessage: null,
    }));
    try {
      await stagingSupabaseClient.signInStaff(email, password);
      await loadStagingSnapshot();
    } catch (err) {
      if (err instanceof StagingBackendError && err.code === 'session_superseded') {
        return;
      }
      setStagingSnapshot(null);
      const isTyped = err instanceof StagingBackendError;
      setBackendState({
        mode: 'staging_readonly',
        status: 'error',
        endpointHost: stagingConfig.endpointHost,
        hostVerified: stagingConfig.hostVerified,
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
    await stagingSupabaseClient.signOutStaff();
    setStagingSnapshot(null);
    setBackendState({
      mode: operatingMode,
      status: operatingMode === 'staging_readonly' ? 'unauthenticated' : 'demo',
      endpointHost: stagingConfig.endpointHost,
      hostVerified: stagingConfig.hostVerified,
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

  // --- Handlers ---

  const freezeCurrentTimerIntoTasks = (prev: CommandDeckState, atMs: number): OpsTask[] => {
    if (!prev.activeTaskId || !prev.timerRunning) return prev.tasks;
    return prev.tasks.map((t) =>
      t.id === prev.activeTaskId
        ? {
            ...t,
            elapsedSeconds: getEffectiveElapsedSeconds(t.elapsedSeconds, prev.timerRunning, prev.timerStartedAtMs, atMs),
          }
        : t,
    );
  };

  const handleSelectStage = (stage: ShiftStage) => {
    setMobileNavOpen(false);
    setState((prev) => ({
      ...prev,
      activeModule: 'command-deck',
      workspaceMode: 'deck',
      stage,
    }));
  };

  const handleSelectWorkspaceMode = (mode: WorkspaceMode) => {
    setMobileNavOpen(false);
    setState((prev) => ({
      ...prev,
      activeModule: 'command-deck',
      workspaceMode: mode,
    }));
  };

  const handleSelectModule = (mod: OpsModuleId) => {
    setMobileNavOpen(false);
    setState((prev) => ({
      ...prev,
      activeModule: mod,
    }));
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
        approvedQueueIds: prev.approvedQueueIds.includes(targetTaskId)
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
        updatedAt: new Date(atMs).toISOString(),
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
        updatedAt: new Date(atMs).toISOString(),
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

  const advanceToNextTaskId = (tasks: OpsTask[], approvedQueueIds: string[], excludeId: string): string | null => {
    const active = sortFocusQueue(tasks, easternDay).filter((t) => t.id !== excludeId);
    for (const qId of approvedQueueIds) {
      if (qId !== excludeId && active.some((t) => t.id === qId)) return qId;
    }
    return active[0]?.id ?? null;
  };

  const handleCompleteTask = (summary: string) => {
    if (guardStagingWrite('Mark Done')) return;
    const atMs = Date.now();
    const atIso = new Date(atMs).toISOString();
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
              eodCompletion: {
                completedBy: 'Huzy',
                workDate: easternDay,
                summary,
                completedAt: atIso,
              },
            }
          : t,
      );

      const undoSnapshot = createUndoSnapshot(current, 'complete', activityId, atMs);

      // If a paused task was waiting underneath an urgent interruption, keep it ready to resume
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

  const handleSetWaitingOn = (party: WaitingParty, reason: string) => {
    if (guardStagingWrite(`Mark Waiting on ${party}`)) return;
    const atMs = Date.now();
    const atIso = new Date(atMs).toISOString();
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
        undoSnapshot: createUndoSnapshot(current, 'waiting', null, atMs),
      };
    });
  };

  const handleDeferTask = () => {
    if (guardStagingWrite('Defer Task')) return;
    const atMs = Date.now();
    const atIso = new Date(atMs).toISOString();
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
              status: 'deferred' as const,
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
        undoSnapshot: createUndoSnapshot(current, 'defer', null, atMs),
      };
    });
  };

  const handleUndoLastAction = () => {
    setState((prev) => {
      const snap = prev.undoSnapshot;
      if (!snap || Date.now() >= snap.expiresAtMs) return { ...prev, undoSnapshot: null };
      return {
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === snap.taskId ? snap.previousTask : t)),
        activities: snap.addedActivityId
          ? prev.activities.filter((a) => a.id !== snap.addedActivityId)
          : prev.activities,
        activeTaskId: snap.taskId,
        timerRunning: false,
        timerStartedAtMs: null,
        undoSnapshot: null,
      };
    });
  };

  const handleNextTask = () => {
    if (!activeTask) return;
    const next = nextTwoTasks[0];
    if (next) handleSwitchToTask(next.id, 'Moved to next queued task');
  };

  const handleApproveIntake = (proposalId: string, mode: 'merge' | 'create') => {
    const atIso = new Date().toISOString();
    setState((prev) => {
      const prop = prev.intakeProposals.find((p) => p.id === proposalId);
      if (!prop) return prev;

      const updatedProposals = prev.intakeProposals.map((p) =>
        p.id === proposalId ? { ...p, status: mode === 'merge' ? ('merged' as const) : ('approved' as const) } : p,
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

  const handleApproveSodAndFocus = () => {
    if (guardStagingWrite('Approve SOD')) return;
    setState((prev) => {
      const reviewedCount = prev.intakeProposals.filter((p) => p.status !== 'pending_review').length;
      const proof = buildSodApprovalProof({
        workDate: easternDay,
        approvedQueueIds: prev.approvedQueueIds,
        intakeReviewedCount: reviewedCount,
      });
      const firstActive =
        prev.activeTaskId && prev.tasks.some((t) => t.id === prev.activeTaskId && isTaskActive(t) && !hasRecordedDependency(t))
          ? prev.activeTaskId
          : orderedFocusQueue[0]?.id ?? null;

      return {
        ...prev,
        sodApproval: proof,
        activeTaskId: firstActive,
        activeModule: 'command-deck',
        workspaceMode: 'deck',
        stage: 'focus',
      };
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
    const atIso = new Date().toISOString();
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
    clearPersistedDeckState();
    setState(createInitialSyntheticDemoState(new Date()));
  };

  return (
    <div className="flex min-h-screen bg-[#060A11] text-[#F1F5F9]">
      {/* Desktop Left Rail */}
      <div className="hidden lg:flex">
        <LeftRail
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
          onOpenBackendModal={() => setBackendModalOpen(true)}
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
                setBackendModalOpen(true);
              }}
              onResetDemo={handleResetDemo}
            />
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation menu"
              className="m-3 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#0A111D] text-slate-200 border border-slate-700"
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
          onSimulateInterruption={handleSimulateInterruption}
          onToggleMobileNav={() => setMobileNavOpen((v) => !v)}
        />

        {/* Subtle Staging Read-Only Strip & Write-Guard Feedback */}
        {isStagingConnected && backendState.session && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-500/20 bg-emerald-500/8 px-6 py-2 text-xs text-emerald-200">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
              <span>
                <strong>Staging Read-Only</strong> ({backendState.endpointHost}) · {backendState.session.email} ({backendState.session.staffRole}) ·{' '}
                {backendState.recordCounts.tasks} tasks · {backendState.recordCounts.properties} properties ·{' '}
                {backendState.recordCounts.units} units · {backendState.recordCounts.renewals} renewals · SOD: {backendState.sodHeadStatus}
              </span>
              {backendState.collections &&
                Object.values(backendState.collections).some((c) => c.truncated || c.status === 'permission_denied' || c.status === 'unavailable') && (
                  <span className="font-mono-tabular text-[11px] text-amber-300">
                    (Partial/degraded collection — inspect connection)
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

        {readOnlyNotice && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 border-b border-amber-500/30 bg-amber-500/10 px-6 py-2 text-xs text-amber-200"
          >
            <span>{readOnlyNotice}</span>
            <button
              type="button"
              onClick={() => setReadOnlyNotice(null)}
              className="text-amber-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        <main className="hud-ambient-grid flex-1 overflow-x-hidden overflow-y-auto">
          {state.activeModule === 'roadmap' ? (
            <RoadmapView
              operatingMode={operatingMode}
              backendState={backendState}
              onOpenBackendModal={() => setBackendModalOpen(true)}
            />
          ) : showStagingGate ? (
            <StagingGateView
              backendState={backendState}
              stagingConfig={stagingConfig}
              onSignInStaging={handleSignInStaging}
              onRetrySnapshot={loadStagingSnapshot}
              onSwitchToDemo={() => handleSelectOperatingMode('synthetic_demo')}
              onOpenParityAudit={() => handleSelectModule('roadmap')}
            />
          ) : state.activeModule !== 'command-deck' ? (
            <LinkedModuleShell
              moduleId={state.activeModule as LinkedToolModule}
              boundTask={activeTask}
              onReturnToFocus={() => handleSelectStage('focus')}
              onRecordModuleProgress={(note) => {
                if (guardStagingWrite('Record Module Checkpoint')) return;
                handleRecordModuleProgress(note);
              }}
            />
          ) : state.workspaceMode === 'full-list' ? (
            <FullListView
              tasks={effectiveTasks}
              approvedQueueIds={state.approvedQueueIds}
              activeTaskId={activeTask?.id ?? null}
              onFocusTask={(id) => {
                if (isStagingMode) {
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
              onBulkAddToQueue={(ids) => {
                if (guardStagingWrite('Bulk Queue Update')) return;
                setState((prev) => ({
                  ...prev,
                  approvedQueueIds: Array.from(new Set([...ids, ...prev.approvedQueueIds])),
                }));
              }}
              onBulkSetWaiting={(ids, party) => {
                if (guardStagingWrite(`Bulk Waiting on ${party}`)) return;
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
                if (guardStagingWrite('Bulk Defer')) return;
                setState((prev) => ({
                  ...prev,
                  tasks: prev.tasks.map((t) =>
                    ids.includes(t.id) ? { ...t, status: 'deferred' } : t,
                  ),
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
              easternDay={easternDay}
              tasks={effectiveTasks}
              approvedQueueIds={state.approvedQueueIds}
              intakeProposals={effectiveIntakeProposals}
              renewals={effectiveRenewals}
              sodApproval={effectiveSodApproval}
              onApproveIntake={(id, mode) => {
                if (guardStagingWrite('Approve Intake')) return;
                handleApproveIntake(id, mode);
              }}
              onParkIntake={handleParkIntake}
              onDismissIntake={(id) => {
                if (guardStagingWrite('Dismiss Intake')) return;
                handleDismissIntake(id);
              }}
              onToggleQueueMembership={(taskId) => {
                if (guardStagingWrite('Modify SOD Queue')) return;
                setState((prev) => ({
                  ...prev,
                  approvedQueueIds: prev.approvedQueueIds.includes(taskId)
                    ? prev.approvedQueueIds.filter((id) => id !== taskId)
                    : [taskId, ...prev.approvedQueueIds],
                }));
              }}
              onJumpToFocusTask={(id) => {
                if (isStagingMode) {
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
                if (guardStagingWrite('Clear Waiting Status')) return;
                setState((prev) => ({
                  ...prev,
                  tasks: prev.tasks.map((t) =>
                    t.id === taskId
                      ? { ...t, status: 'pending', waitingOn: null, waitingSinceHours: null, blockedReason: null }
                      : t,
                  ),
                  approvedQueueIds: prev.approvedQueueIds.includes(taskId)
                    ? prev.approvedQueueIds
                    : [taskId, ...prev.approvedQueueIds],
                }));
              }}
              onOpenModuleForTask={(mod, taskId) => {
                setState((prev) => ({
                  ...prev,
                  activeTaskId: taskId ?? prev.activeTaskId,
                  activeModule: mod,
                }));
              }}
              onApproveSodAndFocus={handleApproveSodAndFocus}
            />
          ) : state.stage === 'focus' ? (
            <FocusStage
              nowMs={nowMs}
              activeTask={activeTask}
              effectiveElapsedSeconds={effectiveElapsedSeconds}
              timerRunning={state.timerRunning}
              focusBlockMinutes={state.focusBlockMinutes}
              pausedEntries={pausedEntries}
              pendingInterruption={isStagingMode ? null : state.pendingInterruption}
              nextTwoTasks={nextTwoTasks}
              completedTonightCount={metrics.completedTonightCount}
              shiftStreak={state.shiftStreak}
              undoSnapshot={isStagingMode ? null : state.undoSnapshot}
              onToggleTimer={handleToggleTimer}
              onChangeFocusBlock={(mins) => setState((prev) => ({ ...prev, focusBlockMinutes: mins }))}
              onCompleteTask={handleCompleteTask}
              onSetWaitingOn={handleSetWaitingOn}
              onDeferTask={handleDeferTask}
              onParkCurrent={() => setParkItOpen(true)}
              onNextTask={handleNextTask}
              onSwitchToTask={(id) => {
                if (isStagingMode) {
                  setState((prev) => ({ ...prev, activeTaskId: id }));
                  return;
                }
                handleSwitchToTask(id, 'Paused to handle upcoming task');
              }}
              onPauseAndSwitchInterruption={handlePauseAndSwitchInterruption}
              onQueueInterruption={handleQueueInterruption}
              onParkInterruption={handleParkInterruption}
              onResumePaused={handleResumePaused}
              onUndoLastAction={handleUndoLastAction}
              onOpenLinkedModule={handleSelectModule}
              onOpenDebrief={() => handleSelectStage('debrief')}
            />
          ) : (
            <DebriefStage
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
          if (isStagingMode) {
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
        onSimulateInterruption={handleSimulateInterruption}
      />

      <ParkItModal
        open={parkItOpen}
        activeTaskCode={activeTask?.code ?? null}
        parkedItems={state.parkedItems}
        onClose={() => setParkItOpen(false)}
        onAddParked={handleAddParked}
        onToggleResolved={handleToggleResolveParked}
      />

      <BackendModeModal
        open={backendModalOpen}
        operatingMode={operatingMode}
        backendState={backendState}
        stagingConfig={stagingConfig}
        onClose={() => setBackendModalOpen(false)}
        onSelectMode={handleSelectOperatingMode}
        onSignInStaging={handleSignInStaging}
        onRefreshStaging={loadStagingSnapshot}
        onSignOutStaging={handleSignOutStaging}
      />
    </div>
  );
}
