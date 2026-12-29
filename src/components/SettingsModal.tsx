import React, { useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Disc3,
  ExternalLink,
  Film,
  FolderOpen,
  Heart,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  APP_NAME,
  APP_VERSION,
  GITHUB_REPO_URL,
  LICENSE_NAME,
  POLAR_SUPPORT_URL,
} from '../config/app';
import type {
  AppSettings,
  AppUpdateInfo,
  AudioFormat,
  DependencyStatus,
  InstallProgressEvent,
  Language,
  SubtitleMode,
  VideoFormat,
  VideoQuality,
} from '../shared/types';
import { timecodeToSeconds } from '../shared/ytdlpParser';
import type { TranslationDict } from '../i18n/translations';

interface SettingsModalProps {
  t: TranslationDict;
  settings: AppSettings;
  trimEnabled: boolean;
  trimStart: string;
  trimEnd: string;
  deps: DependencyStatus | null;
  appUpdate: AppUpdateInfo | null;
  checkingUpdate: boolean;
  youtubeConnected: boolean;
  installingTool: 'yt-dlp' | 'ffmpeg' | null;
  installProgress: Record<string, InstallProgressEvent | undefined>;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onUpdateTrim: (patch: { trimEnabled?: boolean; trimStart?: string; trimEnd?: string }) => void;
  onChooseFolder: () => void;
  onInstallDep: (tool: 'yt-dlp' | 'ffmpeg') => void;
  onUpdateYtdlp: () => void;
  onRecheckDeps: () => void;
  onCheckAppUpdates: () => void;
  onConnectYoutube: () => void;
  onDisconnectYoutube: () => void;
  onOpenExternal: (url: string) => void;
  onClose: () => void;
}

type SettingsTab = 'general' | 'audio' | 'video' | 'about';

