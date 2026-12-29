import { describe, expect, it, vi } from 'vitest';
import type { BinaryManager } from '../electron/services/binaryManager';
import { DownloadManager } from '../electron/services/downloadManager';
import type { DownloadOptions, EnqueueRequest } from '../src/shared/types';

const sampleOptions: DownloadOptions = {
  mode: 'audio',
  audioFormat: 'm4a',
  embedMetadata: true,
  embedThumbnail: true,
  normalizeAudio: false,
  trimEnabled: false,
  trimStart: '',
  trimEnd: '',
  videoQuality: '1080p',
  videoFormat: 'mp4',
  subtitleMode: 'none',
  subtitleLangs: 'es,en',
  outputDir: '/tmp/pullflow-test',
  autoNumbering: true,
};

describe('DownloadManager concurrency guard', () => {
  it('never starts more than maxConcurrency items simultaneously when enqueuing a large playlist', async () => {
    let detectCalls = 0;
    const mockBinaryManager = {
      detectBinary: vi.fn(async () => {
        detectCalls += 1;
        await new Promise((r) => setTimeout(r, 40));
        return { installed: false, path: null, version: null, source: null };
      }),
      ensureAllReady: vi.fn(async () => ({
        success: false,
        message: 'offline',
        status: {
          ytdlp: { installed: false, path: null, version: null, source: null },
          ffmpeg: { installed: false, path: null, version: null, source: null },
          homebrewAvailable: false,
          managedBinDir: '/tmp/bin',
        },
      })),
      getEnhancedEnv: () => process.env,
    } as unknown as BinaryManager;

    const dm = new DownloadManager(mockBinaryManager, () => {});
    dm.setMaxConcurrency(2);

    const requests: EnqueueRequest[] = Array.from({ length: 50 }, (_, i) => ({
      url: `https://www.youtube.com/watch?v=track${String(i).padStart(4, '0')}`,
      title: `Track ${i + 1}`,
      playlistIndex: i + 1,
      options: sampleOptions,
    }));

    dm.enqueue(requests);

    // Immediately after enqueuing 50 items, only 2 items should be in 'fetching' and 48 still 'queued'
    const snapshot = dm.getQueue();
    const fetchingCount = snapshot.filter((item) => item.status === 'fetching').length;
    const queuedCount = snapshot.filter((item) => item.status === 'queued').length;

    expect(fetchingCount).toBe(2);
    expect(queuedCount).toBe(48);
    // Preserves exact YouTube playlist order (Track 1, Track 2 at the top and starting first)
    expect(snapshot[0].title).toBe('Track 1');
    expect(snapshot[0].status).toBe('fetching');
    expect(snapshot[1].title).toBe('Track 2');
    expect(snapshot[1].status).toBe('fetching');
    expect(snapshot[2].title).toBe('Track 3');
    expect(snapshot[2].status).toBe('queued');
    // 2 items * 2 detectBinary calls (yt-dlp + ffmpeg) = 4, NOT 100
    expect(detectCalls).toBe(4);

    dm.shutdown();
  });
});
