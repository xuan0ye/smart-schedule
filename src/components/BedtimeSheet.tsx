import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { MoonStar, X } from 'lucide-react';
import {
  computeCaffeineCutoff, formatDuration, isPostMidnightTime, shiftBedtimeMinutes, toPlanMinutes,
} from '../lib/time';

const presets = ['22:30', '23:00', '23:30', '00:00', '00:30', '01:00', '01:30', '02:00'];
const stepSizes = [-30, -15, 15, 30];

interface BedtimeSheetProps {
  targetBedTime: string;
  caffeineCutoffHoursBeforeBed: number;
  wakeTime?: string;
  nowPlanMinutes: number;
  canReschedule: boolean;
  unfinishedCount?: number;
  onOpenWindDown?: () => void;
  onSave: (time: string, reschedulePending: boolean) => void;
  onClose: () => void;
}

export function BedtimeSheet({
  targetBedTime, caffeineCutoffHoursBeforeBed, wakeTime, nowPlanMinutes, canReschedule, unfinishedCount = 0, onOpenWindDown, onSave, onClose,
}: BedtimeSheetProps) {
  const [selected, setSelected] = useState(targetBedTime);
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    element?.showModal();
    closeButton.current?.focus();
    return () => {
      element?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  const minutesUntilBed = selected ? toPlanMinutes(selected, wakeTime) - nowPlanMinutes : null;
  const cutoff = selected && computeCaffeineCutoff(selected, caffeineCutoffHoursBeforeBed, wakeTime);
  const countdown = minutesUntilBed === null ? '请选择入睡时间'
    : minutesUntilBed < 0 ? `已过计划入睡 ${-minutesUntilBed} 分钟`
    : minutesUntilBed === 0 ? '已到计划入睡时间'
    : `距计划入睡还有 ${formatDuration(minutesUntilBed)}`;

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (selected) onSave(selected, false);
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none items-end justify-center overflow-hidden bg-transparent p-3 pb-safe open:flex backdrop:bg-black/45 backdrop:backdrop-blur-[4px]"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form onSubmit={save} className="liquid-card max-h-[85dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-[30px] p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 id={titleId} className="flex items-center gap-2 text-base font-bold text-[var(--text)]">
            <MoonStar aria-hidden="true" className="h-4 w-4 text-[var(--accent-text)]" />
            计划入睡
          </h2>
          <button
            type="button"
            ref={closeButton}
            onClick={onClose}
            className="liquid-btn grid h-9 w-9 place-items-center rounded-full text-[var(--text-secondary)]"
            aria-label="关闭"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 rounded-[22px] bg-[var(--surface-2)] p-3.5 text-[var(--text)]">
          <div className="flex items-center gap-2">
            {selected && isPostMidnightTime(selected, wakeTime) && (
              <span className="liquid-chip-active rounded-full px-2 py-0.5 text-xs font-semibold">次日</span>
            )}
            <span className="text-[38px] font-black leading-none tracking-tight tabular-nums">{selected || '—'}</span>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs font-medium">
            <span>{countdown}</span>
            {cutoff && <span className="text-[var(--text-secondary)] tabular-nums">咖啡因截止 {cutoff}</span>}
          </div>
        </div>

        <div className="mt-3 grid grid-cols-4 gap-1.5" role="group" aria-label="微调入睡时间">
          {stepSizes.map((step) => {
            const next = shiftBedtimeMinutes(selected || targetBedTime, step, wakeTime);
            return (
              <button
                key={step}
                type="button"
                onClick={() => setSelected(next)}
                disabled={next === selected}
                className="liquid-btn min-h-10 rounded-full px-1 text-xs font-semibold disabled:opacity-50"
              >
                {step > 0 ? '+' : ''}{step}分
              </button>
            );
          })}
        </div>

        <div className="mt-3 grid grid-cols-4 gap-1.5" role="group" aria-label="入睡时间预设">
          {presets.map((time) => (
            <button
              key={time}
              type="button"
              aria-pressed={time === selected}
              onClick={() => setSelected(time)}
              className={`flex min-h-11 flex-col items-center justify-center rounded-2xl text-sm font-bold leading-tight tabular-nums ${time === selected ? 'liquid-chip-active' : 'liquid-chip'}`}
            >
              {isPostMidnightTime(time, wakeTime) && <span className="text-[10px] font-medium">次日</span>}
              {time}
            </button>
          ))}
        </div>

        <label className="mt-3 flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--surface-2)] px-3 py-1.5 text-sm">
          精确时间
          <input
            type="time"
            required
            value={selected}
            onChange={(event) => setSelected(event.target.value)}
            className="min-w-0 rounded-lg bg-transparent px-1 py-0.5 font-semibold text-[var(--text)] tabular-nums"
          />
        </label>

        <div className="mt-4 grid gap-2">
          <button type="submit" disabled={!selected} className="liquid-btn-primary min-h-11 rounded-full px-4 text-sm font-bold disabled:opacity-50">
            保存计划入睡
          </button>
          {canReschedule && (
            <button
              type="button"
              disabled={!selected}
              onClick={() => onSave(selected, true)}
              className="liquid-btn min-h-11 rounded-full px-4 text-sm font-semibold disabled:opacity-50"
            >
              保存并顺延剩余安排
            </button>
          )}
          {unfinishedCount > 0 && onOpenWindDown && (
            <button type="button" onClick={onOpenWindDown} aria-haspopup="dialog"
              className="liquid-btn-soft min-h-11 rounded-full px-4 text-sm font-semibold">
              🌙 睡前收尾 · 未完成移到明天（{unfinishedCount}）
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
