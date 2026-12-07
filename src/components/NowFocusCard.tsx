import { AlertCircle, Check, FastForward, Play, RefreshCw } from 'lucide-react';
import { CATEGORY_META } from '../lib/circadian';
import { formatDuration, timeToMinutes } from '../lib/time';
import type { DayPlan, ScheduleItem } from '../types/schedule';

interface NowFocusCardProps {
  plan?: DayPlan;
  nowMinutes: number;
  nowTimeStr: string;
  isRescheduling: boolean;
  onComplete: (id: string) => void;
  onStart: (id: string) => void;
  onSnooze: (id: string, minutes: number) => void;
  onReschedule: () => void;
  onGoSleepTab: () => void;
}

export function NowFocusCard({
  plan,
  nowMinutes,
  nowTimeStr,
  isRescheduling,
  onComplete,
  onStart,
  onSnooze,
  onReschedule,
  onGoSleepTab,
}: NowFocusCardProps) {
  if (!plan || plan.items.length === 0) {
    return (
      <div
        className="rounded-3xl border p-5"
        style={{ background: 'var(--hero-bg)', borderColor: 'var(--hero-border)' }}
      >
        <div className="flex items-center justify-between text-xs text-[var(--hero-muted)]">
          <span>今日尚未排程</span>
          <span className="font-mono">{nowTimeStr}</span>
        </div>
        <h2 className="mt-2.5 text-lg font-bold tracking-tight text-[var(--hero-text)]">
          先记一下昨晚的睡眠吧
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-[var(--hero-muted)]">
          上传任意手表或手环睡眠截图，或随手点一下起床时间，立即生成今天的节奏安排。
        </p>
        <button
          onClick={onGoSleepTab}
          className="mt-4 w-full rounded-2xl px-4 py-3 text-xs font-semibold transition active:scale-[0.98]"
          style={{ backgroundColor: 'var(--hero-primary-bg)', color: 'var(--hero-primary-fg)' }}
        >
          去记录睡眠
        </button>
      </div>
    );
  }

  const activeItems = plan.items.filter((i) => i.status !== 'skipped');
  const doneCount = activeItems.filter((i) => i.status === 'done').length;
  const totalCount = activeItems.length;

  const overdueItems = activeItems.filter(
    (i) => (i.status === 'pending' || i.status === 'in_progress') && timeToMinutes(i.endTime) <= nowMinutes
  );

  const currentItem: ScheduleItem | undefined =
    activeItems.find((i) => i.status === 'in_progress') ||
    activeItems.find(
      (i) =>
        i.status === 'pending' &&
        timeToMinutes(i.startTime) <= nowMinutes &&
        timeToMinutes(i.endTime) > nowMinutes
    );

  const nextItem: ScheduleItem | undefined = activeItems.find(
    (i) => i.status === 'pending' && timeToMinutes(i.startTime) > nowMinutes
  );

  const focusItem = currentItem || nextItem || overdueItems[0];
  const isCurrentActive = Boolean(currentItem);
  const meta = focusItem ? CATEGORY_META[focusItem.category] : null;

  let timeBadge = '';
  let taskProgress = 0;
  if (focusItem) {
    const startMin = timeToMinutes(focusItem.startTime);
    const endMin = timeToMinutes(focusItem.endTime);
    if (nowMinutes >= startMin && nowMinutes < endMin) {
      timeBadge = `还剩 ${formatDuration(endMin - nowMinutes)}`;
      taskProgress = Math.min(
        100,
        Math.max(4, Math.round(((nowMinutes - startMin) / Math.max(1, endMin - startMin)) * 100))
      );
    } else if (nowMinutes < startMin) {
      timeBadge = `${formatDuration(startMin - nowMinutes)}后开始`;
    } else {
      timeBadge = `已过 ${formatDuration(nowMinutes - endMin)}`;
    }
  }

  return (
    <div className="space-y-2.5">
      {/* Quiet Overdue Strip */}
      {overdueItems.length > 0 && (
        <div
          className="rounded-2xl border p-3.5"
          style={{
            backgroundColor: 'var(--warn-bg)',
            borderColor: 'var(--warn-border)',
            color: 'var(--warn-text)',
          }}
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--warn-accent)' }} />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold">
                有 {overdueItems.length} 项过了时间还没打卡
              </p>
              <p className="mt-0.5 truncate text-[11px] opacity-85">
                {overdueItems.map((i) => i.title).slice(0, 2).join(' · ')}
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                  onClick={() => onComplete(overdueItems[0].id)}
                  className="inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold text-white transition active:scale-95"
                  style={{ backgroundColor: 'var(--warn-accent)' }}
                >
                  <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                  完成「{overdueItems[0].title.slice(0, 7)}」
                </button>
                <button
                  onClick={onReschedule}
                  disabled={isRescheduling}
                  className="inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold transition active:scale-95 disabled:opacity-60"
                  style={{
                    borderColor: 'var(--warn-border)',
                    backgroundColor: 'var(--surface)',
                    color: 'var(--warn-text)',
                  }}
                >
                  <RefreshCw className={`h-3 w-3 ${isRescheduling ? 'animate-spin' : ''}`} />
                  {isRescheduling ? '重排中...' : '顺延重排'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Editorial Focus Card */}
      <div
        className="rounded-3xl border p-5 shadow-xs"
        style={{ background: 'var(--hero-bg)', borderColor: 'var(--hero-border)' }}
      >
        <div className="flex items-center justify-between text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--accent-text)]">
            <span
              className={`h-2 w-2 rounded-full ${isCurrentActive ? 'animate-pulse' : ''}`}
              style={{ backgroundColor: isCurrentActive ? 'var(--success)' : 'var(--accent)' }}
            />
            {isCurrentActive ? '正在进行' : focusItem ? '下一项' : '今日完成'}
          </span>
          <div className="flex items-center gap-2 font-mono text-[11px] text-[var(--hero-muted)]">
            <span>{nowTimeStr}</span>
            <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-[var(--text-secondary)]">
              {doneCount}/{totalCount}
            </span>
          </div>
        </div>

        {focusItem ? (
          <>
            <div className="mt-3 flex items-baseline justify-between gap-3">
              <h2 className="text-[19px] font-bold leading-snug tracking-tight text-[var(--hero-text)]">
                <span className="mr-1.5">{meta?.emoji}</span>
                {focusItem.title}
              </h2>
            </div>

            <div className="mt-1.5 flex items-center gap-2 text-xs text-[var(--hero-muted)]">
              <span className="font-mono font-medium text-[var(--text-secondary)]">
                {focusItem.startTime} – {focusItem.endTime}
              </span>
              <span>·</span>
              <span className="font-medium text-[var(--accent-text)]">{timeBadge}</span>
            </div>

            <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[var(--hero-muted)]">
              {focusItem.reason}
            </p>

            {isCurrentActive && (
              <div
                className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full"
                style={{ backgroundColor: 'var(--hero-track)' }}
              >
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${taskProgress}%`, backgroundColor: 'var(--hero-bar)' }}
                />
              </div>
            )}

            <div className="mt-4 flex items-center gap-2">
              <button
                onClick={() => onComplete(focusItem.id)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl px-3.5 py-2.5 text-xs font-semibold transition active:scale-[0.98]"
                style={{
                  backgroundColor: 'var(--hero-primary-bg)',
                  color: 'var(--hero-primary-fg)',
                }}
              >
                <Check className="h-4 w-4 stroke-[2.5]" />
                完成了
              </button>
              {focusItem.status === 'pending' && (
                <button
                  onClick={() => onStart(focusItem.id)}
                  className="inline-flex items-center justify-center gap-1 rounded-2xl px-3.5 py-2.5 text-xs font-semibold transition active:scale-95"
                  style={{
                    backgroundColor: 'var(--hero-sec-bg)',
                    color: 'var(--hero-sec-fg)',
                  }}
                >
                  <Play className="h-3.5 w-3.5" />
                  开始
                </button>
              )}
              <button
                onClick={() => onSnooze(focusItem.id, 15)}
                className="inline-flex items-center justify-center gap-1 rounded-2xl px-3 py-2.5 text-xs font-semibold transition active:scale-95"
                style={{
                  backgroundColor: 'var(--hero-sec-bg)',
                  color: 'var(--hero-sec-fg)',
                }}
                title="推迟 15 分钟"
              >
                <FastForward className="h-3.5 w-3.5" />
                +15m
              </button>
            </div>
          </>
        ) : (
          <div className="mt-3 py-1">
            <h2 className="text-lg font-bold text-[var(--hero-text)]">今天的安排都完成啦</h2>
            <p className="mt-1 text-xs text-[var(--hero-muted)]">
              争取 {plan.targetBedTime} 前放下手机休息，明天继续保持舒服的节奏。
            </p>
          </div>
        )}

        <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-3 text-[11px] text-[var(--hero-muted)]">
          <span>咖啡因截止 {plan.caffeineCutoffTime}</span>
          <span>目标入睡 {plan.targetBedTime}</span>
        </div>
      </div>
    </div>
  );
}
