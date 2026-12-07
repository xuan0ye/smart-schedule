import { useRef, useState } from 'react';
import {
  Bell,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Download,
  Eye,
  EyeOff,
  LayoutGrid,
  ListChecks,
  Loader2,
  Palette,
  RotateCcw,
  Share2,
  Smartphone,
  Upload,
} from 'lucide-react';
import { testAIConnection, testVisionConnection } from '../lib/aiService';
import { CATEGORY_META } from '../lib/circadian';
import {
  isNativeAndroid,
  requestPinDesktopWidget,
  saveNativeBackupFile,
  shareNativeBackupText,
} from '../lib/nativeBridge';
import {
  getWebNotificationStatus,
  requestNotificationPermission,
  sendTestNotification,
} from '../lib/notifications';
import { AI_PROVIDER_PRESETS, exportAllData, importAllData } from '../lib/storage';
import { THEMES, type ThemePreference } from '../lib/themes';
import { computeCaffeineCutoff } from '../lib/time';
import type { AIConfig, AIProviderPreset, HabitTemplate, NotificationPrefs } from '../types/schedule';
import { HabitsPanel } from './HabitsPanel';

interface ProfilePanelProps {
  habits: HabitTemplate[];
  aiConfig: AIConfig;
  notifPrefs: NotificationPrefs;
  themePref: ThemePreference;
  widgetCount: number;
  onChangeTheme: (pref: ThemePreference) => void;
  onChangeHabits: (habits: HabitTemplate[]) => void;
  onChangeAIConfig: (config: AIConfig) => void;
  onChangeNotifPrefs: (prefs: NotificationPrefs) => void;
  onDataImported: () => void;
  onRestartSurvey: () => void;
  onWidgetPinned: () => void;
}

const PROVIDERS = Object.keys(AI_PROVIDER_PRESETS) as AIProviderPreset[];

