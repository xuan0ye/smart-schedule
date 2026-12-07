import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type PointerEvent } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { Capacitor } from '@capacitor/core';
import { ArrowUp, AudioLines, Check, History, Keyboard, LoaderCircle, Mic, RotateCcw, Sparkles, Trash2, X } from 'lucide-react';
import { chatWithAssistant, type AssistantAction, type ChatMessage } from '../lib/aiChat';
import { CHAT_HISTORY_DAY_LIMIT, CHAT_MESSAGES_PER_DAY, loadChatHistories, saveChatHistory } from '../lib/storage';
import { dateDaysFrom, uid } from '../lib/time';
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
  '今晚太晚了，剩下的帮我移到明天',
  '刚喝了一杯水，帮我记一下',
];

function message(role: ChatMessage['role'], content: string): ChatMessage {
  return { id: uid('chat'), role, content, createdAt: new Date().toISOString() };
}

function errorText(error: unknown): string {
  if (error instanceof DOMException && error.name === 'NotAllowedError') return '请允许使用麦克风，或改用输入法语音。';
  return error instanceof Error ? error.message : '刚才的操作没有完成，请重试。';
}

interface AIChatSheetProps {
  open: boolean;
  onClose: () => void;
  onOpenAudioSettings?: () => void;
  model: string;
  planDate: string;
  getContext: () => Context;
  executeActions: (actions: AssistantAction[], planDate: string) => Execution;
}

export function AIChatSheet({ reloadNonce, ...props }: AIChatSheetProps & { reloadNonce?: number }) {
  return <ChatSession key={reloadNonce} {...props} />;
}

