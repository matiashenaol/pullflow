import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  EnqueueRequest,
  PlaylistEntry,
  ProbeResult,
  QueueItem,
} from '../../src/shared/types';
import {
  buildYtdlpArgs,
  detectPlatform,
  parseYtdlpProgressLine,
  validateMediaUrl,
} from '../../src/shared/ytdlpParser';
import type { BinaryManager } from './binaryManager';

interface RawYtdlpEntry {
  id?: string;
  title?: string;
  url?: string;
  webpage_url?: string;
  duration?: number;
  uploader?: string;
  channel?: string;
  artist?: string;
  thumbnail?: string;
  thumbnails?: Array<{ url?: string }>;
}

interface RawYtdlpJson extends RawYtdlpEntry {
  _type?: string;
  entries?: RawYtdlpEntry[];
  playlist_count?: number;
}

function pickThumbnail(raw: RawYtdlpEntry): string | undefined {
  if (raw.thumbnail) return raw.thumbnail;
  if (Array.isArray(raw.thumbnails) && raw.thumbnails.length > 0) {
    const last = raw.thumbnails[raw.thumbnails.length - 1];
    if (last?.url) return last.url;
  }
  return undefined;
}

function resolveEntryUrl(entry: RawYtdlpEntry, parentUrl: string): string {
  if (entry.webpage_url && /^https?:\/\//i.test(entry.webpage_url)) {
    return entry.webpage_url;
  }
  if (entry.url && /^https?:\/\//i.test(entry.url)) {
    return entry.url;
  }
  const platform = detectPlatform(parentUrl);
  if (platform === 'youtube' && entry.id) {
    return `https://www.youtube.com/watch?v=${entry.id}`;
  }
  return entry.url || parentUrl;
}

export class DownloadManager {
  private readonly binaryManager: BinaryManager;
  private readonly onQueueChange: (queue: QueueItem[]) => void;
  private readonly getCookiesFilePath: () => string | null;
  private queue: QueueItem[] = [];
  private activeProcesses = new Map<string, ChildProcess>();
  private startingIds = new Set<string>();
  private pausedProcesses = new Set<string>();
  private cancelledIds = new Set<string>();
  private retried403Ids = new Set<string>();
  private consecutiveAuthErrors = 0;
  private maxConcurrency = 2;
  private emitTimer: NodeJS.Timeout | null = null;

  constructor(
    binaryManager: BinaryManager,
    onQueueChange: (queue: QueueItem[]) => void,
    getCookiesFilePath: () => string | null = () => null
  ) {
    this.binaryManager = binaryManager;
    this.onQueueChange = onQueueChange;
    this.getCookiesFilePath = getCookiesFilePath;
  }

  public getQueue(): QueueItem[] {
    return this.queue.map((item) => ({ ...item, options: { ...item.options } }));
  }

  public setMaxConcurrency(max: number): void {
    this.maxConcurrency = Math.min(4, Math.max(1, Math.floor(max)));
    this.processQueue();
  }

