import { app, BrowserWindow, clipboard, dialog, ipcMain, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { EnqueueRequest, InstallProgressEvent, QueueItem } from '../src/shared/types';
import { validateMediaUrl } from '../src/shared/ytdlpParser';
import { BinaryManager } from './services/binaryManager';
import { DownloadManager } from './services/downloadManager';

let mainWindow: BrowserWindow | null = null;
let binaryManager: BinaryManager;
let downloadManager: DownloadManager;
let pendingDeepLink: { url: string; mode?: 'audio' | 'video'; format?: string } | null = null;

function parseDeepLinkUrl(rawProtocolUrl: string): { url: string; mode?: 'audio' | 'video'; format?: string } | null {
  try {
    const parsed = new URL(rawProtocolUrl);
    if (parsed.protocol !== 'pullflow:') return null;
    const targetUrl = parsed.searchParams.get('url');
    if (!targetUrl) return null;
    const validation = validateMediaUrl(targetUrl);
    if (!validation.valid || !validation.url) return null;
    const modeParam = parsed.searchParams.get('mode');
    const mode = modeParam === 'audio' || modeParam === 'video' ? modeParam : undefined;
    const format = parsed.searchParams.get('format') || undefined;
    return { url: validation.url, mode, format };
  } catch {
    return null;
  }
}

function handleDeepLink(rawProtocolUrl: string): void {
  const payload = parseDeepLinkUrl(rawProtocolUrl);
  if (!payload) return;
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
    sendToRenderer('app:deep-link', payload);
  } else {
    pendingDeepLink = payload;
  }
}

let clipboardMonitorEnabled = false;
let clipboardPollInterval: NodeJS.Timeout | null = null;
let lastClipboardValue = '';

function getDefaultDownloadsDir(): string {
  return path.join(app.getPath('downloads'), 'PullFlow');
}

function sendToRenderer(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function startClipboardPolling(): void {
  if (clipboardPollInterval) return;
  lastClipboardValue = clipboard.readText().trim();

  clipboardPollInterval = setInterval(() => {
    if (!clipboardMonitorEnabled) return;
    const text = clipboard.readText().trim();
    if (!text || text === lastClipboardValue) return;
    lastClipboardValue = text;

    const validation = validateMediaUrl(text);
    if (validation.valid && validation.url) {
      sendToRenderer('clipboard:url-detected', validation.url);
    }
  }, 1200);
}

function stopClipboardPolling(): void {
  if (clipboardPollInterval) {
    clearInterval(clipboardPollInterval);
    clipboardPollInterval = null;
  }
}

function createWindow(): void {
  const iconPath = path.join(__dirname, '../../assets/icon.png');
  const isMac = process.platform === 'darwin';

  mainWindow = new BrowserWindow({
    width: 480,
    height: 620,
    minWidth: 420,
    minHeight: 500,
    show: false,
    backgroundColor: '#111217',
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    trafficLightPosition: isMac ? { x: 14, y: 14 } : undefined,
    vibrancy: isMac ? 'under-window' : undefined,
    visualEffectState: isMac ? 'active' : undefined,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    if (pendingDeepLink) {
      sendToRenderer('app:deep-link', pendingDeepLink);
      pendingDeepLink = null;
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    void mainWindow.loadURL(devServerUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle('deps:status', async () => {
    return binaryManager.getStatus();
  });

  ipcMain.handle('deps:ensure-ready', async () => {
    const emit = (payload: InstallProgressEvent) => sendToRenderer('deps:install-progress', payload);
    return binaryManager.ensureAllReady(emit);
  });

  ipcMain.handle('deps:install', async (_event, tool: 'yt-dlp' | 'ffmpeg') => {
    const emit = (payload: InstallProgressEvent) => sendToRenderer('deps:install-progress', payload);
    if (tool === 'yt-dlp') {
      return binaryManager.installYtdlp(emit);
    }
    return binaryManager.installFfmpeg(emit);
  });

  ipcMain.handle('deps:update-ytdlp', async () => {
    const emit = (payload: InstallProgressEvent) => sendToRenderer('deps:install-progress', payload);
    return binaryManager.updateYtdlp(emit);
  });

  ipcMain.handle('app:default-download-dir', () => {
    return getDefaultDownloadsDir();
  });

  ipcMain.handle('dialog:choose-dir', async (_event, currentDir?: string) => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      defaultPath: currentDir && fs.existsSync(currentDir) ? currentDir : app.getPath('downloads'),
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle('media:probe', async (_event, url: string, cookiesBrowser?: string) => {
    return downloadManager.probeUrl(url, cookiesBrowser);
  });

  ipcMain.handle('queue:enqueue', (_event, items: EnqueueRequest[]) => {
    return downloadManager.enqueue(items);
  });

  ipcMain.handle('queue:get', () => {
    return downloadManager.getQueue();
  });

  ipcMain.handle('queue:pause', (_event, id: string) => {
    downloadManager.pause(id);
  });

  ipcMain.handle('queue:resume', (_event, id: string) => {
    downloadManager.resume(id);
  });

  ipcMain.handle('queue:cancel', (_event, id: string) => {
    downloadManager.cancel(id);
  });

  ipcMain.handle('queue:retry', (_event, id: string) => {
    downloadManager.retry(id);
  });

  ipcMain.handle('queue:remove', (_event, id: string) => {
    downloadManager.remove(id);
  });

  ipcMain.handle('queue:clear-completed', () => {
    downloadManager.clearCompleted();
  });

  ipcMain.handle('queue:set-concurrency', (_event, max: number) => {
    downloadManager.setMaxConcurrency(max);
  });

  ipcMain.handle('shell:reveal', async (_event, filePath: string) => {
    if (!filePath) return;
    if (fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
    } else {
      const parent = path.dirname(filePath);
      if (fs.existsSync(parent)) {
        await shell.openPath(parent);
      }
    }
  });

  ipcMain.handle('shell:open-external', async (_event, url: string) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:') return false;
      await shell.openExternal(parsed.toString());
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('clipboard:read', () => {
    return clipboard.readText();
  });

  ipcMain.handle('clipboard:set-monitor', (_event, enabled: boolean) => {
    clipboardMonitorEnabled = Boolean(enabled);
    if (clipboardMonitorEnabled) {
      startClipboardPolling();
    } else {
      stopClipboardPolling();
    }
  });
}

app.setName('PullFlow');

// Register pullflow:// custom protocol for web-to-app launching
if (process.defaultApp && process.argv.length >= 2) {
  app.setAsDefaultProtocolClient('pullflow', process.execPath, [path.resolve(process.argv[1])]);
} else {
  app.setAsDefaultProtocolClient('pullflow');
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    const deepUrl = commandLine.find((arg) => arg.startsWith('pullflow://'));
    if (deepUrl) handleDeepLink(deepUrl);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

app.on('open-url', (event, url) => {
  event.preventDefault();
  handleDeepLink(url);
});

app.whenReady().then(() => {
  const startupDeepUrl = process.argv.find((arg) => arg.startsWith('pullflow://'));
  if (startupDeepUrl) {
    pendingDeepLink = parseDeepLinkUrl(startupDeepUrl);
  }
  const managedBinDir = path.join(app.getPath('userData'), 'bin');
  binaryManager = new BinaryManager(managedBinDir);
  downloadManager = new DownloadManager(binaryManager, (queue: QueueItem[]) => {
    sendToRenderer('queue:updated', queue);
  });

  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('before-quit', () => {
  stopClipboardPolling();
  downloadManager?.shutdown();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
