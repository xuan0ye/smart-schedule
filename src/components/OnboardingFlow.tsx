import { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Moon, Sun, Watch } from 'lucide-react';
import { ROLE_PRESETS } from '../lib/storage';
import type { SurveyPreferences, UserRolePreset } from '../types/schedule';

interface OnboardingFlowProps {
  initial?: SurveyPreferences | null;
  onComplete: (prefs: SurveyPreferences) => void;
  onSkip: () => void;
}

const HABIT_CHOICES = [
  { id: 'coffee', emoji: '☕', label: '科学喝咖啡', desc: '醒后 60-90 分钟' },
  { id: 'tea', emoji: '🍵', label: '下午喝杯茶', desc: '避开睡前影响' },
  { id: 'focus', emoji: '🎯', label: '核心专注块', desc: '科研 / 学习 / 工作' },
  { id: 'study', emoji: '📖', label: '背单词 / 备考', desc: '早晚遗忘曲线' },
  { id: 'exercise', emoji: '🏃', label: '每天轻运动', desc: '慢跑或拉伸放松' },
  { id: 'nap', emoji: '😴', label: '午间短午休', desc: '20 分钟恢复精力' },
  { id: 'hydrate', emoji: '💧', label: '晨起温水补水', desc: '醒来快速清醒' },
  { id: 'winddown', emoji: '🌙', label: '睡前复盘助眠', desc: '提前放下手机' },
] as const;

const BEDTIME_OPTIONS = ['22:30', '23:00', '23:30', '00:00', '00:30'] as const;
const ROLES = Object.keys(ROLE_PRESETS) as UserRolePreset[];

