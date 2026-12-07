import { AlertCircle, Check, FastForward, Pencil, Play, RefreshCw } from 'lucide-react';
import { CATEGORY_META } from '../lib/circadian';
import { formatCircadianClock, formatDuration, isPostMidnightTime, sortScheduleItems, toPlanMinutes, toPlanRange } from '../lib/time';
import type { WeatherScene } from '../lib/weather';
import type { DayPlan } from '../types/schedule';
import { WEATHER_CARD_BG, WeatherAtmosphere } from './WeatherAtmosphere';

const heroPill = 'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';
const primaryPill = `${heroPill} border border-white/30 bg-emerald-500/85 bg-linear-to-b from-emerald-950/50 to-emerald-950/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_8px_20px_-6px_rgba(16,185,129,0.55)]`;
const secondaryPill = `${heroPill} border border-white/25 bg-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]`;

interface NowFocusCardProps {
  weatherScene: WeatherScene;
  weatherBadgeText: string;
  onOpenWeatherSheet: () => void;
  plan?: DayPlan;
  targetBedTime: string;
  caffeineCutoffTime: string;
  onOpenBedtimeSheet: () => void;
  unfinishedCount: number;
  onOpenWindDown: () => void;
  nowPlanMinutes: number;
  nowTimeStr: string;
  isRescheduling: boolean;
  onComplete: (id: string) => void;
  onStart: (id: string) => void;
  onSnooze: (id: string, minutes: number) => void;
  onReschedule: () => void;
  onGoSleepTab: () => void;
}

