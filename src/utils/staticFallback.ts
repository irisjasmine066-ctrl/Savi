import {
  type MediaFormatOption,
  type MediaInspectResponse,
  detectPlatformFromInput,
} from '../types/media';

const ALLOWED_STATIC_ASSET_EXACT = new Set([
  'i.ytimg.com',
  'img.youtube.com',
  'pbs.twimg.com',
  'video.twimg.com',
]);

const ALLOWED_STATIC_ASSET_SUFFIXES = ['.ytimg.com', '.twimg.com'];

export function sanitizeStaticAssetUrl(raw: string | undefined | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      ALLOWED_STATIC_ASSET_EXACT.has(host) ||
      ALLOWED_STATIC_ASSET_SUFFIXES.some((s) => host.endsWith(s))
    ) {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function extractYouTubeId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (host === 'youtu.be') {
      const id = parsed.pathname.replace(/^\//, '').split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    const vParam = parsed.searchParams.get('v');
    if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) return vParam;
    const m = parsed.pathname.match(/\/(?:shorts|embed|live|v)\/([a-zA-Z0-9_-]{11})(?:\/|$)/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

function extractTwitterStatusId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const m = parsed.pathname.match(/\/status(?:es)?\/(\d{5,25})(?:\/|$)/i);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

function formatDurationLocal(seconds: number | undefined | null): string | null {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return null;
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${mins}:${pad(secs)}`;
}

async function inspectYouTubeStatic(url: string): Promise<MediaInspectResponse | null> {
  const videoId = extractYouTubeId(url);
  if (!videoId) return null;

  const safeYtUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const thumbUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  let title = 'فيديو يوتيوب';
  let author: string | null = null;

  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(safeYtUrl)}&format=json`
    );
    if (res.ok) {
      const data = (await res.json()) as { title?: string; author_name?: string };
      if (data.title) title = data.title.slice(0, 140);
      if (data.author_name) author = data.author_name;
    }
  } catch {
    // Keep safe defaults derived strictly from validated videoId
  }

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
      copyCommand: `yt-dlp -f "bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/best[height<=1080]" --merge-output-format mp4 "${safeYtUrl}"`,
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
      copyCommand: `yt-dlp -f "bestvideo[height<=720][ext=mp4]+bestaudio[ext=m4a]/best[height<=720]" --merge-output-format mp4 "${safeYtUrl}"`,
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
      copyCommand: `yt-dlp -f "bestvideo[height<=360][ext=mp4]+bestaudio[ext=m4a]/best[height<=360]" --merge-output-format mp4 "${safeYtUrl}"`,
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
      copyCommand: `yt-dlp -f bestaudio -x --audio-format mp3 --audio-quality 320K "${safeYtUrl}"`,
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
      copyCommand: `yt-dlp -f bestaudio -x --audio-format mp3 --audio-quality 128K "${safeYtUrl}"`,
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
      copyCommand: `yt-dlp -f "bestaudio[ext=m4a]/bestaudio" -x --audio-format m4a "${safeYtUrl}"`,
    },
    {
      id: 'image_cover',
      preset: 'image',
      category: 'image',
      label: '1280×720',
      sublabel: 'صورة الغلاف المصغرة عالية الوضوح (تُفتح في تبويب جديد للحفظ)',
      quality: 'صورة',
      ext: 'JPG',
      sizeLabel: null,
      available: true,
      assetUrl: `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`,
    },
    {
      id: 'image_cover_hq',
      preset: 'image',
      category: 'image',
      label: '480×360',
      sublabel: 'نسخة بديلة لصورة الغلاف المصغرة متاحة دائماً',
      quality: 'صورة',
      ext: 'JPG',
      sizeLabel: null,
      available: true,
      assetUrl: thumbUrl,
    },
  ];

  return {
    id: videoId,
    platform: 'youtube',
    platformLabel: 'يوتيوب',
    sourceUrl: safeYtUrl,
    title,
    author,
    duration: null,
    durationLabel: null,
    thumbnailUrl: thumbUrl,
    mediaKind: 'image',
    maxHeight: null,
    isStaticMode: true,
    notice:
      'يعمل الموقع حالياً في الوضع الثابت (GitHub Pages) بدون خادم خلفي. يمكنك حفظ صورة الغلاف مباشرة من تبويب «صور»، أو نسخ أمر التنزيل المباشر بالجودة التي تختارها (360p / 720p / 1080p / MP3) لتشغيله على جهازك بدون إعلانات. لتفعيل التنزيل المباشر داخل المتصفح، شغّل التطبيق مع الخادم (server.ts).',
    options,
  };
}

