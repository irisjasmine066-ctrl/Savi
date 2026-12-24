import { RotateCcw, Trash2 } from 'lucide-react';
import { type HistoryEntry, formatArabicRelativeTime } from '../types/media';

interface HistorySectionProps {
  items: HistoryEntry[];
  onReuse: (url: string) => void;
  onRemove: (id: string) => void;
  onClearAll: () => void;
}

export function HistorySection({ items, onReuse, onRemove, onClearAll }: HistorySectionProps) {
  return (
    <section id="history" className="border-t border-slate-200 bg-white py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              سجل التنزيلات الأخيرة
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              يُحفظ السجل محلياً داخل متصفحك فقط لسهولة الرجوع إلى الروابط السابقة.
            </p>
          </div>

          {items.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-600 whitespace-nowrap shrink-0 transition-colors hover:border-slate-300 hover:text-red-700 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              مسح السجل
            </button>
          )}
        </div>

        {items.length === 0 ? (
          <div className="mt-8 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-6 py-10 text-center">
            <p className="text-sm font-medium text-slate-700">لا توجد تنزيلات مسجلة بعد</p>
            <p className="mt-1 text-xs text-slate-500">
              بمجرد تنزيل فيديو أو مقطع صوتي أو صورة، سيظهر هنا للوصول السريع لاحقاً.
            </p>
          </div>
        ) : (
          <div className="mt-8 divide-y divide-slate-200 border-t border-b border-slate-200">
            {items.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{item.title}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                    <span>{item.platformLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{item.qualityLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{item.formatExt}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatArabicRelativeTime(item.downloadedAt)}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onReuse(item.sourceUrl)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:border-slate-300 hover:text-slate-900 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    إعادة فحص
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemove(item.id)}
                    aria-label={`حذف ${item.title} من السجل`}
                    className="inline-flex h-[38px] w-[38px] items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
