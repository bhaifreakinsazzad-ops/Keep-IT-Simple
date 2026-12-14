import { useEffect, useRef, useState } from 'react';
import { FileText, RotateCcw } from 'lucide-react';
import type { DeskDraftState, Language } from '../shared/types.ts';
import { t } from '../lib/i18n.ts';

interface ProposalDeskEditorProps {
  lang: Language;
  deskState: DeskDraftState;
  canWrite: boolean;
  restoreSignal: number;
  onChangeDraft: (next: {
    content: string;
    selectionStart: number;
    selectionEnd: number;
    scrollTop: number;
  }) => void;
}

export function ProposalDeskEditor({
  lang,
  deskState,
  canWrite,
  restoreSignal,
  onChangeDraft,
}: ProposalDeskEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [localContent, setLocalContent] = useState(deskState.content);
  const [restoredNotice, setRestoredNotice] = useState(false);

  // Sync when office/user changes
  useEffect(() => {
    setLocalContent(deskState.content);
  }, [deskState.officeId, deskState.userId, deskState.docTitle, deskState.content]);

  // Restore exact caret, selection range, and scroll position when returning to the draft or reloading!
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    const timer = window.setTimeout(() => {
      try {
        el.scrollTop = deskState.scrollTop || 0;
        if (deskState.selectionEnd > deskState.selectionStart) {
          el.focus({ preventScroll: true });
          el.setSelectionRange(deskState.selectionStart, deskState.selectionEnd);
          setRestoredNotice(true);
        }
      } catch {
        // Ignore if element is hidden
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [deskState.officeId, deskState.userId, restoreSignal]);

  const emitSnapshot = (el: HTMLTextAreaElement, contentVal: string) => {
    onChangeDraft({
      content: contentVal,
      selectionStart: el.selectionStart ?? 0,
      selectionEnd: el.selectionEnd ?? 0,
      scrollTop: Math.round(el.scrollTop ?? 0),
    });
  };

  const selectedText =
    deskState.selectionEnd > deskState.selectionStart
      ? localContent.slice(deskState.selectionStart, deskState.selectionEnd)
      : '';

  return (
    <div className="proposal-editor-card spatial-plane paper-sheet-card flex h-full flex-col rounded-2xl border border-[#142328]/16 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#142328]/10 pb-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#006456]/12 text-[#006456]">
            <FileText className="h-4 w-4" aria-hidden="true" />
          </span>
          <h2 className="font-display text-lg font-semibold text-[#142328]">{deskState.docTitle}</h2>
        </div>

        <div className="flex items-center gap-2 text-xs text-[#46575D]">
          {restoredNotice && selectedText && (
            <span className="inline-flex items-center gap-1 text-[#006456] font-medium">
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {t(lang, 'draftRestored')}: “{selectedText.slice(0, 28)}”
            </span>
          )}
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">
            {canWrite ? t(lang, 'draftSaved') : t(lang, 'viewerReadOnly')}
          </span>
        </div>
      </div>

      <label htmlFor="proposal-editor-area" className="sr-only">
        {deskState.docTitle}
      </label>
      <textarea
        id="proposal-editor-area"
        ref={textareaRef}
        value={localContent}
        readOnly={!canWrite}
        onChange={(e) => {
          const val = e.target.value;
          setLocalContent(val);
          setRestoredNotice(false);
          emitSnapshot(e.currentTarget, val);
        }}
        onSelect={(e) => {
          emitSnapshot(e.currentTarget, localContent);
        }}
        onScroll={(e) => {
          emitSnapshot(e.currentTarget, localContent);
        }}
        rows={14}
        className="bn-prose mt-4 w-full flex-1 resize-none rounded-lg border border-transparent bg-transparent p-2 text-base leading-relaxed text-[#142328] selection:bg-[#C9E9ED] selection:text-[#142328] focus:border-[#142328]/15 focus:bg-white/60 focus:outline-none"
      />

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#142328]/10 pt-2.5 text-xs text-[#46575D]">
        <span className="font-mono-tabular">
          {lang === 'bn' ? 'নির্বাচিত অক্ষর' : 'Selection'}: {deskState.selectionStart}–{deskState.selectionEnd} ·{' '}
          {lang === 'bn' ? 'স্ক্রল' : 'Scroll'}: {deskState.scrollTop}px
        </span>
        <button
          type="button"
          onClick={() => {
            const el = textareaRef.current;
            if (!el) return;
            el.focus();
            el.setSelectionRange(deskState.selectionStart, deskState.selectionEnd);
            el.scrollTop = deskState.scrollTop;
            setRestoredNotice(true);
          }}
          className="text-xs font-medium text-[#006456] hover:underline whitespace-nowrap shrink-0"
        >
          {lang === 'bn' ? 'কার্সর অবস্থানে যান' : 'Jump to saved cursor'}
        </button>
      </div>
    </div>
  );
}
