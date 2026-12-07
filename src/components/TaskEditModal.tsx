import { useEffect, useState } from 'react';
import { Lock, X } from 'lucide-react';
import { CATEGORY_META } from '../lib/circadian';
import { minutesToTime, timeToMinutes, uid } from '../lib/time';
import type { ScheduleItem, TaskCategory } from '../types/schedule';

interface TaskEditModalProps {
  open: boolean;
  editingItem?: ScheduleItem | null;
  defaultStartTime?: string;
  onClose: () => void;
  onSave: (item: ScheduleItem) => void;
}

const CATEGORIES = Object.keys(CATEGORY_META) as TaskCategory[];

export function TaskEditModal({
  open,
  editingItem,
  defaultStartTime = '15:00',
  onClose,
  onSave,
}: TaskEditModalProps) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<TaskCategory>('custom');
  const [startTime, setStartTime] = useState(defaultStartTime);
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [priority, setPriority] = useState<1 | 2 | 3>(1);
  const [isFixed, setIsFixed] = useState(true);
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingItem) {
      setTitle(editingItem.title);
      setCategory(editingItem.category);
      setStartTime(editingItem.startTime);
      setDurationMinutes(editingItem.durationMinutes);
      setPriority(editingItem.priority);
      setIsFixed(Boolean(editingItem.isFixed));
      setReason(editingItem.reason);
    } else {
      setTitle('');
      setCategory('custom');
      setStartTime(defaultStartTime);
      setDurationMinutes(45);
      setPriority(1);
      setIsFixed(true);
      setReason('手动添加的今日事项');
    }
  }, [open, editingItem, defaultStartTime]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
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

    onSave(saved);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 p-3 backdrop-blur-[2px] sm:items-center">
      <div className="w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">
            {editingItem ? '编辑日程事项' : '添加今日临时事项'}
          </h3>
          <button
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div>
            <label className="text-xs font-semibold text-slate-700">事项名称</label>
            <input
              type="text"
              required
              placeholder="例如：实验室组会、取快递、写论文引言"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-700">开始时间</label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-mono outline-none focus:border-blue-500 focus:bg-white"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">持续时长（分钟）</label>
              <input
                type="number"
                min={5}
                max={360}
                step={5}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value) || 30)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-mono outline-none focus:border-blue-500 focus:bg-white"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">任务分类</label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {CATEGORIES.map((cat) => {
                const m = CATEGORY_META[cat];
                const active = category === cat;
                return (
                  <button
                    type="button"
                    key={cat}
                    onClick={() => setCategory(cat)}
                    className={`rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
                      active
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {m.emoji} {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <Lock className="h-3.5 w-3.5 text-blue-600" />
                锁定时间（重排时不移动）
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">适合组会、上课、约会等固定时间事件</p>
            </div>
            <input
              type="checkbox"
              checked={isFixed}
              onChange={(e) => setIsFixed(e.target.checked)}
              className="h-5 w-5 accent-blue-600"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            {([1, 2, 3] as const).map((p) => (
              <button
                type="button"
                key={p}
                onClick={() => setPriority(p)}
                className={`rounded-xl py-2 text-xs font-semibold transition ${
                  priority === p
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {p === 1 ? '高优必做' : p === 2 ? '中优推荐' : '弹性可选'}
              </button>
            ))}
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">备注 / 提示</label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="可选：写下具体要做的事，避免忘记细节"
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-blue-500 focus:bg-white"
            />
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-2xl border border-slate-200 py-2.5 text-xs font-semibold text-slate-600"
            >
              取消
            </button>
            <button
              type="submit"
              className="flex-1 rounded-2xl bg-blue-600 py-2.5 text-xs font-semibold text-white shadow-sm active:scale-95"
            >
              保存事项
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
