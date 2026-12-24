import 'dotenv/config';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import {
  ALLOWED_PRESETS,
  type DownloadPreset,
  type SupportedPlatform,
  buildContentDisposition,
  decodeHtmlEntities,
  estimateBytesFromBitrate,
  extractTwitterStatusId,
  formatBytes,
  formatDuration,
  getImageExtFromMime,
  getPlatformLabel,
  isPathInsideDir,
  sanitizeDownloadBaseName,
  validateAssetUrl,
  validateMediaUrl,
} from './server/mediaUtils.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const TEMP_ROOT = path.resolve(os.tmpdir(), 'safi-downloads');
const MAX_CONCURRENT_JOBS = 4;
const MAX_DOWNLOAD_BYTES = 450 * 1024 * 1024; // 450 MB safety cap
const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB safety cap

fs.mkdirSync(TEMP_ROOT, { recursive: true });

// Locate bundled or system yt-dlp binary
function resolveYtDlpBinary(): string {
  const candidates = [
    path.resolve(__dirname, 'server', 'bin', 'yt-dlp'),
    path.resolve(process.cwd(), 'server', 'bin', 'yt-dlp'),
    '/usr/local/bin/yt-dlp',
    '/usr/bin/yt-dlp',
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return 'yt-dlp';
}

const YT_DLP_BIN = resolveYtDlpBinary();
const FFMPEG_BIN = fs.existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : 'ffmpeg';

let activeJobs = 0;

// Simple in-memory per-IP rate limiter
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(ip: string, maxRequests = 30, windowMs = 60_000): boolean {
  const now = Date.now();
  const existing = rateBuckets.get(ip);
  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (existing.count >= maxRequests) {
    return false;
  }
  existing.count += 1;
  return true;
}

setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of rateBuckets.entries()) {
    if (bucket.resetAt <= now) {
      rateBuckets.delete(key);
    }
  }
}, 5 * 60_000).unref();

interface MediaFormatOption {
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

interface MediaInspectResponse {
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
  options: MediaFormatOption[];
}

interface YtDlpFormat {
  format_id?: string;
  ext?: string;
  vcodec?: string;
  acodec?: string;
  height?: number;
  width?: number;
  tbr?: number;
  abr?: number;
  vbr?: number;
  filesize?: number;
  filesize_approx?: number;
}

interface YtDlpThumbnail {
  url?: string;
  width?: number;
  height?: number;
  preference?: number;
}

interface YtDlpInfo {
  id?: string;
  title?: string;
  uploader?: string;
  channel?: string;
  creator?: string;
  duration?: number;
  thumbnail?: string;
  thumbnails?: YtDlpThumbnail[];
  formats?: YtDlpFormat[];
  webpage_url?: string;
  entries?: YtDlpInfo[];
}

function makeThumbnailProxyUrl(rawUrl: string | undefined | null): string | null {
  if (!rawUrl) return null;
  const check = validateAssetUrl(rawUrl);
  if (!check.ok) return null;
  return `/api/thumbnail?url=${encodeURIComponent(check.url.toString())}`;
}

function getOptionalCookieArgs(): string[] {
  const cookiesPath = process.env.YT_DLP_COOKIES_FILE?.trim();
  if (!cookiesPath) return [];
  const resolved = path.resolve(cookiesPath);
  if (fs.existsSync(resolved)) {
    return ['--cookies', resolved];
  }
  return [];
}

function getOptionalProxyArgs(): string[] {
  const raw = process.env.YT_DLP_PROXY?.trim();
  if (!raw) return [];
  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol === 'http:' ||
      parsed.protocol === 'https:' ||
      parsed.protocol === 'socks5:' ||
      parsed.protocol === 'socks5h:'
    ) {
      return ['--proxy', parsed.toString()];
    }
  } catch {
    return [];
  }
  return [];
}

function extractYouTubeVideoId(url: URL): string | null {
  const host = url.hostname.toLowerCase();
  if (host === 'youtu.be') {
    const id = url.pathname.replace(/^\//, '').split('/')[0];
    return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
  }
  const vParam = url.searchParams.get('v');
  if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) return vParam;
  const pathMatch = url.pathname.match(/\/(?:shorts|embed|live|v)\/([a-zA-Z0-9_-]{11})(?:\/|$)/);
  return pathMatch ? pathMatch[1] : null;
}

function runYtDlpJson(url: string, timeoutMs = 28_000): Promise<YtDlpInfo> {
  return new Promise((resolve, reject) => {
    const args = [
      '--dump-single-json',
      '--no-warnings',
      '--no-playlist',
      '--socket-timeout',
      '15',
      '--retries',
      '2',
      ...getOptionalProxyArgs(),
      ...getOptionalCookieArgs(),
      '--',
      url,
    ];

    const child = spawn(YT_DLP_BIN, args, {
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill('SIGKILL');
        reject(new Error('TIMEOUT'));
      }
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      if (stdoutChunks.reduce((sum, b) => sum + b.length, 0) < 12 * 1024 * 1024) {
        stdoutChunks.push(chunk);
      }
    });

    child.stderr.on('data', (chunk: Buffer) => {
      if (stderrChunks.reduce((sum, b) => sum + b.length, 0) < 512 * 1024) {
        stderrChunks.push(chunk);
      }
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        reject(err);
      }
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      const stdout = Buffer.concat(stdoutChunks).toString('utf8').trim();
      const stderr = Buffer.concat(stderrChunks).toString('utf8').trim();

      if (code !== 0 || !stdout) {
        reject(new Error(stderr || `yt-dlp exited with code ${code}`));
        return;
      }

      try {
        const parsed = JSON.parse(stdout) as YtDlpInfo;
        resolve(parsed);
      } catch {
        reject(new Error('PARSE_ERROR'));
      }
    });
  });
}

