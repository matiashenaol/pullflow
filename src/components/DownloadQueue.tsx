import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Disc3,
  Film,
  FolderSearch,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type { QueueItem } from '../shared/types';
import type { TranslationDict } from '../i18n/translations';

interface DownloadQueueProps {
  t: TranslationDict;
  queue: QueueItem[];
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onCancel: (id: string) => void;
  onPauseAll: () => void;
  onResumeAll: () => void;
  onCancelAll: () => void;
  onRetry: (id: string) => void;
  onRemove: (id: string) => void;
  onReveal: (filePath: string) => void;
  onClearCompleted: () => void;
  onConnectYoutube: () => void;
}

export const DownloadQueue: React.FC<DownloadQueueProps> = ({
  t,
  queue,
  onPause,
  onResume,
  onCancel,
  onPauseAll,
  onResumeAll,
  onCancelAll,
  onRetry,
  onRemove,
  onReveal,
  onClearCompleted,
  onConnectYoutube,
}) => {
  const hasClearable = queue.some(
    (item) => item.status === 'completed' || item.status === 'cancelled'
  );
  const hasActive = queue.some((item) =>
    ['queued', 'fetching', 'downloading', 'processing'].includes(item.status)
  );
  const hasPaused = queue.some((item) => item.status === 'paused');

  const getStatusLabel = (item: QueueItem): string => {
    switch (item.status) {
      case 'queued':
        return t.queue.statusQueued;
      case 'fetching':
        return t.queue.statusFetching;
      case 'downloading':
        return t.queue.statusDownloading;
      case 'processing':
        return t.queue.statusProcessing;
      case 'paused':
        return t.queue.statusPaused;
      case 'completed':
        return t.queue.statusCompleted;
      case 'failed':
        return t.queue.statusFailed;
      case 'cancelled':
        return t.queue.statusCancelled;
    }
  };

  const getFormatTag = (item: QueueItem): string => {
    if (item.options.mode === 'audio') {
      return item.options.audioFormat === 'mp3'
        ? 'MP3 320K'
        : item.options.audioFormat.toUpperCase();
    }
    const q = item.options.videoQuality === 'best' ? 'MAX' : item.options.videoQuality;
    return `${q} ${item.options.videoFormat.toUpperCase()}`;
  };

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <div className="mb-2 flex items-center justify-between gap-2 px-0.5 text-[11px] text-zinc-400">
        <span>{t.queue.activeCount.replace('{count}', String(queue.length))}</span>
        <div className="flex items-center gap-1">
          {hasActive && (
            <button
              type="button"
              onClick={onPauseAll}
              className="flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-amber-300 transition hover:bg-amber-500/15"
            >
              <Pause className="h-2.5 w-2.5" />
              {t.queue.pauseAll}
            </button>
          )}
          {!hasActive && hasPaused && (
            <button
              type="button"
              onClick={onResumeAll}
              className="flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-emerald-300 transition hover:bg-emerald-500/15"
            >
              <Play className="h-2.5 w-2.5" />
              {t.queue.resumeAll}
            </button>
          )}
          <button
            type="button"
            onClick={onCancelAll}
            className="flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-rose-300 transition hover:bg-rose-500/15"
          >
            <X className="h-2.5 w-2.5" />
            {t.queue.cancelAll}
          </button>
          {hasClearable && (
            <button
              type="button"
              onClick={onClearCompleted}
              className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] text-zinc-400 transition hover:bg-white/[0.07] hover:text-zinc-200"
            >
              <Trash2 className="h-2.5 w-2.5" />
              {t.queue.clearCompleted}
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto pr-0.5">
        {queue.map((item) => {
          const isRunning = ['downloading', 'fetching', 'processing'].includes(item.status);
          const isPaused = item.status === 'paused';
          const isCompleted = item.status === 'completed';
          const isFailed = item.status === 'failed' || item.status === 'cancelled';

          const barColor = isCompleted
            ? 'from-emerald-500 to-teal-400'
            : isFailed
              ? 'from-rose-500 to-red-500'
              : isPaused
                ? 'from-amber-500 to-orange-400'
                : 'from-violet-500 via-fuchsia-500 to-cyan-400';

          return (
            <article
              key={item.id}
              className="rounded-xl border border-white/[0.07] bg-[#181a22] p-2.5 transition hover:border-white/[0.13]"
            >
              <div className="flex items-center gap-2.5">
                {/* Thumbnail */}
                <div className="relative flex h-10 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white/[0.05]">
                  {item.thumbnail ? (
                    <img src={item.thumbnail} alt="" className="h-full w-full object-cover" />
                  ) : item.options.mode === 'audio' ? (
                    <Disc3 className="h-4 w-4 text-violet-400" />
                  ) : (
                    <Film className="h-4 w-4 text-cyan-400" />
                  )}
                </div>

                {/* Details */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="truncate text-xs font-medium text-white" title={item.title}>
                      {item.title}
                    </h3>
                    <span className="shrink-0 rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[9px] font-medium text-violet-300">
                      {getFormatTag(item)}
                    </span>
                  </div>

                  {/* Progress bar */}
                  <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${barColor} transition-all duration-200 ${
                        item.status === 'processing' ? 'animate-pulse-glow' : ''
                      }`}
                      style={{
                        width: `${
                          isCompleted
                            ? 100
                            : item.status === 'processing'
                              ? Math.max(92, item.progress)
                              : Math.max(item.status === 'queued' ? 0 : 4, item.progress)
                        }%`,
                      }}
                    />
                  </div>

                  {/* Telemetry + Actions */}
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px]">
                    <div className="flex min-w-0 items-center gap-1.5 text-zinc-400">
                      {isCompleted && <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />}
                      {item.status === 'failed' && <AlertCircle className="h-3 w-3 shrink-0 text-rose-400" />}
                      <span
                        className={`truncate ${
                          isCompleted
                            ? 'text-emerald-300'
                            : item.status === 'failed'
                              ? 'text-rose-300'
                              : isPaused
                                ? 'text-amber-300'
                                : 'text-zinc-400'
                        }`}
                      >
                        {getStatusLabel(item)}
                      </span>
                      {item.speed && <span className="font-mono text-cyan-300">{item.speed}</span>}
                      {item.eta && (
                        <span className="font-mono text-zinc-500">
                          {t.queue.etaPrefix} {item.eta}
                        </span>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <span className="mr-1 font-mono tabular-nums text-zinc-300">
                        {Math.round(isCompleted ? 100 : item.progress)}%
                      </span>

                      {(isRunning || item.status === 'queued') && (
                        <button
                          type="button"
                          onClick={() => onPause(item.id)}
                          title={t.queue.pause}
                          className="rounded p-1 text-zinc-400 transition hover:bg-white/10 hover:text-amber-300"
                        >
                          <Pause className="h-3 w-3" />
                        </button>
                      )}

                      {isPaused && (
                        <button
                          type="button"
                          onClick={() => onResume(item.id)}
                          title={t.queue.resume}
                          className="rounded p-1 text-amber-300 transition hover:bg-amber-500/15"
                        >
                          <Play className="h-3 w-3" />
                        </button>
                      )}

                      {(isRunning || isPaused || item.status === 'queued') && (
                        <button
                          type="button"
                          onClick={() => onCancel(item.id)}
                          title={t.queue.cancel}
                          className="rounded p-1 text-zinc-400 transition hover:bg-rose-500/15 hover:text-rose-300"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}

                      {isFailed && (
                        <button
                          type="button"
                          onClick={() => onRetry(item.id)}
                          title={t.queue.retry}
                          className="rounded bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-medium text-violet-200 transition hover:bg-violet-500/30"
                        >
                          <RotateCcw className="inline h-2.5 w-2.5" />
                        </button>
                      )}

                      {isCompleted && (item.outputPath || item.options.outputDir) && (
                        <button
                          type="button"
                          onClick={() => onReveal(item.outputPath || item.options.outputDir)}
                          title={t.queue.revealFinder}
                          className="flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300 transition hover:bg-emerald-500/25"
                        >
                          <FolderSearch className="h-3 w-3" />
                          {t.queue.revealFinder}
                        </button>
                      )}

                      {(isCompleted || isFailed) && (
                        <button
                          type="button"
                          onClick={() => onRemove(item.id)}
                          title={t.queue.remove}
                          className="rounded p-1 text-zinc-500 transition hover:bg-white/10 hover:text-zinc-200"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  {item.error && (
                    <div className="mt-1.5 rounded bg-rose-500/10 px-2 py-1 text-[10px] text-rose-300">
                      {/sign in to confirm|not a bot|cookies/i.test(item.error) ? (
                        <div className="flex items-center justify-between gap-2">
                          <span>{t.queue.youtubeAuthHint}</span>
                          <button
                            type="button"
                            onClick={onConnectYoutube}
                            className="shrink-0 rounded bg-violet-600 px-2 py-0.5 font-medium text-white hover:bg-violet-500"
                          >
                            {t.queue.connectYoutube}
                          </button>
                        </div>
                      ) : (
                        <p className="truncate" title={item.error}>
                          {item.error}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};