export function NowFocusCard({
  weatherScene,
  weatherBadgeText,
  onOpenWeatherSheet,
  plan,
  targetBedTime,
  caffeineCutoffTime,
  onOpenBedtimeSheet,
  unfinishedCount,
  onOpenWindDown,
  nowPlanMinutes,
  nowTimeStr,
  isRescheduling,
  onComplete,
  onStart,
  onSnooze,
  onReschedule,
  onGoSleepTab,
}: NowFocusCardProps) {
  const wakeTime = plan?.wakeTime;
  const activeItems = sortScheduleItems(plan?.items ?? [], wakeTime)
    .filter((item) => item.status !== 'skipped')
    .map((item) => ({ item, ...toPlanRange(item.startTime, item.endTime, wakeTime) }));
  const doneCount = activeItems.filter(({ item }) => item.status === 'done').length;
  const totalCount = plan?.items.length ?? 0;
  const bedtime = targetBedTime || plan?.targetBedTime || '23:30';
  const bedtimeLabel = formatCircadianClock(bedtime, wakeTime);
  const minutesUntilBed = toPlanMinutes(bedtime, wakeTime) - nowPlanMinutes;
  const bedtimeCue = minutesUntilBed < 0 ? '已过入睡时间'
    : minutesUntilBed === 0 ? '已到入睡时间'
    : minutesUntilBed <= 120 ? `还剩 ${formatDuration(minutesUntilBed)}` : '';

  const overdueItems = activeItems.filter(({ item, end }) =>
    (item.status === 'pending' || item.status === 'in_progress') && end <= nowPlanMinutes
  );

  const currentItem = activeItems.find(({ item, end }) => item.status === 'in_progress' && nowPlanMinutes < end) ||
    activeItems.find(({ item, start, end }) =>
      item.status === 'pending' && start <= nowPlanMinutes && nowPlanMinutes < end
    );

  const nextItem = activeItems.find(({ item, start }) => item.status === 'pending' && start > nowPlanMinutes);
  const focus = currentItem || nextItem || overdueItems[0];
  const focusItem = focus?.item;
  const isCurrentActive = Boolean(currentItem);
  const meta = focusItem ? CATEGORY_META[focusItem.category] : null;

  let timeBadge = '';
  let taskProgress = 0;
  if (focus) {
    const { start: startMin, end: endMin } = focus;
    if (nowPlanMinutes >= startMin && nowPlanMinutes < endMin) {
      timeBadge = `还剩 ${formatDuration(endMin - nowPlanMinutes)}`;
      taskProgress = Math.min(
        100,
        Math.max(4, Math.round(((nowPlanMinutes - startMin) / Math.max(1, endMin - startMin)) * 100))
      );
    } else if (nowPlanMinutes < startMin) {
      timeBadge = `${formatDuration(startMin - nowPlanMinutes)}后开始`;
    } else {
      timeBadge = `已过 ${formatDuration(nowPlanMinutes - endMin)}`;
    }
  }

  return (
    <div className="space-y-2.5">
      {/* Liquid Glass Overdue Alert */}
      {overdueItems.length > 0 && (
        <div
          className="rounded-[24px] border p-3.5 backdrop-blur-xl"
          style={{
            backgroundColor: 'var(--warn-bg)',
            borderColor: 'var(--warn-border)',
            color: 'var(--warn-text)',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.45)',
          }}
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--warn-accent)' }} />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold">
                有 {overdueItems.length} 项过了时间还没打卡
              </p>
              <p className="mt-0.5 truncate text-[11px] opacity-85">
                {overdueItems.map(({ item }) => item.title).slice(0, 2).join(' · ')}
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                  onClick={() => onComplete(overdueItems[0].item.id)}
                  className="inline-flex items-center gap-1 rounded-full border border-white/30 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm"
                  style={{
                    backgroundColor: 'var(--warn-accent)',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.4)',
                  }}
                >
                  <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                  完成「{overdueItems[0].item.title.slice(0, 7)}」
                </button>
                <button
                  onClick={onReschedule}
                  disabled={isRescheduling}
                  className="liquid-btn inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold disabled:opacity-60"
                >
                  <RefreshCw className={`h-3 w-3 ${isRescheduling ? 'animate-spin' : ''}`} />
                  {isRescheduling ? '顺延中…' : '顺延未完成'}
                </button>
                <button type="button" onClick={onOpenWindDown} aria-haspopup="dialog"
                  className="liquid-btn inline-flex items-center rounded-full px-3.5 py-1.5 text-xs font-semibold">
                  🌙 移到明天
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <section
        className="relative isolate overflow-hidden rounded-[28px] border border-white/10 border-t-white/20 p-4 text-white shadow-[0_12px_32px_-14px_rgba(2,6,23,0.65)] sm:p-5"
        style={{ background: WEATHER_CARD_BG[weatherScene] }}
      >
        <WeatherAtmosphere scene={weatherScene} />
        <div className="relative z-10">
          <button
            type="button"
            onClick={onOpenWeatherSheet}
            aria-haspopup="dialog"
            aria-label={`天气设置，${weatherBadgeText}`}
            className={`${secondaryPill} max-w-[calc(100%-5rem)]`}
          >
            <span className="truncate">{weatherBadgeText}</span>
          </button>

          <div className="mt-3.5 flex flex-wrap items-center gap-x-3 gap-y-2">
            <time dateTime={nowTimeStr}
              className="text-[38px] font-black leading-none tracking-tight text-white tabular-nums drop-shadow-[0_2px_12px_rgba(0,0,0,0.45)] sm:text-[42px]">
              <span className="sr-only">当前时间 </span>{nowTimeStr}
            </time>
            <div className="flex min-w-0 flex-col items-start gap-1 rounded-2xl bg-slate-950/50 px-2.5 py-1.5 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                {focusItem && (
                  <span aria-hidden="true" className={`h-2 w-2 rounded-full ${isCurrentActive ? 'bg-emerald-300 motion-safe:animate-pulse' : 'bg-sky-200'}`} />
                )}
                {isCurrentActive ? '正在进行'
                  : focusItem ? (nextItem ? '下一项' : '已过时间')
                  : totalCount ? '今日完成' : '今日尚未排程'}
              </span>
              {(totalCount > 0 || nowPlanMinutes >= 1440) && (
                <div className="flex flex-wrap gap-1 text-[11px]">
                  {totalCount > 0 && (
                    <span className="rounded-full bg-slate-950/35 px-1.5 py-0.5 font-semibold tabular-nums">{doneCount}/{totalCount} 已完成</span>
                  )}
                  {nowPlanMinutes >= 1440 && (
                    <span className="rounded-full bg-violet-200/20 px-1.5 py-0.5 font-semibold text-violet-50">深夜节律</span>
                  )}
                </div>
              )}
            </div>
          </div>

          {focusItem ? (
            <>
              <h2 className="mt-2 break-words text-[19px] font-bold leading-snug tracking-tight">
                <span className="mr-1.5">{meta?.emoji}</span>
                {focusItem.title}
              </h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/95">
                <span className="font-mono font-medium">
                  {isPostMidnightTime(focusItem.startTime, wakeTime) && (
                    <span className="mr-1 rounded bg-white/15 px-1 text-[10px] font-semibold">次日</span>
                  )}
                  {focusItem.startTime} – {focusItem.endTime}
                </span>
                <span>·</span>
                <span className="font-semibold">{timeBadge}</span>
              </div>
              <p className="mt-2 line-clamp-2 break-words text-xs leading-relaxed text-white/95">{focusItem.reason}</p>
              {isCurrentActive && (
                <div className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-white/20">
                  <div
                    className="h-full rounded-full bg-emerald-300 motion-safe:transition-all motion-safe:duration-500"
                    style={{ width: `${taskProgress}%` }}
                  />
                </div>
              )}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onComplete(focusItem.id)}
                  className={`${primaryPill} flex-1 whitespace-nowrap`}
                >
                  <Check className="h-4 w-4 shrink-0 stroke-[2.5]" />
                  完成了
                </button>
                {focusItem.status === 'pending' && (
                  <button type="button" onClick={() => onStart(focusItem.id)} className={secondaryPill}>
                    <Play className="h-3.5 w-3.5" />
                    开始
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onSnooze(focusItem.id, 15)}
                  className={secondaryPill}
                  aria-label="推迟 15 分钟"
                >
                  <FastForward className="h-3.5 w-3.5" />
                  +15m
                </button>
              </div>
            </>
          ) : plan && plan.items.length > 0 ? (
            <div className="mt-3 py-1">
              <h2 className="text-lg font-bold">今天的安排都完成啦</h2>
              <p className="mt-1 text-xs text-white/95">
                争取 {bedtimeLabel} 前放下手机休息，明天继续保持舒服的节奏。
              </p>
            </div>
          ) : (
            <>
              <h2 className="mt-2.5 text-lg font-bold tracking-tight">先记一下昨晚的睡眠吧</h2>
              <p className="mt-1.5 text-xs leading-relaxed text-white/95">
                上传任意手表或手环睡眠截图，或随手点一下起床时间，立即生成今天的节奏安排。
              </p>
              <button type="button" onClick={onGoSleepTab} className={`${primaryPill} mt-4 w-full`}>
                去记录睡眠
              </button>
            </>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-white/20 pt-3 text-xs">
            <span className="rounded-full bg-slate-950/45 px-2 py-1 font-medium tabular-nums">咖啡因截止 {caffeineCutoffTime}</span>
            {unfinishedCount > 0 && (minutesUntilBed <= 90 || nowPlanMinutes >= 1440) && (
              <button type="button" onClick={onOpenWindDown} aria-haspopup="dialog" className={secondaryPill}>
                🌙 睡前收尾
              </button>
            )}
            <button
              type="button"
              onClick={onOpenBedtimeSheet}
              aria-haspopup="dialog"
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border bg-white/15 px-3 py-1.5 text-left font-semibold backdrop-blur-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${minutesUntilBed <= 0 ? 'border-amber-200/80' : 'border-white/25'}`}
            >
              <span aria-hidden="true">🌙</span>
              <span className="tabular-nums drop-shadow-[0_1px_4px_rgba(0,0,0,0.7)]">
                计划入睡 {bedtimeLabel}
                {bedtimeCue && <span className="ml-1.5 text-[10px]">{bedtimeCue}</span>}
              </span>
              <Pencil aria-hidden="true" className="h-3 w-3 shrink-0" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
