import { useState } from 'react';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import { CATEGORY_META } from '../lib/circadian';
import { DEFAULT_HABITS } from '../lib/storage';
import { uid } from '../lib/time';
import type { HabitTemplate, PreferredWindow, TaskCategory } from '../types/schedule';

interface HabitsPanelProps {
  habits: HabitTemplate[];
  onChangeHabits: (habits: HabitTemplate[]) => void;
}

const WINDOW_LABELS: Record<PreferredWindow, string> = {
  morning_early: '刚起床',
  morning_peak: '上午高峰',
  midday: '午间',
  afternoon: '下午',
  evening: '傍晚',
  night: '晚间',
  flexible: '弹性',
};

const CATEGORIES = Object.keys(CATEGORY_META) as TaskCategory[];

export function HabitsPanel({ habits, onChangeHabits }: HabitsPanelProps) {
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<TaskCategory>('study');
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [preferredWindow, setPreferredWindow] = useState<PreferredWindow>('afternoon');
  const [priority, setPriority] = useState<1 | 2 | 3>(1);

  const handleToggle = (id: string) => {
    onChangeHabits(habits.map((h) => (h.id === id ? { ...h, enabled: !h.enabled } : h)));
  };

  const handleUpdateDuration = (id: string, delta: number) => {
    onChangeHabits(
      habits.map((h) =>
        h.id === id
          ? { ...h, durationMinutes: Math.max(10, Math.min(240, h.durationMinutes + delta)) }
          : h
      )
    );
  };

  const handleDelete = (id: string) => {
    onChangeHabits(habits.filter((h) => h.id !== id));
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const next: HabitTemplate = {
      id: uid('habit'),
      title: title.trim(),
      category,
      durationMinutes: Math.max(10, durationMinutes),
      preferredWindow,
      priority,
      enabled: true,
      description: '自定义日常习惯',
      caffeineSafe: category === 'caffeine' || category === 'tea',
      reminderFollowUpMin: 10,
    };
    onChangeHabits([...habits, next]);
    setTitle('');
    setShowAdd(false);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--text-secondary)]">开关或调整单次时长</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChangeHabits(DEFAULT_HABITS)}
            className="rounded-xl border border-[var(--border)] p-1.5 text-[var(--text-muted)]"
            title="恢复默认"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            <Plus className="h-3.5 w-3.5" />
            新增
          </button>
        </div>
      </div>

      {showAdd && (
        <form onSubmit={handleAdd} className="space-y-2.5 rounded-2xl bg-[var(--surface-2)] p-3">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="习惯名称，如：饭后散步 / 阅读 20 分钟"
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text)] outline-none"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as TaskCategory)}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-xs text-[var(--text)] outline-none"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_META[c].emoji} {CATEGORY_META[c].label}
                </option>
              ))}
            </select>
            <select
              value={preferredWindow}
              onChange={(e) => setPreferredWindow(e.target.value as PreferredWindow)}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-xs text-[var(--text)] outline-none"
            >
              {(Object.keys(WINDOW_LABELS) as PreferredWindow[]).map((w) => (
                <option key={w} value={w}>
                  {WINDOW_LABELS[w]}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--text)]">
              <span className="text-[var(--text-muted)]">时长(分)</span>
              <input
                type="number"
                min={10}
                max={240}
                step={5}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value) || 30)}
                className="w-14 bg-transparent text-right font-mono font-bold outline-none"
              />
            </div>
            <select
              value={priority}
              onChange={(e) => setPriority(Number(e.target.value) as 1 | 2 | 3)}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-xs text-[var(--text)] outline-none"
            >
              <option value={1}>必做</option>
              <option value={2}>推荐</option>
              <option value={3}>可选</option>
            </select>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="flex-1 rounded-xl border border-[var(--border)] py-1.5 text-xs text-[var(--text-secondary)]"
            >
              取消
            </button>
            <button
              type="submit"
              className="flex-1 rounded-xl py-1.5 text-xs font-semibold"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              添加
            </button>
          </div>
        </form>
      )}

      <div className="space-y-2">
        {habits.map((habit) => (
          <div
            key={habit.id}
            className={`rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-3 transition ${
              habit.enabled ? '' : 'opacity-55'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-[var(--text)]">
                  <span className="mr-1">{CATEGORY_META[habit.category].emoji}</span>
                  {habit.title}
                </p>
                <p className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                  {WINDOW_LABELS[habit.preferredWindow]} · {habit.durationMinutes}分钟
                </p>
              </div>
              <input
                type="checkbox"
                checked={habit.enabled}
                onChange={() => handleToggle(habit.id)}
                className="h-4.5 w-4.5 accent-[var(--accent)]"
              />
            </div>
            <div className="mt-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleUpdateDuration(habit.id, -5)}
                  className="h-6 w-6 rounded-lg bg-[var(--surface)] text-xs font-bold text-[var(--text)]"
                >
                  -
                </button>
                <span className="w-10 text-center font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
                  {habit.durationMinutes}m
                </span>
                <button
                  type="button"
                  onClick={() => handleUpdateDuration(habit.id, 5)}
                  className="h-6 w-6 rounded-lg bg-[var(--surface)] text-xs font-bold text-[var(--text)]"
                >
                  +
                </button>
              </div>
              <button
                type="button"
                onClick={() => handleDelete(habit.id)}
                className="rounded-lg p-1 text-[var(--text-muted)] hover:text-rose-500"
                aria-label="删除习惯"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
