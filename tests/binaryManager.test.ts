import { describe, expect, it } from 'vitest';
import { buildCandidatePaths, parseVersionOutput } from '../electron/services/binaryManager';

describe('BinaryManager helpers', () => {
  it('parses yt-dlp and ffmpeg version strings', () => {
    expect(parseVersionOutput('yt-dlp', '2026.03.17\n')).toBe('2026.03.17');
    expect(
      parseVersionOutput(
        'ffmpeg',
        'ffmpeg version 7.1.1 Copyright (c) 2000-2025 the FFmpeg developers\nbuilt with Apple clang'
      )
    ).toBe('7.1.1');
    expect(parseVersionOutput('yt-dlp', '   ')).toBeNull();
  });

  it('prioritizes managed bin directory before Homebrew and system paths', () => {
    const candidates = buildCandidatePaths(
      'yt-dlp',
      '/Users/test/Library/Application Support/PullFlow/bin',
      '/usr/bin:/bin:/opt/homebrew/bin'
    );

    expect(candidates[0]).toEqual({
      fullPath: '/Users/test/Library/Application Support/PullFlow/bin/yt-dlp',
      source: 'managed',
    });
    expect(candidates[1]).toEqual({
      fullPath: '/opt/homebrew/bin/yt-dlp',
      source: 'homebrew',
    });
    expect(candidates[2]).toEqual({
      fullPath: '/usr/local/bin/yt-dlp',
      source: 'homebrew',
    });
  });
});
