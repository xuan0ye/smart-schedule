import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { CATEGORY_META, getDefaultCarryoverIds, isUnfinishedItem } from '../lib/circadian';
import { formatCircadianClock, formatDuration, sortScheduleItems } from '../lib/time';
import type { DayPlan } from '../types/schedule';

interface WindDownSheetProps {
  todayPlan: DayPlan;
  tomorrowPlan?: DayPlan;
  onConfirm: (carryIds: string[], skipRemaining: boolean) => void;
  onClose: () => void;
}

export function WindDownSheet({ todayPlan, tomorrowPlan, onConfirm, onClose }: WindDownSheetProps) {
  const defaultIds = new Set(getDefaultCarryoverIds(todayPlan, tomorrowPlan));
  const [checked, setChecked] = useState(() => defaultIds);
  const [skipRemaining, setSkipRemaining] = useState(true);
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const subtitleId = useId();
  const items = sortScheduleItems(todayPlan.items.filter(isUnfinishedItem), todayPlan.wakeTime);
  const selectedIds = items.filter((item) => checked.has(item.id)).map((item) => item.id);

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

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={subtitleId}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none items-end justify-center overflow-hidden bg-transparent p-3 pb-safe open:flex backdrop:bg-black/45 backdrop:backdrop-blur-[4px]"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <form
        className="liquid-card flex max-h-[85dvh] w-full max-w-md flex-col gap-3 overflow-hidden rounded-[30px] p-4 text-[var(--text)] sm:p-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (selectedIds.length || (skipRemaining && items.length)) onConfirm(selectedIds, skipRemaining);
        }}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 id={titleId} className="text-base font-bold">🌙 睡前收尾 · 明日续做</h2>
            <p id={subtitleId} className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              今晚还有 {items.length} 项未完成，勾选想留到明天继续做的事项
            </p>
          </div>
          <button type="button" ref={closeButton} onClick={onClose} aria-label="关闭"
            className="liquid-btn grid h-9 w-9 shrink-0 place-items-center rounded-full">
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>

        <ul className="min-h-0 space-y-1.5 overflow-y-auto overscroll-contain p-1">
          {items.map((item) => (
            <li key={item.id}>
              <label className="liquid-btn flex min-h-12 cursor-pointer items-center gap-2.5 rounded-2xl px-3 py-2">
                <input type="checkbox" checked={checked.has(item.id)} className="h-5 w-5 shrink-0 accent-[var(--accent-text)]"
                  onChange={(event) => {
                    const isChecked = event.target.checked;
                    setChecked((previous) => {
                      const next = new Set(previous);
                      if (isChecked) next.add(item.id);
                      else next.delete(item.id);
                      return next;
                    });
                  }} />
                <span aria-hidden="true">{CATEGORY_META[item.category].emoji}</span>
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-sm font-semibold">{item.title}</span>
                  <span className="block text-xs text-[var(--text-secondary)] tabular-nums">
                    {formatCircadianClock(item.startTime, todayPlan.wakeTime)} · {formatDuration(item.durationMinutes)}
                  </span>
                </span>
                {!checked.has(item.id) && !defaultIds.has(item.id) && (
                  <span className="liquid-chip max-w-[35%] rounded-lg px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                    明日已有同名习惯
                  </span>
                )}
              </label>
            </li>
          ))}
        </ul>

        <label className="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-xl bg-[var(--surface-2)] px-3 text-xs font-medium">
          其余未勾选的顺手跳过（清空今晚红点）
          <input type="checkbox" role="switch" className="peer sr-only"
            checked={skipRemaining} onChange={(event) => setSkipRemaining(event.target.checked)} />
          <span aria-hidden="true"
            className="h-6 w-10 shrink-0 rounded-full border border-[var(--border)] bg-[var(--surface-2)] p-0.5 peer-checked:border-[var(--accent-text)] peer-checked:bg-[var(--accent-text)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--accent-text)]">
            <span className={`block h-[18px] w-[18px] rounded-full bg-white shadow-sm ${skipRemaining ? 'translate-x-4' : ''}`} />
          </span>
        </label>
        <div className="grid gap-2">
          <button type="submit" disabled={!selectedIds.length && (!skipRemaining || !items.length)}
            className="liquid-btn-primary min-h-12 rounded-full px-4 text-sm font-bold disabled:opacity-50">
            {selectedIds.length ? `移至明日并安心去睡（${selectedIds.length} 项）` : '跳过剩余并结束今晚'}
          </button>
          <button type="button" onClick={onClose} className="liquid-btn min-h-11 rounded-full px-4 text-sm font-semibold">
            取消
          </button>
        </div>
      </form>
    </dialog>
  );
}
