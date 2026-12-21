import {
  ArrowRight,
  CalendarDays,
  CheckCheck,
  Flame,
  Hourglass,
  Inbox,
  LayoutList,
  Play,
  RotateCw,
  ShieldAlert,
  Bookmark,
} from 'lucide-react';
import type { BootStageProps } from '../components/BootStage';
import { formatDurationWords } from '../domain/opsEngine';

export function DoomBoot(props: BootStageProps) {
  const { clocks, activeTask, pausedTop, waitingLeslieCount, waitingGarryCount } = props;
  return (
    <section aria-labelledby="boot-heading" className="doom-boot">
      <div className="doom-hero">
        <div className="doom-kicker">Stage 01 · Shift Boot</div>
        <h1 id="boot-heading">{clocks.india.shiftGreeting}</h1>
        <p className="doom-business-date">
          <CalendarDays size={17} aria-hidden /> Business date · {clocks.eastern.date} {clocks.eastern.zone}
        </p>
        <p className="doom-shift">Shift 7 PM – 5 AM IST · {clocks.india.date}</p>
        <div className="flex flex-wrap items-center gap-5">
          <button
            type="button"
            onClick={props.onBeginScan}
            className="doom-begin bg-action text-action-ink hover:bg-action-bright"
          >
            Begin Scan <ArrowRight size={19} aria-hidden />
          </button>
          {activeTask && (
            <button type="button" onClick={props.onResumeFocus} className="doom-link">
              <Play size={15} aria-hidden /> Resume Focus ({activeTask.code})
            </button>
          )}
        </div>
      </div>

      {pausedTop && (
        <button
          type="button"
          className="flex flex-wrap items-center justify-between gap-2 w-full mt-4 text-left text-sm text-amber-200"
          onClick={props.onResumeFocus}
        >
          <span>
            Paused task preserved: <strong>{pausedTop.task.title}</strong> ·{' '}
            {formatDurationWords(pausedTop.entry.elapsedSeconds)}
          </span>
          <span>Open Focus →</span>
        </button>
      )}

      <div className="doom-heading">
        <h2>Shift overview</h2>
        <span aria-hidden />
        <button type="button" onClick={props.onOpenFullList} className="doom-link">
          <LayoutList size={17} aria-hidden /> <span className="sr-only">Switch to </span>Full List &amp; Bulk
        </button>
      </div>
      <dl className="doom-metrics">
        <div className={props.urgentCount > 0 ? 'is-urgent' : undefined}>
          <dt>
            <ShieldAlert aria-hidden />
            Urgent
          </dt>
          <dd>{props.urgentCount}</dd>
        </div>
        <div>
          <dt>
            <Hourglass aria-hidden />
            Waiting on
          </dt>
          <dd className="doom-waiting">
            <span>
              {waitingLeslieCount} <small>Leslie</small>
            </span>
            <span>
              {waitingGarryCount} <small>Garry</small>
            </span>
          </dd>
        </div>
        <div>
          <dt>
            <RotateCw aria-hidden />
            Renewals due
          </dt>
          <dd>{props.renewalDueCount}</dd>
        </div>
        <div>
          <dt>
            <Inbox aria-hidden />
            Intake pending
          </dt>
          <dd>{props.pendingIntakeCount}</dd>
        </div>
      </dl>
      <div className="doom-momentum">
        <span>
          <CheckCheck aria-hidden />
          Done tonight <strong>{props.completedTonightCount}</strong>
        </span>
        <span>
          <Flame aria-hidden />
          Shift streak{' '}
          <strong>
            {props.shiftStreak} {props.shiftStreak === 1 ? 'night' : 'nights'}
          </strong>
        </span>
        <span>
          <Bookmark aria-hidden />
          Parked items <strong>{props.parkedCount}</strong>
        </span>
      </div>
    </section>
  );
}