export function OnboardingFlow({ initial, onComplete, onSkip }: OnboardingFlowProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [role, setRole] = useState<UserRolePreset>(initial?.role || 'researcher');
  const [selectedIds, setSelectedIds] = useState<string[]>(
    initial?.selectedHabitIds || ROLE_PRESETS.researcher.defaultPicks
  );
  const [targetBedTime, setTargetBedTime] = useState(initial?.targetBedTime || '23:30');
  const [usesWatch, setUsesWatch] = useState(initial?.usesWatch ?? true);

  const handleSelectRole = (nextRole: UserRolePreset) => {
    setRole(nextRole);
    setSelectedIds(ROLE_PRESETS[nextRole].defaultPicks);
  };

  const toggleHabit = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleFinish = () => {
    onComplete({
      completed: true,
      role,
      selectedHabitIds: selectedIds.length > 0 ? selectedIds : ['focus', 'exercise'],
      targetBedTime,
      usesWatch,
    });
  };

  return (
    <div className="app-ambient-shell min-h-screen px-5 py-8">
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-md flex-col justify-between">
        <div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              {[1, 2, 3].map((dot) => (
                <span
                  key={dot}
                  className="h-1.5 rounded-full transition-all"
                  style={{
                    width: step === dot ? '1.75rem' : '0.75rem',
                    backgroundColor:
                      step >= dot ? 'var(--accent)' : 'var(--border-strong)',
                  }}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={onSkip}
              className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              跳过
            </button>
          </div>

          {step === 1 && (
            <div className="mt-8">
              <p className="text-xs font-semibold text-[var(--accent-text)]">1 / 3 · 定制节奏</p>
              <h1 className="mt-2 text-2xl font-bold tracking-tight text-[var(--text)]">
                你现在的日常更像哪种？
              </h1>
              <p className="mt-1.5 text-sm text-[var(--text-muted)]">
                选一个最接近的，后面随时可以调整。
              </p>

              <div className="mt-6 space-y-2.5">
                {ROLES.map((r) => {
                  const preset = ROLE_PRESETS[r];
                  const active = role === r;
                  return (
                    <button
                      key={r}
                      type="button"
                      onClick={() => handleSelectRole(r)}
                      className="flex w-full items-center gap-3.5 rounded-3xl border p-4 text-left transition active:scale-[0.99]"
                      style={{
                        backgroundColor: active ? 'var(--accent-soft)' : 'var(--surface)',
                        borderColor: active ? 'var(--accent)' : 'var(--border)',
                      }}
                    >
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--surface-2)] text-xl">
                        {preset.emoji}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-[var(--text)]">{preset.label}</p>
                        <p className="mt-0.5 text-xs text-[var(--text-muted)]">{preset.subtitle}</p>
                      </div>
                      <span
                        className="flex h-5.5 w-5.5 items-center justify-center rounded-full border-2"
                        style={{
                          borderColor: active ? 'var(--accent)' : 'var(--border-strong)',
                          backgroundColor: active ? 'var(--accent)' : 'transparent',
                          color: active ? 'var(--accent-fg)' : 'transparent',
                        }}
                      >
                        <Check className="h-3 w-3 stroke-[3]" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="mt-8">
              <p className="text-xs font-semibold text-[var(--accent-text)]">2 / 3 · 日常事项</p>
              <h1 className="mt-2 text-2xl font-bold tracking-tight text-[var(--text)]">
                希望每天提醒你哪些事？
              </h1>
              <p className="mt-1.5 text-sm text-[var(--text-muted)]">
                挑你真正想做的几项，少而精才没压力。
              </p>

              <div className="mt-6 grid grid-cols-2 gap-2.5">
                {HABIT_CHOICES.map((item) => {
                  const active = selectedIds.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleHabit(item.id)}
                      className="flex flex-col items-start rounded-3xl border p-3.5 text-left transition active:scale-[0.98]"
                      style={{
                        backgroundColor: active ? 'var(--accent-soft)' : 'var(--surface)',
                        borderColor: active ? 'var(--accent)' : 'var(--border)',
                      }}
                    >
                      <div className="flex w-full items-center justify-between">
                        <span className="text-xl">{item.emoji}</span>
                        <span
                          className="flex h-5 w-5 items-center justify-center rounded-full"
                          style={{
                            backgroundColor: active ? 'var(--accent)' : 'var(--surface-2)',
                            color: active ? 'var(--accent-fg)' : 'transparent',
                          }}
                        >
                          <Check className="h-3 w-3 stroke-[3]" />
                        </span>
                      </div>
                      <p className="mt-2.5 text-sm font-bold text-[var(--text)]">{item.label}</p>
                      <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">{item.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="mt-8">
              <p className="text-xs font-semibold text-[var(--accent-text)]">3 / 3 · 作息习惯</p>
              <h1 className="mt-2 text-2xl font-bold tracking-tight text-[var(--text)]">
                平时大概几点睡？
              </h1>
              <p className="mt-1.5 text-sm text-[var(--text-muted)]">
                用来自动推算每天喝咖啡、喝茶的安全截止时间。
              </p>

              <div className="mt-5 flex flex-wrap gap-2">
                {BEDTIME_OPTIONS.map((t) => {
                  const active = targetBedTime === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTargetBedTime(t)}
                      className="inline-flex items-center gap-1.5 rounded-2xl border px-4 py-2.5 font-mono text-sm font-bold transition"
                      style={
                        active
                          ? {
                              backgroundColor: 'var(--accent)',
                              color: 'var(--accent-fg)',
                              borderColor: 'var(--accent)',
                            }
                          : {
                              backgroundColor: 'var(--surface)',
                              color: 'var(--text)',
                              borderColor: 'var(--border)',
                            }
                      }
                    >
                      <Moon className="h-3.5 w-3.5" />
                      {t}
                    </button>
                  );
                })}
              </div>

              <div className="mt-7">
                <h2 className="text-sm font-bold text-[var(--text)]">平时怎么记录睡眠？</h2>
                <div className="mt-3 space-y-2.5">
                  <button
                    type="button"
                    onClick={() => setUsesWatch(true)}
                    className="flex w-full items-center gap-3 rounded-3xl border p-4 text-left transition"
                    style={{
                      backgroundColor: usesWatch ? 'var(--accent-soft)' : 'var(--surface)',
                      borderColor: usesWatch ? 'var(--accent)' : 'var(--border)',
                    }}
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--surface-2)] text-[var(--accent-text)]">
                      <Watch className="h-5 w-5" />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-bold text-[var(--text)]">手表 / 手环截图导入</p>
                      <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                        支持 Apple Watch、华为、小米、荣耀、Garmin 等任意品牌
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setUsesWatch(false)}
                    className="flex w-full items-center gap-3 rounded-3xl border p-4 text-left transition"
                    style={{
                      backgroundColor: !usesWatch ? 'var(--accent-soft)' : 'var(--surface)',
                      borderColor: !usesWatch ? 'var(--accent)' : 'var(--border)',
                    }}
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--surface-2)] text-[var(--accent-text)]">
                      <Sun className="h-5 w-5" />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-bold text-[var(--text)]">不戴表，早起随手点一下</p>
                      <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                        一键记录起床时间，立刻安排好今天
                      </p>
                    </div>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="mt-8 flex items-center gap-3">
          {step > 1 && (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] active:scale-95"
              aria-label="上一步"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-bold transition active:scale-[0.99]"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              下一步
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleFinish}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-bold transition active:scale-[0.99]"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              进入今日计划
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
