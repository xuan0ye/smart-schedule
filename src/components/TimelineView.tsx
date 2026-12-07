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
      {/* Liquid Glass Schedule Toolbar */}
      <div className="flex items-center justify-between gap-2 px-0.5 pt-1">
        <button
          type="button"
          onClick={() => setShowSummary((v) => !v)}
          className="liquid-chip inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-left"
        >
          <span className="text-xs font-bold text-[var(--text)]">今日时间轴</span>
          <span className="text-[10px] font-semibold text-[var(--accent-text)]">
            · {plan.energySummary}
          </span>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            onClick={onReschedule}
            disabled={isRescheduling || pendingOrActive.length === 0}
            className="liquid-btn inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-semibold disabled:opacity-45"
          >
            <RefreshCw className={`h-3 w-3 ${isRescheduling ? 'animate-spin' : ''}`} />
            {isRescheduling
              ? '重排中'
              : overdueCount > 0
                ? `重排(${overdueCount})`
                : `${hasAIKey ? 'AI ' : ''}重排`}
          </button>
          <button
            onClick={onAddNew}
            className="liquid-btn-primary inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-semibold"
          >
            <Plus className="h-3 w-3" />
            加一项
          </button>
          <button
            onClick={onRegenerate}
            disabled={isGenerating}
            className="liquid-btn inline-flex h-7.5 w-7.5 items-center justify-center rounded-full text-[var(--text-secondary)] disabled:opacity-45"
            title="重新生成今天日程"
            aria-label="重新生成今天日程"
          >
            <RotateCcw className={`h-3 w-3 ${isGenerating ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {showSummary && (
        <div className="liquid-card rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
          {plan.aiSummary}
        </div>
      )}

      {/* Liquid Glass Timeline Rows */}
      <div className="space-y-2.5">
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
                      <span className="font-mono text-xs font-semibold text-[var(--text-secondary)]">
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
                      {item.startTime} – {item.endTime}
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