function ChatSession({ open, onClose, onOpenAudioSettings, model, planDate, getContext, executeActions }: AIChatSheetProps) {
  const [histories, setHistories] = useState(loadChatHistories);
  const historiesRef = useRef(histories);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [viewingDate, setViewingDate] = useState<string | null>(null);
  const [clearDate, setClearDate] = useState<string | null>(null);
  const displayedDate = viewingDate ?? planDate;
  const messages = histories[displayedDate];
  const historyDates = Object.keys(histories).sort().reverse().slice(0, CHAT_HISTORY_DAY_LIMIT)
    .filter((date) => date !== planDate);
  const yesterday = dateDaysFrom(planDate, -1);
  const [draft, setDraft] = useState('');
  const [mode, setMode] = useState<'voice' | 'keyboard'>('keyboard');
  const [pendingDate, setPendingDate] = useState<string>();
  const pending = pendingDate !== undefined;
  const [phase, setPhase] = useState<Phase>('idle');
  const [cancelZone, setCancelZone] = useState(false);
  const [partial, setPartial] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [tip, setTip] = useState('');
  const [micPermissionGranted, setMicPermissionGranted] = useState(false);
  const [undo, setUndo] = useState<{ date: string; messageId: string; run: () => string }>();
  const [viewport, setViewport] = useState<{ bottom: number; height?: number }>({ bottom: 0 });

  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const hold = useRef<Hold>(null);
  const micBusy = useRef(false);
  const speechAvailable = useRef<boolean | undefined>(undefined);
  const sending = useRef(false);
  const mounted = useRef(false);
  const live = useRef({ getContext, executeActions, planDate, viewingDate });
  live.current = { getContext, executeActions, planDate, viewingDate };

  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useLayoutEffect(() => {
    const stored = loadChatHistories();
    historiesRef.current = stored;
    setHistories(stored);
    setViewingDate(null);
    setClearDate(null);
    setDraft('');
    setTip('');
    cancelHold();
  }, [planDate]);

  function updateHistory(date: string, update: (messages: ChatMessage[]) => ChatMessage[]) {
    const next = { ...historiesRef.current };
    const entries = update(next[date] ?? []).slice(-CHAT_MESSAGES_PER_DAY);
    if (entries.length) next[date] = entries;
    else delete next[date];
    saveChatHistory(date, entries);
    historiesRef.current = next;
    setHistories(next);
  }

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
    setClearDate(null);
    const currentConfig = live.current.getContext().aiConfig;
    const voiceEnabled = Boolean(currentConfig.voiceInputEnabled) && canTranscribeAudio(currentConfig);
    if (!voiceEnabled) {
      setMode('keyboard');
    } else if (!canTranscribeAudio(currentConfig)) {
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
  }, [displayedDate, messages, pendingDate, open, viewport.height]);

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
    if (!text || sending.current || live.current.viewingDate || !mounted.current) return;
    const context = live.current.getContext();
    const date = context.planDate;
    if (date !== live.current.planDate) {
      setDraft(text);
      setMode('keyboard');
      setTip('节律日正在切换，请稍后发送。');
      return;
    }
    sending.current = true;
    const history = historiesRef.current[date] ?? [];
    updateHistory(date, (previous) => [...previous, message('user', text)]);
    setDraft('');
    setTip('');
    setClearDate(null);
    setPendingDate(date);
    try {
      const { reply, actions } = await chatWithAssistant({ ...context, history, userMessage: text });
      if (!mounted.current) return;
      const result = actions.length ? live.current.executeActions(actions, context.planDate) : undefined;
      const replyText = [reply, ...(result?.failures ?? [])].join('\n');
      const assistantMessage = { ...message('assistant', replyText), actionsApplied: result?.applied };
      if (result?.undo) setUndo({ date, messageId: assistantMessage.id, run: result.undo });
      updateHistory(date, (previous) => [...previous, assistantMessage]);
    } catch (error) {
      if (mounted.current && live.current.planDate === date) {
        setTip(errorText(error));
        setDraft(text);
        setMode('keyboard');
      }
    } finally {
      sending.current = false;
      if (mounted.current) setPendingDate(undefined);
    }
  }

  async function beginHold(pointerId: number, startY: number) {
    if (live.current.viewingDate || hold.current || sending.current || micBusy.current) return;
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
    if (!undo || viewingDate || undo.date !== planDate) return;
    const result = undo.run();
    updateHistory(planDate, (previous) => previous.map((entry) => entry.id === undo.messageId
      ? { ...entry, actionsApplied: undefined, content: entry.content + '\n' + result }
      : entry));
    setUndo(undefined);
  }

  function viewDate(date: string | null) {
    setViewingDate(date);
    setClearDate(null);
  }

  function confirmClear() {
    if (clearDate !== displayedDate || pendingDate === clearDate || phase !== 'idle') return;
    updateHistory(clearDate, () => []);
    if (undo?.date === clearDate) setUndo(undefined);
    if (viewingDate) viewDate(null);
    else {
      setClearDate(null);
      setDraft('');
      setTip('');
    }
  }

  if (!open) return null;
  const activeConfig = getContext().aiConfig;
  const voiceButtonEnabled = Boolean(activeConfig.voiceInputEnabled) && canTranscribeAudio(activeConfig);
  const effectiveMode = voiceButtonEnabled ? mode : 'keyboard';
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
        {historyDates.length > 0 && (
          <button type="button" className="liquid-btn grid h-10 w-10 shrink-0 place-items-center rounded-full disabled:opacity-40"
            title="往日聊天记录" aria-label="往日聊天记录" aria-expanded={historyOpen} disabled={phase !== 'idle'}
            onClick={() => setHistoryOpen((previous) => !previous)}>
            <History aria-hidden="true" className="h-4 w-4" />
          </button>
        )}
        <button type="button" className="liquid-btn grid h-10 w-10 shrink-0 place-items-center rounded-full disabled:opacity-40"
          title="清空聊天" aria-label="清空聊天"
          disabled={phase !== 'idle' || pendingDate === displayedDate || !messages?.length}
          onClick={() => setClearDate(displayedDate)}
        >
          <Trash2 className="h-4 w-4" />
        </button>
        <button type="button" className="liquid-btn grid h-10 w-10 shrink-0 place-items-center rounded-full"
          title="关闭助手" aria-label="关闭助手" onClick={onClose}
        >
          <X className="h-5 w-5" />
        </button>
      </header>

      {historyOpen && historyDates.length > 0 && (
        <nav className="flex shrink-0 gap-1.5 overflow-x-auto px-4 py-2" aria-label="按节律日查看聊天记录">
          <button type="button" aria-pressed={!viewingDate} disabled={phase !== 'idle'} onClick={() => viewDate(null)}
            className="liquid-btn min-h-9 shrink-0 rounded-full px-3 text-xs font-semibold">回到今日</button>
          {historyDates.map((date) => (
            <button type="button" key={date} title={date} aria-pressed={viewingDate === date} disabled={phase !== 'idle'}
              onClick={() => viewDate(date)}
              className={(viewingDate === date ? 'liquid-chip-active' : 'liquid-btn') + ' min-h-9 shrink-0 rounded-full px-3 text-xs font-semibold'}>
              {date === yesterday ? '昨天 ' : ''}{date.slice(5)}
            </button>
          ))}
        </nav>
      )}
      {viewingDate && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-1 border-b border-[var(--border)] px-4 py-1 text-xs text-[var(--text-secondary)]">
          <span>正在查看 {viewingDate} 的历史对话</span>
          <button type="button" className="min-h-9 font-semibold text-[var(--accent-text)]" onClick={() => viewDate(null)}>
            回到今日
          </button>
        </div>
      )}
      {clearDate === displayedDate && (
        <div role="group" aria-label="确认清空聊天"
          className="liquid-card mx-3 mt-2 flex shrink-0 flex-wrap items-center gap-x-2 rounded-xl px-3 py-1 text-xs">
          <span className="flex-1">{viewingDate ? '确定清空 ' + viewingDate + ' 的聊天记录？' : '确定清空今日聊天记录？'}</span>
          <button type="button" className="liquid-btn-soft min-h-9 rounded-full px-3 font-semibold" onClick={confirmClear}>
            确认清空
          </button>
          <button type="button" className="min-h-9 px-1 font-semibold" onClick={() => setClearDate(null)}>取消</button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4" role="log" aria-label="聊天记录">
        {!messages?.length && !viewingDate && (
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
          {messages?.map((entry) => (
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
                {!viewingDate && undo?.date === planDate && undo.messageId === entry.id && (
                  <button type="button" disabled={busy} className="mt-2 inline-flex min-h-8 items-center gap-1.5 text-xs font-semibold text-[var(--accent-text)] disabled:opacity-40"
                    onClick={undoLast}>
                    <RotateCcw className="h-3.5 w-3.5" />撤销刚才修改
                  </button>
                )}
              </div>
            </div>
          ))}
          {!viewingDate && pendingDate === planDate && (
            <div className="liquid-card inline-flex items-center gap-2 rounded-2xl px-3.5 py-2.5 text-xs text-[var(--text-secondary)]" role="status">
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" />正在回复…
            </div>
          )}
          <div ref={end} />
        </div>
      </div>

      {!viewingDate && <footer className="pb-safe shrink-0 border-t border-[var(--border)] px-3 pt-2">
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
          {voiceButtonEnabled && (
            <button type="button" aria-label={effectiveMode === 'voice' ? '切换到键盘模式' : '切换到语音模式'}
              title={effectiveMode === 'voice' ? '键盘模式' : '语音模式'} onClick={switchMode} disabled={busy}
              className="liquid-btn grid h-12 w-12 shrink-0 place-items-center rounded-full disabled:opacity-45">
              {effectiveMode === 'voice' ? <Keyboard className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </button>
          )}
          {effectiveMode === 'voice' ? (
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
      </footer>}
    </dialog>,
    document.body,
  );
}
