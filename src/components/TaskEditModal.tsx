import { useState } from 'react';
import { Lock, X } from 'lucide-react';
import { CATEGORY_META } from '../lib/circadian';
import { dateDaysFrom, isPostMidnightTime, minutesToTime, timeToMinutes, uid } from '../lib/time';
import { parseVoiceCommand, type VoiceTask } from '../lib/voiceInput';
import { HoldToSpeakButton } from './HoldToSpeakButton';
import type { ScheduleItem, TaskCategory } from '../types/schedule';

interface TaskEditModalProps {
  today: string;
  nowMinutes: number;
  wakeTimeForDate: (date: string) => string | undefined;
  voiceDraft?: VoiceTask | null;
  editingItem?: ScheduleItem | null;
  defaultStartTime?: string;
  onClose: () => void;
  onSave: (item: ScheduleItem, date: string) => void;
}

const CATEGORIES = Object.keys(CATEGORY_META) as TaskCategory[];

export function TaskEditModal({
  today,
  nowMinutes,
  wakeTimeForDate,
  voiceDraft,
  editingItem,
  defaultStartTime = '15:00',
  onClose,
  onSave,
}: TaskEditModalProps) {
  const [title, setTitle] = useState(editingItem?.title ?? voiceDraft?.title ?? '');
  const [category, setCategory] = useState<TaskCategory>(editingItem?.category ?? voiceDraft?.category ?? 'custom');
  const [startTime, setStartTime] = useState(editingItem?.startTime ?? voiceDraft?.startTime ?? defaultStartTime);
  const [durationMinutes, setDurationMinutes] = useState(editingItem?.durationMinutes ?? voiceDraft?.durationMinutes ?? 45);
  const [priority, setPriority] = useState<1 | 2 | 3>(editingItem?.priority ?? 1);
  const [isFixed, setIsFixed] = useState(editingItem ? Boolean(editingItem.isFixed) : true);
  const [reason, setReason] = useState(editingItem?.reason ?? (voiceDraft ? '' : '手动添加的今日事项'));
  const [date, setDate] = useState(() => dateDaysFrom(today, voiceDraft?.dayOffset ?? 0));
  const [voiceMessage, setVoiceMessage] = useState(voiceDraft?.rawText ?? '');

  const handleTranscript = (text: string) => {
    const parsed = parseVoiceCommand(text, nowMinutes);
    if (parsed.kind === 'water') {
      setVoiceMessage('可在「今日」长按语音按钮记录饮水。');
      return;
    }
    if (parsed.dayOffset && editingItem) {
      setVoiceMessage('此事项属于今日。请在「今日」新建未来日期的事项。');
      return;
    }
    setTitle(parsed.title);
    setStartTime(parsed.startTime);
    setDurationMinutes(parsed.durationMinutes);
    setCategory(parsed.category);
    if (parsed.dayOffset) setDate(dateDaysFrom(today, parsed.dayOffset));
    setVoiceMessage(parsed.rawText);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !startTime) return;
    const startMin = timeToMinutes(startTime);
    const endTime = minutesToTime(startMin + Math.max(5, durationMinutes));

    const saved: ScheduleItem = editingItem
      ? {
          ...editingItem,
          title: title.trim(),
          category,
          startTime,
          endTime,
          durationMinutes: Math.max(5, durationMinutes),
          priority,
          isFixed,
          reason: reason.trim() || editingItem.reason,
        }
      : {
          id: uid('custom_task'),
          title: title.trim(),
          category,
          startTime,
          endTime,
          durationMinutes: Math.max(5, durationMinutes),
          status: 'pending',
          priority,
          energyTag: 'medium',
          reason: reason.trim() || '临时新增的今日事项',
          isFixed,
          snoozeCount: 0,
          reminderFollowUpMin: 10,
        };

    onSave(saved, date);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 backdrop-blur-[2px] sm:items-center">
      <div className="liquid-card max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto rounded-[30px] p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-[var(--text)]">
            {editingItem ? '编辑日程事项' : date === today ? '添加今日事项' : `添加 ${date} 的事项`}
          </h3>
          <button
            onClick={onClose}
            className="liquid-btn flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="task-title" className="text-xs font-semibold text-[var(--text-secondary)]">事项名称</label>
              <HoldToSpeakButton onTranscript={handleTranscript} />
            </div>
            {voiceMessage && <p role="status" className="mt-1 text-[11px] text-[var(--text-muted)]">{voiceMessage}</p>}
            <input
              id="task-title"
              type="text"
              required
              placeholder="例如：组会、取快递、写报告"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2.5 text-sm text-[var(--text)] outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[var(--text-secondary)]">开始时间</label>
              <input
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 font-mono text-sm text-[var(--text)] outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[var(--text-secondary)]">时长（分钟）</label>
              <input
                type="number"
                min={5}
                max={360}
                step={1}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value) || 30)}
                className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 font-mono text-sm text-[var(--text)] outline-none"
              />
            </div>
          </div>
          {startTime && isPostMidnightTime(startTime, wakeTimeForDate(date)) && (
            <p className="text-[11px] text-[var(--text-muted)]">属于今晚深夜（将排在今日计划最后）</p>
          )}

          <div>
            <label className="text-xs font-semibold text-[var(--text-secondary)]">分类</label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {CATEGORIES.map((cat) => {
                const m = CATEGORY_META[cat];
                const active = category === cat;
                return (
                  <button
                    type="button"
                    key={cat}
                    onClick={() => setCategory(cat)}
                    className={`rounded-full px-3 py-1.5 text-xs font-medium ${
                      active ? 'liquid-chip-active' : 'liquid-chip'
                    }`}
                  >
                    {m.emoji} {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex items-center justify-between gap-3 rounded-xl bg-[var(--surface-2)] p-3">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text)]">
                <Lock className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                锁定时间（重排时不移动）
              </div>
              <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">适合会议、上课等固定时间</p>
            </div>
            <input
              type="checkbox"
              checked={isFixed}
              onChange={(e) => setIsFixed(e.target.checked)}
              className="h-4.5 w-4.5 accent-[var(--accent)]"
            />
          </label>

          <div className="grid grid-cols-3 gap-2">
            {([1, 2, 3] as const).map((p) => (
              <button
                type="button"
                key={p}
                onClick={() => setPriority(p)}
                className={`rounded-full py-2 text-xs font-semibold ${
                  priority === p ? 'liquid-chip-active' : 'liquid-chip'
                }`}
              >
                {p === 1 ? '高优必做' : p === 2 ? '中优推荐' : '弹性可选'}
              </button>
            ))}
          </div>

          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="备注（可选）"
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--text)] outline-none"
          />

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="liquid-btn flex-1 rounded-full py-2.5 text-xs font-semibold"
            >
              取消
            </button>
            <button
              type="submit"
              className="liquid-btn-primary flex-1 rounded-full py-2.5 text-xs font-semibold"
            >
              保存
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
