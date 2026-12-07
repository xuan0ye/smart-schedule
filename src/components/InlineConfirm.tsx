import { useState } from 'react';

interface InlineConfirmProps {
  label: string;
  message: string;
  onConfirm: () => void;
  disabled?: boolean;
}

export function InlineConfirm({ label, message, onConfirm, disabled }: InlineConfirmProps) {
  const [armed, setArmed] = useState(false);
  const buttonClass = 'liquid-btn rounded-full px-3 py-1.5 text-xs font-semibold disabled:opacity-50';

  if (!armed) {
    return <button type="button" disabled={disabled} className={buttonClass} onClick={() => setArmed(true)}>{label}</button>;
  }

  return (
    <div className="space-y-2 rounded-2xl border border-[var(--warn-border)] bg-[var(--warn-bg)] px-3 py-2">
      <p className="text-xs text-[var(--warn-text)]">{message}</p>
      <div className="flex gap-2">
        <button type="button" className={buttonClass} onClick={() => setArmed(false)}>取消</button>
        <button
          type="button"
          disabled={disabled}
          className={`${buttonClass} text-[var(--warn-text)]`}
          onClick={() => {
            setArmed(false);
            onConfirm();
          }}
        >
          确认
        </button>
      </div>
    </div>
  );
}
