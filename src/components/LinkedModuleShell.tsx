import {lazy, Suspense} from 'react';
const Schedule = lazy(() => import('../finance/Schedule'));
import { LeaseTools } from '../tools/LeaseTools';
import { LinkedWork } from '../tools/StaffDirectory';
import { Workspace } from '../tools/Workspace';
import { NoticeStudio, type NoticeSource } from '../notices/NoticeStudio';
import { ArrowLeft } from 'lucide-react';
import { VaultIndex } from '../managed/VaultIndex';
import { SecureRecords } from '../secure/SecureRecords';
import { getSopByModule } from '../services/knowledgeCache';
import type { LinkedToolModule, OpsTask } from '../types/ops';
import { SopRail } from './SopRail';

interface LinkedModuleShellProps {
  inspect?: (id:string) => void;
  finance: import('../finance/Schedule').Session;
  onFinance: (id:string) => void;
  moduleId: LinkedToolModule;
  source: NoticeSource;
  onNotice: (id: string) => void;
  boundTask: OpsTask | null;
  onReturnToFocus: () => void;
  onRecordModuleProgress: (note: string) => void;
}

export function LinkedModuleShell({
  moduleId,
  inspect,
  finance,
  onFinance,
  onNotice,
  source,
  boundTask,
  onReturnToFocus,
  onRecordModuleProgress,
}: LinkedModuleShellProps) {
  const sop = getSopByModule(moduleId);
  const linked = boundTask?.unitId ? { field: 'unit', lookup: boundTask.unitId }
    : boundTask?.propertyId ? { field: 'property', lookup: boundTask.propertyId } : undefined;

  return (
    <section aria-labelledby="linked-module-heading" className="mx-auto max-w-6xl px-6 py-6 space-y-5">
      {/* Persistent Bound Task Context Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-action/30 bg-inset px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-2 text-slate-200">
          {!source.native && <span className="font-medium text-action">Linked Focus Context:</span>}
          {boundTask ? (
            <>
              <span className="font-mono-tabular font-semibold text-slate-100">{boundTask.code}</span>
              <span aria-hidden="true">·</span>
              <span>{boundTask.title}</span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-400">
                {[boundTask.propertyLabel, boundTask.unitLabel].filter(Boolean).join(' ') || 'Unassigned'}
              </span>
              {!source.native && <span className="text-slate-500">Task stays active until explicitly completed in Focus</span>}
            </>
          ) : (
            <span className="text-slate-400">{source.native ? 'No linked task' : 'No active Focus task bound — browsing module standalone'}</span>
          )}
        </div>
        <button
          type="button"
          onClick={onReturnToFocus}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-700 bg-chrome px-3 text-xs font-medium text-slate-100 hover:border-action/40 whitespace-nowrap"
        >
          <ArrowLeft className="h-3.5 w-3.5 text-action" />
          <span>Return to Focus</span>
        </button>
      </div>

      {source.native && !source.partial && (moduleId === 'leasing' || moduleId === 'renewals') && (
        <LinkedWork module={moduleId} source={source} inspect={inspect} />
      )}
      {moduleId === 'finance' ? (
        (source.demo || (finance.remote && finance.book)) && !source.partial && source.directory ?
          <Suspense fallback={<p role="status">Opening schedule…</p>}>
            <Schedule session={finance} source={source} directory={source.directory} />
          </Suspense> :
          source.native ? (
            <div className="ns ns-box hud-panel">
              <h1 id="linked-module-heading">Financial Schedule</h1>
              <p role="status">{source.financeState === 'disconnected'
                ? 'Financial register disconnected. Connect the read-only register to see loans and payments.'
                : 'Schedule unavailable. Check register access and refresh records.'}</p>
              {!!source.directory?.rents?.length && <p>Lease rents are available in Portfolio → Properties.</p>}
            </div>
          ) : <h1 id="linked-module-heading">Financial Schedule · Restricted until managed access is verified</h1>
      ) : moduleId === 'secure-vault' ? (
        source.native && source.directory && !source.partial ? (
          <VaultIndex key={source.storageKey + boundTask?.id} initial={linked}
            directory={source.directory} read={source.vaultSearch} />
        ) : <SecureRecords key={source.storageKey + boundTask?.id} demo={!!source.demo} initial={linked} />
      ) : (
        <>
          {moduleId === 'new-lease' || moduleId === 'renewals' ? (
            <LeaseTools
              key={moduleId + source.storageKey + source.version}
              task={boundTask}
              source={source}
              initial={moduleId === 'new-lease' ? 'lease' : 'watch'}
            />
          ) : moduleId === 'portfolio' || moduleId === 'leasing' ? (
            <Workspace
              key={moduleId + source.storageKey}
              source={source}
              onFinance={onFinance}
              guides={moduleId === 'leasing'}
              open={onNotice}
              task={boundTask}
            />
          ) : (
            <NoticeStudio key={source.storageKey} source={source} boundTask={boundTask} />
          )}
          <details className="text-sm text-slate-300">
            <summary className="mb-3 cursor-pointer">Oaktown Brain SOP · {source.demo?sop.title:'Approved guidance'}</summary>
            <SopRail sop={sop} managed={!source.demo} moduleId={moduleId} taskId={boundTask?.id} />
          </details>
        </>
      )}
    </section>
  );
}
