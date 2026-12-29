import React, { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { DownloadOptions, PlaylistEntry, ProbeResult } from '../shared/types';
import { formatDuration, sanitizeFolderName } from '../shared/ytdlpParser';
import type { TranslationDict } from '../i18n/translations';

interface PlaylistModalProps {
  t: TranslationDict;
  probe: ProbeResult;
  defaultOptions: DownloadOptions;
  onConfirm: (selected: PlaylistEntry[], options: DownloadOptions) => void;
  onClose: () => void;
}

export const PlaylistModal: React.FC<PlaylistModalProps> = ({
  t,
  probe,
  defaultOptions,
  onConfirm,
  onClose,
}) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(probe.entries.map((entry) => entry.id))
  );
  const [query, setQuery] = useState('');
  const [autoNumbering, setAutoNumbering] = useState(defaultOptions.autoNumbering);
  const [saveInSubfolder, setSaveInSubfolder] = useState(
    defaultOptions.savePlaylistInSubfolder ?? true
  );

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return probe.entries;
    return probe.entries.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        (e.uploader && e.uploader.toLowerCase().includes(q))
    );
  }, [probe.entries, query]);

  const toggleEntry = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const entry of filteredEntries) next.add(entry.id);
      return next;
    });
  };

  const deselectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const entry of filteredEntries) next.delete(entry.id);
      return next;
    });
  };

  const handleConfirm = () => {
    const selected = probe.entries.filter((entry) => selectedIds.has(entry.id));
    if (selected.length === 0) return;

    const baseDir = defaultOptions.outputDir.replace(/\/+$/, '');
    const finalDir = saveInSubfolder
      ? `${baseDir}/${sanitizeFolderName(probe.title)}`
      : defaultOptions.outputDir;

    onConfirm(selected, {
      ...defaultOptions,
      outputDir: finalDir,
      autoNumbering,
      savePlaylistInSubfolder: saveInSubfolder,
    });
  };

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[#16171d] text-zinc-100">
      {/* Compact Header (clears macOS traffic lights) */}
      <div className="app-drag relative flex h-11 shrink-0 items-center justify-between border-b border-white/[0.07] bg-[#16171d] px-3 pl-20 select-none">
        <div className="pointer-events-none absolute inset-x-20 flex items-center justify-center">
          <span className="truncate text-[13px] font-semibold text-white" title={probe.title}>
            {probe.title}
          </span>
        </div>
        <div />
        <button
          type="button"
          onClick={onClose}
          className="app-no-drag relative z-10 rounded-lg p-1 text-zinc-400 transition hover:bg-white/[0.08] hover:text-white"
          aria-label={t.playlist.cancel}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="flex items-center justify-between border-b border-white/[0.05] bg-[#121319] px-3.5 py-1.5 text-[11px] text-zinc-400">
        <span>
          {probe.entries.length} {t.playlist.tracks}
        </span>
      </div>

      {/* Search Bar */}
      <div className="border-b border-white/[0.06] px-3 py-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.playlist.searchPlaceholder}
            className="w-full rounded-lg border border-white/[0.08] bg-[#0e0f14] py-1.5 pl-8 pr-3 text-xs text-white placeholder-zinc-500 outline-none focus:border-violet-500/60"
          />
        </div>
      </div>

      {/* Track Checklist */}
      <div className="flex-1 overflow-y-auto px-2 py-1.5">
        {filteredEntries.length === 0 ? (
          <p className="py-10 text-center text-xs text-zinc-500">{t.playlist.emptySearch}</p>
        ) : (
          <ul className="space-y-0.5">
            {filteredEntries.map((entry) => {
              const checked = selectedIds.has(entry.id);
              return (
                <li key={entry.id}>
                  <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 transition hover:bg-white/[0.05]">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleEntry(entry.id)}
                      className="h-3.5 w-3.5 shrink-0 rounded accent-violet-500"
                    />
                    <span className="w-5 shrink-0 text-right font-mono text-[10px] text-zinc-500">
                      {entry.index}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs text-zinc-100">{entry.title}</p>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-zinc-500">
                      {formatDuration(entry.duration)}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Compact Playlist Options + Action Bar */}
      <div className="space-y-2.5 border-t border-white/[0.07] bg-[#121319] px-3.5 py-3">
        <div className="space-y-1.5">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
            <input
              type="checkbox"
              checked={autoNumbering}
              onChange={(e) => setAutoNumbering(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-violet-500"
            />
            <span>{t.playlist.autoNumber}</span>
          </label>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
            <input
              type="checkbox"
              checked={saveInSubfolder}
              onChange={(e) => setSaveInSubfolder(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-violet-500"
            />
            <span className="truncate">{t.playlist.saveSubfolder}</span>
          </label>
        </div>

        <div className="flex items-center justify-between pt-1">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={deselectAllVisible}
              className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-zinc-300 transition hover:bg-white/[0.09]"
            >
              {t.playlist.deselectAll}
            </button>
            <button
              type="button"
              onClick={selectAllVisible}
              className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-zinc-300 transition hover:bg-white/[0.09]"
            >
              {t.playlist.selectAll}
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-zinc-300 transition hover:bg-white/[0.09]"
            >
              {t.playlist.cancel}
            </button>
            <button
              type="button"
              disabled={selectedIds.size === 0}
              onClick={handleConfirm}
              className="rounded-lg bg-violet-600 px-3.5 py-1 text-xs font-semibold text-white transition hover:bg-violet-500 disabled:opacity-40"
            >
              {t.playlist.continue.replace('{count}', String(selectedIds.size))}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