function pickBestThumbnail(info: YtDlpInfo): { url: string; width?: number; height?: number } | null {
  const candidates: Array<{ url: string; width?: number; height?: number; score: number }> = [];

  if (Array.isArray(info.thumbnails)) {
    for (const thumb of info.thumbnails) {
      if (!thumb.url) continue;
      const validated = validateAssetUrl(thumb.url);
      if (!validated.ok) continue;
      const area = (thumb.width || 0) * (thumb.height || 0);
      const isJpgBonus = /\.jpe?g(\?|$)/i.test(validated.url.toString()) ? 1000 : 0;
      const prefBonus = (thumb.preference || 0) * 10000;
      candidates.push({
        url: validated.url.toString(),
        width: thumb.width,
        height: thumb.height,
        score: area + isJpgBonus + prefBonus,
      });
    }
  }

  if (info.thumbnail) {
    const validated = validateAssetUrl(info.thumbnail);
    if (validated.ok) {
      candidates.push({
        url: validated.url.toString(),
        score: 100,
      });
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  return {
    url: candidates[0].url,
    width: candidates[0].width,
    height: candidates[0].height,
  };
}

function buildOptionsFromYtDlp(info: YtDlpInfo): {
  options: MediaFormatOption[];
  maxHeight: number | null;
  thumbnailUrl: string | null;
} {
  const formats = Array.isArray(info.formats) ? info.formats : [];
  const duration = typeof info.duration === 'number' ? info.duration : null;

  const videoFormats = formats.filter(
    (f) => f.vcodec && f.vcodec !== 'none' && typeof f.height === 'number' && f.height > 0
  );
  const audioFormats = formats.filter((f) => f.acodec && f.acodec !== 'none' && (!f.vcodec || f.vcodec === 'none'));

  // Best audio stream size/bitrate for combined MP4 estimation
  const bestAudio = [...audioFormats].sort((a, b) => (b.abr || b.tbr || 0) - (a.abr || a.tbr || 0))[0];
  const bestAudioBytes =
    bestAudio?.filesize ||
    bestAudio?.filesize_approx ||
    estimateBytesFromBitrate(bestAudio?.abr || bestAudio?.tbr || 128, duration);

  const heights = videoFormats.map((f) => f.height || 0).filter((h) => h > 0);
  const maxHeight = heights.length > 0 ? Math.max(...heights) : null;

  const pickVideoEstimateForCeiling = (ceiling: number): { bytes: number | null; matchedHeight: number | null } => {
    const under = videoFormats.filter((f) => (f.height || 0) <= ceiling);
    if (under.length === 0) {
      return { bytes: null, matchedHeight: null };
    }
    const maxFound = Math.max(...under.map((f) => f.height || 0));
    const exactTier = under.filter((f) => f.height === maxFound);

    // Prefer MP4/combined streams when estimating size
    const preferred = [...exactTier].sort((a, b) => {
      const aMp4 = a.ext === 'mp4' ? 1 : 0;
      const bMp4 = b.ext === 'mp4' ? 1 : 0;
      if (aMp4 !== bMp4) return bMp4 - aMp4;
      const aCombined = a.acodec && a.acodec !== 'none' ? 1 : 0;
      const bCombined = b.acodec && b.acodec !== 'none' ? 1 : 0;
      return bCombined - aCombined;
    })[0];

    const vBytes =
      preferred.filesize ||
      preferred.filesize_approx ||
      estimateBytesFromBitrate(preferred.vbr || preferred.tbr, duration);

    const isVideoOnly = !preferred.acodec || preferred.acodec === 'none';
    const total = vBytes ? (isVideoOnly && bestAudioBytes ? vBytes + bestAudioBytes : vBytes) : null;
    return { bytes: total, matchedHeight: maxFound };
  };

  const options: MediaFormatOption[] = [];

  const targetTiers: Array<{
    preset: DownloadPreset;
    ceiling: number;
    label: string;
    quality: string;
    desc: string;
  }> = [
    { preset: 'video_1080', ceiling: 1080, label: '1080p', quality: 'Full HD', desc: 'أعلى دقة للعرض الواضح' },
    { preset: 'video_720', ceiling: 720, label: '720p', quality: 'HD', desc: 'متوازن بين الجودة والحجم' },
    { preset: 'video_360', ceiling: 360, label: '360p', quality: 'SD', desc: 'حجم خفيف وسريع للتنزيل' },
  ];

  for (const tier of targetTiers) {
    const est = pickVideoEstimateForCeiling(tier.ceiling);
    const matchesCeiling =
      est.matchedHeight !== null &&
      (tier.ceiling === 360 ||
        (tier.ceiling === 720 && est.matchedHeight >= 480) ||
        (tier.ceiling === 1080 && est.matchedHeight >= 800));

    // Always allow 720p/360p fallback or mark exact availability honestly
    const available = matchesCeiling || (tier.ceiling === 720 && maxHeight !== null && maxHeight < 800 && maxHeight >= 480) || (videoFormats.length > 0 && maxHeight !== null && tier.ceiling === 360);
    const actualNote =
      !matchesCeiling && videoFormats.length > 0 && maxHeight !== null
        ? `أعلى دقة متاحة بالمصدر ${maxHeight}p`
        : tier.desc;

    options.push({
      id: tier.preset,
      preset: tier.preset,
      category: 'video',
      label: tier.label,
      sublabel: available ? actualNote : `غير متوفرة (${maxHeight ? `الأقصى ${maxHeight}p` : 'فيديو غير متاح'})`,
      quality: tier.quality,
      ext: 'MP4',
      sizeLabel: available ? formatBytes(est.bytes) : null,
      available: videoFormats.length > 0 && (matchesCeiling || (maxHeight !== null && tier.ceiling <= Math.max(maxHeight, 360))),
      height: est.matchedHeight || tier.ceiling,
    });
  }

  // Audio options
  const mp3HighBytes = estimateBytesFromBitrate(320, duration);
  const mp3StdBytes = estimateBytesFromBitrate(128, duration);
  options.push(
    {
      id: 'audio_mp3_320',
      preset: 'audio_mp3_320',
      category: 'audio',
      label: '320 kbps',
      sublabel: 'صوت عالي النقاء للموسيقى والبودكاست',
      quality: 'MP3 HD',
      ext: 'MP3',
      sizeLabel: formatBytes(mp3HighBytes),
      available: true,
    },
    {
      id: 'audio_mp3_128',
      preset: 'audio_mp3_128',
      category: 'audio',
      label: '128 kbps',
      sublabel: 'صوت خفيف ومتوافق مع جميع الأجهزة',
      quality: 'MP3',
      ext: 'MP3',
      sizeLabel: formatBytes(mp3StdBytes),
      available: true,
    },
    {
      id: 'audio_m4a',
      preset: 'audio_m4a',
      category: 'audio',
      label: 'أصلي',
      sublabel: 'استخراج مباشر بدون إعادة ترميز',
      quality: 'M4A',
      ext: 'M4A',
      sizeLabel: formatBytes(bestAudioBytes),
      available: true,
    }
  );

  // Best thumbnail / cover image
  const bestThumb = pickBestThumbnail(info);
  if (bestThumb) {
    const ext = bestThumb.url.toLowerCase().includes('.png')
      ? 'PNG'
      : bestThumb.url.toLowerCase().includes('.webp')
        ? 'WEBP'
        : 'JPG';
    options.push({
      id: 'image_cover',
      preset: 'image',
      category: 'image',
      label: bestThumb.width && bestThumb.height ? `${bestThumb.width}×${bestThumb.height}` : 'الدقة الأصلية',
      sublabel: 'صورة الغلاف المصغرة عالية الوضوح',
      quality: 'صورة',
      ext,
      sizeLabel: null,
      available: true,
      assetUrl: bestThumb.url,
      width: bestThumb.width,
      height: bestThumb.height,
    });
  }

  return {
    options,
    maxHeight,
    thumbnailUrl: bestThumb ? bestThumb.url : null,
  };
}

// Fallback inspector for Twitter/X image-only posts (or tweets where yt-dlp sees no video)
async function inspectTwitterFallback(url: URL): Promise<MediaInspectResponse | null> {
  const statusId = extractTwitterStatusId(url);
  if (!statusId) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(`https://api.fxtwitter.com/status/${statusId}`, {
      signal: controller.signal,
      headers: { 'User-Agent': 'SafiMediaTool/1.0' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      tweet?: {
        text?: string;
        author?: { name?: string; screen_name?: string };
        media?: {
          photos?: Array<{ url?: string; width?: number; height?: number }>;
          videos?: Array<{ url?: string; thumbnail_url?: string; width?: number; height?: number; duration?: number }>;
        };
      };
    };

    const tweet = data.tweet;
    if (!tweet?.media) return null;

    const photos = Array.isArray(tweet.media.photos) ? tweet.media.photos : [];
    const videos = Array.isArray(tweet.media.videos) ? tweet.media.videos : [];
    if (photos.length === 0 && videos.length === 0) return null;

    const options: MediaFormatOption[] = [];
    let thumbnailUrl: string | null = null;

    photos.forEach((photo, idx) => {
      if (!photo.url) return;
      const valid = validateAssetUrl(photo.url);
      if (!valid.ok) return;
      if (!thumbnailUrl) thumbnailUrl = valid.url.toString();
      const origUrl = valid.url.toString();
      options.push({
        id: `image_${idx + 1}`,
        preset: 'image',
        category: 'image',
        label: photos.length > 1 ? `صورة ${idx + 1}` : 'الصورة الأصلية',
        sublabel: photo.width && photo.height ? `أبعاد ${photo.width}×${photo.height}` : 'جودة كاملة من تويتر',
        quality: 'أصلي',
        ext: origUrl.toLowerCase().includes('.png') ? 'PNG' : 'JPG',
        sizeLabel: null,
        available: true,
        assetUrl: origUrl,
        width: photo.width,
        height: photo.height,
      });
    });

    const firstVideo = videos[0];
    if (firstVideo) {
      if (!thumbnailUrl && firstVideo.thumbnail_url) {
        const vt = validateAssetUrl(firstVideo.thumbnail_url);
        if (vt.ok) thumbnailUrl = vt.url.toString();
      }
      options.unshift(
        {
          id: 'video_1080',
          preset: 'video_1080',
          category: 'video',
          label: '1080p',
          quality: 'Full HD',
          sublabel: 'أعلى دقة متاحة للمقطع',
          ext: 'MP4',
          sizeLabel: null,
          available: true,
        },
        {
          id: 'video_720',
          preset: 'video_720',
          category: 'video',
          label: '720p',
          quality: 'HD',
          sublabel: 'متوازن بين الجودة والحجم',
          ext: 'MP4',
          sizeLabel: null,
          available: true,
        },
        {
          id: 'video_360',
          preset: 'video_360',
          category: 'video',
          label: '360p',
          quality: 'SD',
          sublabel: 'حجم خفيف وسريع للتنزيل',
          ext: 'MP4',
          sizeLabel: null,
          available: true,
        }
      );
      options.push({
        id: 'audio_mp3_320',
        preset: 'audio_mp3_320',
        category: 'audio',
        label: '320 kbps',
        quality: 'MP3 HD',
        sublabel: 'استخراج الصوت من المقطع',
        ext: 'MP3',
        sizeLabel: null,
        available: true,
      });
    }

    const titleRaw = (tweet.text || '').replace(/\s+/g, ' ').trim();
    const title = titleRaw ? titleRaw.slice(0, 120) : `منشور من ${tweet.author?.name || 'تويتر'}`;
    const duration = firstVideo?.duration || null;

    return {
      id: statusId,
      platform: 'twitter',
      platformLabel: getPlatformLabel('twitter'),
      sourceUrl: url.toString(),
      title,
      author: tweet.author?.name || tweet.author?.screen_name || null,
      duration,
      durationLabel: formatDuration(duration),
      thumbnailUrl: makeThumbnailProxyUrl(thumbnailUrl),
      mediaKind: videos.length > 0 && photos.length > 0 ? 'mixed' : videos.length > 0 ? 'video' : 'image',
      maxHeight: firstVideo?.height || null,
      options,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

// Fallback inspector for Facebook public image posts (og:image)
async function inspectFacebookImageFallback(url: URL): Promise<MediaInspectResponse | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    let currentUrl = url.toString();
    let res: globalThis.Response | null = null;

    for (let hops = 0; hops < 4; hops++) {
      const check = validateMediaUrl(currentUrl);
      if (!check.ok) return null;

      res = await fetch(check.url.toString(), {
        signal: controller.signal,
        redirect: 'manual',
        headers: {
          'User-Agent': 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
          'Accept-Language': 'ar,en;q=0.9',
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) return null;
        currentUrl = new URL(loc, check.url).toString();
        continue;
      }
      break;
    }

    if (!res || !res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('text/html')) return null;
    const html = (await res.text()).slice(0, 350_000);

    const getMeta = (prop: string): string | null => {
      const re = new RegExp(
        `<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`,
        'i'
      );
      const rev = new RegExp(
        `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`,
        'i'
      );
      const match = html.match(re) || html.match(rev);
      return match ? decodeHtmlEntities(match[1]) : null;
    };

    const ogImage = getMeta('og:image');
    if (!ogImage) return null;
    const validImage = validateAssetUrl(ogImage);
    if (!validImage.ok) return null;

    const ogTitle = getMeta('og:title') || 'منشور صورة من فيسبوك';

    return {
      id: crypto.randomUUID(),
      platform: 'facebook',
      platformLabel: getPlatformLabel('facebook'),
      sourceUrl: url.toString(),
      title: ogTitle.slice(0, 120),
      author: 'فيسبوك',
      duration: null,
      durationLabel: null,
      thumbnailUrl: makeThumbnailProxyUrl(validImage.url.toString()),
      mediaKind: 'image',
      maxHeight: null,
      options: [
        {
          id: 'image_1',
          preset: 'image',
          category: 'image',
          label: 'الصورة الأصلية',
          sublabel: 'أعلى دقة متاحة من منشور فيسبوك',
          quality: 'أصلي',
          ext: validImage.url.toString().toLowerCase().includes('.png') ? 'PNG' : 'JPG',
          sizeLabel: null,
          available: true,
          assetUrl: validImage.url.toString(),
        },
      ],
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function inspectYouTubeOEmbedFallback(
  url: URL,
  isBotBlocked: boolean
): Promise<MediaInspectResponse | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      url.toString()
    )}&format=json`;
    const res = await fetch(oembedUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': 'SafiMediaTool/1.0' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    };

    const videoId = extractYouTubeVideoId(url);
    const maxResUrl = videoId ? `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg` : null;
    const hqUrl =
      data.thumbnail_url && validateAssetUrl(data.thumbnail_url).ok
        ? data.thumbnail_url
        : videoId
          ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
          : null;

    let chosenThumb = hqUrl;
    if (maxResUrl) {
      try {
        const head = await fetch(maxResUrl, { method: 'HEAD', signal: controller.signal });
        if (head.ok) chosenThumb = maxResUrl;
      } catch {
        // Keep hqdefault thumbnail
      }
    }

    const safeYtUrl = videoId ? `https://www.youtube.com/watch?v=${videoId}` : null;

    const options: MediaFormatOption[] = [
      {
        id: 'video_1080',
        preset: 'video_1080',
        category: 'video',
        label: '1080p',
        quality: 'Full HD',
        sublabel: 'انسخ الأمر لتنزيل الفيديو بدقة 1080p على جهازك مباشرة بدون إعلانات',
        ext: 'MP4',
        sizeLabel: null,
        available: false,
        copyCommand: safeYtUrl
          ? `yt-dlp -f "bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/best[height<=1080]" --merge-output-format mp4 "${safeYtUrl}"`
          : undefined,
      },
      {
        id: 'video_720',
        preset: 'video_720',
        category: 'video',
        label: '720p',
        quality: 'HD',
        sublabel: 'انسخ الأمر لتنزيل الفيديو بدقة 720p على جهازك مباشرة بدون إعلانات',
        ext: 'MP4',
        sizeLabel: null,
        available: false,
        copyCommand: safeYtUrl
          ? `yt-dlp -f "bestvideo[height<=720][ext=mp4]+bestaudio[ext=m4a]/best[height<=720]" --merge-output-format mp4 "${safeYtUrl}"`
          : undefined,
      },
      {
        id: 'video_360',
        preset: 'video_360',
        category: 'video',
        label: '360p',
        quality: 'SD',
        sublabel: 'انسخ الأمر لتنزيل الفيديو بدقة 360p بحجم خفيف على جهازك',
        ext: 'MP4',
        sizeLabel: null,
        available: false,
        copyCommand: safeYtUrl
          ? `yt-dlp -f "bestvideo[height<=360][ext=mp4]+bestaudio[ext=m4a]/best[height<=360]" --merge-output-format mp4 "${safeYtUrl}"`
          : undefined,
      },
      {
        id: 'audio_mp3_320',
        preset: 'audio_mp3_320',
        category: 'audio',
        label: '320 kbps',
        quality: 'MP3 HD',
        sublabel: 'انسخ الأمر لاستخراج صوت MP3 عالي النقاء على جهازك',
        ext: 'MP3',
        sizeLabel: null,
        available: false,
        copyCommand: safeYtUrl
          ? `yt-dlp -f bestaudio -x --audio-format mp3 --audio-quality 320K "${safeYtUrl}"`
          : undefined,
      },
      {
        id: 'audio_mp3_128',
        preset: 'audio_mp3_128',
        category: 'audio',
        label: '128 kbps',
        quality: 'MP3',
        sublabel: 'انسخ الأمر لاستخراج صوت MP3 بحجم خفيف',
        ext: 'MP3',
        sizeLabel: null,
        available: false,
        copyCommand: safeYtUrl
          ? `yt-dlp -f bestaudio -x --audio-format mp3 --audio-quality 128K "${safeYtUrl}"`
          : undefined,
      },
      {
        id: 'audio_m4a',
        preset: 'audio_m4a',
        category: 'audio',
        label: 'أصلي',
        quality: 'M4A',
        sublabel: 'انسخ الأمر لاستخراج الصوت الأصلي بدون إعادة ترميز',
        ext: 'M4A',
        sizeLabel: null,
        available: false,
        copyCommand: safeYtUrl
          ? `yt-dlp -f "bestaudio[ext=m4a]/bestaudio" -x --audio-format m4a "${safeYtUrl}"`
          : undefined,
      },
    ];

    if (chosenThumb) {
      options.push({
        id: 'image_cover',
        preset: 'image',
        category: 'image',
        label: chosenThumb.includes('maxresdefault') ? '1280×720' : '480×360',
        sublabel: 'صورة الغلاف المصغرة عالية الوضوح متاحة للتنزيل الآن',
        quality: 'صورة',
        ext: 'JPG',
        sizeLabel: null,
        available: true,
        assetUrl: chosenThumb,
      });
    }

    return {
      id: videoId || crypto.randomUUID(),
      platform: 'youtube',
      platformLabel: getPlatformLabel('youtube'),
      sourceUrl: url.toString(),
      title: (data.title || 'فيديو يوتيوب').slice(0, 140),
      author: data.author_name || null,
      duration: null,
      durationLabel: null,
      thumbnailUrl: makeThumbnailProxyUrl(chosenThumb),
      mediaKind: chosenThumb ? 'image' : 'video',
      maxHeight: null,
      notice: isBotBlocked
        ? 'يوتيوب يمنع الخوادم السحابية حالياً من تنزيل ملفات الفيديو والصوت مباشرة بدون تحقق. يمكنك تنزيل صورة الغلاف الآن من تبويب «صور»، أو نسخ أمر التنزيل المباشر بالجودة المطلوبة (360p / 720p / 1080p / MP3) وتشغيله على جهازك الشخصي بدون أي إعلان.'
        : 'تم جلب بيانات الفيديو وصورة الغلاف بنجاح. يمكنك تنزيل صورة الغلاف مباشرة أو نسخ أمر التنزيل للجودة المطلوبة.',
      options,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function mapExtractionErrorToArabic(err: unknown, platform: SupportedPlatform): string {
  const msg = err instanceof Error ? err.message.toLowerCase() : '';
  if (msg.includes('timeout')) {
    return 'استغرق فحص الرابط وقتاً أطول من المعتاد. حاول مرة أخرى بعد لحظات.';
  }
  if (msg.includes('not a bot') || msg.includes('confirm you’re not') || msg.includes("confirm you're not")) {
    return 'يوتيوب يطلب تحققاً إضافياً من عنوان الخادم الحالي، لذلك يتعذر سحب الفيديو مباشرة الآن.';
  }
  if (msg.includes('private') || msg.includes('login') || msg.includes('sign in') || msg.includes('cookies')) {
    return `هذا المحتوى على ${getPlatformLabel(platform)} خاص أو يتطلب تسجيل دخول، لذلك لا يمكن تنزيله.`;
  }
  if (msg.includes('unavailable') || msg.includes('removed') || msg.includes('not exist') || msg.includes('404')) {
    return 'الرابط غير متاح أو تم حذف المنشور من المنصة.';
  }
  if (msg.includes('geo') || msg.includes('country')) {
    return 'هذا الفيديو مقيد جغرافياً في هذه المنطقة.';
  }
  if (msg.includes('no video formats') || msg.includes('no video could be found')) {
    return 'لم نجد فيديو في هذا الرابط. تأكد أنه رابط فيديو أو منشور صورة عام.';
  }
  return 'تعذّر قراءة هذا الرابط الآن. تأكد أن الرابط عام وصحيح ثم أعد المحاولة.';
}

async function fetchValidatedImage(rawUrl: string): Promise<{
  buffer: Buffer;
  contentType: string;
  ext: string;
}> {
  let currentUrl = rawUrl;
  let res: globalThis.Response | null = null;

  for (let hops = 0; hops < 4; hops++) {
    const check = validateAssetUrl(currentUrl);
    if (!check.ok) {
      throw new Error(check.error);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
      res = await fetch(check.url.toString(), {
        signal: controller.signal,
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; SafiMediaTool/1.0)',
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) throw new Error('تحويل غير صالح.');
      currentUrl = new URL(loc, check.url).toString();
      continue;
    }
    break;
  }

  if (!res || !res.ok) {
    throw new Error('تعذر جلب الصورة.');
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.startsWith('image/')) {
    throw new Error('الرابط لا يشير إلى صورة.');
  }

  const contentLength = Number(res.headers.get('content-length') || '0');
  if (contentLength > MAX_IMAGE_BYTES) {
    throw new Error('حجم الصورة أكبر من الحد المسموح.');
  }

  const arrayBuffer = await res.arrayBuffer();
  if (arrayBuffer.byteLength > MAX_IMAGE_BYTES) {
    throw new Error('حجم الصورة أكبر من الحد المسموح.');
  }

  return {
    buffer: Buffer.from(arrayBuffer),
    contentType: contentType.split(';')[0] || 'image/jpeg',
    ext: getImageExtFromMime(contentType),
  };
}

function getYtDlpArgsForPreset(preset: DownloadPreset, outputTemplate: string, url: string): {
  args: string[];
  expectedContentType: string;
  defaultExt: string;
} {
  const baseArgs = [
    '--no-playlist',
    '--no-warnings',
    '--no-part',
    '--socket-timeout',
    '20',
    '--retries',
    '3',
    '--max-filesize',
    '450M',
    '--ffmpeg-location',
    FFMPEG_BIN,
    ...getOptionalProxyArgs(),
    ...getOptionalCookieArgs(),
    '-o',
    outputTemplate,
  ];

  switch (preset) {
    case 'video_1080':
      return {
        args: [
          ...baseArgs,
          '-f',
          'bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=1080]+bestaudio/best[height<=1080][ext=mp4]/best[height<=1080]/best',
          '--merge-output-format',
          'mp4',
          '--',
          url,
        ],
        expectedContentType: 'video/mp4',
        defaultExt: 'mp4',
      };
    case 'video_720':
      return {
        args: [
          ...baseArgs,
          '-f',
          'bestvideo[height<=720][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=720]+bestaudio/best[height<=720][ext=mp4]/best[height<=720]/best',
          '--merge-output-format',
          'mp4',
          '--',
          url,
        ],
        expectedContentType: 'video/mp4',
        defaultExt: 'mp4',
      };
    case 'video_360':
      return {
        args: [
          ...baseArgs,
          '-f',
          'bestvideo[height<=360][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=360]+bestaudio/best[height<=360][ext=mp4]/best[height<=360]/best',
          '--merge-output-format',
          'mp4',
          '--',
          url,
        ],
        expectedContentType: 'video/mp4',
        defaultExt: 'mp4',
      };
    case 'audio_mp3_320':
      return {
        args: [
          ...baseArgs,
          '-f',
          'bestaudio/best',
          '-x',
          '--audio-format',
          'mp3',
          '--audio-quality',
          '320K',
          '--',
          url,
        ],
        expectedContentType: 'audio/mpeg',
        defaultExt: 'mp3',
      };
    case 'audio_mp3_128':
      return {
        args: [
          ...baseArgs,
          '-f',
          'bestaudio/best',
          '-x',
          '--audio-format',
          'mp3',
          '--audio-quality',
          '128K',
          '--',
          url,
        ],
        expectedContentType: 'audio/mpeg',
        defaultExt: 'mp3',
      };
    case 'audio_m4a':
      return {
        args: [
          ...baseArgs,
          '-f',
          'bestaudio[ext=m4a]/bestaudio/best',
          '-x',
          '--audio-format',
          'm4a',
          '--',
          url,
        ],
        expectedContentType: 'audio/mp4',
        defaultExt: 'm4a',
      };
    default:
      throw new Error('UNSUPPORTED_PRESET');
  }
}

function getContentTypeByExt(ext: string, fallback: string): string {
  switch (ext.toLowerCase()) {
    case 'mp4':
      return 'video/mp4';
    case 'webm':
      return 'video/webm';
    case 'mkv':
      return 'video/x-matroska';
    case 'mp3':
      return 'audio/mpeg';
    case 'm4a':
      return 'audio/mp4';
    case 'opus':
      return 'audio/ogg';
    case 'wav':
      return 'audio/wav';
    default:
      return fallback;
  }
}

async function cleanupDir(dir: string): Promise<void> {
  if (!isPathInsideDir(dir, TEMP_ROOT)) return;
  try {
    await fs.promises.rm(dir, { recursive: true, force: true });
  } catch {
    // Ignore cleanup errors
  }
}

const app = express();
app.set('trust proxy', true);
app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));

const DEFAULT_ALLOWED_ORIGINS = new Set([
  'https://irisjasmine066-ctrl.github.io',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
]);

const EXTRA_ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((item) => item.trim().replace(/\/+$/, ''))
  .filter(Boolean);

for (const origin of EXTRA_ALLOWED_ORIGINS) {
  DEFAULT_ALLOWED_ORIGINS.add(origin);
}

// Security headers and allowlisted CORS for API responses
app.use('/api', (req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');

  const reqOrigin = req.headers.origin;
  if (reqOrigin && DEFAULT_ALLOWED_ORIGINS.has(reqOrigin)) {
    res.setHeader('Access-Control-Allow-Origin', reqOrigin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, Content-Length');
  }

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  next();
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.post('/api/inspect', async (req: Request, res: Response) => {
  const clientIp = req.ip || 'unknown';
  if (!checkRateLimit(clientIp, 25, 60_000)) {
    res.status(429).json({ error: 'تم تجاوز عدد الطلبات المسموح. انتظر دقيقة ثم حاول مجدداً.' });
    return;
  }

  const validated = validateMediaUrl(req.body?.url);
  if (!validated.ok) {
    res.status(400).json({ error: validated.error });
    return;
  }

  try {
    const info = await runYtDlpJson(validated.url.toString());
    const effective = Array.isArray(info.entries) && info.entries.length > 0 ? info.entries[0] : info;
    const { options, maxHeight, thumbnailUrl } = buildOptionsFromYtDlp(effective);

    // For Twitter/X, also check if the tweet contains photos alongside video
    if (validated.platform === 'twitter') {
      const twExtra = await inspectTwitterFallback(validated.url);
      if (twExtra) {
        const photoOptions = twExtra.options.filter((o) => o.category === 'image');
        if (photoOptions.length > 0) {
          // Replace single thumbnail option with real tweet photos
          const withoutCover = options.filter((o) => o.category !== 'image');
          options.length = 0;
          options.push(...withoutCover, ...photoOptions);
        }
      }
    }

    const duration = typeof effective.duration === 'number' ? effective.duration : null;
    const response: MediaInspectResponse = {
      id: effective.id || crypto.randomUUID(),
      platform: validated.platform,
      platformLabel: getPlatformLabel(validated.platform),
      sourceUrl: validated.url.toString(),
      title: (effective.title || `مقطع من ${getPlatformLabel(validated.platform)}`).slice(0, 140),
      author: effective.uploader || effective.channel || effective.creator || null,
      duration,
      durationLabel: formatDuration(duration),
      thumbnailUrl: makeThumbnailProxyUrl(thumbnailUrl),
      mediaKind: options.some((o) => o.category === 'video' && o.available) ? 'video' : 'image',
      maxHeight,
      options,
    };

    res.json(response);
  } catch (err) {
    // Graceful fallback for image-only posts on Twitter/X and Facebook
    if (validated.platform === 'twitter') {
      const twFallback = await inspectTwitterFallback(validated.url);
      if (twFallback) {
        res.json(twFallback);
        return;
      }
    }

    if (validated.platform === 'facebook') {
      const fbFallback = await inspectFacebookImageFallback(validated.url);
      if (fbFallback) {
        res.json(fbFallback);
        return;
      }
    }

    if (validated.platform === 'youtube') {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      const isBotBlocked =
        msg.includes('not a bot') ||
        msg.includes('confirm you’re not') ||
        msg.includes("confirm you're not");
      const ytFallback = await inspectYouTubeOEmbedFallback(validated.url, isBotBlocked);
      if (ytFallback) {
        res.json(ytFallback);
        return;
      }
    }

    res.status(422).json({ error: mapExtractionErrorToArabic(err, validated.platform) });
  }
});

app.get('/api/thumbnail', async (req: Request, res: Response) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
  const check = validateAssetUrl(rawUrl);
  if (!check.ok) {
    res.status(400).end();
    return;
  }

  try {
    const img = await fetchValidatedImage(check.url.toString());
    res.setHeader('Content-Type', img.contentType);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('Content-Length', String(img.buffer.length));
    res.send(img.buffer);
  } catch {
    res.status(404).end();
  }
});

app.get('/api/download', async (req: Request, res: Response) => {
  const clientIp = req.ip || 'unknown';
  if (!checkRateLimit(clientIp, 20, 60_000)) {
    res.status(429).json({ error: 'طلبات كثيرة متتالية. انتظر قليلاً ثم أعد المحاولة.' });
    return;
  }

  const presetRaw = typeof req.query.preset === 'string' ? req.query.preset : '';
  if (!ALLOWED_PRESETS.has(presetRaw as DownloadPreset)) {
    res.status(400).json({ error: 'صيغة التنزيل غير صالحة.' });
    return;
  }
  const preset = presetRaw as DownloadPreset;
  const rawTitle = typeof req.query.title === 'string' ? req.query.title : undefined;

  // Direct validated image download
  if (preset === 'image') {
    const assetRaw = typeof req.query.assetUrl === 'string' ? req.query.assetUrl : '';
    const check = validateAssetUrl(assetRaw);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }

    try {
      const img = await fetchValidatedImage(check.url.toString());
      const base = sanitizeDownloadBaseName(rawTitle, 'safi-image');
      res.setHeader('Content-Type', img.contentType);
      res.setHeader('Content-Disposition', buildContentDisposition(base, img.ext));
      res.setHeader('Content-Length', String(img.buffer.length));
      res.send(img.buffer);
    } catch {
      res.status(422).json({ error: 'تعذّر تنزيل الصورة في الوقت الحالي.' });
    }
    return;
  }

  // Video or audio download via yt-dlp + ffmpeg
  const validated = validateMediaUrl(req.query.url);
  if (!validated.ok) {
    res.status(400).json({ error: validated.error });
    return;
  }

  if (activeJobs >= MAX_CONCURRENT_JOBS) {
    res.status(503).json({ error: 'الخادم يعالج عدة تنزيلات الآن. حاول بعد ثوانٍ.' });
    return;
  }

  activeJobs += 1;
  const jobDir = path.resolve(TEMP_ROOT, crypto.randomUUID());
  let cleaned = false;
  let clientClosed = false;
  let child: ReturnType<typeof spawn> | null = null;

  const finalizeCleanup = () => {
    if (cleaned) return;
    cleaned = true;
    activeJobs = Math.max(0, activeJobs - 1);
    void cleanupDir(jobDir);
  };

  req.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
      if (child && !child.killed) {
        child.kill('SIGTERM');
      }
      finalizeCleanup();
    }
  });

  try {
    await fs.promises.mkdir(jobDir, { recursive: true });
    const outputTemplate = path.join(jobDir, 'media.%(ext)s');
    const { args, expectedContentType, defaultExt } = getYtDlpArgsForPreset(
      preset,
      outputTemplate,
      validated.url.toString()
    );

    await new Promise<void>((resolve, reject) => {
      child = spawn(YT_DLP_BIN, args, {
        shell: false,
        stdio: ['ignore', 'ignore', 'pipe'],
      });

      const stderrChunks: Buffer[] = [];
      const timer = setTimeout(() => {
        if (child && !child.killed) {
          child.kill('SIGKILL');
        }
        reject(new Error('TIMEOUT'));
      }, 150_000);

      child.stderr?.on('data', (chunk: Buffer) => {
        if (stderrChunks.reduce((sum, b) => sum + b.length, 0) < 256 * 1024) {
          stderrChunks.push(chunk);
        }
      });

      child.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });

      child.on('close', (code) => {
        clearTimeout(timer);
        if (clientClosed) {
          reject(new Error('ABORTED'));
          return;
        }
        if (code !== 0) {
          const stderr = Buffer.concat(stderrChunks).toString('utf8').trim();
          reject(new Error(stderr || `EXIT_${code}`));
          return;
        }
        resolve();
      });
    });

    if (clientClosed) {
      finalizeCleanup();
      return;
    }

    const files = await fs.promises.readdir(jobDir);
    const mediaFile = files.find((name) => name.startsWith('media.') && !name.endsWith('.part'));
    if (!mediaFile) {
      res.status(422).json({ error: 'تعذّر تجهيز الملف للتنزيل.' });
      finalizeCleanup();
      return;
    }

    const fullPath = path.resolve(jobDir, mediaFile);
    if (!isPathInsideDir(fullPath, jobDir)) {
      res.status(400).json({ error: 'مسار غير صالح.' });
      finalizeCleanup();
      return;
    }

    const stat = await fs.promises.stat(fullPath);
    if (stat.size <= 0 || stat.size > MAX_DOWNLOAD_BYTES) {
      res.status(422).json({ error: 'حجم الملف يتجاوز الحد المسموح به للتنزيل المباشر.' });
      finalizeCleanup();
      return;
    }

    const ext = path.extname(mediaFile).replace(/^\./, '') || defaultExt;
    const qualityTag =
      preset === 'video_1080'
        ? '1080p'
        : preset === 'video_720'
          ? '720p'
          : preset === 'video_360'
            ? '360p'
            : preset === 'audio_mp3_320'
              ? '320kbps'
              : preset === 'audio_mp3_128'
                ? '128kbps'
                : 'audio';

    const baseName = `${sanitizeDownloadBaseName(rawTitle, 'safi-media')} (${qualityTag})`;
    res.setHeader('Content-Type', getContentTypeByExt(ext, expectedContentType));
    res.setHeader('Content-Length', String(stat.size));
    res.setHeader('Content-Disposition', buildContentDisposition(baseName, ext));

    const stream = fs.createReadStream(fullPath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.status(500).end();
      } else {
        res.end();
      }
      finalizeCleanup();
    });
    stream.on('end', finalizeCleanup);
    res.on('finish', finalizeCleanup);
    stream.pipe(res);
  } catch (err) {
    // Direct MP4 fallback for Twitter/X videos via fxtwitter when yt-dlp cannot extract
    if (
      !clientClosed &&
      !res.headersSent &&
      validated.platform === 'twitter' &&
      (preset === 'video_1080' || preset === 'video_720' || preset === 'video_360')
    ) {
      const statusId = extractTwitterStatusId(validated.url);
      if (statusId) {
        try {
          const fxRes = await fetch(`https://api.fxtwitter.com/status/${statusId}`, {
            headers: { 'User-Agent': 'SafiMediaTool/1.0' },
          });
          if (fxRes.ok) {
            const fxData = (await fxRes.json()) as {
              tweet?: {
                media?: {
                  videos?: Array<{
                    url?: string;
                    variants?: Array<{ url?: string; content_type?: string; bitrate?: number }>;
                  }>;
                };
              };
            };
            const vid = fxData.tweet?.media?.videos?.[0];
            const mp4Variants = (vid?.variants || [])
              .filter((v) => v.content_type === 'video/mp4' && v.url)
              .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));

            let chosenUrl = vid?.url;
            if (mp4Variants.length > 0) {
              if (preset === 'video_360') {
                chosenUrl = mp4Variants[mp4Variants.length - 1].url;
              } else if (preset === 'video_720' && mp4Variants.length >= 2) {
                chosenUrl = mp4Variants[Math.floor(mp4Variants.length / 2)].url;
              } else {
                chosenUrl = mp4Variants[0].url;
              }
            }

            const assetCheck = validateAssetUrl(chosenUrl);
            if (assetCheck.ok) {
              const mediaRes = await fetch(assetCheck.url.toString(), {
                headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SafiMediaTool/1.0)' },
              });
              if (mediaRes.ok && mediaRes.body) {
                const qualityTag =
                  preset === 'video_1080' ? '1080p' : preset === 'video_720' ? '720p' : '360p';
                const baseName = `${sanitizeDownloadBaseName(rawTitle, 'safi-twitter')} (${qualityTag})`;
                res.setHeader('Content-Type', 'video/mp4');
                const cl = mediaRes.headers.get('content-length');
                if (cl) res.setHeader('Content-Length', cl);
                res.setHeader('Content-Disposition', buildContentDisposition(baseName, 'mp4'));
                const reader = mediaRes.body.getReader();
                while (true) {
                  const { done, value } = await reader.read();
                  if (done) break;
                  if (clientClosed) {
                    await reader.cancel();
                    break;
                  }
                  res.write(Buffer.from(value));
                }
                if (!res.writableEnded) res.end();
                finalizeCleanup();
                return;
              }
            }
          }
        } catch {
          // Fall through to standard Arabic error response
        }
      }
    }

    if (!clientClosed && !res.headersSent) {
      res.status(422).json({ error: mapExtractionErrorToArabic(err, validated.platform) });
    }
    finalizeCleanup();
  }
});

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const resolvedDist = fs.existsSync(distDir) ? distDir : path.resolve(process.cwd(), 'dist');
    app.use('/Savi', express.static(resolvedDist));
    app.use(express.static(resolvedDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(resolvedDist, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Safi server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