export function ProfilePanel({
  habits,
  aiConfig,
  notifPrefs,
  themePref,
  widgetCount,
  onChangeTheme,
  onChangeHabits,
  onChangeAIConfig,
  onChangeNotifPrefs,
  onDataImported,
  onRestartSurvey,
  onWidgetPinned,
}: ProfilePanelProps) {
  const [openSection, setOpenSection] = useState<'habits' | 'ai' | 'devices' | null>(null);
  const [deviceTab, setDeviceTab] = useState<'android' | 'ios' | 'desktop'>('android');

  const [showKey, setShowKey] = useState(false);
  const [showSeparateVision, setShowSeparateVision] = useState(
    () =>
      Boolean(aiConfig.visionApiKey?.trim()) ||
      (Boolean(aiConfig.visionBaseUrl?.trim()) &&
        aiConfig.visionBaseUrl.trim() !== aiConfig.baseUrl.trim())
  );
  const [testing, setTesting] = useState<'text' | 'vision' | null>(null);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [notifMsg, setNotifMsg] = useState<string | null>(null);
  const [widgetMsg, setWidgetMsg] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const importInputRef = useRef<HTMLInputElement>(null);

  const enabledHabits = habits.filter((h) => h.enabled);
  const hasAIKey = Boolean(aiConfig.apiKey.trim());
  const cutoffPreview = computeCaffeineCutoff(
    aiConfig.targetBedTime,
    aiConfig.caffeineCutoffHoursBeforeBed
  );

  const toggleSection = (key: 'habits' | 'ai' | 'devices') => {
    setOpenSection((prev) => (prev === key ? null : key));
  };

  const handleSelectProvider = (provider: AIProviderPreset) => {
    const p = AI_PROVIDER_PRESETS[provider];
    const needSeparate = provider === 'deepseek';
    setShowSeparateVision(needSeparate);
    onChangeAIConfig({
      ...aiConfig,
      provider,
      baseUrl: p.baseUrl,
      model: p.defaultModel,
      visionBaseUrl: needSeparate ? AI_PROVIDER_PRESETS.qwen.baseUrl : '',
      visionApiKey: needSeparate ? aiConfig.visionApiKey : '',
      visionModel: p.defaultVisionModel,
    });
  };

  const handleTestAPI = async () => {
    setTesting('text');
    setTestResult(null);
    try {
      const reply = await testAIConnection(aiConfig);
      setTestResult({ ok: true, msg: `排程模型（${aiConfig.model}）正常：${reply}` });
    } catch (err) {
      setTestResult({
        ok: false,
        msg: err instanceof Error ? err.message : '连接失败，请检查接口地址与 Key',
      });
    } finally {
      setTesting(null);
    }
  };

  const handleTestVision = async () => {
    setTesting('vision');
    setTestResult(null);
    try {
      const reply = await testVisionConnection(aiConfig);
      const m = (aiConfig.visionModel || aiConfig.model).trim();
      setTestResult({ ok: true, msg: `识图模型（${m}）正常：${reply}` });
    } catch (err) {
      setTestResult({
        ok: false,
        msg: err instanceof Error ? err.message : '识图测试失败，请更换支持图片的模型名',
      });
    } finally {
      setTesting(null);
    }
  };

  const handleEnableNotifications = async () => {
    const status = await requestNotificationPermission();
    if (status === 'granted') {
      onChangeNotifPrefs({ ...notifPrefs, enabled: true });
      const sent = await sendTestNotification(notifPrefs);
      setNotifMsg(sent ? '已授权并发送测试提醒！' : '已开启通知权限！');
    } else if (status === 'unsupported') {
      setNotifMsg('当前浏览器不支持系统通知，添加到主屏幕或使用 Android 客户端可获得原生提醒。');
    } else {
      setNotifMsg('通知权限未开启，请在手机系统设置中允许通知。');
    }
  };

  const handlePinWidget = async () => {
    if (!isNativeAndroid()) {
      setWidgetMsg('桌面小部件需安装 Android APK 客户端后一键创建；iPhone 可在 Safari 点「添加到主屏幕」。');
      return;
    }
    const res = await requestPinDesktopWidget();
    onWidgetPinned();
    if (res.requested) {
      setWidgetMsg('已呼出系统添加确认框，请点「添加」放到桌面！若未弹窗，可在桌面双指捏合 → 添加小部件 → 底部「安卓小部件」找到「朝夕智排」。');
    } else {
      setWidgetMsg('当前桌面限制应用内直推小部件：请返回手机桌面双指捏合 → 添加小部件 → 滑到底部点「安卓小部件」→ 选择「朝夕智排」。');
    }
  };

  const handleCopyBackup = async () => {
    const data = exportAllData(true);
    try {
      await navigator.clipboard.writeText(data);
      setBackupMsg('已复制完整备份文本（含睡眠记录、习惯、AI 配置与主题），可直接粘贴到微信文件传输助手或备忘录保存！');
    } catch {
      setPasteText(data);
      setShowPasteBox(true);
      setBackupMsg('请全选复制下方文本框里的备份内容。');
    }
  };

  const handleShareBackup = async () => {
    const data = exportAllData(true);
    const ok = await shareNativeBackupText('朝夕智排完整数据备份', data);
    if (ok) {
      setBackupMsg('已呼出系统分享，可发到微信/QQ/备忘录永久留存。');
    } else {
      await handleCopyBackup();
    }
  };

  const handleExport = async () => {
    const data = exportAllData(true);
    const filename = `RhythmAI-backup-${new Date().toISOString().slice(0, 10)}.json`;
    if (isNativeAndroid()) {
      const res = await saveNativeBackupFile(filename, data);
      if (res.ok) {
        setBackupMsg(`已保存到：${res.displayPath}（打开系统“文件管理 → Download”就能看到）`);
        return;
      }
      setBackupMsg(`写入文件失败（${res.error || '权限不足'}），建议直接点「复制备份文本」或「分享备份」。`);
      return;
    }
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMsg(`已下载备份文件：${filename}`);
  };

  const handlePasteRestore = () => {
    if (!pasteText.trim()) return;
    try {
      importAllData(pasteText);
      onDataImported();
      setPasteText('');
      setShowPasteBox(false);
      setBackupMsg('数据、习惯、AI 配置与主题已全部恢复成功！');
    } catch (err) {
      setBackupMsg(err instanceof Error ? `恢复失败：${err.message}` : '备份格式不正确');
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      importAllData(text);
      onDataImported();
      setBackupMsg('文件备份恢复成功！');
    } catch (err) {
      setBackupMsg(err instanceof Error ? err.message : '导入失败');
    } finally {
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-3">
      {/* 0. Quick Theme Switcher Card */}
      <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
              <Palette className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[var(--text)]">外观主题</h2>
              <p className="text-[11px] text-[var(--text-muted)]">6 套质感皮肤，支持跟随系统明暗</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onChangeTheme('system')}
            className="rounded-xl border px-2.5 py-1 text-[11px] font-semibold transition"
            style={
              themePref === 'system'
                ? {
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-fg)',
                    borderColor: 'var(--accent)',
                  }
                : {
                    backgroundColor: 'var(--surface-2)',
                    color: 'var(--text-secondary)',
                    borderColor: 'var(--border)',
                  }
            }
          >
            跟随系统
          </button>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          {THEMES.map((t) => {
            const active = themePref === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeTheme(t.id)}
                className="flex flex-col items-start rounded-2xl border p-2.5 text-left transition active:scale-95"
                style={{
                  backgroundColor: t.swatches[0],
                  borderColor: active ? t.swatches[2] : 'rgba(128,128,128,0.22)',
                  boxShadow: active ? `0 0 0 1px ${t.swatches[2]}` : undefined,
                }}
              >
                <div className="flex w-full items-center justify-between">
                  <div className="flex items-center gap-1">
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-black/10"
                      style={{ backgroundColor: t.swatches[2] }}
                    />
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-black/10"
                      style={{ backgroundColor: t.swatches[1] }}
                    />
                  </div>
                  {active && (
                    <Check
                      className="h-3 w-3 stroke-[3]"
                      style={{ color: t.swatches[2] }}
                    />
                  )}
                </div>
                <span
                  className="mt-2 text-[11px] font-bold"
                  style={{ color: t.isDark ? '#F3F5FA' : '#1E1C18' }}
                >
                  {t.name}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 0.5 Desktop Widget Creation Card */}
      <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
              <LayoutGrid className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[var(--text)]">桌面提醒小部件</h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                {widgetCount > 0
                  ? `已放桌面 (${widgetCount} 个) · 自动随时间翻转并支持桌面打卡`
                  : '放桌面实时提醒当前任务、漏做告警，点一下直接打卡'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handlePinWidget}
            className="shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold active:scale-95"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            添加到桌面
          </button>
        </div>

        {/* Live miniature preview matching current theme */}
        <div
          className="mt-3 rounded-2xl border p-3"
          style={{ background: 'var(--hero-bg)', borderColor: 'var(--hero-border)' }}
        >
          <div className="flex items-center justify-between text-[10px]">
            <span className="font-semibold text-[var(--accent-text)]">正在进行</span>
            <span className="rounded-full bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[var(--text-muted)]">
              3/7
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-[var(--hero-text)]">上午深度专注块</p>
              <p className="font-mono text-[10px] text-[var(--hero-muted)]">09:00 – 10:30 · 还剩 35 分钟</p>
            </div>
            <span className="shrink-0 rounded-xl bg-[var(--surface-2)] px-2.5 py-1 text-[10px] font-bold text-[var(--hero-text)]">
              ✓ 完成
            </span>
          </div>
        </div>

        {widgetMsg && (
          <p className="mt-2.5 rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-xs leading-relaxed text-[var(--accent-text)]">
            {widgetMsg}
          </p>
        )}
      </div>

      {/* 1. My Rhythm & Habits Summary */}
      <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
              <ListChecks className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[var(--text)]">我的日常节奏</h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                {enabledHabits.length} 项 · {aiConfig.targetBedTime} 入睡 · 咖啡因截止 {cutoffPreview}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRestartSurvey}
            className="inline-flex items-center gap-1 rounded-xl bg-[var(--surface-2)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-secondary)] active:scale-95"
          >
            <RotateCcw className="h-3 w-3" />
            重选偏好
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {enabledHabits.map((h) => (
            <span
              key={h.id}
              className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-2)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)]"
            >
              <span>{CATEGORY_META[h.category].emoji}</span>
              <span>{h.title}</span>
            </span>
          ))}
        </div>

        <button
          type="button"
          onClick={() => toggleSection('habits')}
          className="mt-3 flex w-full items-center justify-between rounded-2xl bg-[var(--surface-2)] px-3.5 py-2.5 text-xs font-semibold text-[var(--text-secondary)]"
        >
          <span>精细调整每日习惯（增删 / 改时长）</span>
          {openSection === 'habits' ? (
            <ChevronUp className="h-4 w-4 text-[var(--text-muted)]" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[var(--text-muted)]" />
          )}
        </button>

        {openSection === 'habits' && (
          <div className="mt-3 border-t border-[var(--border)] pt-3">
            <HabitsPanel habits={habits} onChangeHabits={onChangeHabits} />
          </div>
        )}
      </div>

      {/* 2. Calm Notification Controls */}
      <div className="space-y-2.5 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
              <Bell className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[var(--text)]">防忘提醒</h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                {isNativeAndroid() ? 'Android 原生通知已就绪' : `浏览器提醒 (${getWebNotificationStatus()})`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleEnableNotifications}
            className="rounded-xl px-3 py-1.5 text-xs font-semibold active:scale-95"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            测试提醒
          </button>
        </div>

        {notifMsg && (
          <p className="rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--accent-text)]">
            {notifMsg}
          </p>
        )}

        <label className="flex items-center justify-between rounded-2xl bg-[var(--surface-2)] px-3.5 py-2.5 text-xs">
          <span className="font-medium text-[var(--text-secondary)]">到点提醒 & 超时未打卡二次提醒</span>
          <input
            type="checkbox"
            checked={notifPrefs.enabled}
            onChange={(e) => onChangeNotifPrefs({ ...notifPrefs, enabled: e.target.checked })}
            className="h-4 w-4 accent-[var(--accent)]"
          />
        </label>

        <label className="flex items-center justify-between rounded-2xl bg-[var(--surface-2)] px-3.5 py-2.5 text-xs">
          <span className="font-medium text-[var(--text-secondary)]">锁屏 / 状态栏常驻当前任务（Android）</span>
          <input
            type="checkbox"
            checked={notifPrefs.ongoingLockScreenCard}
            onChange={(e) =>
              onChangeNotifPrefs({ ...notifPrefs, ongoingLockScreenCard: e.target.checked })
            }
            className="h-4 w-4 accent-[var(--accent)]"
          />
        </label>
      </div>

      {/* 3. Collapsible AI Config */}
      <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <button
          type="button"
          onClick={() => toggleSection('ai')}
          className="flex w-full items-center justify-between text-left"
        >
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[var(--text)]">AI 模型与手表识图配置</h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                {hasAIKey
                  ? `已连接 · ${aiConfig.model} / 识图 ${aiConfig.visionModel || aiConfig.model}`
                  : '选填：不填也能用科学节律排程，填 Key 解锁 AI 与截图识图'}
              </p>
            </div>
          </div>
          {openSection === 'ai' ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
          )}
        </button>

        {openSection === 'ai' && (
          <div className="mt-4 space-y-3 border-t border-[var(--border)] pt-3.5">
            <div className="flex flex-wrap gap-1.5">
              {PROVIDERS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => handleSelectProvider(p)}
                  className="rounded-xl px-2.5 py-1.5 text-xs font-semibold transition"
                  style={
                    aiConfig.provider === p
                      ? { backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }
                      : { backgroundColor: 'var(--surface-2)', color: 'var(--text-secondary)' }
                  }
                >
                  {AI_PROVIDER_PRESETS[p].label}
                </button>
              ))}
            </div>

            <div>
              <label className="text-xs font-semibold text-[var(--text-secondary)]">API Base URL</label>
              <input
                type="url"
                value={aiConfig.baseUrl}
                onChange={(e) =>
                  onChangeAIConfig({
                    ...aiConfig,
                    baseUrl: e.target.value,
                    visionBaseUrl: showSeparateVision ? aiConfig.visionBaseUrl : '',
                  })
                }
                className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 font-mono text-xs text-[var(--text)] outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-[var(--text-secondary)]">API Key（仅存本机）</label>
              <div className="mt-1 flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={aiConfig.apiKey}
                  onChange={(e) => onChangeAIConfig({ ...aiConfig, apiKey: e.target.value })}
                  placeholder="sk-..."
                  className="w-full bg-transparent font-mono text-xs text-[var(--text)] outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className="text-[var(--text-muted)]"
                >
                  {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)]">排程模型名</label>
                <input
                  type="text"
                  value={aiConfig.model}
                  onChange={(e) => onChangeAIConfig({ ...aiConfig, model: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 font-mono text-xs text-[var(--text)] outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)]">手表截图识图模型</label>
                <input
                  type="text"
                  value={aiConfig.visionModel}
                  onChange={(e) => onChangeAIConfig({ ...aiConfig, visionModel: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 font-mono text-xs text-[var(--text)] outline-none"
                />
              </div>
            </div>

            {aiConfig.provider === 'qwen' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-[var(--text-muted)]">百炼识图推荐：</span>
                {['qwen-vl-plus', 'qwen-vl-max', 'qwen2.5-vl-72b-instruct', 'qwen3-vl-plus'].map(
                  (m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onChangeAIConfig({ ...aiConfig, visionModel: m })}
                      className="rounded-lg px-2 py-0.5 font-mono text-[10px] font-medium"
                      style={
                        aiConfig.visionModel === m
                          ? { backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }
                          : { backgroundColor: 'var(--surface-2)', color: 'var(--text-secondary)' }
                      }
                    >
                      {m}
                    </button>
                  )
                )}
              </div>
            )}

            <label className="flex items-center justify-between rounded-xl bg-[var(--surface-2)] px-3 py-2 text-[11px]">
              <span className="font-medium text-[var(--text-secondary)]">为识图单独指定接口和 Key</span>
              <input
                type="checkbox"
                checked={showSeparateVision}
                onChange={(e) => {
                  const enabled = e.target.checked;
                  setShowSeparateVision(enabled);
                  if (!enabled) {
                    onChangeAIConfig({ ...aiConfig, visionBaseUrl: '', visionApiKey: '' });
                  }
                }}
                className="h-4 w-4 accent-[var(--accent)]"
              />
            </label>

            {showSeparateVision && (
              <div
                className="space-y-2 rounded-2xl border p-3"
                style={{ backgroundColor: 'var(--warn-bg)', borderColor: 'var(--warn-border)' }}
              >
                <input
                  type="url"
                  value={aiConfig.visionBaseUrl}
                  onChange={(e) => onChangeAIConfig({ ...aiConfig, visionBaseUrl: e.target.value })}
                  placeholder="识图专用 Base URL（留空复用上方）"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--text)] outline-none"
                />
                <input
                  type="password"
                  value={aiConfig.visionApiKey}
                  onChange={(e) => onChangeAIConfig({ ...aiConfig, visionApiKey: e.target.value })}
                  placeholder="识图专用 API Key（留空复用上方）"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--text)] outline-none"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={testing !== null}
                onClick={handleTestAPI}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl py-2.5 text-xs font-semibold active:scale-95 disabled:opacity-60"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                {testing === 'text' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                测试排程模型
              </button>
              <button
                type="button"
                disabled={testing !== null}
                onClick={handleTestVision}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] py-2.5 text-xs font-semibold text-[var(--text)] active:scale-95 disabled:opacity-60"
              >
                {testing === 'vision' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                测试识图模型
              </button>
            </div>

            {testResult && (
              <div
                className="break-all rounded-xl border px-3 py-2 text-xs leading-relaxed"
                style={
                  testResult.ok
                    ? {
                        backgroundColor: 'var(--accent-soft)',
                        borderColor: 'var(--border)',
                        color: 'var(--accent-text)',
                      }
                    : {
                        backgroundColor: 'var(--warn-bg)',
                        borderColor: 'var(--warn-border)',
                        color: 'var(--warn-text)',
                      }
                }
              >
                {testResult.msg}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="rounded-xl bg-[var(--surface-2)] p-2.5">
                <label className="text-[11px] text-[var(--text-muted)]">目标入睡时间</label>
                <input
                  type="time"
                  value={aiConfig.targetBedTime}
                  onChange={(e) => onChangeAIConfig({ ...aiConfig, targetBedTime: e.target.value })}
                  className="mt-1 w-full bg-transparent font-mono text-sm font-bold text-[var(--text)] outline-none"
                />
              </div>
              <div className="rounded-xl bg-[var(--surface-2)] p-2.5">
                <label className="text-[11px] text-[var(--text-muted)]">目标睡眠（小时）</label>
                <input
                  type="number"
                  min={5.5}
                  max={10}
                  step={0.5}
                  value={aiConfig.targetSleepHours}
                  onChange={(e) =>
                    onChangeAIConfig({ ...aiConfig, targetSleepHours: Number(e.target.value) || 7.5 })
                  }
                  className="mt-1 w-full bg-transparent font-mono text-sm font-bold text-[var(--text)] outline-none"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 4. Collapsible Cross-OS Guide & Backup */}
      <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <button
          type="button"
          onClick={() => toggleSection('devices')}
          className="flex w-full items-center justify-between text-left"
        >
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
              <Smartphone className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[var(--text)]">全设备适配与数据备份</h3>
              <p className="text-[11px] text-[var(--text-muted)]">Android / iPhone / 电脑使用与备份恢复</p>
            </div>
          </div>
          {openSection === 'devices' ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
          )}
        </button>

        {openSection === 'devices' && (
          <div className="mt-3.5 space-y-3 border-t border-[var(--border)] pt-3">
            <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[var(--surface-2)] p-1">
              {(
                [
                  { id: 'android', label: 'Android' },
                  { id: 'ios', label: 'iPhone / iPad' },
                  { id: 'desktop', label: '电脑浏览器' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDeviceTab(t.id)}
                  className="rounded-xl py-1.5 text-xs font-semibold transition"
                  style={
                    deviceTab === t.id
                      ? { backgroundColor: 'var(--surface)', color: 'var(--text)' }
                      : { color: 'var(--text-muted)' }
                  }
                >
                  {t.label}
                </button>
              ))}
            </div>

            {deviceTab === 'android' && (
              <ul className="space-y-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                <li>• 支持所有品牌 Android 手机（小米、华为、荣耀、OPPO、vivo、三星、Pixel 等）。</li>
                <li>• 安装 APK 后，长按桌面 → 添加小部件 → 选「朝夕智排」即可放桌面。</li>
                <li>• 如需准时后台提醒，请在系统设置中开启自启动、允许锁屏通知并设为省电无限制。</li>
              </ul>
            )}

            {deviceTab === 'ios' && (
              <ul className="space-y-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                <li>• 用 Safari 打开网页版 → 点底部分享按钮 → 「添加到主屏幕」，即可全屏使用。</li>
                <li>• Apple Watch 用户直接在「健康 App」截一张睡眠页上传即可自动识别。</li>
              </ul>
            )}

            {deviceTab === 'desktop' && (
              <ul className="space-y-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                <li>• Chrome / Edge 地址栏右侧点「安装应用」即可变成独立桌面窗口。</li>
                <li>• 开启浏览器通知权限后，工作学习时会在右下角定时提醒。</li>
              </ul>
            )}

            <div className="space-y-2 border-t border-[var(--border)] pt-3">
              <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
                数据备份与一键恢复（含睡眠、习惯、AI 配置与主题）
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleCopyBackup}
                  className="inline-flex items-center justify-center gap-1.5 rounded-2xl py-2 text-xs font-semibold active:scale-95"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                >
                  <Copy className="h-3.5 w-3.5" />
                  复制备份文本
                </button>
                <button
                  type="button"
                  onClick={handleShareBackup}
                  className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] py-2 text-xs font-semibold text-[var(--text)] active:scale-95"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  分享到微信/笔记
                </button>
                <button
                  type="button"
                  onClick={handleExport}
                  className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] py-2 text-xs font-semibold text-[var(--text)] active:scale-95"
                >
                  <Download className="h-3.5 w-3.5" />
                  存到 Download
                </button>
                <button
                  type="button"
                  onClick={() => setShowPasteBox((v) => !v)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] py-2 text-xs font-semibold text-[var(--text)] active:scale-95"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  粘贴文本恢复
                </button>
              </div>

              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[var(--border-strong)] py-2 text-xs font-medium text-[var(--text-secondary)]"
              >
                <Upload className="h-3.5 w-3.5" />
                或从手机 JSON 文件恢复
              </button>

              {showPasteBox && (
                <div className="space-y-2 rounded-2xl bg-[var(--surface-2)] p-3">
                  <textarea
                    rows={4}
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    placeholder="把之前复制的备份文本粘贴到这里..."
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 font-mono text-[11px] text-[var(--text)] outline-none"
                  />
                  <button
                    type="button"
                    onClick={handlePasteRestore}
                    className="w-full rounded-xl py-2 text-xs font-semibold"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    确认恢复全部数据
                  </button>
                </div>
              )}

              <input
                ref={importInputRef}
                type="file"
                accept="application/json,.json,text/plain"
                onChange={handleImport}
                className="hidden"
              />
            </div>
            {backupMsg && (
              <p className="rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-xs leading-relaxed text-[var(--accent-text)]">
                {backupMsg}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
