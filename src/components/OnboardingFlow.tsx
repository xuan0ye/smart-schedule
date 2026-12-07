import { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Moon, Sparkles, Watch } from 'lucide-react';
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
    <div className="min-h-screen bg-[#F6F5F1] px-5 py-8 text-slate-900">
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-md flex-col justify-between">
        {/* Top bar */}
        <div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              {[1, 2, 3].map((dot) => (
                <span
                  key={dot}
                  className={`h-1.5 rounded-full transition-all ${
                    step === dot ? 'w-7 bg-blue-600' : step > dot ? 'w-3 bg-blue-300' : 'w-3 bg-slate-300'
                  }`}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={onSkip}
              className="text-xs font-medium text-slate-400 hover:text-slate-600"
            >
              跳过
            </button>
          </div>

          {step === 1 && (
            <div className="mt-8">
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                <Sparkles className="h-3.5 w-3.5" />
                10 秒定制你的日常节律
              </span>
              <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-slate-900">
                你现在的日常节奏更像哪种？
              </h1>
              <p className="mt-1.5 text-sm text-slate-500">
                先选一个最接近的，后面随时可以调整，不用填复杂表单。
              </p>

              <div className="mt-6 space-y-3">
                {ROLES.map((r) => {
                  const preset = ROLE_PRESETS[r];
                  const active = role === r;
                  return (
                    <button
                      key={r}
                      type="button"
                      onClick={() => handleSelectRole(r)}
                      className={`flex w-full items-center gap-3.5 rounded-3xl border p-4 text-left transition active:scale-[0.99] ${
                        active
                          ? 'border-blue-500 bg-white shadow-md ring-2 ring-blue-100'
                          : 'border-slate-200/80 bg-white/80 hover:bg-white'
                      }`}
                    >
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-2xl">
                        {preset.emoji}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-slate-900">{preset.label}</p>
                        <p className="mt-0.5 text-xs text-slate-500">{preset.subtitle}</p>
                      </div>
                      <span
                        className={`flex h-6 w-6 items-center justify-center rounded-full border-2 ${
                          active
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-300 text-transparent'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5 stroke-[3]" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="mt-8">
              <span className="text-xs font-semibold text-blue-600">第 2 步 / 共 3 步</span>
              <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900">
                希望每天提醒你哪些事？
              </h1>
              <p className="mt-1.5 text-sm text-slate-500">
                只挑你真正想做的几项，少而精才不会有压力。
              </p>

              <div className="mt-6 grid grid-cols-2 gap-2.5">
                {HABIT_CHOICES.map((item) => {
                  const active = selectedIds.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleHabit(item.id)}
                      className={`flex flex-col items-start rounded-3xl border p-3.5 text-left transition active:scale-[0.98] ${
                        active
                          ? 'border-blue-500 bg-blue-50/70 ring-1 ring-blue-200'
                          : 'border-slate-200/80 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between">
                        <span className="text-xl">{item.emoji}</span>
                        <span
                          className={`flex h-5 w-5 items-center justify-center rounded-full ${
                            active ? 'bg-blue-600 text-white' : 'bg-slate-100 text-transparent'
                          }`}
                        >
                          <Check className="h-3 w-3 stroke-[3]" />
                        </span>
                      </div>
                      <p className="mt-2.5 text-sm font-bold text-slate-900">{item.label}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">{item.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="mt-8">
              <span className="text-xs font-semibold text-blue-600">最后一步</span>
              <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900">
                平时大概几点睡？
              </h1>
              <p className="mt-1.5 text-sm text-slate-500">
                用来自动推算你每天喝咖啡、喝茶的安全截止时间。
              </p>

              <div className="mt-5 flex flex-wrap gap-2">
                {BEDTIME_OPTIONS.map((t) => {
                  const active = targetBedTime === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTargetBedTime(t)}
                      className={`inline-flex items-center gap-1.5 rounded-2xl px-4 py-2.5 font-mono text-sm font-bold transition ${
                        active
                          ? 'bg-slate-900 text-white shadow-sm'
                          : 'border border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      <Moon className="h-3.5 w-3.5" />
                      {t}
                    </button>
                  );
                })}
              </div>

              <div className="mt-7">
                <h2 className="text-sm font-bold text-slate-900">你平时怎么记录睡眠？</h2>
                <div className="mt-3 space-y-2.5">
                  <button
                    type="button"
                    onClick={() => setUsesWatch(true)}
                    className={`flex w-full items-center gap-3 rounded-3xl border p-4 text-left transition ${
                      usesWatch
                        ? 'border-blue-500 bg-white shadow-sm ring-2 ring-blue-100'
                        : 'border-slate-200/80 bg-white/75'
                    }`}
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
                      <Watch className="h-5 w-5" />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-bold text-slate-900">戴手表 / 手环（截图自动识别）</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        支持 Apple Watch、华为、小米、荣耀、Garmin 等任意品牌
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setUsesWatch(false)}
                    className={`flex w-full items-center gap-3 rounded-3xl border p-4 text-left transition ${
                      !usesWatch
                        ? 'border-blue-500 bg-white shadow-sm ring-2 ring-blue-100'
                        : 'border-slate-200/80 bg-white/75'
                    }`}
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
                      <Sparkles className="h-5 w-5" />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-bold text-slate-900">不戴表，早起随手点一下</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        一键记录起床时间，立刻生成今天安排
                      </p>
                    </div>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Navigation */}
        <div className="mt-8 flex items-center gap-3">
          {step > 1 && (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-600 active:scale-95"
              aria-label="上一步"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-slate-900 py-3.5 text-sm font-bold text-white shadow-md transition active:scale-[0.99]"
            >
              下一步
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleFinish}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-blue-600 py-3.5 text-sm font-bold text-white shadow-md transition active:scale-[0.99]"
            >
              <Sparkles className="h-4 w-4" />
              生成我的今日计划
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
