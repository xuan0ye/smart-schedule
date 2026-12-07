import { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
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
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showSummary, setShowSummary] = useState(false);

  if (!plan) return null;

  const pendingOrActive = plan.items.filter(
    (i) => i.status === 'pending' || i.status === 'in_progress'
  );
  const overdueCount = pendingOrActive.filter(
    (i) => timeToMinutes(i.endTime) <= nowMinutes
  ).length;

  return (
    <div className="space-y-3">
      {/* Compact, low-pressure action bar */}
      <div className="rounded-2xl border border-slate-200/70 bg-white p-3 shadow-2xs">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowSummary((v) => !v)}
            className="inline-flex items-center gap-1.5 text-left"
          >
            <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
              <Sparkles className="h-3 w-3" />
              {plan.energySummary}
            </span>
            <span className="text-[11px] text-slate-400">
              {showSummary ? '收起建议' : '看今日建议'}
            </span>
          </button>
          <span className="text-[11px] text-slate-400">起床 {plan.wakeTime}</span>
        </div>

        {showSummary && (
          <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">
            {plan.aiSummary}
          </p>
        )}

        <div className="mt-2.5 flex items-center gap-2">
          <button
            onClick={onReschedule}
            disabled={isRescheduling || pendingOrActive.length === 0}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white transition active:scale-95 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRescheduling ? 'animate-spin' : ''}`} />
            {isRescheduling
              ? '正在重排...'
              : overdueCount > 0
                ? `${hasAIKey ? 'AI ' : ''}重排剩余 (${overdueCount}项待补)`
                : `${hasAIKey ? 'AI ' : ''}重排剩余时间`}
          </button>
          <button
            onClick={onAddNew}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition active:scale-95"
          >
            <Plus className="h-3.5 w-3.5" />
            加事项
          </button>
          <button
            onClick={onRegenerate}
            disabled={isGenerating}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition active:scale-95 disabled:opacity-50"
            title="重新生成今天日程"
            aria-label="重新生成今天日程"
          >
            <RotateCcw className={`h-3.5 w-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Breathable Timeline List (Tap any card to expand details & actions) */}
      <div className="space-y-2">
        {plan.items.map((item) => {
          const meta = CATEGORY_META[item.category];
          const startMin = timeToMinutes(item.startTime);
          const endMin = timeToMinutes(item.endTime);
          const isNow =
            item.status === 'in_progress' ||
            (item.status === 'pending' && nowMinutes >= startMin && nowMinutes < endMin);
          const isOverdue =
            (item.status === 'pending' || item.status === 'in_progress') && nowMinutes >= endMin;
          const isDone = item.status === 'done';
          const isSkipped = item.status === 'skipped';
          const expanded = expandedId === item.id;

          return (
            <div
              key={item.id}
              className={`rounded-2xl border transition-all ${
                isNow
                  ? 'border-blue-400 bg-blue-50/35 shadow-xs ring-1 ring-blue-100'
                  : isOverdue
                    ? 'border-amber-300 bg-amber-50/45'
                    : isDone
                      ? 'border-slate-200/50 bg-white/65 opacity-65'
                      : isSkipped
                        ? 'border-dashed border-slate-200 bg-slate-50/60 opacity-55'
                        : 'border-slate-200/75 bg-white'
              }`}
            >
              <div className="flex items-center gap-3 px-3.5 py-3">
                {/* Check Circle */}
                <button
                  type="button"
                  onClick={() => onToggleDone(item.id)}
                  aria-label={isDone ? '取消完成' : '标记完成'}
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition active:scale-90 ${
                    isDone
                      ? 'border-emerald-500 bg-emerald-500 text-white'
                      : isOverdue
                        ? 'border-amber-500 bg-white text-transparent'
                        : isNow
                          ? 'border-blue-500 bg-white text-transparent'
                          : 'border-slate-300 bg-white text-transparent'
                  }`}
                >
                  <Check className="h-3.5 w-3.5 stroke-[3]" />
                </button>

                {/* Tappable Main Row */}
                <button
                  type="button"
                  onClick={() => setExpandedId(expanded ? null : item.id)}
                  className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-bold text-slate-700">
                        {item.startTime}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {formatDuration(item.durationMinutes)}
                      </span>
                      {item.isFixed && <Lock className="h-3 w-3 text-slate-400" />}
                      {isNow && (
                        <span className="rounded-md bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          此刻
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
                    </div>
                    <h3
                      className={`mt-0.5 truncate text-sm font-bold ${
                        isDone || isSkipped ? 'text-slate-400 line-through' : 'text-slate-900'
                      }`}
                    >
                      <span className="mr-1">{meta.emoji}</span>
                      {item.title}
                    </h3>
                  </div>

                  {expanded ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-slate-300" />
                  )}
                </button>
              </div>

              {/* Expanded Details & Actions */}
              {expanded && (
                <div className="border-t border-slate-100 px-3.5 pb-3 pt-2.5">
                  <p className="text-xs leading-relaxed text-slate-500">
                    <span className="font-mono font-semibold text-slate-600">
                      {item.startTime} - {item.endTime}
                    </span>
                    {' · '}
                    {item.reason}
                  </p>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!isDone && !isSkipped && (
                        <>
                          {item.status !== 'in_progress' && (
                            <button
                              type="button"
                              onClick={() => onStart(item.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700"
                            >
                              <Play className="h-3 w-3" />
                              开始
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onSnooze(item.id, 15)}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700"
                          >
                            <FastForward className="h-3 w-3" />
                            +15分
                          </button>
                          <button
                            type="button"
                            onClick={() => onSkip(item.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-500"
                          >
                            <SkipForward className="h-3 w-3" />
                            跳过
                          </button>
                        </>
                      )}
                      {isSkipped && (
                        <button
                          type="button"
                          onClick={() => onToggleDone(item.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600"
                        >
                          <Clock className="h-3 w-3" />
                          恢复
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onEdit(item)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        aria-label="编辑任务"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(item.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        aria-label="删除任务"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
