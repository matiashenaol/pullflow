import React from 'react';
import { FolderOpen, Heart } from 'lucide-react';
import { POLAR_SUPPORT_URL } from '../config/app';
import type { TranslationDict } from '../i18n/translations';

interface AboutFooterProps {
  t: TranslationDict;
  outputDir: string;
  onRevealFolder: () => void;
  onOpenExternal: (url: string) => void;
}

export const AboutFooter: React.FC<AboutFooterProps> = ({
  t,
  outputDir,
  onRevealFolder,
  onOpenExternal,
}) => {
  const shortDir = outputDir
    ? outputDir.split('/').filter(Boolean).slice(-2).join('/')
    : 'Downloads/PullFlow';

  return (
    <footer className="flex h-9 shrink-0 items-center justify-between border-t border-white/[0.05] bg-[#14151b]/95 px-3.5 text-[11px] text-zinc-500 select-none">
      <button
        type="button"
        onClick={onRevealFolder}
        title={outputDir || t.footer.openFolder}
        className="flex min-w-0 max-w-[240px] items-center gap-1.5 rounded-md px-1.5 py-0.5 text-zinc-400 transition hover:bg-white/[0.06] hover:text-zinc-200"
      >
        <FolderOpen className="h-3 w-3 shrink-0 text-zinc-500" />
        <span className="truncate">{shortDir}</span>
      </button>

      <button
        type="button"
        onClick={() => onOpenExternal(POLAR_SUPPORT_URL)}
        title={t.footer.supportTooltip}
        className="group flex items-center gap-1.5 rounded-full border border-fuchsia-500/25 bg-fuchsia-500/10 px-2.5 py-0.5 text-[11px] font-medium text-fuchsia-300 transition hover:border-fuchsia-400/50 hover:bg-fuchsia-500/20 hover:text-white"
      >
        <Heart className="h-3 w-3 fill-fuchsia-400/80 text-fuchsia-400 transition group-hover:scale-110" />
        <span>{t.footer.support}</span>
      </button>
    </footer>
  );
};
