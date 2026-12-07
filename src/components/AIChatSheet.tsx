import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { Capacitor } from '@capacitor/core';
import { ArrowUp, AudioLines, Check, Keyboard, LoaderCircle, Mic, RotateCcw, Sparkles, Trash2, X } from 'lucide-react';
import { chatWithAssistant, type AssistantAction, type ChatMessage } from '../lib/aiChat';
import { uid } from '../lib/time';
import {
  canTranscribeAudio, cancelAudioRecording, getMicStatus, isSpeechRecognitionAvailable,
  isSystemSpeechBlocked, markSystemSpeechBlocked, startAudioRecording, startVoiceInput,
  stopAudioRecording, transcribeAudioWithAI,
} from '../lib/voiceInput';

type Context = Omit<Parameters<typeof chatWithAssistant>[0], 'history' | 'userMessage'> & { planDate: string };
type Execution = { applied: string[]; failures: string[]; undo?: () => string };
type Phase = 'idle' | 'opening' | 'listening' | 'recording' | 'transcribing';
type Hold = {
  pointerId: number;
  startY: number;
  slideCancel: boolean;
  released?: boolean;
  startedAt?: number;
  maxTimer?: number;
  speech?: ReturnType<typeof startVoiceInput>;
};

const AUDIO_SETUP_GUIDANCE =
  '当前手机的系统后台语音服务未向第三方开放，且所选排程模型为纯文字模型。你可以直接点下方键盘的语音麦克风说话，或配置免费语音转写模型解锁长按直说。';

const starters = [
  '我现在还能喝咖啡或茶吗？',
  '把计划入睡改成1点半',
  '今天剩下的安排怎么调更轻松？',
  '刚喝了一杯水，帮我记一下',
];

function message(role: ChatMessage['role'], content: string): ChatMessage {
  return { id: uid('chat'), role, content, createdAt: new Date().toISOString() };
}

function errorText(error: unknown): string {
  if (error instanceof DOMException && error.name === 'NotAllowedError') return '请允许使用麦克风，或改用输入法语音。';
  return error instanceof Error ? error.message : '刚才的操作没有完成，请重试。';
}

