import net from 'node:net';
import path from 'node:path';

export type SupportedPlatform = 'youtube' | 'facebook' | 'twitter';

export type DownloadPreset =
  | 'video_1080'
  | 'video_720'
  | 'video_360'
  | 'audio_mp3_320'
  | 'audio_mp3_128'
  | 'audio_m4a'
  | 'image';

export const ALLOWED_PRESETS: ReadonlySet<DownloadPreset> = new Set([
  'video_1080',
  'video_720',
  'video_360',
  'audio_mp3_320',
  'audio_mp3_128',
  'audio_m4a',
  'image',
]);

const PLATFORM_HOSTS: Record<SupportedPlatform, readonly string[]> = {
  youtube: [
    'youtube.com',
    'www.youtube.com',
    'm.youtube.com',
    'music.youtube.com',
    'youtube-nocookie.com',
    'youtu.be',
  ],
  facebook: [
    'facebook.com',
    'www.facebook.com',
    'm.facebook.com',
    'mbasic.facebook.com',
    'web.facebook.com',
    'fb.watch',
    'www.fb.watch',
    'fb.com',
    'www.fb.com',
  ],
  twitter: [
    'twitter.com',
    'www.twitter.com',
    'mobile.twitter.com',
    'x.com',
    'www.x.com',
    'mobile.x.com',
  ],
};

const ALLOWED_ASSET_HOST_SUFFIXES = [
  '.ytimg.com',
  '.ggpht.com',
  '.googleusercontent.com',
  '.twimg.com',
  '.fbcdn.net',
  '.cdninstagram.com',
  '.facebook.com',
];

const ALLOWED_ASSET_EXACT_HOSTS = new Set([
  'i.ytimg.com',
  'img.youtube.com',
  'pbs.twimg.com',
  'video.twimg.com',
  'abs.twimg.com',
]);

function isPrivateOrBlockedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!lower || lower === 'localhost' || lower.endsWith('.local') || lower.endsWith('.internal')) {
    return true;
  }

  const ipType = net.isIP(lower);
  if (ipType === 4) {
    const parts = lower.split('.').map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return true;
    }
    return false;
  }

  if (ipType === 6) {
    if (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80') ||
      lower.startsWith('::ffff:127.') ||
      lower.startsWith('::ffff:10.') ||
      lower.startsWith('::ffff:169.254.') ||
      lower.startsWith('::ffff:192.168.')
    ) {
      return true;
    }
    return false;
  }

  return false;
}

export function validateMediaUrl(
  rawInput: unknown
): { ok: true; url: URL; platform: SupportedPlatform } | { ok: false; error: string } {
  if (typeof rawInput !== 'string') {
    return { ok: false, error: 'الرجاء إدخال رابط نصي صحيح.' };
  }

  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 2048) {
    return { ok: false, error: 'الرابط غير صالح أو طويل جداً.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'صيغة الرابط غير صحيحة. تأكد من بدء الرابط بـ https://' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'يُسمح فقط بروابط http أو https.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: 'الرابط غير مدعوم.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (isPrivateOrBlockedHost(host)) {
    return { ok: false, error: 'الرابط غير مسموح به.' };
  }

  for (const [platform, hosts] of Object.entries(PLATFORM_HOSTS) as Array<
    [SupportedPlatform, readonly string[]]
  >) {
    if (hosts.includes(host)) {
      // Force HTTPS for external fetches
      parsed.protocol = 'https:';
      return { ok: true, url: parsed, platform };
    }
  }

  return {
    ok: false,
    error: 'الرابط ليس من المنصات المدعومة. الصق رابطاً من يوتيوب أو فيسبوك أو تويتر (X).',
  };
}

export function validateAssetUrl(rawInput: unknown): { ok: true; url: URL } | { ok: false; error: string } {
  if (typeof rawInput !== 'string') {
    return { ok: false, error: 'رابط الملف غير صالح.' };
  }

  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 2048) {
    return { ok: false, error: 'رابط الملف غير صالح.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'صيغة رابط الملف غير صحيحة.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'بروتوكول الملف غير مسموح.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: 'رابط الملف غير مسموح.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (isPrivateOrBlockedHost(host)) {
    return { ok: false, error: 'المضيف غير مسموح.' };
  }

  const isExactAllowed = ALLOWED_ASSET_EXACT_HOSTS.has(host);
  const isSuffixAllowed = ALLOWED_ASSET_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
  if (!isExactAllowed && !isSuffixAllowed) {
    return { ok: false, error: 'مصدر الصورة غير مدعوم.' };
  }

  parsed.protocol = 'https:';
  return { ok: true, url: parsed };
}

export function extractTwitterStatusId(url: URL): string | null {
  const match = url.pathname.match(/\/status(?:es)?\/(\d{5,25})(?:\/|$)/i);
  return match ? match[1] : null;
}

export function sanitizeDownloadBaseName(raw: string | undefined, fallback: string): string {
  const source = (raw || fallback)
    .replace(/[\r\n\t\0-\x1f\x7f]/g, ' ')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!source) return fallback;
  return source.slice(0, 90);
}

export function buildContentDisposition(baseName: string, ext: string): string {
  const cleanExt = ext.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'bin';
  const safeTitle = sanitizeDownloadBaseName(baseName, 'safi-media');
  const asciiFallback =
    safeTitle
      .replace(/[^\x20-\x7E]/g, '')
      .replace(/["\\;]/g, '')
      .trim() || 'safi-media';

  const encoded = encodeURIComponent(`${safeTitle}.${cleanExt}`).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `attachment; filename="${asciiFallback}.${cleanExt}"; filename*=UTF-8''${encoded}`;
}

export function isPathInsideDir(targetPath: string, baseDir: string): boolean {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  return resolvedTarget.startsWith(resolvedBase + path.sep);
}

export function formatDuration(seconds: number | undefined | null): string | null {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
    return null;
  }
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${mins}:${pad(secs)}`;
}

export function estimateBytesFromBitrate(kbps: number | undefined | null, durationSec: number | undefined | null): number | null {
  if (!kbps || !durationSec || !Number.isFinite(kbps) || !Number.isFinite(durationSec)) {
    return null;
  }
  if (kbps <= 0 || durationSec <= 0) return null;
  return Math.round((kbps * 1000 * durationSec) / 8);
}

export function formatBytes(bytes: number | undefined | null): string | null {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) {
    return null;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) ? String.fromCodePoint(n) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const n = Number.parseInt(hex, 16);
      return Number.isFinite(n) ? String.fromCodePoint(n) : '';
    });
}

export function getPlatformLabel(platform: SupportedPlatform): string {
  switch (platform) {
    case 'youtube':
      return 'يوتيوب';
    case 'facebook':
      return 'فيسبوك';
    case 'twitter':
      return 'تويتر / X';
  }
}

export function getImageExtFromMime(contentType: string | null): string {
  const ct = (contentType || '').toLowerCase();
  if (ct.includes('png')) return 'png';
  if (ct.includes('webp')) return 'webp';
  if (ct.includes('gif')) return 'gif';
  if (ct.includes('avif')) return 'avif';
  return 'jpg';
}
