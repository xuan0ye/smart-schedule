import { AlertTriangle, CheckCircle2, Clock, FastForward, Play, RefreshCw, Sparkles } from 'lucide-react';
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
      <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 p-5 text-white shadow-lg shadow-blue-950/15">
        <div className="flex items-center justify-between text-xs text-blue-200/90">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Sparkles className="h-3.5 w-3.5" />
            朝夕智排 · 今日尚未开启
          </span>
          <span className="font-mono">{nowTimeStr}</span>
        </div>
        <h2 className="mt-3 text-xl font-bold tracking-tight">早安！先记录一下昨晚睡眠吧</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
          上传华为运动健康睡眠截图或一键打卡起床时间，AI 立刻帮你安排好今天几点喝咖啡、喝茶、做科研、背六级单词与运动。
        </p>
        <button
          onClick={onGoSleepTab}
          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-blue-500 px-4 py-3 text-sm font-semibold text-white shadow-md transition active:scale-[0.98] hover:bg-blue-400"
        >
          <Sparkles className="h-4 w-4" />
          导入华为手环睡眠 & 生成今日计划
        </button>
      </div>
    );
  }

  const activeItems = plan.items.filter((i) => i.status !== 'skipped');
  const doneCount = activeItems.filter((i) => i.status === 'done').length;
  const totalCount = activeItems.length;
  const progressPct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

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
      const remain = endMin - nowMinutes;
      timeBadge = `进行中 · 还剩 ${formatDuration(remain)}`;
      taskProgress = Math.min(100, Math.max(5, Math.round(((nowMinutes - startMin) / Math.max(1, endMin - startMin)) * 100)));
    } else if (nowMinutes < startMin) {
      timeBadge = `${formatDuration(startMin - nowMinutes)}后开始`;
    } else {
      timeBadge = `已超时 ${formatDuration(nowMinutes - endMin)}`;
    }
  }

  return (
    <div className="space-y-3">
      {/* Overdue Alert Banner */}
      {overdueItems.length > 0 && (
        <div className="rounded-2xl border border-amber-300/80 bg-amber-50 p-3.5 shadow-sm">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-amber-200/80 text-amber-800">
              <AlertTriangle className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-amber-900">
                  漏做提醒 · {overdueItems.length} 项任务已过时间未打卡
                </p>
              </div>
              <p className="mt-0.5 truncate text-xs text-amber-800/90">
                优先关注：{overdueItems.map((i) => i.title).slice(0, 2).join('、')}
                {overdueItems.length > 2 ? ` 等 ${overdueItems.length} 项` : ''}
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                  onClick={() => onComplete(overdueItems[0].id)}
                  className="inline-flex items-center gap-1 rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white transition active:scale-95"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  完成「{overdueItems[0].title.slice(0, 8)}」
                </button>
                <button
                  onClick={onReschedule}
                  disabled={isRescheduling}
                  className="inline-flex items-center gap-1 rounded-xl border border-amber-400/70 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 transition active:scale-95 disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isRescheduling ? 'animate-spin' : ''}`} />
                  {isRescheduling ? '重排中...' : '一键顺延/重排剩余'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Hero Now Card */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-[#172554] to-slate-900 p-5 text-white shadow-xl shadow-slate-900/15">
        <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-blue-500/20 blur-2xl" />
        <div className="relative">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-blue-100 backdrop-blur">
              <span className={`h-1.5 w-1.5 rounded-full ${isCurrentActive ? 'animate-pulse bg-emerald-400' : 'bg-sky-300'}`} />
              {isCurrentActive ? '此刻焦点' : focusItem ? '下一项安排' : '今日全达成'}
            </span>
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <span className="font-mono font-semibold text-white">{nowTimeStr}</span>
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px]">
                {doneCount}/{totalCount} ({progressPct}%)
              </span>
            </div>
          </div>

          {focusItem ? (
            <>
              <div className="mt-3.5 flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-xs text-blue-200">
                    <span>{meta?.emoji}</span>
                    <span>{meta?.label}</span>
                    <span>·</span>
                    <span className="font-mono">
                      {focusItem.startTime} - {focusItem.endTime}
                    </span>
                  </div>
                  <h2 className="mt-1 text-xl font-bold leading-snug tracking-tight text-white">
                    {focusItem.title}
                  </h2>
                </div>
                <span className="shrink-0 rounded-xl bg-blue-500/25 px-2.5 py-1 text-[11px] font-semibold text-blue-100 ring-1 ring-blue-400/30">
                  {timeBadge}
                </span>
              </div>

              <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-300">
                {focusItem.reason}
              </p>

              {isCurrentActive && (
                <div className="mt-3">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-500"
                      style={{ width: `${taskProgress}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="mt-4 flex items-center gap-2">
                <button
                  onClick={() => onComplete(focusItem.id)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm transition active:scale-95 hover:bg-emerald-400"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  完成打卡
                </button>
                {focusItem.status === 'pending' && (
                  <button
                    onClick={() => onStart(focusItem.id)}
                    className="inline-flex items-center justify-center gap-1 rounded-2xl bg-white/15 px-3 py-2.5 text-xs font-semibold text-white transition active:scale-95 hover:bg-white/25"
                  >
                    <Play className="h-3.5 w-3.5" />
                    开始
                  </button>
                )}
                <button
                  onClick={() => onSnooze(focusItem.id, 15)}
                  className="inline-flex items-center justify-center gap-1 rounded-2xl bg-white/10 px-3 py-2.5 text-xs font-semibold text-slate-200 transition active:scale-95 hover:bg-white/20"
                  title="推迟 15 分钟"
                >
                  <FastForward className="h-3.5 w-3.5" />
                  +15m
                </button>
              </div>
            </>
          ) : (
            <div className="mt-3 py-2">
              <h2 className="text-xl font-bold text-white">今天安排已全部搞定 🎉</h2>
              <p className="mt-1 text-xs text-slate-300">
                记得按时放下手机、戴好华为手环，争取在 {plan.targetBedTime} 前入睡，明天继续保持好节律！
              </p>
            </div>
          )}

          {/* Subtle footer rhythm strip */}
          <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3 text-[11px] text-slate-300">
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3 text-amber-300" />
              咖啡因截止 {plan.caffeineCutoffTime}
            </span>
            <span>目标入睡 {plan.targetBedTime}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
