import {
  Check,
  Clock,
  FastForward,
  Lock,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  SkipForward,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { CATEGORY_META } from '../lib/circadian';
import { formatDuration, timeToMinutes } from '../lib/time';
import type { DayPlan, ScheduleItem } from '../types/schedule';

interface TimelineViewProps {
  plan?: DayPlan;
  nowMinutes: number;
  hasAIKey: boolean;
  isGenerating: boolean;
  isRescheduling: boolean;
  onToggleDone: (id: string) => void;
  onStart: (id: string) => void;
  onSkip: (id: string) => void;
  onSnooze: (id: string, minutes: number) => void;
  onEdit: (item: ScheduleItem) => void;
  onDelete: (id: string) => void;
  onAddNew: () => void;
  onReschedule: () => void;
  onRegenerate: () => void;
}

export function TimelineView({
  plan,
  nowMinutes,
  hasAIKey,
  isGenerating,
  isRescheduling,
  onToggleDone,
  onStart,
  onSkip,
  onSnooze,
  onEdit,
  onDelete,
  onAddNew,
  onReschedule,
  onRegenerate,
}: TimelineViewProps) {
  if (!plan) return null;

  const pendingOrActive = plan.items.filter((i) => i.status === 'pending' || i.status === 'in_progress');
  const overdueCount = pendingOrActive.filter((i) => timeToMinutes(i.endTime) <= nowMinutes).length;

  return (
    <div className="space-y-3.5">
      {/* AI Summary & Action Toolbar */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
              <Sparkles className="h-3 w-3" />
              {plan.generatedBy === 'ai' ? 'AI 定制排程' : '科学节律排程'}
            </span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
              {plan.energySummary}
            </span>
          </div>
          <span className="text-[11px] text-slate-400">起床 {plan.wakeTime}</span>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-slate-600">{plan.aiSummary}</p>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            onClick={onReschedule}
            disabled={isRescheduling || pendingOrActive.length === 0}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white shadow-xs transition active:scale-95 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRescheduling ? 'animate-spin' : ''}`} />
            {isRescheduling
              ? '正在重排...'
              : overdueCount > 0
                ? `${hasAIKey ? 'AI ' : ''}重排剩余 (${overdueCount}项待补)`
                : `${hasAIKey ? 'AI ' : ''}动态重排剩余`}
          </button>
          <button
            onClick={onAddNew}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition active:scale-95 hover:bg-slate-100"
          >
            <Plus className="h-3.5 w-3.5" />
            加事项
          </button>
          <button
            onClick={onRegenerate}
            disabled={isGenerating}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-600 transition active:scale-95 hover:bg-slate-50 disabled:opacity-50"
            title="按今日睡眠重新生成整天日程"
          >
            <RotateCcw className={`h-3.5 w-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
            重排全天
          </button>
        </div>
      </div>

      {/* Timeline List */}
      <div className="space-y-2.5">
        {plan.items.map((item) => {
          const meta = CATEGORY_META[item.category];
          const startMin = timeToMinutes(item.startTime);
          const endMin = timeToMinutes(item.endTime);
          const isNow =
            (item.status === 'in_progress' ||
              (item.status === 'pending' && nowMinutes >= startMin && nowMinutes < endMin));
          const isOverdue =
            (item.status === 'pending' || item.status === 'in_progress') && nowMinutes >= endMin;
          const isDone = item.status === 'done';
          const isSkipped = item.status === 'skipped';

          return (
            <div
              key={item.id}
              className={`group relative rounded-2xl border p-3.5 transition-all ${
                isNow
                  ? 'border-blue-400 bg-blue-50/40 shadow-sm ring-2 ring-blue-100'
                  : isOverdue
                    ? 'border-amber-300 bg-amber-50/50'
                    : isDone
                      ? 'border-slate-200/60 bg-white/70 opacity-75'
                      : isSkipped
                        ? 'border-dashed border-slate-200 bg-slate-50/70 opacity-60'
                        : 'border-slate-200/80 bg-white shadow-2xs'
              }`}
            >
              <div className="flex items-start gap-3">
                {/* Check button */}
                <button
                  onClick={() => onToggleDone(item.id)}
                  aria-label={isDone ? '取消完成' : '标记完成'}
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition active:scale-90 ${
                    isDone
                      ? 'border-emerald-500 bg-emerald-500 text-white'
                      : isOverdue
                        ? 'border-amber-500 bg-white text-transparent hover:bg-amber-100'
                        : isNow
                          ? 'border-blue-500 bg-white text-transparent hover:bg-blue-50'
                          : 'border-slate-300 bg-white text-transparent hover:border-blue-400'
                  }`}
                >
                  <Check className="h-3.5 w-3.5 stroke-[3]" />
                </button>

                {/* Main Content */}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-bold text-slate-800">
                        {item.startTime}
                      </span>
                      <span className="text-[11px] text-slate-400">- {item.endTime}</span>
                      <span className="text-[11px] text-slate-400">
                        ({formatDuration(item.durationMinutes)})
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      {item.isFixed && (
                        <span className="inline-flex items-center gap-0.5 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                          <Lock className="h-2.5 w-2.5" />
                          固定
                        </span>
                      )}
                      {isNow && (
                        <span className="rounded-md bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          进行中
                        </span>
                      )}
                      {isOverdue && (
                        <span className="rounded-md bg-amber-500 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          未打卡
                        </span>
                      )}
                      {isSkipped && (
                        <span className="rounded-md bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                          已跳过
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${meta.badgeBg} ${meta.badgeText}`}
                      >
                        {meta.emoji} {meta.label}
                      </span>
                    </div>
                  </div>

                  <h3
                    className={`mt-1 text-[15px] font-bold leading-snug ${
                      isDone || isSkipped ? 'text-slate-400 line-through' : 'text-slate-900'
                    }`}
                  >
                    {item.title}
                  </h3>

                  <p className="mt-1 text-xs leading-relaxed text-slate-500">{item.reason}</p>

                  {/* Action Row */}
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!isDone && !isSkipped && (
                        <>
                          {item.status !== 'in_progress' && (
                            <button
                              onClick={() => onStart(item.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 transition active:scale-95 hover:bg-blue-50 hover:text-blue-700"
                            >
                              <Play className="h-3 w-3" />
                              开始
                            </button>
                          )}
                          <button
                            onClick={() => onSnooze(item.id, 15)}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 transition active:scale-95 hover:bg-amber-50 hover:text-amber-700"
                          >
                            <FastForward className="h-3 w-3" />
                            +15分
                          </button>
                          <button
                            onClick={() => onSkip(item.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-500 transition active:scale-95 hover:bg-slate-200"
                          >
                            <SkipForward className="h-3 w-3" />
                            跳过
                          </button>
                        </>
                      )}
                      {isSkipped && (
                        <button
                          onClick={() => onToggleDone(item.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-600"
                        >
                          <Clock className="h-3 w-3" />
                          恢复任务
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => onEdit(item)}
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                        aria-label="编辑任务"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => onDelete(item.id)}
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                        aria-label="删除任务"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
