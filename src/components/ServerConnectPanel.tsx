import { type FormEvent, useState } from 'react';
import { AlertCircle, Check, Loader2, Server, X } from 'lucide-react';
import {
  clearBackendUrl,
  getApiBaseUrl,
  saveBackendUrl,
  testBackendHealth,
} from '../utils/apiConfig';

interface ServerConnectPanelProps {
  isOpen: boolean;
  onClose: () => void;
  onConnected: () => void;
}

export function ServerConnectPanel({
  isOpen,
  onClose,
  onConnected,
}: ServerConnectPanelProps) {
  const [input, setInput] = useState(() => getApiBaseUrl());
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<{ type: 'ok' | 'error'; message: string } | null>(null);

  if (!isOpen) return null;

  const activeUrl = getApiBaseUrl();

  const handleConnect = async (e: FormEvent) => {
    e.preventDefault();
    setStatus(null);
    setTesting(true);
    const result = await testBackendHealth(input);
    setTesting(false);

    if (!result.ok) {
      setStatus({ type: 'error', message: result.error });
      return;
    }

    const saved = saveBackendUrl(input);
    if (!saved.ok) {
      setStatus({ type: 'error', message: saved.error });
      return;
    }

    setInput(saved.url);
    setStatus({
      type: 'ok',
      message: 'تم الاتصال بخادم التنزيل بنجاح. يمكنك الآن تنزيل الفيديوهات مباشرة.',
    });
    onConnected();
  };

  const handleDisconnect = () => {
    clearBackendUrl();
    setInput('');
    setStatus({ type: 'ok', message: 'تم فصل رابط الخادم والعودة للوضع الثابت.' });
    onConnected();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="server-connect-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Server className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            <h2
              id="server-connect-title"
              className="font-display text-lg font-bold text-slate-900"
            >
              ربط خادم التنزيل المباشر
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق النافذة"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          استضافة <strong>GitHub Pages</strong> تستضيف الواجهة الثابتة فقط ولا تسمح بتشغيل محرك
          معالجة الفيديو. لتفعيل زر <strong>تنزيل</strong> المباشر على الهاتف والحاسوب (360p و720p
          و1080p وMP3)، اربط رابط خادم <span className="font-mono text-xs">server.ts</span> بعد
          نشره مجاناً باستخدام ملف <span className="font-mono text-xs">Dockerfile</span> الموجود
          بالمشروع.
        </p>

        <form onSubmit={handleConnect} className="mt-5 space-y-3" noValidate>
          <label htmlFor="backend-url-input" className="block text-xs font-medium text-slate-700">
            رابط الخادم (HTTPS)
          </label>
          <input
            id="backend-url-input"
            type="url"
            dir="ltr"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              if (status) setStatus(null);
            }}
            placeholder="https://your-service-name.onrender.com"
            autoComplete="off"
            spellCheck={false}
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-left font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
          />

          {status && (
            <div
              role={status.type === 'error' ? 'alert' : 'status'}
              className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs leading-relaxed ${
                status.type === 'error'
                  ? 'border-red-200 bg-red-50 text-red-800'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-900'
              }`}
            >
              {status.type === 'error' ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{status.message}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            {activeUrl ? (
              <button
                type="button"
                onClick={handleDisconnect}
                className="min-h-[40px] rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 cursor-pointer"
              >
                فصل الخادم
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
              >
                إغلاق
              </button>
              <button
                type="submit"
                disabled={testing || !input.trim()}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 cursor-pointer"
              >
                {testing && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>اختبار وحفظ</span>
              </button>
            </div>
          </div>
        </form>

        <div className="mt-5 border-t border-slate-200 pt-4 text-xs leading-relaxed text-slate-500">
          <p className="font-medium text-slate-700">خطوات التشغيل السريعة (بدون إعلانات):</p>
          <ol className="mt-1.5 list-inside list-decimal space-y-1">
            <li>ارفع نفس مستودع GitHub إلى منصة تدعم Docker مثل Render أو Railway.</li>
            <li>سيستخدم المنصة ملف Dockerfile المرفق لتشغيل الخادم مع ffmpeg وyt-dlp تلقائياً.</li>
            <li>
              الصق رابط خدمتك الفعلي هنا، أو أضفه في GitHub داخل{' '}
              <span className="font-mono text-[11px]" dir="ltr">
                Settings → Secrets and variables → Actions → Variables
              </span>{' '}
              باسم <span className="font-mono text-[11px]">VITE_API_BASE_URL</span> ثم أعد تشغيل
              النشر.
            </li>
          </ol>
        </div>
      </div>
    </div>
  );
}
