import { useEffect, useRef, useState } from 'react';
import { Mic } from 'lucide-react';
import { startVoiceInput } from '../lib/voiceInput';

interface HoldToSpeakButtonProps {
  onTranscript: (text: string) => void;
}

export function HoldToSpeakButton({ onTranscript }: HoldToSpeakButtonProps) {
  const session = useRef<ReturnType<typeof startVoiceInput> | null>(null);
  const pointerId = useRef<number | null>(null);
  const [state, setState] = useState<'idle' | 'holding' | 'processing'>('idle');
  const [message, setMessage] = useState('');

  useEffect(() => () => session.current?.cancel(), []);

  const start = () => {
    if (session.current) return false;
    setMessage('');
    try {
      session.current = startVoiceInput({
        onPartial: setMessage,
        onFinish: (text) => {
          session.current = null;
          setState('idle');
          setMessage('');
          onTranscript(text);
        },
        onError: (error) => {
          session.current = null;
          setState('idle');
          setMessage(error);
        },
      });
      setState('holding');
      return true;
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '无法启动语音识别');
      return false;
    }
  };

  const stop = () => {
    pointerId.current = null;
    if (!session.current) return;
    setState('processing');
    session.current.stop();
  };

  return (
    <div className="relative flex shrink-0 items-center">
      <button
        type="button"
        aria-label="按住说话"
        aria-pressed={state === 'holding'}
        className={`liquid-btn inline-flex touch-none select-none items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[11px] font-semibold ${state === 'holding' ? 'ring-2 ring-[var(--accent)]' : ''}`}
        style={{ WebkitTouchCallout: 'none' }}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary || !start()) return;
          pointerId.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerUp={(e) => { if (pointerId.current === e.pointerId) stop(); }}
        onPointerCancel={(e) => { if (pointerId.current === e.pointerId) stop(); }}
        onLostPointerCapture={(e) => { if (pointerId.current === e.pointerId) stop(); }}
        onKeyDown={(e) => {
          if (e.code !== 'Space' && e.code !== 'Enter') return;
          e.preventDefault();
          if (!e.repeat) start();
        }}
        onKeyUp={(e) => {
          if (e.code !== 'Space' && e.code !== 'Enter') return;
          e.preventDefault();
          stop();
        }}
        onBlur={() => { if (pointerId.current === null && state === 'holding') stop(); }}
      >
        <Mic className={`h-3.5 w-3.5 ${state === 'holding' ? 'animate-pulse text-[var(--accent-text)]' : ''}`} />
        {state === 'holding' ? '松开结束' : state === 'processing' ? '识别中' : '按住说话'}
      </button>
      {(message || state === 'holding') && (
        <span role="status" className="liquid-card pointer-events-none absolute bottom-full right-0 z-20 mb-1 w-max max-w-[min(15rem,75vw)] break-words rounded-2xl px-3 py-1.5 text-xs text-[var(--text)]">
          {message || '正在听…'}
        </span>
      )}
    </div>
  );
}
