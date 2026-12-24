export type SupportedPlatform = 'youtube' | 'facebook' | 'twitter';

export type DownloadPreset =
  | 'video_1080'
  | 'video_720'
  | 'video_360'
  | 'audio_mp3_320'
  | 'audio_mp3_128'
  | 'audio_m4a'
  | 'image';

export interface MediaFormatOption {
  id: string;
  preset: DownloadPreset;
  category: 'video' | 'audio' | 'image';
  label: string;
  sublabel: string;
  quality: string;
  ext: string;
  sizeLabel: string | null;
  available: boolean;
  assetUrl?: string;
  width?: number;
  height?: number;
  copyCommand?: string;
}

export interface MediaInspectResponse {
  id: string;
  platform: SupportedPlatform;
  platformLabel: string;
  sourceUrl: string;
  title: string;
  author: string | null;
  duration: number | null;
  durationLabel: string | null;
  thumbnailUrl: string | null;
  mediaKind: 'video' | 'image' | 'mixed';
  maxHeight: number | null;
  notice?: string | null;
  isStaticMode?: boolean;
  options: MediaFormatOption[];
}

export interface HistoryEntry {
  id: string;
  sourceUrl: string;
  title: string;
  platform: SupportedPlatform;
  platformLabel: string;
  qualityLabel: string;
  formatExt: string;
  thumbnailUrl: string | null;
  downloadedAt: number;
}

export function detectPlatformFromInput(raw: string): {
  platform: SupportedPlatform;
  label: string;
} | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const host = new URL(withProtocol).hostname.toLowerCase();

    if (
      host === 'youtu.be' ||
      host === 'youtube.com' ||
      host.endsWith('.youtube.com') ||
      host === 'youtube-nocookie.com'
    ) {
      return { platform: 'youtube', label: 'يوتيوب' };
    }

    if (
      host === 'fb.watch' ||
      host === 'fb.com' ||
      host.endsWith('.fb.com') ||
      host === 'facebook.com' ||
      host.endsWith('.facebook.com')
    ) {
      return { platform: 'facebook', label: 'فيسبوك' };
    }

    if (
      host === 'x.com' ||
      host.endsWith('.x.com') ||
      host === 'twitter.com' ||
      host.endsWith('.twitter.com')
    ) {
      return { platform: 'twitter', label: 'تويتر / X' };
    }
  } catch {
    return null;
  }

  return null;
}

export function formatBytesCompact(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatArabicRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'الآن';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `منذ ${diffMin} د`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `منذ ${diffHrs} س`;
  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays === 1) return 'أمس';
  if (diffDays < 30) return `منذ ${diffDays} يوم`;
  return new Intl.DateTimeFormat('ar', {
    month: 'short',
    day: 'numeric',
  }).format(new Date(timestamp));
}