export const SettingsModal: React.FC<SettingsModalProps> = ({
  t,
  settings,
  trimEnabled,
  trimStart,
  trimEnd,
  deps,
  appUpdate,
  checkingUpdate,
  youtubeConnected,
  installingTool,
  installProgress,
  onUpdateSettings,
  onUpdateTrim,
  onChooseFolder,
  onInstallDep,
  onUpdateYtdlp,
  onRecheckDeps,
  onCheckAppUpdates,
  onConnectYoutube,
  onDisconnectYoutube,
  onOpenExternal,
  onClose,
}) => {
  const [tab, setTab] = useState<SettingsTab>('general');

  const startSec = trimStart ? timecodeToSeconds(trimStart) : null;
  const endSec = trimEnd ? timecodeToSeconds(trimEnd) : null;
  const trimHasInput = Boolean(trimStart.trim() || trimEnd.trim());
  const trimInvalid =
    trimEnabled &&
    trimHasInput &&
    ((trimStart.trim() !== '' && startSec === null) ||
      (trimEnd.trim() !== '' && endSec === null) ||
      (startSec !== null && endSec !== null && endSec <= startSec));

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: 'general', label: t.settings.tabGeneral, icon: <SlidersHorizontal className="h-3.5 w-3.5" /> },
    { id: 'audio', label: t.settings.tabAudio, icon: <Disc3 className="h-3.5 w-3.5" /> },
    { id: 'video', label: t.settings.tabVideo, icon: <Film className="h-3.5 w-3.5" /> },
    { id: 'about', label: t.settings.tabAbout, icon: <Cpu className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#16171d] text-zinc-100">
      {/* macOS Preferences Top Header (clears traffic lights) */}
      <div className="app-drag relative flex h-11 shrink-0 items-center justify-between border-b border-white/[0.07] bg-[#16171d] px-3 pl-20 select-none">
        <div className="pointer-events-none absolute inset-x-0 flex items-center justify-center">
          <h2 className="text-[13px] font-semibold text-white">{t.settings.title}</h2>
        </div>
        <div />
        <button
          type="button"
          onClick={onClose}
          className="app-no-drag relative z-10 rounded-lg p-1 text-zinc-400 transition hover:bg-white/[0.08] hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* macOS-style Segmented Tabs */}
      <div className="grid grid-cols-4 gap-1 border-b border-white/[0.06] bg-[#121319] px-3 py-2">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`flex flex-col items-center gap-1 rounded-lg py-1.5 text-[10px] font-medium transition ${
              tab === item.id
                ? 'bg-violet-500/20 text-violet-200'
                : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-200'
            }`}
          >
            {item.icon}
            <span className="truncate">{item.label}</span>
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
        {tab === 'general' && (
          <>
            {/* Folder */}
            <div className="rounded-xl border border-white/[0.07] bg-[#111218] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-zinc-200">{t.settings.outputDir}</span>
                <button
                  type="button"
                  onClick={onChooseFolder}
                  className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-white/10"
                >
                  <FolderOpen className="h-3 w-3 text-violet-400" />
                  {t.settings.changeFolder}
                </button>
              </div>
              <p className="mt-1.5 truncate font-mono text-[10px] text-zinc-400">
                {settings.outputDir}
              </p>
            </div>

            {/* Language */}
            <div className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-[#111218] p-3">
              <span className="font-medium text-zinc-200">{t.settings.language}</span>
              <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#181922] p-0.5">
                {(['es', 'en'] as Language[]).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => onUpdateSettings({ language: lang })}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                      settings.language === lang
                        ? 'bg-violet-600 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {lang === 'es' ? 'Español' : 'English'}
                  </button>
                ))}
              </div>
            </div>

            {/* Built-in YouTube Account Sign-In (zero macOS Keychain prompt) */}
            <div className="rounded-xl border border-white/[0.07] bg-[#111218] p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-zinc-200">{t.settings.cookiesBrowser}</span>
                  {youtubeConnected && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" />
                      {t.settings.youtubeConnected}
                    </span>
                  )}
                </div>
                {youtubeConnected ? (
                  <button
                    type="button"
                    onClick={onDisconnectYoutube}
                    className="rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:bg-rose-500/15 hover:text-rose-200"
                  >
                    {t.settings.youtubeDisconnect}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onConnectYoutube}
                    className="rounded-lg bg-violet-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-violet-500"
                  >
                    {t.settings.youtubeConnect}
                  </button>
                )}
              </div>
              <p className="mt-1.5 text-[10px] leading-relaxed text-zinc-500">
                {t.settings.cookiesBrowserDesc}
              </p>
            </div>

            {/* Toggles */}
            <div className="space-y-2 rounded-xl border border-white/[0.07] bg-[#111218] p-3">
              <label className="flex cursor-pointer items-start justify-between gap-3">
                <div>
                  <p className="font-medium text-zinc-200">{t.settings.clipboardMonitor}</p>
                  <p className="text-[11px] text-zinc-500">{t.settings.clipboardDesc}</p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.clipboardMonitor}
                  onChange={(e) => onUpdateSettings({ clipboardMonitor: e.target.checked })}
                  className="mt-0.5 h-4 w-4 rounded accent-violet-500"
                />
              </label>

              <div className="border-t border-white/[0.06] pt-2">
                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <span className="text-zinc-300">{t.settings.autoNumbering}</span>
                  <input
                    type="checkbox"
                    checked={settings.autoNumbering}
                    onChange={(e) => onUpdateSettings({ autoNumbering: e.target.checked })}
                    className="h-4 w-4 rounded accent-violet-500"
                  />
                </label>
              </div>

              <div className="border-t border-white/[0.06] pt-2">
                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <span className="text-zinc-300">{t.settings.saveSubfolder}</span>
                  <input
                    type="checkbox"
                    checked={settings.savePlaylistInSubfolder}
                    onChange={(e) => onUpdateSettings({ savePlaylistInSubfolder: e.target.checked })}
                    className="h-4 w-4 rounded accent-violet-500"
                  />
                </label>
              </div>
            </div>
          </>
        )}

        {tab === 'audio' && (
          <>
            <div className="rounded-xl border border-white/[0.07] bg-[#111218] p-3">
              <p className="mb-2 font-medium text-zinc-200">{t.settings.audioFormat}</p>
              <div className="grid grid-cols-4 gap-1.5">
                {(['mp3', 'flac', 'wav', 'm4a'] as AudioFormat[]).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => onUpdateSettings({ audioFormat: fmt })}
                    className={`rounded-lg border py-2 text-center font-semibold uppercase transition ${
                      settings.audioFormat === fmt
                        ? 'border-violet-500/60 bg-violet-500/20 text-white'
                        : 'border-white/[0.07] bg-[#181922] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <div>{fmt}</div>
                    <div className="text-[9px] font-normal text-zinc-400">
                      {fmt === 'mp3' ? '320k' : fmt === 'flac' ? 'Lossless' : fmt === 'wav' ? 'PCM' : 'AAC'}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 rounded-xl border border-white/[0.07] bg-[#111218] p-3">
              <label className="flex cursor-pointer items-center justify-between gap-3">
                <span className="text-zinc-200">{t.settings.metadata}</span>
                <input
                  type="checkbox"
                  checked={settings.embedMetadata}
                  onChange={(e) => onUpdateSettings({ embedMetadata: e.target.checked })}
                  className="h-4 w-4 rounded accent-violet-500"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-white/[0.06] pt-2.5">
                <span className={settings.audioFormat === 'wav' ? 'text-zinc-500' : 'text-zinc-200'}>
                  {t.settings.coverArt}
                </span>
                <input
                  type="checkbox"
                  disabled={settings.audioFormat === 'wav'}
                  checked={settings.embedThumbnail}
                  onChange={(e) => onUpdateSettings({ embedThumbnail: e.target.checked })}
                  className="h-4 w-4 rounded accent-violet-500"
                />
              </label>
              {settings.audioFormat === 'wav' && (
                <p className="text-[10px] text-zinc-500">{t.settings.wavCoverHint}</p>
              )}

              <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-white/[0.06] pt-2.5">
                <span className="text-zinc-200">{t.settings.normalize}</span>
                <input
                  type="checkbox"
                  checked={settings.normalizeAudio}
                  onChange={(e) => onUpdateSettings({ normalizeAudio: e.target.checked })}
                  className="h-4 w-4 rounded accent-cyan-500"
                />
              </label>
            </div>

            {/* Trim */}
            <div className="rounded-xl border border-white/[0.07] bg-[#111218] p-3">
              <label className="flex cursor-pointer items-center justify-between">
                <span className="font-medium text-zinc-200">{t.settings.trim}</span>
                <input
                  type="checkbox"
                  checked={trimEnabled}
                  onChange={(e) => onUpdateTrim({ trimEnabled: e.target.checked })}
                  className="h-4 w-4 rounded accent-violet-500"
                />
              </label>
              {trimEnabled && (
                <div className="mt-2.5 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={trimStart}
                      onChange={(e) => onUpdateTrim({ trimStart: e.target.value })}
                      placeholder="0:00"
                      className="flex-1 rounded-lg border border-white/10 bg-[#181922] px-2.5 py-1.5 font-mono text-xs text-white outline-none focus:border-violet-500"
                    />
                    <span className="text-zinc-500">→</span>
                    <input
                      type="text"
                      value={trimEnd}
                      onChange={(e) => onUpdateTrim({ trimEnd: e.target.value })}
                      placeholder="3:30"
                      className="flex-1 rounded-lg border border-white/10 bg-[#181922] px-2.5 py-1.5 font-mono text-xs text-white outline-none focus:border-violet-500"
                    />
                  </div>
                  {trimInvalid && <p className="text-[10px] text-rose-400">{t.settings.trimInvalid}</p>}
                </div>
              )}
            </div>
          </>
        )}

        {tab === 'video' && (
          <>
            <div className="rounded-xl border border-white/[0.07] bg-[#111218] p-3">
              <p className="mb-2 font-medium text-zinc-200">{t.settings.videoQuality}</p>
              <div className="grid grid-cols-4 gap-1.5">
                {(['2160p', '1080p', '720p', 'best'] as VideoQuality[]).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onUpdateSettings({ videoQuality: q })}
                    className={`rounded-lg border py-2 text-center font-semibold transition ${
                      settings.videoQuality === q
                        ? 'border-cyan-500/60 bg-cyan-500/20 text-white'
                        : 'border-white/[0.07] bg-[#181922] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {q === '2160p' ? '4K' : q === 'best' ? 'MAX' : q}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-[#111218] p-3">
              <span className="font-medium text-zinc-200">{t.settings.videoContainer}</span>
              <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#181922] p-0.5">
                {(['mp4', 'mkv'] as VideoFormat[]).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => onUpdateSettings({ videoFormat: fmt })}
                    className={`rounded-md px-3 py-1 text-[11px] font-semibold uppercase transition ${
                      settings.videoFormat === fmt
                        ? 'bg-cyan-600 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 rounded-xl border border-white/[0.07] bg-[#111218] p-3">
              <div className="flex items-center justify-between">
                <span className="font-medium text-zinc-200">{t.settings.subtitles}</span>
                <select
                  value={settings.subtitleMode}
                  onChange={(e) => onUpdateSettings({ subtitleMode: e.target.value as SubtitleMode })}
                  className="rounded-lg border border-white/10 bg-[#181922] px-2.5 py-1 text-xs text-white outline-none"
                >
                  <option value="none">{t.settings.subsNone}</option>
                  <option value="embed">{t.settings.subsEmbed}</option>
                  <option value="srt">{t.settings.subsSrt}</option>
                </select>
              </div>
              {settings.subtitleMode !== 'none' && (
                <div className="flex items-center justify-between border-t border-white/[0.06] pt-2.5">
                  <span className="text-zinc-400">{t.settings.subsLangs}</span>
                  <input
                    type="text"
                    value={settings.subtitleLangs}
                    onChange={(e) => onUpdateSettings({ subtitleLangs: e.target.value })}
                    placeholder="es,en"
                    className="w-28 rounded-lg border border-white/10 bg-[#181922] px-2 py-1 font-mono text-xs text-white outline-none"
                  />
                </div>
              )}
            </div>
          </>
        )}

        {tab === 'about' && (
          <>
            {/* Local Engine Status */}
            <div className="space-y-2.5 rounded-xl border border-white/[0.07] bg-[#111218] p-3">
              <div className="flex items-center justify-between">
                <p className="font-medium text-zinc-200">{t.settings.enginesTitle}</p>
                <button
                  type="button"
                  onClick={onRecheckDeps}
                  className="flex items-center gap-1 text-[11px] text-violet-300 hover:text-violet-200"
                >
                  <RefreshCw className="h-3 w-3" />
                  {t.settings.recheck}
                </button>
              </div>
              <p className="text-[11px] text-zinc-400">{t.settings.enginesDesc}</p>

              {deps && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between rounded-lg bg-[#181922] px-2.5 py-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold text-white">yt-dlp</span>
                      {deps.ytdlp.installed && (
                        <span className="inline-flex items-center gap-1 text-[10px] text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" />
                          {deps.ytdlp.version || t.settings.installed}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={installingTool !== null}
                      onClick={deps.ytdlp.installed ? onUpdateYtdlp : () => onInstallDep('yt-dlp')}
                      className="flex items-center gap-1 rounded-md bg-violet-500/20 px-2 py-1 text-[10px] font-medium text-violet-200 hover:bg-violet-500/30 disabled:opacity-50"
                    >
                      {installingTool === 'yt-dlp' && <Loader2 className="h-3 w-3 animate-spin" />}
                      {deps.ytdlp.installed ? t.settings.updateYtdlp : t.settings.installNow}
                    </button>
                  </div>

                  <div className="flex items-center justify-between rounded-lg bg-[#181922] px-2.5 py-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold text-white">ffmpeg</span>
                      {deps.ffmpeg.installed && (
                        <span className="inline-flex items-center gap-1 text-[10px] text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" />
                          {deps.ffmpeg.version || t.settings.installed}
                        </span>
                      )}
                    </div>
                    {!deps.ffmpeg.installed && (
                      <button
                        type="button"
                        disabled={installingTool !== null}
                        onClick={() => onInstallDep('ffmpeg')}
                        className="flex items-center gap-1 rounded-md bg-cyan-500/20 px-2 py-1 text-[10px] font-medium text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-50"
                      >
                        {installingTool === 'ffmpeg' && <Loader2 className="h-3 w-3 animate-spin" />}
                        {t.settings.installNow}
                      </button>
                    )}
                  </div>

                  {(installProgress['yt-dlp']?.stage === 'downloading' ||
                    installProgress['ffmpeg']?.stage === 'downloading') && (
                    <p className="text-[10px] text-violet-300">
                      {installProgress['yt-dlp']?.message || installProgress['ffmpeg']?.message}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Polar.sh Open Source Support Card */}
            <div className="rounded-xl border border-fuchsia-500/25 bg-gradient-to-br from-violet-500/10 via-fuchsia-500/10 to-transparent p-3.5">
              <div className="flex items-center gap-2 font-semibold text-white">
                <Heart className="h-3.5 w-3.5 fill-fuchsia-400 text-fuchsia-400" />
                <span>{t.settings.polarTitle}</span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-zinc-300">
                {t.settings.polarDesc}
              </p>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenExternal(POLAR_SUPPORT_URL)}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 py-1.5 text-[11px] font-semibold text-white transition hover:brightness-110"
                >
                  <Heart className="h-3 w-3 fill-white" />
                  {t.settings.supportButton}
                  <ExternalLink className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenExternal(GITHUB_REPO_URL)}
                  className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] px-3 py-1.5 text-[11px] font-medium text-zinc-200 hover:bg-white/10"
                >
                  {t.settings.viewGithub}
                  <ExternalLink className="h-3 w-3" />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-[#111218] px-3 py-2.5">
              <div>
                <p className="text-[11px] font-medium text-zinc-200">
                  {APP_NAME} v{APP_VERSION} • {LICENSE_NAME}
                </p>
                {appUpdate && (
                  <p className="text-[10px] text-zinc-400">
                    {appUpdate.updateAvailable
                      ? t.settings.updateAvailableBanner.replace('{version}', appUpdate.latestVersion)
                      : t.settings.upToDate}
                  </p>
                )}
              </div>
              {appUpdate?.updateAvailable ? (
                <button
                  type="button"
                  onClick={() =>
                    onOpenExternal(appUpdate.assetDownloadUrl || appUpdate.releaseUrl)
                  }
                  className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                >
                  {t.settings.downloadUpdate}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={checkingUpdate}
                  onClick={onCheckAppUpdates}
                  className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-white/10 disabled:opacity-50"
                >
                  {checkingUpdate && <Loader2 className="h-3 w-3 animate-spin" />}
                  {checkingUpdate ? t.settings.checkingUpdates : t.settings.checkAppUpdates}
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {/* Bottom Done Bar */}
      <div className="flex justify-end border-t border-white/[0.07] bg-[#121319] px-4 py-2.5">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg bg-white/10 px-4 py-1 text-xs font-medium text-white transition hover:bg-white/15"
        >
          {t.settings.close}
        </button>
      </div>
    </div>
  );
};
