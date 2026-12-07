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
  morning_early: '刚起床 / 晨间',
  morning_peak: '上午黄金专注',
  midday: '午间恢复',
  afternoon: '下午时段',
  evening: '傍晚时段',
  night: '晚间睡前',
  flexible: '弹性灵活',
};

const CATEGORIES = Object.keys(CATEGORY_META) as TaskCategory[];

export function HabitsPanel({ habits, onChangeHabits }: HabitsPanelProps) {
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<TaskCategory>('study');
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [preferredWindow, setPreferredWindow] = useState<PreferredWindow>('afternoon');
  const [priority, setPriority] = useState<1 | 2 | 3>(1);
  const [description, setDescription] = useState('');

  const handleToggle = (id: string) => {
    onChangeHabits(habits.map((h) => (h.id === id ? { ...h, enabled: !h.enabled } : h)));
  };

  const handleUpdateDuration = (id: string, delta: number) => {
    onChangeHabits(
      habits.map((h) =>
        h.id === id ? { ...h, durationMinutes: Math.max(10, Math.min(240, h.durationMinutes + delta)) } : h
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
      description: description.trim() || '自定义日常习惯，由 AI 每天自动编排进合适时段',
      caffeineSafe: category === 'caffeine' || category === 'tea',
      reminderFollowUpMin: 10,
    };
    onChangeHabits([...habits, next]);
    setTitle('');
    setDescription('');
    setShowAdd(false);
  };

  return (
    <div className="space-y-3.5">
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">我的每日习惯模板池</h2>
            <p className="mt-0.5 text-[11px] text-slate-500">
              AI 每天排程都会自动带上已开启的事项（如咖啡、下午茶、科研、六级单词、运动）
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChangeHabits(DEFAULT_HABITS)}
              className="rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-slate-50"
              title="恢复默认习惯"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShowAdd((v) => !v)}
              className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white active:scale-95"
            >
              <Plus className="h-3.5 w-3.5" />
              新增习惯
            </button>
          </div>
        </div>

        {showAdd && (
          <form onSubmit={handleAdd} className="mt-4 space-y-3 rounded-2xl bg-slate-50 p-3.5">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="习惯名称，例如：六级真题阅读一篇 / 饭后散步"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-blue-500"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as TaskCategory)}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs outline-none"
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
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs outline-none"
              >
                {(Object.keys(WINDOW_LABELS) as PreferredWindow[]).map((w) => (
                  <option key={w} value={w}>
                    {WINDOW_LABELS[w]}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs">
                <span className="text-slate-500">时长(分)</span>
                <input
                  type="number"
                  min={10}
                  max={240}
                  step={5}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value) || 30)}
                  className="w-16 text-right font-mono font-bold outline-none"
                />
              </div>
              <select
                value={priority}
                onChange={(e) => setPriority(Number(e.target.value) as 1 | 2 | 3)}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs outline-none"
              >
                <option value={1}>P1 高优必做</option>
                <option value={2}>P2 中优推荐</option>
                <option value={3}>P3 弹性可选</option>
              </select>
            </div>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="简短说明（可选，会传给 AI 作为排程参考）"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-blue-500"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="flex-1 rounded-xl border border-slate-200 bg-white py-2 text-xs font-medium text-slate-600"
              >
                取消
              </button>
              <button
                type="submit"
                className="flex-1 rounded-xl bg-slate-900 py-2 text-xs font-semibold text-white"
              >
                添加到日常池
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Habit List */}
      <div className="space-y-2.5">
        {habits.map((habit) => {
          const meta = CATEGORY_META[habit.category];
          return (
            <div
              key={habit.id}
              className={`rounded-2xl border p-3.5 transition ${
                habit.enabled
                  ? 'border-slate-200/80 bg-white shadow-2xs'
                  : 'border-slate-200/60 bg-slate-50/80 opacity-65'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${meta.badgeBg} ${meta.badgeText}`}
                    >
                      {meta.emoji} {meta.label}
                    </span>
                    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                      {WINDOW_LABELS[habit.preferredWindow]}
                    </span>
                    {habit.priority === 1 && (
                      <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                        必做
                      </span>
                    )}
                  </div>
                  <h3 className="mt-1 text-sm font-bold text-slate-900">{habit.title}</h3>
                  <p className="mt-0.5 text-xs text-slate-500">{habit.description}</p>
                </div>

                <label className="relative inline-flex cursor-pointer items-center">
                  <input
                    type="checkbox"
                    checked={habit.enabled}
                    onChange={() => handleToggle(habit.id)}
                    className="peer sr-only"
                  />
                  <div className="h-6 w-11 rounded-full bg-slate-200 transition peer-checked:bg-blue-600 after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow-xs after:transition-all peer-checked:after:translate-x-5" />
                </label>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-500">单次时长</span>
                  <button
                    type="button"
                    onClick={() => handleUpdateDuration(habit.id, -5)}
                    className="h-6 w-6 rounded-lg bg-slate-100 text-xs font-bold text-slate-700"
                  >
                    -
                  </button>
                  <span className="w-12 text-center font-mono text-xs font-bold text-slate-800">
                    {habit.durationMinutes}分
                  </span>
                  <button
                    type="button"
                    onClick={() => handleUpdateDuration(habit.id, 5)}
                    className="h-6 w-6 rounded-lg bg-slate-100 text-xs font-bold text-slate-700"
                  >
                    +
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleDelete(habit.id)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  aria-label="删除习惯"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
