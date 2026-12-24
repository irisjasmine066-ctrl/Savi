import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { DownloaderHero } from './components/DownloaderHero';
import { Footer } from './components/Footer';
import { FormatsShowcase } from './components/FormatsShowcase';
import { Header } from './components/Header';
import { HistorySection } from './components/HistorySection';
import { MediaResultPanel } from './components/MediaResultPanel';
import { PlatformsSection } from './components/PlatformsSection';
import { ServerConnectPanel } from './components/ServerConnectPanel';
import {
  type HistoryEntry,
  type MediaFormatOption,
  type MediaInspectResponse,
  detectPlatformFromInput,
} from './types/media';
import { buildApiUrl } from './utils/apiConfig';
import { inspectInStaticMode } from './utils/staticFallback';

const HISTORY_KEY = 'safi_download_history_v1';
const MAX_HISTORY_ITEMS = 20;

function loadHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as HistoryEntry[];
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_HISTORY_ITEMS);
  } catch {
    return [];
  }
}

export default function App() {
  const [url, setUrl] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [media, setMedia] = useState<MediaInspectResponse | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());
  const [serverModalOpen, setServerModalOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    } catch {
      // Ignore storage quota errors
    }
  }, [history]);

  const inspectUrl = useCallback(async (rawUrl: string) => {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      setError('الرجاء لصق رابط فيديو أو مقطع أو صورة أولاً.');
      return;
    }

    const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    if (!detectPlatformFromInput(normalized)) {
      setError('هذا الرابط غير مدعوم حالياً. الصق رابطاً من يوتيوب أو فيسبوك أو تويتر (X).');
      return;
    }

    setError(null);
    setIsLoading(true);
    setMedia(null);

    try {
      const res = await fetch(buildApiUrl('/api/inspect'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: normalized }),
      });

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!contentType.includes('application/json')) {
        // Static hosting (e.g. GitHub Pages) returns HTML 404 for /api/* routes
        const fallback = await inspectInStaticMode(normalized);
        if (fallback.ok) {
          setMedia(fallback.data);
        } else {
          setError(fallback.error);
        }
        return;
      }

      const data = (await res.json()) as MediaInspectResponse & { error?: string };
      if (!res.ok) {
        setError(data.error || 'تعذّر قراءة الرابط. تأكد أنه رابط عام وصحيح.');
        return;
      }

      setMedia(data);
    } catch {
      const fallback = await inspectInStaticMode(normalized);
      if (fallback.ok) {
        setMedia(fallback.data);
      } else {
        setError(fallback.error);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void inspectUrl(url);
  };

  const handlePaste = useCallback(async () => {
    const el = inputRef.current;
    document.getElementById('downloader')?.scrollIntoView({ behavior: 'smooth' });
    try {
      if (navigator.clipboard?.readText) {
        const text = await navigator.clipboard.readText();
        const trimmed = text.trim();
        if (trimmed) {
          setUrl(trimmed);
          setError(null);
          el?.focus();
          if (detectPlatformFromInput(trimmed)) {
            void inspectUrl(trimmed);
          }
          return;
        }
      }
    } catch {
      // Clipboard access denied; just focus input gracefully
    }
    el?.focus();
  }, [inspectUrl]);

  const handleClear = () => {
    setUrl('');
    setError(null);
    setMedia(null);
    inputRef.current?.focus();
  };

  const handleDownloadComplete = useCallback(
    (option: MediaFormatOption, item: MediaInspectResponse) => {
      const newEntry: HistoryEntry = {
        id: `${item.id}-${option.id}-${Date.now()}`,
        sourceUrl: item.sourceUrl,
        title: item.title,
        platform: item.platform,
        platformLabel: item.platformLabel,
        qualityLabel: option.label,
        formatExt: option.ext,
        thumbnailUrl: item.thumbnailUrl,
        downloadedAt: Date.now(),
      };
      setHistory((prev) => [newEntry, ...prev].slice(0, MAX_HISTORY_ITEMS));
    },
    []
  );

  const handleReuseHistory = useCallback(
    (sourceUrl: string) => {
      setUrl(sourceUrl);
      document.getElementById('downloader')?.scrollIntoView({ behavior: 'smooth' });
      void inspectUrl(sourceUrl);
    },
    [inspectUrl]
  );

  const handleRemoveHistory = useCallback((id: string) => {
    setHistory((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleClearAllHistory = useCallback(() => {
    setHistory([]);
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC] text-[#0F172A]">
      <Header onPasteAction={handlePaste} />

      <main className="flex-1">
        <DownloaderHero
          url={url}
          onUrlChange={(value) => {
            setUrl(value);
            if (error) setError(null);
          }}
          onSubmit={handleSubmit}
          onPaste={handlePaste}
          onClear={handleClear}
          isLoading={isLoading}
          error={error}
          inputRef={inputRef}
        />

        <MediaResultPanel
          media={media}
          isLoading={isLoading}
          onDownloadComplete={handleDownloadComplete}
          onOpenServerConnect={() => setServerModalOpen(true)}
        />

        <FormatsShowcase />
        <PlatformsSection />
        <HistorySection
          items={history}
          onReuse={handleReuseHistory}
          onRemove={handleRemoveHistory}
          onClearAll={handleClearAllHistory}
        />
      </main>

      <Footer />

      <ServerConnectPanel
        isOpen={serverModalOpen}
        onClose={() => setServerModalOpen(false)}
        onConnected={() => {
          if (url.trim()) {
            void inspectUrl(url);
          }
        }}
      />
    </div>
  );
}
