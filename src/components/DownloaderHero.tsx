import { type FormEvent, type RefObject } from 'react';
import { AlertCircle, ClipboardPaste, Loader2, Search, X } from 'lucide-react';
import { detectPlatformFromInput } from '../types/media';

interface DownloaderHeroProps {
  url: string;
  onUrlChange: (value: string) => void;
  onSubmit: (e: FormEvent) => void;
  onPaste: () => void;
  onClear: () => void;
  isLoading: boolean;
  error: string | null;
  inputRef: RefObject<HTMLInputElement | null>;
}

export function DownloaderHero({
  url,
  onUrlChange,
  onSubmit,
  onPaste,
  onClear,
  isLoading,
  error,
  inputRef,
}: DownloaderHeroProps) {
  const detected = detectPlatformFromInput(url);

  return (
    <section id="downloader" className="pt-12 pb-8 sm:pt-16 sm:pb-10">
      <div className="mx-auto max-w-4xl px-4 text-center sm:px-6">
        <h1 className="font-display mx-auto max-w-2xl text-[clamp(2rem,4vw,3.1rem)] font-bold leading-[1.2] tracking-tight text-slate-900 [text-wrap:balance]">
          نزّل الفيديو والصوت والصور بدون أي إعلان
        </h1>

        <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-slate-600 sm:text-[17px]">
          الصق رابط من يوتيوب أو فيسبوك أو تويتر واختر الجودة المناسبة من{' '}
          <span className="font-mono text-[15px] font-medium text-slate-800 tabular-nums">
            360p
          </span>{' '}
          و{' '}
          <span className="font-mono text-[15px] font-medium text-slate-800 tabular-nums">
            720p
          </span>{' '}
          حتى{' '}
          <span className="font-mono text-[15px] font-medium text-slate-800 tabular-nums">
            1080p
          </span>{' '}
          أو استخرج الصوت مباشرة.
        </p>

        <form onSubmit={onSubmit} className="mx-auto mt-8 max-w-3xl" noValidate>
          <div className="flex flex-col gap-2.5 rounded-xl border border-slate-300 bg-white p-2 transition-colors focus-within:border-emerald-700 focus-within:ring-2 focus-within:ring-emerald-700/15 sm:flex-row sm:items-center">
            <div className="relative flex min-h-[48px] flex-1 items-center">
              <label htmlFor="media-url-input" className="sr-only">
                رابط الفيديو أو الصورة أو المقطع
              </label>
              <input
                ref={inputRef}
                id="media-url-input"
                type="url"
                inputMode="url"
                dir="ltr"
                value={url}
                onChange={(e) => onUrlChange(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                autoComplete="off"
                spellCheck={false}
                className="w-full bg-transparent px-3 py-2.5 text-left font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none sm:text-[15px]"
              />
              {url ? (
                <button
                  type="button"
                  onClick={onClear}
                  aria-label="مسح الرابط"
                  className="mr-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-emerald-700 cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onPaste}
                  className="mr-1 inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-emerald-700 whitespace-nowrap cursor-pointer"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
                  لصق
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={isLoading || !url.trim()}
              className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-lg bg-emerald-700 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 whitespace-nowrap cursor-pointer"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  جارٍ الفحص
                </>
              ) : (
                <>
                  <Search className="h-4 w-4" aria-hidden="true" />
                  فحص الرابط
                </>
              )}
            </button>
          </div>

          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
            {detected ? (
              <>
                <span className="font-medium text-emerald-800">
                  تم التعرف على الرابط: {detected.label}
                </span>
                <span aria-hidden="true">·</span>
                <span>جاهز للفحص</span>
              </>
            ) : (
              <>
                <span>يوتيوب</span>
                <span aria-hidden="true">·</span>
                <span>فيسبوك</span>
                <span aria-hidden="true">·</span>
                <span>تويتر / X</span>
                <span aria-hidden="true">·</span>
                <span>بدون نوافذ منبثقة أو إعلانات</span>
              </>
            )}
          </div>
        </form>

        {error && (
          <div
            role="alert"
            className="mx-auto mt-5 flex max-w-2xl items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-right text-sm text-red-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </div>
    </section>
  );
}
