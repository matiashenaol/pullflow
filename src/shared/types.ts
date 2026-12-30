export type Language = 'es' | 'en';

export type MediaMode = 'audio' | 'video';

export type AudioFormat = 'mp3' | 'flac' | 'wav' | 'm4a';

export type VideoQuality = '2160p' | '1080p' | '720p' | 'best';

export type VideoFormat = 'mp4' | 'mkv';

export type SubtitleMode = 'none' | 'embed' | 'srt';

export type CookieBrowser = 'none' | 'chrome' | 'safari' | 'brave' | 'edge' | 'firefox';

export type PlatformId =
  | 'youtube'
  | 'soundcloud'
  | 'vimeo'
  | 'bandcamp'
  | 'tiktok'
  | 'twitter'
  | 'instagram'
  | 'twitch'
  | 'generic';

export interface DownloadOptions {
  mode: MediaMode;
  audioFormat: AudioFormat;
  embedMetadata: boolean;
  embedThumbnail: boolean;
  normalizeAudio: boolean;
  trimEnabled: boolean;
  trimStart: string;
  trimEnd: string;
  videoQuality: VideoQuality;
  videoFormat: VideoFormat;
  subtitleMode: SubtitleMode;
  subtitleLangs: string;
  outputDir: string;
  autoNumbering: boolean;
  savePlaylistInSubfolder?: boolean;
  cookiesBrowser?: CookieBrowser;
  cookiesFilePath?: string | null;
}

export interface PlaylistEntry {
  id: string;
  index: number;
  title: string;
  url: string;
  duration?: number;
  uploader?: string;
  thumbnail?: string;
}

export interface ProbeResult {
  isPlaylist: boolean;
  title: string;
  uploader?: string;
  thumbnail?: string;
  duration?: number;
  url: string;
  platform: PlatformId;
  entries: PlaylistEntry[];
}

export type DownloadStatus =
  | 'queued'
  | 'fetching'
  | 'downloading'
  | 'processing'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface QueueItem {
  id: string;
  url: string;
  title: string;
  uploader?: string;
  thumbnail?: string;
  platform: PlatformId;
  playlistIndex?: number;
  options: DownloadOptions;
  status: DownloadStatus;
  progress: number;
  speed?: string;
  eta?: string;
  totalSize?: string;
  stageDetail?: string;
  outputPath?: string;
  error?: string;
  createdAt: number;
  completedAt?: number;
}

export interface EnqueueRequest {
  url: string;
  title?: string;
  uploader?: string;
  thumbnail?: string;
  playlistIndex?: number;
  options: DownloadOptions;
}

export interface BinaryInfo {
  installed: boolean;
  path: string | null;
  version: string | null;
  source: 'managed' | 'bundled' | 'homebrew' | 'system' | null;
}

export interface DependencyStatus {
  ytdlp: BinaryInfo;
  ffmpeg: BinaryInfo;
  homebrewAvailable: boolean;
  managedBinDir: string;
}

export interface InstallProgressEvent {
  tool: 'yt-dlp' | 'ffmpeg';
  stage: 'downloading' | 'extracting' | 'verifying' | 'done' | 'error';
  progress?: number;
  message: string;
}

export interface AppSettings {
  language: Language;
  outputDir: string;
  clipboardMonitor: boolean;
  maxConcurrentDownloads: number;
  defaultMode: MediaMode;
  audioFormat: AudioFormat;
  embedMetadata: boolean;
  embedThumbnail: boolean;
  normalizeAudio: boolean;
  videoQuality: VideoQuality;
  videoFormat: VideoFormat;
  subtitleMode: SubtitleMode;
  subtitleLangs: string;
  autoNumbering: boolean;
  savePlaylistInSubfolder: boolean;
  cookiesBrowser: CookieBrowser;
}

export interface AppUpdateInfo {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  releaseUrl: string;
  assetDownloadUrl: string | null;
}

export interface PullFlowBridge {
  getDependencies: () => Promise<DependencyStatus>;
  ensureDependencies: () => Promise<{ success: boolean; message: string; status: DependencyStatus }>;
  installDependency: (tool: 'yt-dlp' | 'ffmpeg') => Promise<{ success: boolean; message: string; status: DependencyStatus }>;
  updateYtdlp: () => Promise<{ success: boolean; message: string; status: DependencyStatus }>;
  checkAppUpdates: () => Promise<AppUpdateInfo>;
  getDefaultDownloadDir: () => Promise<string>;
  chooseDirectory: (currentDir?: string) => Promise<string | null>;
  probeUrl: (url: string, cookiesBrowser?: CookieBrowser) => Promise<ProbeResult>;
  enqueueDownloads: (items: EnqueueRequest[]) => Promise<QueueItem[]>;
  getQueue: () => Promise<QueueItem[]>;
  pauseDownload: (id: string) => Promise<void>;
  resumeDownload: (id: string) => Promise<void>;
  cancelDownload: (id: string) => Promise<void>;
  pauseAllDownloads: () => Promise<void>;
  resumeAllDownloads: () => Promise<void>;
  cancelAllDownloads: () => Promise<void>;
  retryDownload: (id: string) => Promise<void>;
  removeDownload: (id: string) => Promise<void>;
  clearCompleted: () => Promise<void>;
  getYoutubeAuthStatus: () => Promise<{ connected: boolean }>;
  connectYoutubeAccount: () => Promise<{ connected: boolean }>;
  disconnectYoutubeAccount: () => Promise<{ connected: boolean }>;
  setMaxConcurrency: (max: number) => Promise<void>;
  revealInFinder: (filePath: string) => Promise<void>;
  openExternal: (url: string) => Promise<boolean>;
  readClipboardText: () => Promise<string>;
  setClipboardMonitor: (enabled: boolean) => Promise<void>;
  onQueueUpdated: (callback: (queue: QueueItem[]) => void) => () => void;
  onInstallProgress: (callback: (event: InstallProgressEvent) => void) => () => void;
  onClipboardUrlDetected: (callback: (url: string) => void) => () => void;
  onDeepLinkUrl: (callback: (payload: { url: string; mode?: MediaMode; format?: string }) => void) => () => void;
}
