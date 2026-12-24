import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Loader2,
  Music,
  Server,
  X,
} from 'lucide-react';
import {
  type MediaFormatOption,
  type MediaInspectResponse,
  formatBytesCompact,
} from '../types/media';
import { buildApiUrl } from '../utils/apiConfig';

interface MediaResultPanelProps {
  media: MediaInspectResponse | null;
  isLoading: boolean;
  onDownloadComplete: (option: MediaFormatOption, media: MediaInspectResponse) => void;
  onOpenServerConnect: () => void;
}

type CategoryTab = 'video' | 'audio' | 'image';

interface DownloadProgressState {
  optionId: string;
  phase: 'preparing' | 'downloading' | 'done' | 'error';
  receivedBytes: number;
  totalBytes: number | null;
  message?: string;
}

function parseFilenameFromHeader(headerValue: string | null, fallback: string): string {
  if (!headerValue) return fallback;
  const utf8Match = headerValue.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim());
    } catch {
      return fallback;
    }
  }
  const plainMatch = headerValue.match(/filename\s*=\s*"([^"]+)"/i);
  if (plainMatch?.[1]) {
    return plainMatch[1].trim();
  }
  return fallback;
}

export function MediaResultPanel({
  media,
  isLoading,
  onDownloadComplete,
  onOpenServerConnect,
}: MediaResultPanelProps) {
  const [activeTab, setActiveTab] = useState<CategoryTab>('video');
  const [thumbFailed, setThumbFailed] = useState(false);
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [dlState, setDlState] = useState<DownloadProgressState | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const imageOptions = useMemo(
    () => (media ? media.options.filter((o) => o.category === 'image') : []),
    [media]
  );
  const videoOptions = useMemo(
    () => (media ? media.options.filter((o) => o.category === 'video') : []),
    [media]
  );
  const audioOptions = useMemo(
    () => (media ? media.options.filter((o) => o.category === 'audio') : []),
    [media]
  );

  useEffect(() => {
    setThumbFailed(false);
    setSelectedImageIdx(0);
    setDlState(null);
    setCopiedId(null);
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    if (!media) return;
    if (
      media.options.some(
        (o) => o.category === 'video' && (o.available || Boolean(o.copyCommand))
      )
    ) {
      setActiveTab('video');
    } else if (media.options.some((o) => o.category === 'image' && o.available)) {
      setActiveTab('image');
    } else {
      setActiveTab('audio');
    }
  }, [media]);

  useEffect(() => {
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, []);

  if (isLoading) {
    return (
      <section className="mx-auto max-w-5xl px-4 pb-12 sm:px-6" aria-live="polite" aria-busy="true">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="grid gap-0 lg:grid-cols-12 lg:items-stretch">
            <div className="aspect-video animate-pulse bg-slate-200 lg:col-span-5 lg:aspect-auto lg:min-h-[300px]" />
            <div className="flex flex-col justify-between p-6 lg:col-span-7">
              <div className="space-y-3">
                <div className="h-6 w-4/5 animate-pulse rounded bg-slate-200" />
                <div className="h-4 w-2/5 animate-pulse rounded bg-slate-100" />
                <div className="mt-6 flex gap-2">
                  <div className="h-9 w-24 animate-pulse rounded-lg bg-slate-100" />
                  <div className="h-9 w-24 animate-pulse rounded-lg bg-slate-100" />
                  <div className="h-9 w-24 animate-pulse rounded-lg bg-slate-100" />
                </div>
                <div className="mt-4 divide-y divide-slate-100">
                  <div className="h-14 animate-pulse bg-slate-50" />
                  <div className="h-14 animate-pulse bg-white" />
                  <div className="h-14 animate-pulse bg-slate-50" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (!media) {
    return null;
  }

  const allTabs: Array<{ id: CategoryTab; label: string; count: number; available: boolean }> = [
    {
      id: 'video',
      label: 'فيديو',
      count: videoOptions.filter((o) => o.available).length,
      available: videoOptions.length > 0,
    },
    {
      id: 'audio',
      label: 'صوت',
      count: audioOptions.length,
      available: audioOptions.length > 0,
    },
    {
      id: 'image',
      label: 'صور',
      count: imageOptions.length,
      available: imageOptions.length > 0,
    },
  ];
  const tabs = allTabs.filter((t) => t.available);

  const visibleOptions =
    activeTab === 'video' ? videoOptions : activeTab === 'audio' ? audioOptions : imageOptions;

  const activePreviewUrl =
    activeTab === 'image' && imageOptions[selectedImageIdx]?.assetUrl
      ? media.isStaticMode
        ? imageOptions[selectedImageIdx].assetUrl!
        : buildApiUrl(
            `/api/thumbnail?url=${encodeURIComponent(imageOptions[selectedImageIdx].assetUrl!)}`
          )
      : media.thumbnailUrl && media.thumbnailUrl.startsWith('/api/')
        ? buildApiUrl(media.thumbnailUrl)
        : media.thumbnailUrl;

  const isBusy = dlState?.phase === 'preparing' || dlState?.phase === 'downloading';

  const handleCancelDownload = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setDlState(null);
  };

  const handleStartDownload = async (option: MediaFormatOption) => {
    if (isBusy || !option.available) return;

    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setDlState({
      optionId: option.id,
      phase: 'preparing',
      receivedBytes: 0,
      totalBytes: null,
    });

    try {
      const params = new URLSearchParams({
        preset: option.preset,
        title: media.title,
      });
      if (option.preset === 'image' && option.assetUrl) {
        params.set('assetUrl', option.assetUrl);
      } else {
        params.set('url', media.sourceUrl);
      }

      const response = await fetch(buildApiUrl(`/api/download?${params.toString()}`), {
        signal: controller.signal,
      });

      if (!response.ok) {
        let errorMessage = 'تعذّر بدء التنزيل. حاول مرة أخرى.';
        try {
          const data = (await response.json()) as { error?: string };
          if (data.error) errorMessage = data.error;
        } catch {
          // Keep default Arabic error message
        }
        setDlState({
          optionId: option.id,
          phase: 'error',
          receivedBytes: 0,
          totalBytes: null,
          message: errorMessage,
        });
        return;
      }

      const contentLengthRaw = response.headers.get('content-length');
      const totalBytes = contentLengthRaw ? Number(contentLengthRaw) : null;
      const fallbackFilename = `safi-${option.label}.${option.ext.toLowerCase()}`;
      const filename = parseFilenameFromHeader(
        response.headers.get('content-disposition'),
        fallbackFilename
      );

      if (!response.body) {
        const blob = await response.blob();
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
      } else {
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let receivedBytes = 0;

        setDlState({
          optionId: option.id,
          phase: 'downloading',
          receivedBytes: 0,
          totalBytes: totalBytes && Number.isFinite(totalBytes) ? totalBytes : null,
        });

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            receivedBytes += value.byteLength;
            setDlState({
              optionId: option.id,
              phase: 'downloading',
              receivedBytes,
              totalBytes: totalBytes && Number.isFinite(totalBytes) ? totalBytes : null,
            });
          }
        }

        const contentType = response.headers.get('content-type') || 'application/octet-stream';
        const blob = new Blob(chunks as BlobPart[], { type: contentType });
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
      }

      setDlState({
        optionId: option.id,
        phase: 'done',
        receivedBytes: totalBytes || 0,
        totalBytes,
        message: 'اكتمل التنزيل وتم حفظ الملف على جهازك.',
      });
      onDownloadComplete(option, media);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setDlState(null);
        return;
      }
      setDlState({
        optionId: option.id,
        phase: 'error',
        receivedBytes: 0,
        totalBytes: null,
        message: 'انقطع الاتصال أثناء التنزيل. حاول مرة أخرى.',
      });
    } finally {
      abortRef.current = null;
    }
  };

  const progressPct =
    dlState?.phase === 'downloading' && dlState.totalBytes && dlState.totalBytes > 0
      ? Math.min(100, Math.round((dlState.receivedBytes / dlState.totalBytes) * 100))
      : null;

  return (
    <section
      className="mx-auto max-w-5xl px-4 pb-12 sm:px-6"
      aria-live="polite"
      aria-label="نتائج فحص الرابط"
    >
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="grid gap-0 lg:grid-cols-12 lg:items-stretch">
          <div className="relative flex flex-col bg-slate-900 lg:col-span-5">
            <div className="relative aspect-video w-full flex-1 overflow-hidden bg-slate-900 lg:aspect-auto lg:min-h-[300px]">
              {activePreviewUrl && !thumbFailed ? (
                <img
                  src={activePreviewUrl}
                  alt={media.title}
                  referrerPolicy="no-referrer"
                  onError={() => setThumbFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full min-h-[220px] w-full flex-col items-center justify-center gap-2 bg-slate-800 px-6 text-center text-slate-300">
                  {media.mediaKind === 'image' ? (
                    <ImageIcon className="h-9 w-9 text-slate-400" aria-hidden="true" />
                  ) : (
                    <Film className="h-9 w-9 text-slate-400" aria-hidden="true" />
                  )}
                  <span className="text-sm font-medium text-slate-200">{media.platformLabel}</span>
                </div>
              )}

              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent p-4">
                <div className="flex items-center justify-between gap-2 text-xs text-white">
                  <span className="font-medium">{media.platformLabel}</span>
                  {media.durationLabel && (
                    <span className="font-mono tabular-nums">{media.durationLabel}</span>
                  )}
                </div>
              </div>
            </div>

            {activeTab === 'image' && imageOptions.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto border-t border-slate-800 bg-slate-950 px-3 py-2.5">
                {imageOptions.map((imgOpt, idx) => (
                  <button
                    key={imgOpt.id}
                    type="button"
                    onClick={() => {
                      setThumbFailed(false);
                      setSelectedImageIdx(idx);
                    }}
                    className={`min-h-[36px] rounded-md px-3 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      idx === selectedImageIdx
                        ? 'bg-emerald-700 text-white'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {imgOpt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col justify-between p-5 sm:p-6 lg:col-span-7">
            <div>
              <h2 className="font-display line-clamp-2 text-lg font-semibold leading-snug text-slate-900 sm:text-xl">
                {media.title}
              </h2>

              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                <span>{media.platformLabel}</span>
                {media.author && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="truncate max-w-[200px]">{media.author}</span>
                  </>
                )}
                {media.durationLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{media.durationLabel}</span>
                  </>
                )}
                {media.maxHeight && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">أقصى دقة {media.maxHeight}p</span>
                  </>
                )}
              </div>

              {media.notice && (
                <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs leading-relaxed text-amber-900">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                    <div className="space-y-2">
                      <p>{media.notice}</p>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                        {media.isStaticMode && (
                          <button
                            type="button"
                            onClick={onOpenServerConnect}
                            className="inline-flex items-center gap-1.5 font-semibold text-slate-900 underline underline-offset-4 hover:text-emerald-800 cursor-pointer"
                          >
                            <Server className="h-3.5 w-3.5" aria-hidden="true" />
                            ربط خادم التنزيل المباشر
                          </button>
                        )}
                        {imageOptions.some((o) => o.available) && activeTab !== 'image' && (
                          <button
                            type="button"
                            onClick={() => setActiveTab('image')}
                            className="font-semibold text-emerald-800 underline underline-offset-4 hover:text-emerald-900 cursor-pointer"
                          >
                            حفظ صورة الغلاف الآن
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div
                className="mt-5 inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1"
                role="tablist"
                aria-label="نوع الملف"
              >
                {tabs.map((tab) => {
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setActiveTab(tab.id)}
                      className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md px-4 py-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.id === 'video' && <Film className="h-3.5 w-3.5" aria-hidden="true" />}
                      {tab.id === 'audio' && <Music className="h-3.5 w-3.5" aria-hidden="true" />}
                      {tab.id === 'image' && (
                        <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 divide-y divide-slate-200 border-t border-b border-slate-200">
                {visibleOptions.map((option) => {
                  const isThisActive = dlState?.optionId === option.id;
                  const isThisPreparing = isThisActive && dlState.phase === 'preparing';
                  const isThisDownloading = isThisActive && dlState.phase === 'downloading';
                  const isThisDone = isThisActive && dlState.phase === 'done';

                  return (
                    <div
                      key={option.id}
                      className="flex flex-col gap-3 py-3.5 transition-colors hover:bg-slate-50/70 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                          <span className="font-mono text-base font-semibold text-slate-900 tabular-nums">
                            {option.label}
                          </span>
                          <span className="text-xs font-medium text-emerald-800">
                            {option.quality}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-mono text-xs text-slate-500">{option.ext}</span>
                          {option.sizeLabel && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              <span className="font-mono text-xs text-slate-500 tabular-nums">
                                ~{option.sizeLabel}
                              </span>
                            </>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                          {option.sublabel}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 sm:shrink-0">
                        {isThisPreparing || isThisDownloading ? (
                          <button
                            type="button"
                            onClick={handleCancelDownload}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-100 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                            إلغاء
                          </button>
                        ) : null}

                        {!option.available && media.isStaticMode ? (
                          <button
                            type="button"
                            onClick={onOpenServerConnect}
                            className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0 transition-colors hover:border-emerald-700 hover:bg-emerald-50 hover:text-emerald-900 sm:w-auto sm:min-w-[120px] cursor-pointer"
                          >
                            <Server className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>ربط الخادم</span>
                          </button>
                        ) : media.isStaticMode &&
                          option.available &&
                          option.assetUrl &&
                          option.assetUrl.startsWith('https://') ? (
                          <a
                            href={option.assetUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => onDownloadComplete(option, media)}
                            className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 sm:w-auto sm:min-w-[120px]"
                          >
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>فتح / حفظ</span>
                          </a>
                        ) : (
                          <button
                            type="button"
                            disabled={!option.available || (isBusy && !isThisActive)}
                            onClick={() => handleStartDownload(option)}
                            className={`inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 sm:w-auto sm:min-w-[112px] ${
                              !option.available
                                ? 'cursor-not-allowed bg-slate-100 text-slate-400'
                                : isThisDone
                                  ? 'cursor-pointer bg-slate-900 text-white hover:bg-slate-800'
                                  : isThisPreparing || isThisDownloading
                                    ? 'cursor-wait bg-emerald-700 text-white'
                                    : isBusy
                                      ? 'cursor-not-allowed bg-slate-100 text-slate-400'
                                      : 'cursor-pointer bg-emerald-700 text-white hover:bg-emerald-800'
                            }`}
                          >
                            {isThisPreparing || isThisDownloading ? (
                              <>
                                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                <span className="font-mono text-xs tabular-nums">
                                  {progressPct !== null ? `${progressPct}%` : 'تجهيز'}
                                </span>
                              </>
                            ) : isThisDone ? (
                              <>
                                <Check className="h-4 w-4" aria-hidden="true" />
                                <span>تم الحفظ</span>
                              </>
                            ) : (
                              <>
                                <Download className="h-4 w-4" aria-hidden="true" />
                                <span>تنزيل</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {visibleOptions.some((o) => !o.available && o.copyCommand) && (
                <details className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                  <summary className="cursor-pointer font-medium text-slate-700 select-none">
                    خيارات متقدمة للحاسوب فقط (yt-dlp)
                  </summary>
                  <div className="mt-3 space-y-2">
                    {visibleOptions
                      .filter((o) => !o.available && o.copyCommand)
                      .map((opt) => (
                        <div
                          key={`cli-${opt.id}`}
                          className="flex items-center justify-between gap-2 border-t border-slate-200 pt-2"
                        >
                          <span className="font-mono font-medium text-slate-800 tabular-nums">
                            {opt.label} ({opt.ext})
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(opt.copyCommand!);
                              } catch {
                                const ta = document.createElement('textarea');
                                ta.value = opt.copyCommand!;
                                ta.style.position = 'fixed';
                                ta.style.opacity = '0';
                                document.body.appendChild(ta);
                                ta.select();
                                document.execCommand('copy');
                                ta.remove();
                              }
                              setCopiedId(opt.id);
                              setTimeout(() => {
                                setCopiedId((cur) => (cur === opt.id ? null : cur));
                              }, 2200);
                            }}
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            {copiedId === opt.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                                <span>تم النسخ</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>نسخ الأمر</span>
                              </>
                            )}
                          </button>
                        </div>
                      ))}
                  </div>
                </details>
              )}
            </div>

            {dlState && (
              <div className="mt-4">
                {(dlState.phase === 'preparing' || dlState.phase === 'downloading') && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-slate-600">
                      <span>
                        {dlState.phase === 'preparing'
                          ? 'جارٍ تجهيز الملف على الخادم...'
                          : 'جارٍ تنزيل الملف إلى جهازك...'}
                      </span>
                      <span className="font-mono tabular-nums">
                        {dlState.phase === 'downloading'
                          ? dlState.totalBytes
                            ? `${formatBytesCompact(dlState.receivedBytes)} / ${formatBytesCompact(dlState.totalBytes)}`
                            : formatBytesCompact(dlState.receivedBytes)
                          : ''}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`h-full rounded-full bg-emerald-600 transition-transform duration-200 origin-right ${
                          progressPct === null ? 'animate-pulse w-full' : ''
                        }`}
                        style={
                          progressPct !== null
                            ? { transform: `scaleX(${Math.max(0.04, progressPct / 100)})` }
                            : undefined
                        }
                      />
                    </div>
                  </div>
                )}

                {dlState.phase === 'done' && (
                  <div className="flex items-center gap-2 text-xs font-medium text-emerald-800">
                    <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{dlState.message}</span>
                  </div>
                )}

                {dlState.phase === 'error' && (
                  <div
                    role="alert"
                    className="flex items-center gap-2 text-xs font-medium text-red-700"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{dlState.message}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