export function AIChatSheet({ open, onClose, onOpenAudioSettings, model, getContext, executeActions }: {
  open: boolean;
  onClose: () => void;
  onOpenAudioSettings?: () => void;
  model: string;
  getContext: () => Context;
  executeActions: (actions: AssistantAction[], planDate: string) => Execution;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [mode, setMode] = useState<'voice' | 'keyboard'>('voice');
  const [pending, setPending] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [cancelZone, setCancelZone] = useState(false);
  const [partial, setPartial] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [tip, setTip] = useState('');
  const [micPermissionGranted, setMicPermissionGranted] = useState(false);
  const [undo, setUndo] = useState<{ messageId: string; run: () => string }>();
  const [viewport, setViewport] = useState<{ bottom: number; height?: number }>({ bottom: 0 });

  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const hold = useRef<Hold>(null);
  const micBusy = useRef(false);
  const speechAvailable = useRef<boolean | undefined>(undefined);
  const sending = useRef(false);
  const live = useRef({ getContext, executeActions, messages });
  live.current = { getContext, executeActions, messages };

  useEffect(() => {
    if (!open) return;
    const element = dialog.current;
    element?.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const visualViewport = window.visualViewport;
    const resize = () => {
      if (visualViewport) setViewport({
        height: visualViewport.height,
        bottom: Math.max(0, window.innerHeight - visualViewport.height - visualViewport.offsetTop),
      });
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') cancelHold();
    };
    resize();
    visualViewport?.addEventListener('resize', resize);
    visualViewport?.addEventListener('scroll', resize);
    document.addEventListener('visibilitychange', onVisibility);
    let closed = false;
    setTip('');
    if (!canTranscribeAudio(live.current.getContext().aiConfig)) {
      setMicPermissionGranted(false);
      if (isSystemSpeechBlocked() || speechAvailable.current === false) setMode('keyboard');
      void getMicStatus().catch(async () => ({
        permissionGranted: false,
        speechServiceAvailable: await isSpeechRecognitionAvailable(),
      })).then((status) => {
        if (closed) return;
        setMicPermissionGranted(status.permissionGranted);
        speechAvailable.current = status.speechServiceAvailable && !isSystemSpeechBlocked();
        if (!speechAvailable.current && !hold.current) setMode('keyboard');
      });
    }
    return () => {
      closed = true;
      cancelHold();
      element?.close();
      document.body.style.overflow = previousOverflow;
      visualViewport?.removeEventListener('resize', resize);
      visualViewport?.removeEventListener('scroll', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [open]);

  useEffect(() => {
    if (open) end.current?.scrollIntoView({
      block: 'nearest',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }, [messages, pending, open, viewport.height]);

  useEffect(() => {
    if (phase !== 'recording') return;
    const timer = window.setInterval(() => {
      if (hold.current?.startedAt != null) setElapsed(performance.now() - hold.current.startedAt);
    }, 100);
    return () => window.clearInterval(timer);
  }, [phase]);

  function resetHold(current: Hold) {
    if (hold.current !== current) return false;
    window.clearTimeout(current.maxTimer);
    hold.current = null;
    setPhase('idle');
    setPartial('');
    setCancelZone(false);
    return true;
  }

  function cancelHold() {
    const current = hold.current;
    if (!current || !resetHold(current)) return;
    current.speech?.cancel();
    if (current.startedAt != null && !current.released) {
      void cancelAudioRecording().finally(() => { micBusy.current = false; });
    }
  }

  function focusKeyboard(hint = '') {
    flushSync(() => {
      setMode('keyboard');
      setTip(hint);
    });
    input.current?.focus();
  }

  async function send(value: string) {
    const text = value.trim();
    if (!text || sending.current) return;
    sending.current = true;
    const history = live.current.messages;
    const context = live.current.getContext();
    setMessages((previous) => [...previous, message('user', text)]);
    setDraft('');
    setTip('');
    setPending(true);
    try {
      const { reply, actions } = await chatWithAssistant({ ...context, history, userMessage: text });
      const result = actions.length ? live.current.executeActions(actions, context.planDate) : undefined;
      const replyText = [reply, ...(result?.failures ?? [])].join('\n');
      const assistantMessage = { ...message('assistant', replyText), actionsApplied: result?.applied };
      if (result?.undo) setUndo({ messageId: assistantMessage.id, run: result.undo });
      setMessages((previous) => [...previous, assistantMessage]);
    } catch (error) {
      setTip(errorText(error));
      setDraft(text);
      setMode('keyboard');
    } finally {
      sending.current = false;
      setPending(false);
    }
  }

  async function beginHold(pointerId: number, startY: number) {
    if (hold.current || sending.current || micBusy.current) return;
    const config = live.current.getContext().aiConfig;
    const audioAvailable = canTranscribeAudio(config);
    if (!audioAvailable && (isSystemSpeechBlocked() || speechAvailable.current === false)) {
      focusKeyboard(AUDIO_SETUP_GUIDANCE);
      return;
    }

    const current: Hold = { pointerId, startY, slideCancel: false };
    hold.current = current;
    setTip('');
    setElapsed(0);
    setPhase('opening');
    try {
      const preferRecording = audioAvailable && Capacitor.getPlatform() === 'android';
      const useSystemSpeech = !preferRecording && !isSystemSpeechBlocked() &&
        (speechAvailable.current ?? await isSpeechRecognitionAvailable());
      if (hold.current !== current) return;
      if (!preferRecording) speechAvailable.current = useSystemSpeech;
      if (useSystemSpeech) {
        current.speech = startVoiceInput({
          onPartial: setPartial,
          onFinish: (text) => { if (resetHold(current)) void send(text); },
          onError: (error, meta) => {
            if (!resetHold(current)) return;
            if (meta?.permissionGranted !== undefined) setMicPermissionGranted(meta.permissionGranted);
            if (meta?.serviceRejected || (meta?.permissionGranted && /权限/.test(error)) ||
              /不可用|网络异常|启动语音识别失败|语音识别失败|未启用|未向第三方开放|拒绝/.test(error)) {
              markSystemSpeechBlocked();
              speechAvailable.current = false;
              if (audioAvailable) setTip('系统后台语音受限，再按住一次将直接使用原生录音转写。');
              else focusKeyboard(AUDIO_SETUP_GUIDANCE);
            } else {
              setTip(error);
            }
          },
        });
        setPhase('listening');
      } else if (audioAvailable) {
        micBusy.current = true;
        try {
          await startAudioRecording();
          if (hold.current !== current) {
            await cancelAudioRecording();
            micBusy.current = false;
            return;
          }
        } catch (error) {
          micBusy.current = false;
          throw error;
        }
        current.startedAt = performance.now();
        setPhase('recording');
      } else {
        resetHold(current);
        focusKeyboard(AUDIO_SETUP_GUIDANCE);
        return;
      }
      current.maxTimer = window.setTimeout(() => {
        if (current.slideCancel) cancelHold();
        else void finishHold(current);
      }, 60_000);
    } catch (error) {
      if (resetHold(current)) focusKeyboard(errorText(error));
    }
  }

  async function finishHold(current: Hold) {
    if (hold.current !== current || current.released) return;
    if (current.slideCancel) {
      cancelHold();
      return;
    }
    if (!current.speech && current.startedAt == null) {
      cancelHold();
      setTip('麦克风正在启动，请重新按住说话。');
      return;
    }
    current.released = true;
    window.clearTimeout(current.maxTimer);
    setPhase('transcribing');
    if (current.speech) {
      current.speech.stop();
      return;
    }
    try {
      const audio = await stopAudioRecording();
      micBusy.current = false;
      if (hold.current !== current) return;
      const text = await transcribeAudioWithAI(audio, live.current.getContext().aiConfig);
      if (resetHold(current)) void send(text);
    } catch (error) {
      micBusy.current = false;
      if (resetHold(current)) {
        if (error instanceof Error && error.message.startsWith('录音太短')) setTip(error.message);
        else focusKeyboard(errorText(error));
      }
    }
  }

  function onHoldStart(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0 || hold.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    void beginHold(event.pointerId, event.clientY);
  }

  function onHoldMove(event: PointerEvent<HTMLButtonElement>) {
    const current = hold.current;
    if (current?.pointerId !== event.pointerId || current.released) return;
    current.slideCancel = current.startY - event.clientY > 60;
    setCancelZone(current.slideCancel);
  }

  function onHoldEnd(event: PointerEvent<HTMLButtonElement>) {
    const current = hold.current;
    if (current?.pointerId !== event.pointerId) return;
    current.slideCancel = current.startY - event.clientY > 60;
    void finishHold(current);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(draft);
  }

  function switchMode() {
    const audioAvailable = canTranscribeAudio(live.current.getContext().aiConfig);
    if (mode === 'voice') focusKeyboard();
    else if (!audioAvailable && (isSystemSpeechBlocked() || speechAvailable.current === false)) {
      focusKeyboard(AUDIO_SETUP_GUIDANCE);
    } else {
      setMode('voice');
      setTip('');
    }
  }

  function undoLast() {
    if (!undo) return;
    const result = undo.run();
    setMessages((previous) => previous.map((entry) => entry.id === undo.messageId
      ? { ...entry, actionsApplied: undefined, content: entry.content + '\n' + result }
      : entry));
    setUndo(undefined);
  }

  if (!open) return null;
  const recording = phase === 'recording' || phase === 'listening';
  const busy = pending || phase !== 'idle';
  const voiceLabel = cancelZone ? '松手取消'
    : phase === 'opening' ? '正在打开麦克风…'
    : phase === 'listening' ? '正在聆听 · 松开发给 AI'
    : phase === 'recording' ? '录音 ' + (elapsed / 1000).toFixed(1) + 's · 松开发给 AI'
    : phase === 'transcribing' ? '正在转写…' : '按住 说话';

  return createPortal(
    <dialog
      ref={dialog}
      aria-labelledby="assistant-title"
      className="ai-chat-sheet liquid-bar fixed inset-x-0 top-auto m-0 mx-auto w-full max-w-md flex-col overflow-hidden text-[var(--text)] open:flex"
      style={{ bottom: viewport.bottom, height: viewport.height ? 'calc(' + viewport.height + 'px - var(--chat-top))' : undefined }}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientY < bounds.top || event.clientX < bounds.left || event.clientX > bounds.right) onClose();
      }}
    >
      <div className="ai-chat-handle mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full" aria-hidden="true" />
      <header className="flex shrink-0 items-center gap-3 border-b border-[var(--border)] px-4 pb-3 pt-3">
        <div className="liquid-btn-primary flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl">
          <Sparkles className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 id="assistant-title" className="font-bold tracking-tight">AI 随身助手</h2>
          <span className="liquid-chip mt-0.5 inline-block max-w-full truncate rounded-full px-2 py-0.5 align-top text-[10px] font-semibold text-[var(--accent-text)]">{model}</span>
        </div>
        <button type="button" className="liquid-btn grid h-10 w-10 shrink-0 place-items-center rounded-full disabled:opacity-40"
          title="清空聊天" aria-label="清空聊天" disabled={busy || !messages.length}
          onClick={() => { setMessages([]); setUndo(undefined); setDraft(''); setTip(''); }}
        >
          <Trash2 className="h-4 w-4" />
        </button>
        <button type="button" className="liquid-btn grid h-10 w-10 shrink-0 place-items-center rounded-full"
          title="关闭助手" aria-label="关闭助手" onClick={onClose}
        >
          <X className="h-5 w-5" />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4" role="log" aria-label="聊天记录">
        {messages.length === 0 && (
          <div className="mx-auto flex min-h-full max-w-sm flex-col justify-center gap-5 py-5">
            <div>
              <h3 className="text-[1.55rem] font-bold leading-tight tracking-tight">今天想聊点什么？</h3>
              <p className="mt-1.5 text-sm text-[var(--text-secondary)]">问个问题，或说说今天想做的事。</p>
            </div>
            <div className="grid gap-2">
              {starters.map((prompt) => (
                <button key={prompt} type="button" disabled={busy} onClick={() => void send(prompt)}
                  className="liquid-btn flex min-h-11 items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-left text-sm">
                  {prompt}<ArrowUp className="h-4 w-4 shrink-0 rotate-45 text-[var(--accent-text)]" />
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="space-y-3">
          {messages.map((entry) => (
            <div key={entry.id} className={'flex ' + (entry.role === 'user' ? 'justify-end' : 'justify-start')}>
              <div className={'max-w-[90%] rounded-[22px] px-3.5 py-2.5 text-sm leading-relaxed ' +
                (entry.role === 'user' ? 'liquid-btn-soft rounded-br-md' : 'liquid-card rounded-bl-md')}>
                <div className="whitespace-pre-wrap [overflow-wrap:anywhere]">{entry.content}</div>
                {Boolean(entry.actionsApplied?.length) && (
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {entry.actionsApplied?.map((badge, index) => (
                      <li key={index} className="liquid-chip inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold text-[var(--accent-text)]">
                        <Check className="h-3 w-3 shrink-0" />{badge}
                      </li>
                    ))}
                  </ul>
                )}
                {undo?.messageId === entry.id && (
                  <button type="button" disabled={busy} className="mt-2 inline-flex min-h-8 items-center gap-1.5 text-xs font-semibold text-[var(--accent-text)] disabled:opacity-40"
                    onClick={undoLast}>
                    <RotateCcw className="h-3.5 w-3.5" />撤销刚才修改
                  </button>
                )}
              </div>
            </div>
          ))}
          {pending && (
            <div className="liquid-card inline-flex items-center gap-2 rounded-2xl px-3.5 py-2.5 text-xs text-[var(--text-secondary)]" role="status">
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" />正在回复…
            </div>
          )}
          <div ref={end} />
        </div>
      </div>

      <footer className="pb-safe shrink-0 border-t border-[var(--border)] px-3 pt-2">
        {tip === AUDIO_SETUP_GUIDANCE ? (
          <div className="liquid-card mb-2 rounded-xl px-3 py-2 text-xs text-[var(--text-secondary)]">
            <div role="status">
              {micPermissionGranted && (
                <p className="mb-1 font-semibold text-[var(--accent-text)]">✓ 已获取麦克风权限</p>
              )}
              <p className="leading-relaxed">{tip}</p>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className="liquid-btn min-h-9 rounded-full px-3 font-semibold"
                onClick={() => focusKeyboard(AUDIO_SETUP_GUIDANCE)}>
                用输入法语音
              </button>
              <button type="button" className="liquid-btn-soft min-h-9 rounded-full px-3 font-semibold disabled:opacity-45"
                onClick={onOpenAudioSettings} disabled={!onOpenAudioSettings}>
                去配语音转写
              </button>
            </div>
          </div>
        ) : tip && (
          <p role="status" className="liquid-card mb-2 rounded-xl px-3 py-2 text-xs text-[var(--text-secondary)] [overflow-wrap:anywhere]">{tip}</p>
        )}
        {recording && (
          <div className="mb-2 flex items-center justify-center gap-2 text-center text-xs text-[var(--text-secondary)]" role="status">
            <AudioLines className="h-4 w-4 shrink-0 animate-pulse text-[var(--accent-text)]" aria-hidden="true" />
            <span className="line-clamp-2">{cancelZone ? '松手取消本次语音' : partial || '上滑取消'}</span>
          </div>
        )}
        <div className="flex items-center gap-2">
          <button type="button" aria-label={mode === 'voice' ? '切换到键盘模式' : '切换到语音模式'}
            title={mode === 'voice' ? '键盘模式' : '语音模式'} onClick={switchMode} disabled={busy}
            className="liquid-btn grid h-12 w-12 shrink-0 place-items-center rounded-full disabled:opacity-45">
            {mode === 'voice' ? <Keyboard className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          </button>
          {mode === 'voice' ? (
            <button type="button" aria-label="按住说话" aria-pressed={recording} disabled={pending || phase === 'transcribing'}
              className={'ai-hold-bar flex min-h-12 flex-1 touch-none select-none items-center justify-center gap-2 rounded-full px-2 py-3 text-sm font-bold disabled:opacity-55 ' +
                (cancelZone ? 'ai-hold-cancel' : recording ? 'liquid-btn-primary' : 'liquid-btn')}
              onPointerDown={onHoldStart} onPointerMove={onHoldMove} onPointerUp={onHoldEnd}
              onPointerCancel={cancelHold}
              onLostPointerCapture={() => { if (hold.current && !hold.current.released) cancelHold(); }}
              onContextMenu={(event) => event.preventDefault()}
              onKeyDown={(event) => {
                if (event.key !== ' ' && event.key !== 'Enter') return;
                event.preventDefault();
                if (!event.repeat) void beginHold(-1, 0);
              }}
              onKeyUp={(event) => {
                if (event.key !== ' ' && event.key !== 'Enter') return;
                event.preventDefault();
                if (hold.current?.pointerId === -1) void finishHold(hold.current);
              }}>
              <Mic className={'h-4 w-4 shrink-0 ' + (recording && !cancelZone ? 'animate-pulse' : '')} aria-hidden="true" />
              {voiceLabel}
            </button>
          ) : (
            <form className="flex min-w-0 flex-1 items-center gap-2" onSubmit={onSubmit}>
              <input ref={input} type="text" aria-label="聊天消息" placeholder="输入消息…" autoComplete="off" enterKeyHint="send"
                value={draft} onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault();
                }}
                className="liquid-btn min-h-12 min-w-0 flex-1 rounded-full px-4 text-base text-[var(--text)] placeholder:text-[var(--text-muted)]" />
              <button type="submit" disabled={pending || !draft.trim()} aria-label="发送消息"
                className="liquid-btn-primary grid h-12 w-12 shrink-0 place-items-center rounded-full disabled:opacity-45">
                <ArrowUp className="h-5 w-5" />
              </button>
            </form>
          )}
        </div>
      </footer>
    </dialog>,
    document.body,
  );
}
