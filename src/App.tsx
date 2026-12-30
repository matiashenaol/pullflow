import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ClipboardCheck,
  ClipboardPaste,
  Disc3,
  Film,
  ListMusic,
  Loader2,
  SlidersHorizontal,
  Upload,
  Waves,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  AppUpdateInfo,
  AudioFormat,
  DependencyStatus,
  DownloadOptions,
  InstallProgressEvent,
  PlaylistEntry,
  ProbeResult,
  QueueItem,
  VideoQuality,
} from './shared/types';
import { isKnownMediaUrl, normalizeUrl, validateMediaUrl } from './shared/ytdlpParser';
import { getTranslations } from './i18n/translations';
import { TitleBar } from './components/TitleBar';
import { PlaylistModal } from './components/PlaylistModal';
import { DownloadQueue } from './components/DownloadQueue';
import { SettingsModal } from './components/SettingsModal';
import { AboutFooter } from './components/AboutFooter';

const SETTINGS_STORAGE_KEY = 'pullflow:settings:v3';

const DEFAULT_SETTINGS: AppSettings = {
  language: 'es',
  outputDir: '',
  clipboardMonitor: true,
  maxConcurrentDownloads: 2,
  defaultMode: 'audio',
  audioFormat: 'mp3',
  embedMetadata: true,
  embedThumbnail: true,
  normalizeAudio: false,
  videoQuality: '1080p',
  videoFormat: 'mp4',
  subtitleMode: 'none',
  subtitleLangs: 'es,en',
  autoNumbering: false,
  savePlaylistInSubfolder: true,
  cookiesBrowser: 'none',
};

function loadInitialSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AppSettings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(loadInitialSettings);
  const [trimEnabled, setTrimEnabled] = useState(false);
  const [trimStart, setTrimStart] = useState('');
  const [trimEnd, setTrimEnd] = useState('');

  const [urlInput, setUrlInput] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [isProbing, setIsProbing] = useState(false);
  const [activePlaylist, setActivePlaylist] = useState<ProbeResult | null>(null);

  const [deps, setDeps] = useState<DependencyStatus | null>(null);
  const [appUpdate, setAppUpdate] = useState<AppUpdateInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const [youtubeConnected, setYoutubeConnected] = useState(false);
  const [autoSetupState, setAutoSetupState] = useState<'idle' | 'running' | 'failed'>('idle');
  const [pendingUrlAfterSetup, setPendingUrlAfterSetup] = useState<string | null>(null);
  const [installingTool, setInstallingTool] = useState<'yt-dlp' | 'ffmpeg' | null>(null);
  const [installProgress, setInstallProgress] = useState<Record<string, InstallProgressEvent | undefined>>({});

  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [detectedClipboardUrl, setDetectedClipboardUrl] = useState<string | null>(null);
  const [clipboardBannerDismissed, setClipboardBannerDismissed] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const autoSetupTriggered = useRef(false);
  const t = getTranslations(settings.language);

  const currentDownloadOptions: DownloadOptions = {
    mode: settings.defaultMode,
    audioFormat: settings.audioFormat,
    embedMetadata: settings.embedMetadata,
    embedThumbnail: settings.embedThumbnail,
    normalizeAudio: settings.normalizeAudio,
    trimEnabled,
    trimStart,
    trimEnd,
    videoQuality: settings.videoQuality,
    videoFormat: settings.videoFormat,
    subtitleMode: settings.subtitleMode,
    subtitleLangs: settings.subtitleLangs,
    outputDir: settings.outputDir,
    autoNumbering: settings.autoNumbering,
    savePlaylistInSubfolder: settings.savePlaylistInSubfolder,
    cookiesBrowser: settings.cookiesBrowser,
  };

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const runSilentEngineSetup = useCallback(async () => {
    if (!window.pullflow) return;
    setAutoSetupState('running');
    try {
      const res = await window.pullflow.ensureDependencies();
      setDeps(res.status);
      setAutoSetupState(res.success ? 'idle' : 'failed');
    } catch {
      setAutoSetupState('failed');
    }
  }, []);

  const refreshDependencies = useCallback(async () => {
    if (!window.pullflow) return;
    const status = await window.pullflow.getDependencies();
    setDeps(status);
    if ((!status.ytdlp.installed || !status.ffmpeg.installed) && !autoSetupTriggered.current) {
      autoSetupTriggered.current = true;
      void runSilentEngineSetup();
    }
  }, [runSilentEngineSetup]);

  const checkAppUpdates = useCallback(async () => {
    if (!window.pullflow) return;
    setCheckingUpdate(true);
    try {
      const info = await window.pullflow.checkAppUpdates();
      setAppUpdate(info);
    } finally {
      setCheckingUpdate(false);
    }
  }, []);

  useEffect(() => {
    const api = window.pullflow;
    if (!api) return;

    void refreshDependencies();
    void checkAppUpdates();
    void api.getYoutubeAuthStatus().then((s) => setYoutubeConnected(s.connected));
    void api.getQueue().then(setQueue);

    if (!settings.outputDir) {
      void api.getDefaultDownloadDir().then((dir) => {
        if (dir) updateSettings({ outputDir: dir });
      });
    }

    const offQueue = api.onQueueUpdated(setQueue);
    const offInstall = api.onInstallProgress((event) => {
      setInstallProgress((prev) => ({ ...prev, [event.tool]: event }));
    });
    const offClipboard = api.onClipboardUrlDetected((detectedUrl) => {
      if (detectedUrl) {
        setDetectedClipboardUrl(detectedUrl);
        setClipboardBannerDismissed(false);
      } else {
        setDetectedClipboardUrl(null);
      }
    });

    return () => {
      offQueue();
      offInstall();
      offClipboard();
    };
  }, [checkAppUpdates, refreshDependencies, settings.outputDir, updateSettings]);

  useEffect(() => {
    if (!window.pullflow) return;
    void window.pullflow.setClipboardMonitor(settings.clipboardMonitor);
  }, [settings.clipboardMonitor]);

  useEffect(() => {
    if (!window.pullflow) return;
    void window.pullflow.setMaxConcurrency(settings.maxConcurrentDownloads);
  }, [settings.maxConcurrentDownloads]);

  const handleInstallDependency = async (tool: 'yt-dlp' | 'ffmpeg') => {
    if (!window.pullflow || installingTool) return;
    setInstallingTool(tool);
    try {
      const res = await window.pullflow.installDependency(tool);
      setDeps(res.status);
    } finally {
      setInstallingTool(null);
    }
  };

  const handleUpdateYtdlp = async () => {
    if (!window.pullflow || installingTool) return;
    setInstallingTool('yt-dlp');
    try {
      const res = await window.pullflow.updateYtdlp();
      setDeps(res.status);
    } finally {
      setInstallingTool(null);
    }
  };

  const handleChooseFolder = async () => {
    if (!window.pullflow) return;
    const chosen = await window.pullflow.chooseDirectory(settings.outputDir);
    if (chosen) updateSettings({ outputDir: chosen });
  };

  const analyzeAndQueueUrl = useCallback(
    async (rawInput: string) => {
      setInputError(null);
      const validation = validateMediaUrl(rawInput);
      if (!validation.valid || !validation.url) {
        setInputError(
          validation.reason === 'NOT_MEDIA_SITE' ? t.home.notMediaUrl : t.home.invalidUrl
        );
        return;
      }

      if (!window.pullflow) return;
      if (autoSetupState === 'running' || (deps && !deps.ytdlp.installed)) {
        setPendingUrlAfterSetup(validation.url);
        setInputError(t.home.engineNotReady);
        return;
      }

      setIsProbing(true);
      try {
        const probe = await window.pullflow.probeUrl(validation.url);
        if (probe.isPlaylist && probe.entries.length > 0) {
          setActivePlaylist(probe);
        } else {
          const entry = probe.entries[0];
          await window.pullflow.enqueueDownloads([
            {
              url: entry?.url || probe.url,
              title: entry?.title || probe.title,
              uploader: entry?.uploader || probe.uploader,
              thumbnail: entry?.thumbnail || probe.thumbnail,
              options: currentDownloadOptions,
            },
          ]);
          setUrlInput('');
        }
      } catch (err) {
        const rawMsg = err instanceof Error ? err.message : String(err);
        const cleanMsg = rawMsg.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, '');
        if (cleanMsg.includes('YTDLP_NOT_INSTALLED')) {
          setInputError(t.home.engineNotReady);
        } else if (cleanMsg.includes('NO_MEDIA_FOUND')) {
          setInputError(t.home.notMediaUrl);
        } else {
          setInputError(cleanMsg);
        }
      } finally {
        setIsProbing(false);
      }
    },
    [autoSetupState, currentDownloadOptions, deps, t.home.engineNotReady, t.home.invalidUrl, t.home.notMediaUrl]
  );

  useEffect(() => {
    const api = window.pullflow;
    if (!api) return;
    return api.onDeepLinkUrl(({ url, mode, format }) => {
      if (mode) updateSettings({ defaultMode: mode });
      if (format && ['mp3', 'flac', 'wav', 'm4a'].includes(format)) {
        updateSettings({ defaultMode: 'audio', audioFormat: format as AudioFormat });
      } else if (format === '4k') {
        updateSettings({ defaultMode: 'video', videoQuality: '2160p', videoFormat: 'mp4' });
      }
      setUrlInput(url);
      void analyzeAndQueueUrl(url);
    });
  }, [analyzeAndQueueUrl, updateSettings]);

  useEffect(() => {
    if (
      pendingUrlAfterSetup &&
      autoSetupState === 'idle' &&
      deps?.ytdlp.installed &&
      deps?.ffmpeg.installed
    ) {
      const target = pendingUrlAfterSetup;
      setPendingUrlAfterSetup(null);
      setInputError(null);
      void analyzeAndQueueUrl(target);
    }
  }, [analyzeAndQueueUrl, autoSetupState, deps, pendingUrlAfterSetup]);

  const handleConnectYoutube = async () => {
    if (!window.pullflow) return;
    const res = await window.pullflow.connectYoutubeAccount();
    setYoutubeConnected(res.connected);
    if (res.connected) {
      // Automatically resume paused items & retry failed auth items
      await window.pullflow.resumeAllDownloads();
      for (const item of queue) {
        if (item.status === 'failed' && item.error && /sign in|not a bot|cookies/i.test(item.error)) {
          await window.pullflow.retryDownload(item.id);
        }
      }
    }
  };

  const handleDisconnectYoutube = async () => {
    if (!window.pullflow) return;
    const res = await window.pullflow.disconnectYoutubeAccount();
    setYoutubeConnected(res.connected);
  };

  const handlePaste = async () => {
    let text = '';
    if (window.pullflow) {
      text = await window.pullflow.readClipboardText();
    } else if (navigator.clipboard) {
      text = await navigator.clipboard.readText();
    }
    if (isKnownMediaUrl(text)) {
      const validation = validateMediaUrl(text);
      if (validation.valid && validation.url) {
        setUrlInput(validation.url);
        setInputError(null);
        setClipboardBannerDismissed(true);
      }
    }
  };

  const handleConfirmPlaylist = async (selected: PlaylistEntry[], options: DownloadOptions) => {
    if (!window.pullflow || selected.length === 0) return;
    setActivePlaylist(null);
    setUrlInput('');
    await window.pullflow.enqueueDownloads(
      selected.map((entry, idx) => ({
        url: entry.url,
        title: entry.title,
        uploader: entry.uploader,
        thumbnail: entry.thumbnail,
        playlistIndex: idx + 1,
        options,
      }))
    );
  };

  const handleOpenExternal = (url: string) => {
    if (window.pullflow) {
      void window.pullflow.openExternal(url);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!isDraggingOver) setIsDraggingOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget === e.target) setIsDraggingOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(false);
    const uriList = e.dataTransfer.getData('text/uri-list');
    const plain = e.dataTransfer.getData('text/plain');
    const candidate = normalizeUrl(uriList || plain);
    if (candidate) {
      setUrlInput(candidate);
      setInputError(null);
      if (validateMediaUrl(candidate).valid) {
        void analyzeAndQueueUrl(candidate);
      }
    }
  };

  const validation = urlInput.trim() ? validateMediaUrl(urlInput) : null;
  const isPlaylistInput = Boolean(validation?.valid && validation.isLikelyPlaylist);
  const activeSetupProgress =
    installProgress['yt-dlp']?.stage === 'downloading'
      ? installProgress['yt-dlp']?.progress
      : installProgress['ffmpeg']?.progress;

  const isEmptyQueue = queue.length === 0;

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative flex h-screen flex-col overflow-hidden bg-[#111217] text-zinc-100"
    >
      {/* Subtle Top Ambient Glow */}
      <div className="pointer-events-none fixed inset-x-0 top-0 h-56 bg-[radial-gradient(ellipse_at_top,_rgba(139,92,246,0.12),_transparent_70%)]" />

      <TitleBar
        t={t}
        language={settings.language}
        detectedClipboardUrl={detectedClipboardUrl}
        onPasteFromClipboard={() => void handlePaste()}
        onToggleLanguage={() =>
          updateSettings({ language: settings.language === 'es' ? 'en' : 'es' })
        }
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {/* Silent first-run setup indicator (auto-hides once ready) */}
      {autoSetupState === 'running' && (
        <div className="relative z-20 mx-3.5 mt-2.5 rounded-xl border border-violet-500/25 bg-violet-500/10 px-3 py-2 text-[11px]">
          <div className="flex items-center justify-between text-violet-200">
            <span className="flex items-center gap-1.5">
              <Loader2 className="h-3 w-3 animate-spin" />
              {t.setup.preparing}
            </span>
            {typeof activeSetupProgress === 'number' && (
              <span className="font-mono">{Math.round(activeSetupProgress)}%</span>
            )}
          </div>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-violet-500 to-cyan-400 transition-all duration-300"
              style={{ width: `${Math.max(12, activeSetupProgress ?? 30)}%` }}
            />
          </div>
        </div>
      )}

      {autoSetupState === 'failed' && (
        <div className="relative z-20 mx-3.5 mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
          <span className="truncate">{t.setup.failed}</span>
          <button
            type="button"
            onClick={() => void runSilentEngineSetup()}
            className="shrink-0 rounded-md bg-amber-500/25 px-2.5 py-0.5 font-medium text-white hover:bg-amber-500/40"
          >
            {t.setup.retry}
          </button>
        </div>
      )}

      {/* App Update Banner (only shown when a newer GitHub Release exists) */}
      {appUpdate?.updateAvailable && !updateBannerDismissed && (
        <div className="relative z-20 mx-3.5 mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] text-emerald-200">
          <span className="truncate font-medium">
            {t.settings.updateAvailableBanner.replace('{version}', appUpdate.latestVersion)}
          </span>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() =>
                handleOpenExternal(appUpdate.assetDownloadUrl || appUpdate.releaseUrl)
              }
              className="rounded-md bg-emerald-600 px-2.5 py-0.5 font-semibold text-white hover:bg-emerald-500"
            >
              {t.settings.downloadUpdate}
            </button>
            <button
              type="button"
              onClick={() => setUpdateBannerDismissed(true)}
              className="rounded p-0.5 text-emerald-200/70 hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}

      {/* Discreet Clipboard Recommendation Toast */}
      {settings.clipboardMonitor && detectedClipboardUrl && !clipboardBannerDismissed && (
        <div className="relative z-20 mx-3.5 mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-violet-500/30 bg-violet-500/15 px-3 py-1.5 text-[11px]">
          <div className="flex min-w-0 items-center gap-1.5">
            <ClipboardCheck className="h-3.5 w-3.5 shrink-0 text-violet-300" />
            <span className="shrink-0 font-medium text-violet-100">{t.home.clipboardBanner}:</span>
            <span className="truncate font-mono text-[10px] text-violet-200/80">
              {detectedClipboardUrl}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => {
                const target = detectedClipboardUrl;
                setClipboardBannerDismissed(true);
                setUrlInput(target);
                setInputError(null);
              }}
              className="rounded-md bg-violet-500 px-2 py-0.5 font-semibold text-white hover:bg-violet-400"
            >
              {t.home.paste}
            </button>
            <button
              type="button"
              onClick={() => setClipboardBannerDismissed(true)}
              className="rounded p-0.5 text-violet-200/70 hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <main className="relative z-10 flex min-h-0 flex-1 flex-col px-4 py-3.5">
        {isEmptyQueue ? (
          /* Zen PullTube-inspired empty dropzone */
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 via-fuchsia-500 to-cyan-400 shadow-lg shadow-violet-500/20">
              <Waves className="h-6 w-6 text-white" />
            </div>

            <h1 className="text-xl font-semibold tracking-tight text-white">
              {t.home.heroTitle}
            </h1>
            <p className="mt-1 max-w-[320px] text-xs leading-relaxed text-zinc-400">
              {t.home.heroSubtitle}
            </p>

            {/* Clean Single URL Pill Input */}
            <div className="mt-5 w-full max-w-[380px]">
              <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#191b23] p-1.5 shadow-inner transition focus-within:border-violet-500/60">
                <button
                  type="button"
                  onClick={handlePaste}
                  title={t.home.paste}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/[0.07] hover:text-white"
                >
                  <ClipboardPaste className="h-4 w-4" />
                </button>

                <input
                  type="text"
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    if (inputError) setInputError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !isProbing) {
                      e.preventDefault();
                      void analyzeAndQueueUrl(urlInput);
                    }
                  }}
                  placeholder={t.home.inputPlaceholder}
                  className="min-w-0 flex-1 bg-transparent text-xs text-white placeholder-zinc-500 outline-none"
                />

                <button
                  type="button"
                  disabled={isProbing || !urlInput.trim()}
                  onClick={() => void analyzeAndQueueUrl(urlInput)}
                  className="flex h-8 shrink-0 items-center gap-1 rounded-lg bg-violet-600 px-3 text-xs font-semibold text-white transition hover:bg-violet-500 disabled:opacity-35"
                >
                  {isProbing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : isPlaylistInput ? (
                    <ListMusic className="h-3.5 w-3.5" />
                  ) : (
                    <ArrowRight className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              {isProbing && (
                <div className="mt-2.5 rounded-xl border border-violet-500/25 bg-violet-500/10 px-3 py-2 text-left">
                  <div className="flex items-center gap-2 text-[11px] font-medium text-violet-200">
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-violet-300" />
                    <span>{isPlaylistInput ? t.home.indexingPlaylist : t.home.analyzing}</span>
                  </div>
                  <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full w-2/3 animate-pulse rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-cyan-400" />
                  </div>
                </div>
              )}

              {inputError && (
                <p className="mt-2 text-[11px] text-rose-400">{inputError}</p>
              )}
            </div>

            {/* Compact Quick Format Bar */}
            <div className="mt-6 flex flex-col items-center gap-2.5">
              <div className="inline-flex rounded-xl border border-white/[0.08] bg-[#181a22] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => updateSettings({ defaultMode: 'audio' })}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1 font-medium transition ${
                    settings.defaultMode === 'audio'
                      ? 'bg-violet-600 text-white shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Disc3 className="h-3.5 w-3.5" />
                  {t.home.audioMode}
                </button>
                <button
                  type="button"
                  onClick={() => updateSettings({ defaultMode: 'video' })}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1 font-medium transition ${
                    settings.defaultMode === 'video'
                      ? 'bg-cyan-600 text-white shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Film className="h-3.5 w-3.5" />
                  {t.home.videoMode}
                </button>
              </div>

              {/* Quality / Format mini pills */}
              <div className="flex flex-wrap items-center justify-center gap-1">
                {settings.defaultMode === 'audio'
                  ? (['mp3', 'flac', 'wav', 'm4a'] as AudioFormat[]).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => updateSettings({ audioFormat: fmt })}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-medium uppercase transition ${
                          settings.audioFormat === fmt
                            ? 'bg-white/15 text-white'
                            : 'text-zinc-500 hover:bg-white/[0.05] hover:text-zinc-300'
                        }`}
                      >
                        {fmt === 'mp3' ? 'MP3 320k' : fmt}
                      </button>
                    ))
                  : (['2160p', '1080p', '720p', 'best'] as VideoQuality[]).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => updateSettings({ videoQuality: q })}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                          settings.videoQuality === q
                            ? 'bg-white/15 text-white'
                            : 'text-zinc-500 hover:bg-white/[0.05] hover:text-zinc-300'
                        }`}
                      >
                        {q === '2160p' ? '4K' : q === 'best' ? t.home.bestAvailable : q}
                      </button>
                    ))}
              </div>

              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="mt-1 flex items-center gap-1.5 text-[11px] text-zinc-500 transition hover:text-zinc-300"
              >
                <SlidersHorizontal className="h-3 w-3" />
                <span>
                  {t.home.customize}
                  {settings.defaultMode === 'audio' && settings.normalizeAudio ? ' • -14 LUFS' : ''}
                  {trimEnabled ? ' • Trim' : ''}
                </span>
              </button>
            </div>
          </div>
        ) : (
          /* Compact Active Queue Workspace */
          <div className="flex min-h-0 flex-1 flex-col gap-3">
            {/* Compact Top URL + Quick Mode Strip */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#181a22] p-1 focus-within:border-violet-500/60">
                <button
                  type="button"
                  onClick={handlePaste}
                  title={t.home.paste}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.07] hover:text-white"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                </button>
                <input
                  type="text"
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    if (inputError) setInputError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !isProbing) {
                      e.preventDefault();
                      void analyzeAndQueueUrl(urlInput);
                    }
                  }}
                  placeholder={t.home.heroTitle}
                  className="min-w-0 flex-1 bg-transparent text-xs text-white placeholder-zinc-500 outline-none"
                />
                <button
                  type="button"
                  disabled={isProbing || !urlInput.trim()}
                  onClick={() => void analyzeAndQueueUrl(urlInput)}
                  className="flex h-7 shrink-0 items-center gap-1 rounded-lg bg-violet-600 px-2.5 text-[11px] font-semibold text-white hover:bg-violet-500 disabled:opacity-35"
                >
                  {isProbing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ArrowRight className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              {isProbing && (
                <div className="rounded-lg border border-violet-500/25 bg-violet-500/10 px-2.5 py-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] text-violet-200">
                    <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                    <span>{isPlaylistInput ? t.home.indexingPlaylist : t.home.analyzing}</span>
                  </div>
                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full w-2/3 animate-pulse rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-cyan-400" />
                  </div>
                </div>
              )}

              {inputError && <p className="text-[11px] text-rose-400">{inputError}</p>}

              <div className="flex items-center justify-between text-[11px]">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      updateSettings({
                        defaultMode: settings.defaultMode === 'audio' ? 'video' : 'audio',
                      })
                    }
                    className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#181a22] px-2 py-0.5 font-medium text-zinc-200 hover:bg-white/10"
                  >
                    {settings.defaultMode === 'audio' ? (
                      <>
                        <Disc3 className="h-3 w-3 text-violet-400" />
                        <span>{settings.audioFormat.toUpperCase()}</span>
                      </>
                    ) : (
                      <>
                        <Film className="h-3 w-3 text-cyan-400" />
                        <span>
                          {settings.videoQuality === '2160p'
                            ? '4K'
                            : settings.videoQuality === 'best'
                              ? 'MAX'
                              : settings.videoQuality}{' '}
                          {settings.videoFormat.toUpperCase()}
                        </span>
                      </>
                    )}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className="flex items-center gap-1 text-zinc-400 hover:text-zinc-200"
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  <span>{t.home.customize}</span>
                </button>
              </div>
            </div>

            <DownloadQueue
              t={t}
              queue={queue}
              onPause={(id) => void window.pullflow?.pauseDownload(id)}
              onResume={(id) => void window.pullflow?.resumeDownload(id)}
              onCancel={(id) => void window.pullflow?.cancelDownload(id)}
              onPauseAll={() => void window.pullflow?.pauseAllDownloads()}
              onResumeAll={() => void window.pullflow?.resumeAllDownloads()}
              onCancelAll={() => void window.pullflow?.cancelAllDownloads()}
              onRetry={(id) => void window.pullflow?.retryDownload(id)}
              onRemove={(id) => void window.pullflow?.removeDownload(id)}
              onReveal={(filePath) => void window.pullflow?.revealInFinder(filePath)}
              onClearCompleted={() => void window.pullflow?.clearCompleted()}
              onConnectYoutube={() => void handleConnectYoutube()}
            />
          </div>
        )}
      </main>

      <AboutFooter
        t={t}
        outputDir={settings.outputDir}
        onRevealFolder={() => {
          if (settings.outputDir) void window.pullflow?.revealInFinder(settings.outputDir);
        }}
        onOpenExternal={handleOpenExternal}
      />

      {/* Drag & Drop Overlay */}
      {isDraggingOver && (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          onDragLeave={() => setIsDraggingOver(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111217]/90 p-6 backdrop-blur-md"
        >
          <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-violet-400/70 bg-violet-500/10 px-8 py-8 text-center">
            <Upload className="h-7 w-7 text-violet-300" />
            <p className="text-sm font-semibold text-white">{t.home.dropTitle}</p>
            <p className="text-[11px] text-zinc-400">{t.home.dropSubtitle}</p>
          </div>
        </div>
      )}

      {/* Playlist Sheet */}
      {activePlaylist && (
        <PlaylistModal
          t={t}
          probe={activePlaylist}
          defaultOptions={currentDownloadOptions}
          onConfirm={handleConfirmPlaylist}
          onClose={() => setActivePlaylist(null)}
        />
      )}

      {/* Preferences Sheet */}
      {settingsOpen && (
        <SettingsModal
          t={t}
          settings={settings}
          trimEnabled={trimEnabled}
          trimStart={trimStart}
          trimEnd={trimEnd}
          deps={deps}
          appUpdate={appUpdate}
          checkingUpdate={checkingUpdate}
          youtubeConnected={youtubeConnected}
          installingTool={installingTool}
          installProgress={installProgress}
          onUpdateSettings={updateSettings}
          onUpdateTrim={(patch) => {
            if (patch.trimEnabled !== undefined) setTrimEnabled(patch.trimEnabled);
            if (patch.trimStart !== undefined) setTrimStart(patch.trimStart);
            if (patch.trimEnd !== undefined) setTrimEnd(patch.trimEnd);
          }}
          onChooseFolder={() => void handleChooseFolder()}
          onInstallDep={handleInstallDependency}
          onUpdateYtdlp={handleUpdateYtdlp}
          onRecheckDeps={refreshDependencies}
          onCheckAppUpdates={() => void checkAppUpdates()}
          onConnectYoutube={() => void handleConnectYoutube()}
          onDisconnectYoutube={() => void handleDisconnectYoutube()}
          onOpenExternal={handleOpenExternal}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}
