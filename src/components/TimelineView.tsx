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
  SkipForward,
  Trash2,
} from 'lucide-react';
import { canRescheduleItem, CATEGORY_META } from '../lib/circadian';
import { formatCircadianClock, formatDuration, isPostMidnightTime, sortScheduleItems, toPlanRange } from '../lib/time';
import type { DayPlan, ScheduleItem } from '../types/schedule';

interface TimelineViewProps {
  plan?: DayPlan;
  nowPlanMinutes: number;
  isRescheduling: boolean;
  onToggleDone: (id: string) => void;
  onStart: (id: string) => void;
  onSkip: (id: string) => void;
  onSnooze: (id: string, minutes: number) => void;
  onEdit: (item: ScheduleItem) => void;
  onDelete: (id: string) => void;
  onAddNew: () => void;
  onReschedule: () => void;
}

export function TimelineView({
  plan,
  nowPlanMinutes,
  isRescheduling,
  onToggleDone,
  onStart,
  onSkip,
  onSnooze,
  onEdit,
  onDelete,
  onAddNew,
  onReschedule,
}: TimelineViewProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showSummary, setShowSummary] = useState(false);

  if (!plan) return null;

  const canReschedule = plan.items.some(canRescheduleItem);
  const summary = plan.generatedBy === 'circadian' && showSummary
    ? plan.aiSummary.replace(
        /今日咖啡因建议在 \d{2}:\d{2} 前结束，\d{2}:\d{2} 左右准备入睡。/,
        `今日咖啡因建议在 ${plan.caffeineCutoffTime} 前结束，${formatCircadianClock(plan.targetBedTime, plan.wakeTime)} 左右准备入睡。`,
      )
    : plan.aiSummary;

  return (
    <div className="space-y-3">
      {/* Liquid Glass Schedule Toolbar */}
      <div className="flex items-center flex-wrap justify-between gap-2 px-0.5 pt-1">
        <button
          type="button"
          onClick={() => setShowSummary((v) => !v)}
          aria-expanded={showSummary}
          className="liquid-chip inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-left"
        >
          <span className="text-xs font-bold text-[var(--text)]">今日时间轴</span>
          <span className="text-[10px] font-semibold text-[var(--accent-text)]">
            · {plan.energySummary}
          </span>
        </button>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={onReschedule}
            disabled={isRescheduling || !canReschedule}
            className="liquid-btn inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-semibold disabled:opacity-45"
          >
            <RefreshCw className={`h-3 w-3 ${isRescheduling ? 'animate-spin' : ''}`} />
            {isRescheduling ? '顺延中' : '顺延未完成'}
          </button>
          <button
            onClick={onAddNew}
            className="liquid-btn-primary inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-semibold"
          >
            <Plus className="h-3 w-3" />
            加一项
          </button>
        </div>
      </div>

      {showSummary && (
        <div className="liquid-card rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
          {summary}
        </div>
      )}

      {/* Liquid Glass Timeline Rows */}
      <div className="space-y-2.5">
        {sortScheduleItems(plan.items, plan.wakeTime).map((item) => {
          const meta = CATEGORY_META[item.category];
          const { start: startMin, end: endMin } = toPlanRange(item.startTime, item.endTime, plan.wakeTime);
          const isLate = isPostMidnightTime(item.startTime, plan.wakeTime);
          const isNow =
            nowPlanMinutes < endMin && (item.status === 'in_progress' ||
              (item.status === 'pending' && nowPlanMinutes >= startMin));
          const isOverdue =
            (item.status === 'pending' || item.status === 'in_progress') && nowPlanMinutes >= endMin;
          const isDone = item.status === 'done';
          const isSkipped = item.status === 'skipped';
          const expanded = expandedId === item.id;

          return (
            <div
              key={item.id}
              className={`liquid-card rounded-[22px] transition-all ${
                isDone || isSkipped ? 'opacity-65' : ''
              }`}
              style={{
                borderColor: isNow
                  ? 'var(--accent)'
                  : isOverdue
                    ? 'var(--warn-border)'
                    : undefined,
              }}
            >
              <div className="flex items-center gap-3 px-3.5 py-3">
                {/* Check Circle */}
                <button
                  type="button"
                  onClick={() => onToggleDone(item.id)}
                  aria-label={isDone ? '取消完成' : '标记完成'}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2"
                  style={{
                    borderColor: isDone
                      ? 'var(--success)'
                      : isOverdue
                        ? 'var(--warn-accent)'
                        : isNow
                          ? 'var(--accent)'
                          : 'var(--border-strong)',
                    backgroundColor: isDone ? 'var(--success)' : 'var(--glass-btn-bg)',
                    color: isDone ? '#FFFFFF' : 'transparent',
                  }}
                >
                  <Check className="h-3 w-3 stroke-[3]" />
                </button>

                {/* Tappable Row */}
                <button
                  type="button"
                  onClick={() => setExpandedId(expanded ? null : item.id)}
                  className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[13px] font-bold tabular-nums text-[var(--text)]">
                        {isLate && (
                          <span className="mr-1 rounded bg-[var(--surface-2)] px-1 text-[10px]">次日</span>
                        )}
                        {item.startTime}
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {formatDuration(item.durationMinutes)}
                      </span>
                      {item.isFixed && <Lock className="h-3 w-3 text-[var(--text-muted)]" />}
                      {isNow && (
                        <span
                          className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                          style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                        >
                          此刻
                        </span>
                      )}
                      {isOverdue && (
                        <span
                          className="rounded-full px-2 py-0.5 text-[10px] font-semibold text-white"
                          style={{ backgroundColor: 'var(--warn-accent)' }}
                        >
                          未打卡
                        </span>
                      )}
                      {isSkipped && (
                        <span className="liquid-chip rounded-full px-2 py-0.5 text-[10px]">
                          已跳过
                        </span>
                      )}
                    </div>

                    <h3
                      className={`mt-0.5 truncate text-sm font-semibold ${
                        isDone || isSkipped
                          ? 'text-[var(--text-muted)] line-through'
                          : 'text-[var(--text)]'
                      }`}
                    >
                      <span className="mr-1.5">{meta.emoji}</span>
                      {item.title}
                    </h3>
                  </div>

                  {expanded ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-[var(--text-muted)] opacity-65" />
                  )}
                </button>
              </div>

              {expanded && (
                <div className="border-t border-[var(--border)] px-3.5 pb-3 pt-2.5">
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    <span className="font-mono font-medium">
                      {isLate && '次日 '}{item.startTime} – {item.endTime}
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
                              className="liquid-btn inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-medium"
                            >
                              <Play className="h-3 w-3" />
                              开始
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onSnooze(item.id, 15)}
                            className="liquid-btn inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-medium"
                          >
                            <FastForward className="h-3 w-3" />
                            +15分
                          </button>
                          <button
                            type="button"
                            onClick={() => onSkip(item.id)}
                            className="liquid-chip inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-medium"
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
                          className="liquid-btn inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-medium"
                        >
                          <Clock className="h-3 w-3" />
                          恢复
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onEdit(item)}
                        className="liquid-btn flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-secondary)]"
                        aria-label="编辑任务"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(item.id)}
                        className="liquid-btn flex h-7 w-7 items-center justify-center rounded-full text-rose-500"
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