async function inspectTwitterStatic(url: string): Promise<MediaInspectResponse | null> {
  const statusId = extractTwitterStatusId(url);
  if (!statusId) return null;

  try {
    const res = await fetch(`https://api.fxtwitter.com/status/${statusId}`);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      tweet?: {
        text?: string;
        author?: { name?: string; screen_name?: string };
        media?: {
          photos?: Array<{ url?: string; width?: number; height?: number }>;
          videos?: Array<{
            url?: string;
            thumbnail_url?: string;
            width?: number;
            height?: number;
            duration?: number;
            variants?: Array<{ url?: string; content_type?: string; bitrate?: number }>;
          }>;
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

    const firstVideo = videos[0];
    if (firstVideo) {
      const thumb = sanitizeStaticAssetUrl(firstVideo.thumbnail_url);
      if (thumb) thumbnailUrl = thumb;

      const mp4Variants = (firstVideo.variants || [])
        .filter((v) => v.content_type === 'video/mp4' && sanitizeStaticAssetUrl(v.url))
        .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));

      const highUrl = sanitizeStaticAssetUrl(mp4Variants[0]?.url || firstVideo.url);
      const midUrl = sanitizeStaticAssetUrl(
        mp4Variants.length >= 2
          ? mp4Variants[Math.floor(mp4Variants.length / 2)]?.url
          : mp4Variants[0]?.url || firstVideo.url
      );
      const lowUrl = sanitizeStaticAssetUrl(
        mp4Variants[mp4Variants.length - 1]?.url || firstVideo.url
      );

      if (highUrl) {
        options.push({
          id: 'video_1080',
          preset: 'video_1080',
          category: 'video',
          label: '1080p',
          quality: 'أعلى دقة',
          sublabel: 'رابط مباشر للفيديو من تويتر (يُفتح للحفظ بدون إعلانات)',
          ext: 'MP4',
          sizeLabel: null,
          available: true,
          assetUrl: highUrl,
        });
      }
      if (midUrl) {
        options.push({
          id: 'video_720',
          preset: 'video_720',
          category: 'video',
          label: '720p',
          quality: 'متوسطة',
          sublabel: 'رابط مباشر متوازن بين الدقة والحجم',
          ext: 'MP4',
          sizeLabel: null,
          available: true,
          assetUrl: midUrl,
        });
      }
      if (lowUrl) {
        options.push({
          id: 'video_360',
          preset: 'video_360',
          category: 'video',
          label: '360p',
          quality: 'خفيفة',
          sublabel: 'رابط مباشر بحجم خفيف وسريع',
          ext: 'MP4',
          sizeLabel: null,
          available: true,
          assetUrl: lowUrl,
        });
      }
    }

    photos.forEach((photo, idx) => {
      const safePhoto = sanitizeStaticAssetUrl(photo.url);
      if (!safePhoto) return;
      if (!thumbnailUrl) thumbnailUrl = safePhoto;
      options.push({
        id: `image_${idx + 1}`,
        preset: 'image',
        category: 'image',
        label: photos.length > 1 ? `صورة ${idx + 1}` : 'الصورة الأصلية',
        sublabel:
          photo.width && photo.height ? `أبعاد ${photo.width}×${photo.height}` : 'جودة كاملة من تويتر',
        quality: 'أصلي',
        ext: safePhoto.toLowerCase().includes('.png') ? 'PNG' : 'JPG',
        sizeLabel: null,
        available: true,
        assetUrl: safePhoto,
        width: photo.width,
        height: photo.height,
      });
    });

    if (options.length === 0) return null;

    const cleanTitle = (tweet.text || '').replace(/\s+/g, ' ').trim();
    const duration = firstVideo?.duration || null;

    return {
      id: statusId,
      platform: 'twitter',
      platformLabel: 'تويتر / X',
      sourceUrl: url,
      title: cleanTitle ? cleanTitle.slice(0, 120) : `منشور من ${tweet.author?.name || 'تويتر'}`,
      author: tweet.author?.name || tweet.author?.screen_name || null,
      duration,
      durationLabel: formatDurationLocal(duration),
      thumbnailUrl,
      mediaKind: videos.length > 0 && photos.length > 0 ? 'mixed' : videos.length > 0 ? 'video' : 'image',
      maxHeight: firstVideo?.height || null,
      isStaticMode: true,
      notice:
        'يعمل الموقع حالياً في الوضع الثابت (GitHub Pages). تم جلب الروابط المباشرة للوسائط بنجاح؛ اضغط «فتح / حفظ» لفتح الملف مباشرة وحفظه. تحويل الصوت إلى MP3 يتطلب تشغيل الخادم (server.ts).',
      options,
    };
  } catch {
    return null;
  }
}

export async function inspectInStaticMode(
  normalizedUrl: string
): Promise<{ ok: true; data: MediaInspectResponse } | { ok: false; error: string }> {
  const detected = detectPlatformFromInput(normalizedUrl);
  if (!detected) {
    return {
      ok: false,
      error: 'هذا الرابط غير مدعوم حالياً. الصق رابطاً من يوتيوب أو فيسبوك أو تويتر (X).',
    };
  }

  if (detected.platform === 'youtube') {
    const yt = await inspectYouTubeStatic(normalizedUrl);
    if (yt) return { ok: true, data: yt };
    return {
      ok: false,
      error:
        'تعذّر قراءة معرّف فيديو يوتيوب من هذا الرابط. تأكد من لصق رابط فيديو صالح (watch?v=... أو youtu.be/...).',
    };
  }

  if (detected.platform === 'twitter') {
    const tw = await inspectTwitterStatic(normalizedUrl);
    if (tw) return { ok: true, data: tw };
    return {
      ok: false,
      error:
        'يعمل الموقع حالياً كواجهة ثابتة على GitHub Pages بدون خادم خلفي، ولم يتمكن المتصفح من جلب التغريدة مباشرة. شغّل التطبيق مع الخادم (server.ts) لتنزيل جميع روابط تويتر.',
    };
  }

  return {
    ok: false,
    error:
      'روابط فيسبوك تتطلب تشغيل الخادم الخلفي (server.ts) ولا يمكن سحبها مباشرة من الاستضافة الثابتة (GitHub Pages).',
  };
}