  public async probeUrl(rawUrl: string): Promise<ProbeResult> {
    const validation = validateMediaUrl(rawUrl);
    if (!validation.valid || !validation.url) {
      throw new Error(`Invalid URL: ${validation.reason || 'INVALID_FORMAT'}`);
    }

    const ytdlp = await this.binaryManager.detectBinary('yt-dlp');
    if (!ytdlp.installed || !ytdlp.path) {
      throw new Error('YTDLP_NOT_INSTALLED');
    }

    const url = validation.url;
    const args = ['--flat-playlist', '--dump-single-json', '--no-warnings', '--ignore-errors'];
    const cookiesFile = this.getCookiesFilePath();
    if (cookiesFile) {
      args.push('--cookies', cookiesFile);
    }
    args.push('--', url);

    const jsonText = await new Promise<string>((resolve, reject) => {
      const child = spawn(ytdlp.path!, args, {
        env: this.binaryManager.getEnhancedEnv(),
      });

      let stdout = '';
      let stderr = '';
      const timeoutMs = validation.isLikelyPlaylist ? 90000 : 20000;
      const timer = setTimeout(() => {
        child.kill('SIGTERM');
        reject(new Error('NO_MEDIA_FOUND'));
      }, timeoutMs);

      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8');
      });

      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });

      child.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });

      child.on('close', (code) => {
        clearTimeout(timer);
        if (stdout.trim()) {
          resolve(stdout.trim());
        } else {
          if (/Unsupported URL/i.test(stderr)) {
            reject(new Error('NO_MEDIA_FOUND'));
          } else {
            reject(new Error(stderr.trim() || `yt-dlp probe failed with code ${code}`));
          }
        }
      });
    });

    const parsed = JSON.parse(jsonText) as RawYtdlpJson;
    const platform = detectPlatform(url);

    if (parsed._type === 'playlist' && Array.isArray(parsed.entries) && parsed.entries.length > 0) {
      const entries: PlaylistEntry[] = parsed.entries
        .filter((entry): entry is RawYtdlpEntry => Boolean(entry && (entry.title || entry.id || entry.url)))
        .map((entry, idx) => ({
          id: entry.id || `entry-${idx + 1}`,
          index: idx + 1,
          title: entry.title || `Track ${idx + 1}`,
          url: resolveEntryUrl(entry, url),
          duration: typeof entry.duration === 'number' ? entry.duration : undefined,
          uploader: entry.artist || entry.uploader || entry.channel || parsed.uploader || parsed.channel,
          thumbnail: pickThumbnail(entry),
        }));

      return {
        isPlaylist: entries.length > 1 || Boolean(validation.isLikelyPlaylist),
        title: parsed.title || 'Playlist',
        uploader: parsed.uploader || parsed.channel,
        thumbnail: pickThumbnail(parsed) || entries[0]?.thumbnail,
        url,
        platform,
        entries,
      };
    }

    const singleEntry: PlaylistEntry = {
      id: parsed.id || 'single-1',
      index: 1,
      title: parsed.title || url,
      url: parsed.webpage_url || url,
      duration: typeof parsed.duration === 'number' ? parsed.duration : undefined,
      uploader: parsed.artist || parsed.uploader || parsed.channel,
      thumbnail: pickThumbnail(parsed),
    };

    return {
      isPlaylist: false,
      title: singleEntry.title,
      uploader: singleEntry.uploader,
      thumbnail: singleEntry.thumbnail,
      duration: singleEntry.duration,
      url: singleEntry.url,
      platform,
      entries: [singleEntry],
    };
  }

  public enqueue(requests: EnqueueRequest[]): QueueItem[] {
    const added: QueueItem[] = [];

    for (const req of requests) {
      const validation = validateMediaUrl(req.url);
      if (!validation.valid || !validation.url) continue;

      const item: QueueItem = {
        id: crypto.randomUUID(),
        url: validation.url,
        title: req.title?.trim() || validation.url,
        uploader: req.uploader,
        thumbnail: req.thumbnail,
        platform: validation.platform || 'generic',
        playlistIndex: req.playlistIndex,
        options: { ...req.options },
        status: 'queued',
        progress: 0,
        createdAt: Date.now(),
      };

      this.queue.push(item);
      added.push(item);
    }

    this.emitImmediate();
    this.processQueue();
    return added;
  }

  public pause(id: string): void {
    const item = this.queue.find((q) => q.id === id);
    if (!item) return;

    const child = this.activeProcesses.get(id);
    if (child) {
      if (process.platform !== 'win32') {
        try {
          child.kill('SIGSTOP');
          this.pausedProcesses.add(id);
          item.status = 'paused';
          item.speed = undefined;
          item.eta = undefined;
          this.emitImmediate();
          return;
        } catch {
          // Fall through to clean stop
        }
      }
      // On Windows (or if SIGSTOP fails), terminate cleanly so resume uses --continue
      this.pausedProcesses.add(id);
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
      this.activeProcesses.delete(id);
      item.status = 'paused';
      item.speed = undefined;
      item.eta = undefined;
      this.emitImmediate();
      this.processQueue();
      return;
    }

    if (item.status === 'queued' || item.status === 'fetching') {
      item.status = 'paused';
      this.emitImmediate();
    }
  }

  public resume(id: string): void {
    const item = this.queue.find((q) => q.id === id);
    if (!item || item.status !== 'paused') return;

    const child = this.activeProcesses.get(id);
    if (child && this.pausedProcesses.has(id) && process.platform !== 'win32') {
      try {
        child.kill('SIGCONT');
        this.pausedProcesses.delete(id);
        item.status = 'downloading';
        this.emitImmediate();
        return;
      } catch {
        this.pausedProcesses.delete(id);
        this.activeProcesses.delete(id);
      }
    }

    item.status = 'queued';
    this.emitImmediate();
    this.processQueue();
  }

  public cancel(id: string): void {
    const item = this.queue.find((q) => q.id === id);
    if (!item) return;

    this.cancelledIds.add(id);
    const child = this.activeProcesses.get(id);
    if (child) {
      if (this.pausedProcesses.has(id) && process.platform !== 'win32') {
        try {
          child.kill('SIGCONT');
        } catch {
          // ignore
        }
        this.pausedProcesses.delete(id);
      }
      child.kill('SIGTERM');
      this.activeProcesses.delete(id);
    }

    item.status = 'cancelled';
    item.speed = undefined;
    item.eta = undefined;
    item.stageDetail = undefined;
    this.emitImmediate();
    this.processQueue();
  }

  public pauseAll(): void {
    for (const item of this.queue) {
      if (['queued', 'fetching', 'downloading', 'processing'].includes(item.status)) {
        this.pause(item.id);
      }
    }
    this.emitImmediate();
  }

  public resumeAll(): void {
    this.consecutiveAuthErrors = 0;
    for (const item of this.queue) {
      if (item.status === 'paused') {
        this.resume(item.id);
      }
    }
    this.emitImmediate();
  }

  public cancelAll(): void {
    this.consecutiveAuthErrors = 0;
    for (const item of [...this.queue]) {
      if (['queued', 'fetching', 'downloading', 'processing', 'paused'].includes(item.status)) {
        this.cancel(item.id);
      }
    }
    this.queue = [];
    this.emitImmediate();
  }

  public retry(id: string): void {
    const item = this.queue.find((q) => q.id === id);
    if (!item) return;
    if (this.activeProcesses.has(id)) return;

    this.cancelledIds.delete(id);
    item.status = 'queued';
    item.progress = 0;
    item.error = undefined;
    item.speed = undefined;
    item.eta = undefined;
    item.stageDetail = undefined;
    item.completedAt = undefined;
    this.emitImmediate();
    this.processQueue();
  }

  public remove(id: string): void {
    if (this.activeProcesses.has(id)) {
      this.cancel(id);
    }
    this.queue = this.queue.filter((item) => item.id !== id);
    this.emitImmediate();
  }

  public clearCompleted(): void {
    this.queue = this.queue.filter(
      (item) => item.status !== 'completed' && item.status !== 'cancelled'
    );
    this.emitImmediate();
  }

  public shutdown(): void {
    for (const [id, child] of this.activeProcesses.entries()) {
      if (this.pausedProcesses.has(id) && process.platform !== 'win32') {
        try {
          child.kill('SIGCONT');
        } catch {
          // ignore
        }
      }
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
    }
    this.activeProcesses.clear();
    this.pausedProcesses.clear();
  }

  private getRunningUnpausedCount(): number {
    let count = this.startingIds.size;
    for (const id of this.activeProcesses.keys()) {
      if (!this.pausedProcesses.has(id) && !this.startingIds.has(id)) count += 1;
    }
    return count;
  }

  private processQueue(): void {
    while (this.getRunningUnpausedCount() < this.maxConcurrency) {
      // Pick the first queued item in playlist order (top-to-bottom)
      const next = this.queue.find((item) => item.status === 'queued');
      if (!next) break;
      // Reserve slot synchronously BEFORE async startItem runs so playlists never flood processes
      this.startingIds.add(next.id);
      next.status = 'fetching';
      void this.startItem(next);
    }
  }

  private async startItem(item: QueueItem): Promise<void> {
    item.status = 'fetching';
    item.error = undefined;
    this.emitThrottled();

    let [ytdlp, ffmpeg] = await Promise.all([
      this.binaryManager.detectBinary('yt-dlp'),
      this.binaryManager.detectBinary('ffmpeg'),
    ]);

    if (!ytdlp.installed || (item.options.mode === 'audio' && !ffmpeg.installed)) {
      const setup = await this.binaryManager.ensureAllReady();
      ytdlp = setup.status.ytdlp;
      ffmpeg = setup.status.ffmpeg;
    }

    if (this.cancelledIds.has(item.id) || (item.status as string) === 'paused') {
      this.startingIds.delete(item.id);
      this.processQueue();
      return;
    }

    if (!ytdlp.installed || !ytdlp.path) {
      this.startingIds.delete(item.id);
      item.status = 'failed';
      item.error = 'Download engine (yt-dlp) is not ready yet. Please retry.';
      this.emitImmediate();
      this.processQueue();
      return;
    }

    if (item.options.mode === 'audio' && (!ffmpeg.installed || !ffmpeg.path)) {
      this.startingIds.delete(item.id);
      item.status = 'failed';
      item.error = 'Audio converter (ffmpeg) is not ready yet. Please retry.';
      this.emitImmediate();
      this.processQueue();
      return;
    }

    const tempDir = path.join(os.tmpdir(), 'pullflow-tmp');
    try {
      fs.mkdirSync(item.options.outputDir, { recursive: true });
      fs.mkdirSync(tempDir, { recursive: true });
    } catch (err) {
      this.startingIds.delete(item.id);
      item.status = 'failed';
      item.error = `Cannot access destination folder: ${err instanceof Error ? err.message : String(err)}`;
      this.emitImmediate();
      this.processQueue();
      return;
    }

    const ffmpegDir = ffmpeg.path ? path.dirname(ffmpeg.path) : null;
    const cookiesFilePath = this.getCookiesFilePath();
    const args = buildYtdlpArgs({
      url: item.url,
      options: {
        ...item.options,
        cookiesFilePath,
      },
      playlistIndex: item.playlistIndex,
      ffmpegDir,
      tempDir,
    });

    const child = spawn(ytdlp.path, args, {
      env: this.binaryManager.getEnhancedEnv(),
    });

    this.startingIds.delete(item.id);
    this.activeProcesses.set(item.id, child);
    item.status = 'downloading';
    this.emitImmediate();

    let stdoutBuffer = '';
    let stderrBuffer = '';
    let stderrLines: string[] = [];

    const handleLine = (line: string) => {
      const parsed = parseYtdlpProgressLine(line);
      if (!parsed) return;

      if (parsed.type === 'progress') {
        if (item.status !== 'paused') {
          item.status = 'downloading';
        }
        if (typeof parsed.percent === 'number') {
          item.progress = parsed.percent;
        }
        if (parsed.speed) item.speed = parsed.speed;
        if (parsed.eta) item.eta = parsed.eta;
        if (parsed.totalSize) item.totalSize = parsed.totalSize;
        this.emitThrottled();
      } else if (parsed.type === 'destination') {
        if (parsed.destination) {
          item.outputPath = parsed.destination;
        }
        if (parsed.stageDetail) {
          item.status = 'processing';
          item.stageDetail = parsed.stageDetail;
          item.speed = undefined;
          item.eta = undefined;
        }
        this.emitThrottled();
      } else if (parsed.type === 'postprocess') {
        item.status = 'processing';
        item.stageDetail = parsed.stageDetail;
        item.speed = undefined;
        item.eta = undefined;
        this.emitThrottled();
      } else if (parsed.type === 'filepath') {
        if (parsed.destination) {
          item.outputPath = parsed.destination;
        }
        this.emitThrottled();
      } else if (parsed.type === 'already_downloaded') {
        item.progress = 100;
        if (parsed.destination) {
          item.outputPath = parsed.destination;
        }
        this.emitThrottled();
      }
    };

    child.stdout.on('data', (chunk: Buffer) => {
      stdoutBuffer += chunk.toString('utf8');
      const lines = stdoutBuffer.split(/\r\n|\n|\r/);
      stdoutBuffer = lines.pop() ?? '';
      for (const line of lines) {
        handleLine(line);
      }
    });

    child.stderr.on('data', (chunk: Buffer) => {
      stderrBuffer += chunk.toString('utf8');
      const lines = stderrBuffer.split(/\r\n|\n|\r/);
      stderrBuffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        // yt-dlp writes --progress-template to stderr when --print is enabled
        handleLine(trimmed);
        stderrLines.push(trimmed);
        if (stderrLines.length > 20) stderrLines.shift();
      }
    });

    child.on('error', (err) => {
      this.activeProcesses.delete(item.id);
      this.pausedProcesses.delete(item.id);
      if (!this.cancelledIds.has(item.id)) {
        item.status = 'failed';
        item.error = err.message;
      }
      this.emitImmediate();
      this.processQueue();
    });

    child.on('close', (code) => {
      if (stdoutBuffer.trim()) {
        handleLine(stdoutBuffer);
      }

      this.activeProcesses.delete(item.id);
      this.pausedProcesses.delete(item.id);

      if (this.pausedProcesses.has(item.id) && process.platform === 'win32') {
        this.pausedProcesses.delete(item.id);
        item.status = 'paused';
        this.emitImmediate();
        this.processQueue();
        return;
      }

      if (this.cancelledIds.has(item.id)) {
        this.cancelledIds.delete(item.id);
        item.status = 'cancelled';
        this.emitImmediate();
        this.processQueue();
        return;
      }

      if (code === 0) {
        this.consecutiveAuthErrors = 0;
        item.status = 'completed';
        item.progress = 100;
        item.speed = undefined;
        item.eta = undefined;
        item.stageDetail = undefined;
        item.completedAt = Date.now();
      } else {
        const errorLine = [...stderrLines].reverse().find((l) => /ERROR:/i.test(l)) || stderrLines[stderrLines.length - 1];
        const finalError = errorLine || `yt-dlp exited with code ${code}`;

        // Auto-retry once on transient YouTube HTTP 403 Forbidden stream errors
        if (/HTTP Error 403|Forbidden/i.test(finalError) && !this.retried403Ids.has(item.id)) {
          this.retried403Ids.add(item.id);
          item.status = 'queued';
          item.progress = 0;
          item.speed = undefined;
          item.eta = undefined;
          item.error = undefined;
          this.emitImmediate();
          setTimeout(() => this.processQueue(), 1500);
          return;
        }

        item.status = 'failed';
        item.speed = undefined;
        item.eta = undefined;
        item.error = finalError;

        // Circuit breaker: if YouTube asks for sign-in on 2 items in a row, auto-pause the rest of the queue
        if (/sign in to confirm|not a bot|cookies/i.test(item.error)) {
          this.consecutiveAuthErrors += 1;
          if (this.consecutiveAuthErrors >= 2) {
            this.pauseAll();
            return;
          }
        }
      }

      this.emitImmediate();
      // Gentle pacing for large playlists (> 15 remaining items) to avoid YouTube HTTP 429 bans
      const remainingQueued = this.queue.filter((q) => q.status === 'queued').length;
      if (remainingQueued > 15) {
        setTimeout(() => this.processQueue(), 400);
      } else {
        this.processQueue();
      }
    });
  }

  private emitThrottled(): void {
    if (this.emitTimer) return;
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null;
      this.onQueueChange(this.getQueue());
    }, 80);
  }

  private emitImmediate(): void {
    if (this.emitTimer) {
      clearTimeout(this.emitTimer);
      this.emitTimer = null;
    }
    this.onQueueChange(this.getQueue());
  }
}
