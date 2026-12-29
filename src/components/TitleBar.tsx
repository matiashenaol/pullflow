import React from 'react';
import { Clipboard, ClipboardCheck, Settings } from 'lucide-react';
import type { Language } from '../shared/types';
import type { TranslationDict } from '../i18n/translations';
import { APP_NAME } from '../config/app';

interface TitleBarProps {
  t: TranslationDict;
  language: Language;
  clipboardMonitor: boolean;
  onToggleLanguage: () => void;
  onToggleClipboard: () => void;
  onOpenSettings: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  t,
  language,
  clipboardMonitor,
  onToggleLanguage,
  onToggleClipboard,
  onOpenSettings,
}) => {
  return (
    <header className="app-drag relative flex h-11 shrink-0 items-center justify-between border-b border-white/[0.06] bg-[#16171d]/85 px-3 pl-20 backdrop-blur-xl select-none">
      {/* Centered macOS window title */}
      <div className="pointer-events-none absolute inset-x-0 flex items-center justify-center">
        <span className="text-[13px] font-medium tracking-tight text-zinc-200">{APP_NAME}</span>
      </div>

      <div />

      {/* Minimal right-side utility icons */}
      <div className="app-no-drag relative z-10 flex items-center gap-1">
        <button
          type="button"
          onClick={onToggleClipboard}
          title={clipboardMonitor ? t.titlebar.clipboardOn : t.titlebar.clipboardOff}
          className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
            clipboardMonitor
              ? 'bg-violet-500/20 text-violet-300 hover:bg-violet-500/30'
              : 'text-zinc-400 hover:bg-white/[0.07] hover:text-zinc-200'
          }`}
        >
          {clipboardMonitor ? (
            <ClipboardCheck className="h-3.5 w-3.5" />
          ) : (
            <Clipboard className="h-3.5 w-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={onToggleLanguage}
          title="ES / EN"
          className="flex h-7 items-center justify-center rounded-lg px-2 text-[11px] font-semibold text-zinc-400 transition hover:bg-white/[0.07] hover:text-zinc-100"
        >
          {language.toUpperCase()}
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          title={t.titlebar.settings}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/[0.07] hover:text-zinc-100"
        >
          <Settings className="h-3.5 w-3.5" />
        </button>
      </div>
    </header>
  );
};
