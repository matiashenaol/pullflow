import { contextBridge, ipcRenderer } from 'electron';
import type {
  EnqueueRequest,
  InstallProgressEvent,
  PullFlowBridge,
  QueueItem,
} from '../src/shared/types';

const api: PullFlowBridge = {
  getDependencies: () => ipcRenderer.invoke('deps:status'),
  ensureDependencies: () => ipcRenderer.invoke('deps:ensure-ready'),
  installDependency: (tool) => ipcRenderer.invoke('deps:install', tool),
  updateYtdlp: () => ipcRenderer.invoke('deps:update-ytdlp'),
  checkAppUpdates: () => ipcRenderer.invoke('app:check-updates'),
  getDefaultDownloadDir: () => ipcRenderer.invoke('app:default-download-dir'),
  chooseDirectory: (currentDir) => ipcRenderer.invoke('dialog:choose-dir', currentDir),
  probeUrl: (url, cookiesBrowser) => ipcRenderer.invoke('media:probe', url, cookiesBrowser),
  enqueueDownloads: (items: EnqueueRequest[]) => ipcRenderer.invoke('queue:enqueue', items),
  getQueue: () => ipcRenderer.invoke('queue:get'),
  pauseDownload: (id) => ipcRenderer.invoke('queue:pause', id),
  resumeDownload: (id) => ipcRenderer.invoke('queue:resume', id),
  cancelDownload: (id) => ipcRenderer.invoke('queue:cancel', id),
  pauseAllDownloads: () => ipcRenderer.invoke('queue:pause-all'),
  resumeAllDownloads: () => ipcRenderer.invoke('queue:resume-all'),
  cancelAllDownloads: () => ipcRenderer.invoke('queue:cancel-all'),
  retryDownload: (id) => ipcRenderer.invoke('queue:retry', id),
  removeDownload: (id) => ipcRenderer.invoke('queue:remove', id),
  clearCompleted: () => ipcRenderer.invoke('queue:clear-completed'),
  getYoutubeAuthStatus: () => ipcRenderer.invoke('auth:youtube-status'),
  connectYoutubeAccount: () => ipcRenderer.invoke('auth:connect-youtube'),
  disconnectYoutubeAccount: () => ipcRenderer.invoke('auth:disconnect-youtube'),
  setMaxConcurrency: (max) => ipcRenderer.invoke('queue:set-concurrency', max),
  revealInFinder: (filePath) => ipcRenderer.invoke('shell:reveal', filePath),
  openExternal: (url) => ipcRenderer.invoke('shell:open-external', url),
  readClipboardText: () => ipcRenderer.invoke('clipboard:read'),
  setClipboardMonitor: (enabled) => ipcRenderer.invoke('clipboard:set-monitor', enabled),

  onQueueUpdated: (callback: (queue: QueueItem[]) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, queue: QueueItem[]) => callback(queue);
    ipcRenderer.on('queue:updated', listener);
    return () => ipcRenderer.removeListener('queue:updated', listener);
  },

  onInstallProgress: (callback: (event: InstallProgressEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: InstallProgressEvent) => callback(payload);
    ipcRenderer.on('deps:install-progress', listener);
    return () => ipcRenderer.removeListener('deps:install-progress', listener);
  },

  onClipboardUrlDetected: (callback: (url: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, url: string) => callback(url);
    ipcRenderer.on('clipboard:url-detected', listener);
    return () => ipcRenderer.removeListener('clipboard:url-detected', listener);
  },

  onDeepLinkUrl: (callback) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: { url: string; mode?: 'audio' | 'video'; format?: string }
    ) => callback(payload);
    ipcRenderer.on('app:deep-link', listener);
    return () => ipcRenderer.removeListener('app:deep-link', listener);
  },
};

contextBridge.exposeInMainWorld('pullflow', api);
