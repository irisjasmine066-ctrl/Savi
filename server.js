// server.ts
import "dotenv/config";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path2 from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";

// server/mediaUtils.ts
import net from "node:net";
import path from "node:path";
var ALLOWED_PRESETS = /* @__PURE__ */ new Set([
  "video_1080",
  "video_720",
  "video_360",
  "audio_mp3_320",
  "audio_mp3_128",
  "audio_m4a",
  "image"
]);
var PLATFORM_HOSTS = {
  youtube: [
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "music.youtube.com",
    "youtube-nocookie.com",
    "youtu.be"
  ],
  facebook: [
    "facebook.com",
    "www.facebook.com",
    "m.facebook.com",
    "mbasic.facebook.com",
    "web.facebook.com",
    "fb.watch",
    "www.fb.watch",
    "fb.com",
    "www.fb.com"
  ],
  twitter: [
    "twitter.com",
    "www.twitter.com",
    "mobile.twitter.com",
    "x.com",
    "www.x.com",
    "mobile.x.com"
  ]
};
var ALLOWED_ASSET_HOST_SUFFIXES = [
  ".ytimg.com",
  ".ggpht.com",
  ".googleusercontent.com",
  ".twimg.com",
  ".fbcdn.net",
  ".cdninstagram.com",
  ".facebook.com"
];
var ALLOWED_ASSET_EXACT_HOSTS = /* @__PURE__ */ new Set([
  "i.ytimg.com",
  "img.youtube.com",
  "pbs.twimg.com",
  "video.twimg.com",
  "abs.twimg.com"
]);
function isPrivateOrBlockedHost(hostname) {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!lower || lower === "localhost" || lower.endsWith(".local") || lower.endsWith(".internal")) {
    return true;
  }
  const ipType = net.isIP(lower);
  if (ipType === 4) {
    const parts = lower.split(".").map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127 || a === 169 && b === 254 || a === 172 && b >= 16 && b <= 31 || a === 192 && b === 168 || a === 100 && b >= 64 && b <= 127) {
      return true;
    }
    return false;
  }
  if (ipType === 6) {
    if (lower === "::1" || lower === "::" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80") || lower.startsWith("::ffff:127.") || lower.startsWith("::ffff:10.") || lower.startsWith("::ffff:169.254.") || lower.startsWith("::ffff:192.168.")) {
      return true;
    }
    return false;
  }
  return false;
}
function validateMediaUrl(rawInput) {
  if (typeof rawInput !== "string") {
    return { ok: false, error: "\u0627\u0644\u0631\u062C\u0627\u0621 \u0625\u062F\u062E\u0627\u0644 \u0631\u0627\u0628\u0637 \u0646\u0635\u064A \u0635\u062D\u064A\u062D." };
  }
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 2048) {
    return { ok: false, error: "\u0627\u0644\u0631\u0627\u0628\u0637 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D \u0623\u0648 \u0637\u0648\u064A\u0644 \u062C\u062F\u0627\u064B." };
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "\u0635\u064A\u063A\u0629 \u0627\u0644\u0631\u0627\u0628\u0637 \u063A\u064A\u0631 \u0635\u062D\u064A\u062D\u0629. \u062A\u0623\u0643\u062F \u0645\u0646 \u0628\u062F\u0621 \u0627\u0644\u0631\u0627\u0628\u0637 \u0628\u0640 https://" };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, error: "\u064A\u064F\u0633\u0645\u062D \u0641\u0642\u0637 \u0628\u0631\u0648\u0627\u0628\u0637 http \u0623\u0648 https." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "\u0627\u0644\u0631\u0627\u0628\u0637 \u063A\u064A\u0631 \u0645\u062F\u0639\u0648\u0645." };
  }
  const host = parsed.hostname.toLowerCase();
  if (isPrivateOrBlockedHost(host)) {
    return { ok: false, error: "\u0627\u0644\u0631\u0627\u0628\u0637 \u063A\u064A\u0631 \u0645\u0633\u0645\u0648\u062D \u0628\u0647." };
  }
  for (const [platform, hosts] of Object.entries(PLATFORM_HOSTS)) {
    if (hosts.includes(host)) {
      parsed.protocol = "https:";
      return { ok: true, url: parsed, platform };
    }
  }
  return {
    ok: false,
    error: "\u0627\u0644\u0631\u0627\u0628\u0637 \u0644\u064A\u0633 \u0645\u0646 \u0627\u0644\u0645\u0646\u0635\u0627\u062A \u0627\u0644\u0645\u062F\u0639\u0648\u0645\u0629. \u0627\u0644\u0635\u0642 \u0631\u0627\u0628\u0637\u0627\u064B \u0645\u0646 \u064A\u0648\u062A\u064A\u0648\u0628 \u0623\u0648 \u0641\u064A\u0633\u0628\u0648\u0643 \u0623\u0648 \u062A\u0648\u064A\u062A\u0631 (X)."
  };
}
function validateAssetUrl(rawInput) {
  if (typeof rawInput !== "string") {
    return { ok: false, error: "\u0631\u0627\u0628\u0637 \u0627\u0644\u0645\u0644\u0641 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D." };
  }
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 2048) {
    return { ok: false, error: "\u0631\u0627\u0628\u0637 \u0627\u0644\u0645\u0644\u0641 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D." };
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "\u0635\u064A\u063A\u0629 \u0631\u0627\u0628\u0637 \u0627\u0644\u0645\u0644\u0641 \u063A\u064A\u0631 \u0635\u062D\u064A\u062D\u0629." };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, error: "\u0628\u0631\u0648\u062A\u0648\u0643\u0648\u0644 \u0627\u0644\u0645\u0644\u0641 \u063A\u064A\u0631 \u0645\u0633\u0645\u0648\u062D." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "\u0631\u0627\u0628\u0637 \u0627\u0644\u0645\u0644\u0641 \u063A\u064A\u0631 \u0645\u0633\u0645\u0648\u062D." };
  }
  const host = parsed.hostname.toLowerCase();
  if (isPrivateOrBlockedHost(host)) {
    return { ok: false, error: "\u0627\u0644\u0645\u0636\u064A\u0641 \u063A\u064A\u0631 \u0645\u0633\u0645\u0648\u062D." };
  }
  const isExactAllowed = ALLOWED_ASSET_EXACT_HOSTS.has(host);
  const isSuffixAllowed = ALLOWED_ASSET_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
  if (!isExactAllowed && !isSuffixAllowed) {
    return { ok: false, error: "\u0645\u0635\u062F\u0631 \u0627\u0644\u0635\u0648\u0631\u0629 \u063A\u064A\u0631 \u0645\u062F\u0639\u0648\u0645." };
  }
  parsed.protocol = "https:";
  return { ok: true, url: parsed };
}
function extractTwitterStatusId(url) {
  const match = url.pathname.match(/\/status(?:es)?\/(\d{5,25})(?:\/|$)/i);
  return match ? match[1] : null;
}
function sanitizeDownloadBaseName(raw, fallback) {
  const source = (raw || fallback).replace(/[\r\n\t\0-\x1f\x7f]/g, " ").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
  if (!source) return fallback;
  return source.slice(0, 90);
}
function buildContentDisposition(baseName, ext) {
  const cleanExt = ext.replace(/[^a-z0-9]/gi, "").toLowerCase() || "bin";
  const safeTitle = sanitizeDownloadBaseName(baseName, "safi-media");
  const asciiFallback = safeTitle.replace(/[^\x20-\x7E]/g, "").replace(/["\\;]/g, "").trim() || "safi-media";
  const encoded = encodeURIComponent(`${safeTitle}.${cleanExt}`).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `attachment; filename="${asciiFallback}.${cleanExt}"; filename*=UTF-8''${encoded}`;
}
function isPathInsideDir(targetPath, baseDir) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  return resolvedTarget.startsWith(resolvedBase + path.sep);
}
function formatDuration(seconds) {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0) {
    return null;
  }
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor(total % 3600 / 60);
  const secs = total % 60;
  const pad = (n) => String(n).padStart(2, "0");
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${mins}:${pad(secs)}`;
}
function estimateBytesFromBitrate(kbps, durationSec) {
  if (!kbps || !durationSec || !Number.isFinite(kbps) || !Number.isFinite(durationSec)) {
    return null;
  }
  if (kbps <= 0 || durationSec <= 0) return null;
  return Math.round(kbps * 1e3 * durationSec / 8);
}
function formatBytes(bytes) {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes <= 0) {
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
function decodeHtmlEntities(input) {
  return input.replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&#(\d+);/g, (_, code) => {
    const n = Number(code);
    return Number.isFinite(n) ? String.fromCodePoint(n) : "";
  }).replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
    const n = Number.parseInt(hex, 16);
    return Number.isFinite(n) ? String.fromCodePoint(n) : "";
  });
}
function getPlatformLabel(platform) {
  switch (platform) {
    case "youtube":
      return "\u064A\u0648\u062A\u064A\u0648\u0628";
    case "facebook":
      return "\u0641\u064A\u0633\u0628\u0648\u0643";
    case "twitter":
      return "\u062A\u0648\u064A\u062A\u0631 / X";
  }
}
function getImageExtFromMime(contentType) {
  const ct = (contentType || "").toLowerCase();
  if (ct.includes("png")) return "png";
  if (ct.includes("webp")) return "webp";
  if (ct.includes("gif")) return "gif";
  if (ct.includes("avif")) return "avif";
  return "jpg";
}

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path2.dirname(__filename);
var PORT = Number(process.env.PORT) || 3e3;
var IS_PROD = process.env.NODE_ENV === "production";
var TEMP_ROOT = path2.resolve(os.tmpdir(), "safi-downloads");
var MAX_CONCURRENT_JOBS = 4;
var MAX_DOWNLOAD_BYTES = 450 * 1024 * 1024;
var MAX_IMAGE_BYTES = 15 * 1024 * 1024;
fs.mkdirSync(TEMP_ROOT, { recursive: true });
function resolveYtDlpBinary() {
  const candidates = [
    path2.resolve(__dirname, "server", "bin", "yt-dlp"),
    path2.resolve(process.cwd(), "server", "bin", "yt-dlp"),
    "/usr/local/bin/yt-dlp",
    "/usr/bin/yt-dlp"
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return "yt-dlp";
}
var YT_DLP_BIN = resolveYtDlpBinary();
var FFMPEG_BIN = fs.existsSync("/usr/bin/ffmpeg") ? "/usr/bin/ffmpeg" : "ffmpeg";
var activeJobs = 0;
var rateBuckets = /* @__PURE__ */ new Map();
function checkRateLimit(ip, maxRequests = 30, windowMs = 6e4) {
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
}, 5 * 6e4).unref();
function makeThumbnailProxyUrl(rawUrl) {
  if (!rawUrl) return null;
  const check = validateAssetUrl(rawUrl);
  if (!check.ok) return null;
  return `/api/thumbnail?url=${encodeURIComponent(check.url.toString())}`;
}
function getOptionalCookieArgs() {
  const cookiesPath = process.env.YT_DLP_COOKIES_FILE?.trim();
  if (!cookiesPath) return [];
  const resolved = path2.resolve(cookiesPath);
  if (fs.existsSync(resolved)) {
    return ["--cookies", resolved];
  }
  return [];
}
function getOptionalProxyArgs() {
  const raw = process.env.YT_DLP_PROXY?.trim();
  if (!raw) return [];
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "http:" || parsed.protocol === "https:" || parsed.protocol === "socks5:" || parsed.protocol === "socks5h:") {
      return ["--proxy", parsed.toString()];
    }
  } catch {
    return [];
  }
  return [];
}
function extractYouTubeVideoId(url) {
  const host = url.hostname.toLowerCase();
  if (host === "youtu.be") {
    const id = url.pathname.replace(/^\//, "").split("/")[0];
    return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
  }
  const vParam = url.searchParams.get("v");
  if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) return vParam;
  const pathMatch = url.pathname.match(/\/(?:shorts|embed|live|v)\/([a-zA-Z0-9_-]{11})(?:\/|$)/);
  return pathMatch ? pathMatch[1] : null;
}
function runYtDlpJson(url, timeoutMs = 28e3) {
  return new Promise((resolve, reject) => {
    const args = [
      "--dump-single-json",
      "--no-warnings",
      "--no-playlist",
      "--socket-timeout",
      "15",
      "--retries",
      "2",
      ...getOptionalProxyArgs(),
      ...getOptionalCookieArgs(),
      "--",
      url
    ];
    const child = spawn(YT_DLP_BIN, args, {
      shell: false,
      stdio: ["ignore", "pipe", "pipe"]
    });
    const stdoutChunks = [];
    const stderrChunks = [];
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill("SIGKILL");
        reject(new Error("TIMEOUT"));
      }
    }, timeoutMs);
    child.stdout.on("data", (chunk) => {
      if (stdoutChunks.reduce((sum, b) => sum + b.length, 0) < 12 * 1024 * 1024) {
        stdoutChunks.push(chunk);
      }
    });
    child.stderr.on("data", (chunk) => {
      if (stderrChunks.reduce((sum, b) => sum + b.length, 0) < 512 * 1024) {
        stderrChunks.push(chunk);
      }
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      const stdout = Buffer.concat(stdoutChunks).toString("utf8").trim();
      const stderr = Buffer.concat(stderrChunks).toString("utf8").trim();
      if (code !== 0 || !stdout) {
        reject(new Error(stderr || `yt-dlp exited with code ${code}`));
        return;
      }
      try {
        const parsed = JSON.parse(stdout);
        resolve(parsed);
      } catch {
        reject(new Error("PARSE_ERROR"));
      }
    });
  });
}
function pickBestThumbnail(info) {
  const candidates = [];
  if (Array.isArray(info.thumbnails)) {
    for (const thumb of info.thumbnails) {
      if (!thumb.url) continue;
      const validated = validateAssetUrl(thumb.url);
      if (!validated.ok) continue;
      const area = (thumb.width || 0) * (thumb.height || 0);
      const isJpgBonus = /\.jpe?g(\?|$)/i.test(validated.url.toString()) ? 1e3 : 0;
      const prefBonus = (thumb.preference || 0) * 1e4;
      candidates.push({
        url: validated.url.toString(),
        width: thumb.width,
        height: thumb.height,
        score: area + isJpgBonus + prefBonus
      });
    }
  }
  if (info.thumbnail) {
    const validated = validateAssetUrl(info.thumbnail);
    if (validated.ok) {
      candidates.push({
        url: validated.url.toString(),
        score: 100
      });
    }
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  return {
    url: candidates[0].url,
    width: candidates[0].width,
    height: candidates[0].height
  };
}
function buildOptionsFromYtDlp(info) {
  const formats = Array.isArray(info.formats) ? info.formats : [];
  const duration = typeof info.duration === "number" ? info.duration : null;
  const videoFormats = formats.filter(
    (f) => f.vcodec && f.vcodec !== "none" && typeof f.height === "number" && f.height > 0
  );
  const audioFormats = formats.filter((f) => f.acodec && f.acodec !== "none" && (!f.vcodec || f.vcodec === "none"));
  const bestAudio = [...audioFormats].sort((a, b) => (b.abr || b.tbr || 0) - (a.abr || a.tbr || 0))[0];
  const bestAudioBytes = bestAudio?.filesize || bestAudio?.filesize_approx || estimateBytesFromBitrate(bestAudio?.abr || bestAudio?.tbr || 128, duration);
  const heights = videoFormats.map((f) => f.height || 0).filter((h) => h > 0);
  const maxHeight = heights.length > 0 ? Math.max(...heights) : null;
  const pickVideoEstimateForCeiling = (ceiling) => {
    const under = videoFormats.filter((f) => (f.height || 0) <= ceiling);
    if (under.length === 0) {
      return { bytes: null, matchedHeight: null };
    }
    const maxFound = Math.max(...under.map((f) => f.height || 0));
    const exactTier = under.filter((f) => f.height === maxFound);
    const preferred = [...exactTier].sort((a, b) => {
      const aMp4 = a.ext === "mp4" ? 1 : 0;
      const bMp4 = b.ext === "mp4" ? 1 : 0;
      if (aMp4 !== bMp4) return bMp4 - aMp4;
      const aCombined = a.acodec && a.acodec !== "none" ? 1 : 0;
      const bCombined = b.acodec && b.acodec !== "none" ? 1 : 0;
      return bCombined - aCombined;
    })[0];
    const vBytes = preferred.filesize || preferred.filesize_approx || estimateBytesFromBitrate(preferred.vbr || preferred.tbr, duration);
    const isVideoOnly = !preferred.acodec || preferred.acodec === "none";
    const total = vBytes ? isVideoOnly && bestAudioBytes ? vBytes + bestAudioBytes : vBytes : null;
    return { bytes: total, matchedHeight: maxFound };
  };
  const options = [];
  const targetTiers = [
    { preset: "video_1080", ceiling: 1080, label: "1080p", quality: "Full HD", desc: "\u0623\u0639\u0644\u0649 \u062F\u0642\u0629 \u0644\u0644\u0639\u0631\u0636 \u0627\u0644\u0648\u0627\u0636\u062D" },
    { preset: "video_720", ceiling: 720, label: "720p", quality: "HD", desc: "\u0645\u062A\u0648\u0627\u0632\u0646 \u0628\u064A\u0646 \u0627\u0644\u062C\u0648\u062F\u0629 \u0648\u0627\u0644\u062D\u062C\u0645" },
    { preset: "video_360", ceiling: 360, label: "360p", quality: "SD", desc: "\u062D\u062C\u0645 \u062E\u0641\u064A\u0641 \u0648\u0633\u0631\u064A\u0639 \u0644\u0644\u062A\u0646\u0632\u064A\u0644" }
  ];
  for (const tier of targetTiers) {
    const est = pickVideoEstimateForCeiling(tier.ceiling);
    const matchesCeiling = est.matchedHeight !== null && (tier.ceiling === 360 || tier.ceiling === 720 && est.matchedHeight >= 480 || tier.ceiling === 1080 && est.matchedHeight >= 800);
    const available = matchesCeiling || tier.ceiling === 720 && maxHeight !== null && maxHeight < 800 && maxHeight >= 480 || videoFormats.length > 0 && maxHeight !== null && tier.ceiling === 360;
    const actualNote = !matchesCeiling && videoFormats.length > 0 && maxHeight !== null ? `\u0623\u0639\u0644\u0649 \u062F\u0642\u0629 \u0645\u062A\u0627\u062D\u0629 \u0628\u0627\u0644\u0645\u0635\u062F\u0631 ${maxHeight}p` : tier.desc;
    options.push({
      id: tier.preset,
      preset: tier.preset,
      category: "video",
      label: tier.label,
      sublabel: available ? actualNote : `\u063A\u064A\u0631 \u0645\u062A\u0648\u0641\u0631\u0629 (${maxHeight ? `\u0627\u0644\u0623\u0642\u0635\u0649 ${maxHeight}p` : "\u0641\u064A\u062F\u064A\u0648 \u063A\u064A\u0631 \u0645\u062A\u0627\u062D"})`,
      quality: tier.quality,
      ext: "MP4",
      sizeLabel: available ? formatBytes(est.bytes) : null,
      available: videoFormats.length > 0 && (matchesCeiling || maxHeight !== null && tier.ceiling <= Math.max(maxHeight, 360)),
      height: est.matchedHeight || tier.ceiling
    });
  }
  const mp3HighBytes = estimateBytesFromBitrate(320, duration);
  const mp3StdBytes = estimateBytesFromBitrate(128, duration);
  options.push(
    {
      id: "audio_mp3_320",
      preset: "audio_mp3_320",
      category: "audio",
      label: "320 kbps",
      sublabel: "\u0635\u0648\u062A \u0639\u0627\u0644\u064A \u0627\u0644\u0646\u0642\u0627\u0621 \u0644\u0644\u0645\u0648\u0633\u064A\u0642\u0649 \u0648\u0627\u0644\u0628\u0648\u062F\u0643\u0627\u0633\u062A",
      quality: "MP3 HD",
      ext: "MP3",
      sizeLabel: formatBytes(mp3HighBytes),
      available: true
    },
    {
      id: "audio_mp3_128",
      preset: "audio_mp3_128",
      category: "audio",
      label: "128 kbps",
      sublabel: "\u0635\u0648\u062A \u062E\u0641\u064A\u0641 \u0648\u0645\u062A\u0648\u0627\u0641\u0642 \u0645\u0639 \u062C\u0645\u064A\u0639 \u0627\u0644\u0623\u062C\u0647\u0632\u0629",
      quality: "MP3",
      ext: "MP3",
      sizeLabel: formatBytes(mp3StdBytes),
      available: true
    },
    {
      id: "audio_m4a",
      preset: "audio_m4a",
      category: "audio",
      label: "\u0623\u0635\u0644\u064A",
      sublabel: "\u0627\u0633\u062A\u062E\u0631\u0627\u062C \u0645\u0628\u0627\u0634\u0631 \u0628\u062F\u0648\u0646 \u0625\u0639\u0627\u062F\u0629 \u062A\u0631\u0645\u064A\u0632",
      quality: "M4A",
      ext: "M4A",
      sizeLabel: formatBytes(bestAudioBytes),
      available: true
    }
  );
  const bestThumb = pickBestThumbnail(info);
  if (bestThumb) {
    const ext = bestThumb.url.toLowerCase().includes(".png") ? "PNG" : bestThumb.url.toLowerCase().includes(".webp") ? "WEBP" : "JPG";
    options.push({
      id: "image_cover",
      preset: "image",
      category: "image",
      label: bestThumb.width && bestThumb.height ? `${bestThumb.width}\xD7${bestThumb.height}` : "\u0627\u0644\u062F\u0642\u0629 \u0627\u0644\u0623\u0635\u0644\u064A\u0629",
      sublabel: "\u0635\u0648\u0631\u0629 \u0627\u0644\u063A\u0644\u0627\u0641 \u0627\u0644\u0645\u0635\u063A\u0631\u0629 \u0639\u0627\u0644\u064A\u0629 \u0627\u0644\u0648\u0636\u0648\u062D",
      quality: "\u0635\u0648\u0631\u0629",
      ext,
      sizeLabel: null,
      available: true,
      assetUrl: bestThumb.url,
      width: bestThumb.width,
      height: bestThumb.height
    });
  }
  return {
    options,
    maxHeight,
    thumbnailUrl: bestThumb ? bestThumb.url : null
  };
}
async function inspectTwitterFallback(url) {
  const statusId = extractTwitterStatusId(url);
  if (!statusId) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1e4);
  try {
    const res = await fetch(`https://api.fxtwitter.com/status/${statusId}`, {
      signal: controller.signal,
      headers: { "User-Agent": "SafiMediaTool/1.0" }
    });
    if (!res.ok) return null;
    const data = await res.json();
    const tweet = data.tweet;
    if (!tweet?.media) return null;
    const photos = Array.isArray(tweet.media.photos) ? tweet.media.photos : [];
    const videos = Array.isArray(tweet.media.videos) ? tweet.media.videos : [];
    if (photos.length === 0 && videos.length === 0) return null;
    const options = [];
    let thumbnailUrl = null;
    photos.forEach((photo, idx) => {
      if (!photo.url) return;
      const valid = validateAssetUrl(photo.url);
      if (!valid.ok) return;
      if (!thumbnailUrl) thumbnailUrl = valid.url.toString();
      const origUrl = valid.url.toString();
      options.push({
        id: `image_${idx + 1}`,
        preset: "image",
        category: "image",
        label: photos.length > 1 ? `\u0635\u0648\u0631\u0629 ${idx + 1}` : "\u0627\u0644\u0635\u0648\u0631\u0629 \u0627\u0644\u0623\u0635\u0644\u064A\u0629",
        sublabel: photo.width && photo.height ? `\u0623\u0628\u0639\u0627\u062F ${photo.width}\xD7${photo.height}` : "\u062C\u0648\u062F\u0629 \u0643\u0627\u0645\u0644\u0629 \u0645\u0646 \u062A\u0648\u064A\u062A\u0631",
        quality: "\u0623\u0635\u0644\u064A",
        ext: origUrl.toLowerCase().includes(".png") ? "PNG" : "JPG",
        sizeLabel: null,
        available: true,
        assetUrl: origUrl,
        width: photo.width,
        height: photo.height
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
          id: "video_1080",
          preset: "video_1080",
          category: "video",
          label: "1080p",
          quality: "Full HD",
          sublabel: "\u0623\u0639\u0644\u0649 \u062F\u0642\u0629 \u0645\u062A\u0627\u062D\u0629 \u0644\u0644\u0645\u0642\u0637\u0639",
          ext: "MP4",
          sizeLabel: null,
          available: true
        },
        {
          id: "video_720",
          preset: "video_720",
          category: "video",
          label: "720p",
          quality: "HD",
          sublabel: "\u0645\u062A\u0648\u0627\u0632\u0646 \u0628\u064A\u0646 \u0627\u0644\u062C\u0648\u062F\u0629 \u0648\u0627\u0644\u062D\u062C\u0645",
          ext: "MP4",
          sizeLabel: null,
          available: true
        },
        {
          id: "video_360",
          preset: "video_360",
          category: "video",
          label: "360p",
          quality: "SD",
          sublabel: "\u062D\u062C\u0645 \u062E\u0641\u064A\u0641 \u0648\u0633\u0631\u064A\u0639 \u0644\u0644\u062A\u0646\u0632\u064A\u0644",
          ext: "MP4",
          sizeLabel: null,
          available: true
        }
      );
      options.push({
        id: "audio_mp3_320",
        preset: "audio_mp3_320",
        category: "audio",
        label: "320 kbps",
        quality: "MP3 HD",
        sublabel: "\u0627\u0633\u062A\u062E\u0631\u0627\u062C \u0627\u0644\u0635\u0648\u062A \u0645\u0646 \u0627\u0644\u0645\u0642\u0637\u0639",
        ext: "MP3",
        sizeLabel: null,
        available: true
      });
    }
    const titleRaw = (tweet.text || "").replace(/\s+/g, " ").trim();
    const title = titleRaw ? titleRaw.slice(0, 120) : `\u0645\u0646\u0634\u0648\u0631 \u0645\u0646 ${tweet.author?.name || "\u062A\u0648\u064A\u062A\u0631"}`;
    const duration = firstVideo?.duration || null;
    return {
      id: statusId,
      platform: "twitter",
      platformLabel: getPlatformLabel("twitter"),
      sourceUrl: url.toString(),
      title,
      author: tweet.author?.name || tweet.author?.screen_name || null,
      duration,
      durationLabel: formatDuration(duration),
      thumbnailUrl: makeThumbnailProxyUrl(thumbnailUrl),
      mediaKind: videos.length > 0 && photos.length > 0 ? "mixed" : videos.length > 0 ? "video" : "image",
      maxHeight: firstVideo?.height || null,
      options
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
async function inspectFacebookImageFallback(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1e4);
  try {
    let currentUrl = url.toString();
    let res = null;
    for (let hops = 0; hops < 4; hops++) {
      const check = validateMediaUrl(currentUrl);
      if (!check.ok) return null;
      res = await fetch(check.url.toString(), {
        signal: controller.signal,
        redirect: "manual",
        headers: {
          "User-Agent": "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
          "Accept-Language": "ar,en;q=0.9"
        }
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc) return null;
        currentUrl = new URL(loc, check.url).toString();
        continue;
      }
      break;
    }
    if (!res || !res.ok) return null;
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("text/html")) return null;
    const html = (await res.text()).slice(0, 35e4);
    const getMeta = (prop) => {
      const re = new RegExp(
        `<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`,
        "i"
      );
      const rev = new RegExp(
        `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`,
        "i"
      );
      const match = html.match(re) || html.match(rev);
      return match ? decodeHtmlEntities(match[1]) : null;
    };
    const ogImage = getMeta("og:image");
    if (!ogImage) return null;
    const validImage = validateAssetUrl(ogImage);
    if (!validImage.ok) return null;
    const ogTitle = getMeta("og:title") || "\u0645\u0646\u0634\u0648\u0631 \u0635\u0648\u0631\u0629 \u0645\u0646 \u0641\u064A\u0633\u0628\u0648\u0643";
    return {
      id: crypto.randomUUID(),
      platform: "facebook",
      platformLabel: getPlatformLabel("facebook"),
      sourceUrl: url.toString(),
      title: ogTitle.slice(0, 120),
      author: "\u0641\u064A\u0633\u0628\u0648\u0643",
      duration: null,
      durationLabel: null,
      thumbnailUrl: makeThumbnailProxyUrl(validImage.url.toString()),
      mediaKind: "image",
      maxHeight: null,
      options: [
        {
          id: "image_1",
          preset: "image",
          category: "image",
          label: "\u0627\u0644\u0635\u0648\u0631\u0629 \u0627\u0644\u0623\u0635\u0644\u064A\u0629",
          sublabel: "\u0623\u0639\u0644\u0649 \u062F\u0642\u0629 \u0645\u062A\u0627\u062D\u0629 \u0645\u0646 \u0645\u0646\u0634\u0648\u0631 \u0641\u064A\u0633\u0628\u0648\u0643",
          quality: "\u0623\u0635\u0644\u064A",
          ext: validImage.url.toString().toLowerCase().includes(".png") ? "PNG" : "JPG",
          sizeLabel: null,
          available: true,
          assetUrl: validImage.url.toString()
        }
      ]
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
async function inspectYouTubeOEmbedFallback(url, isBotBlocked) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8e3);
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      url.toString()
    )}&format=json`;
    const res = await fetch(oembedUrl, {
      signal: controller.signal,
      headers: { "User-Agent": "SafiMediaTool/1.0" }
    });
    if (!res.ok) return null;
    const data = await res.json();
    const videoId = extractYouTubeVideoId(url);
    const maxResUrl = videoId ? `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg` : null;
    const hqUrl = data.thumbnail_url && validateAssetUrl(data.thumbnail_url).ok ? data.thumbnail_url : videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : null;
    let chosenThumb = hqUrl;
    if (maxResUrl) {
      try {
        const head = await fetch(maxResUrl, { method: "HEAD", signal: controller.signal });
        if (head.ok) chosenThumb = maxResUrl;
      } catch {
      }
    }
    const safeYtUrl = videoId ? `https://www.youtube.com/watch?v=${videoId}` : null;
    const options = [
      {
        id: "video_1080",
        preset: "video_1080",
        category: "video",
        label: "1080p",
        quality: "Full HD",
        sublabel: "\u0627\u0646\u0633\u062E \u0627\u0644\u0623\u0645\u0631 \u0644\u062A\u0646\u0632\u064A\u0644 \u0627\u0644\u0641\u064A\u062F\u064A\u0648 \u0628\u062F\u0642\u0629 1080p \u0639\u0644\u0649 \u062C\u0647\u0627\u0632\u0643 \u0645\u0628\u0627\u0634\u0631\u0629 \u0628\u062F\u0648\u0646 \u0625\u0639\u0644\u0627\u0646\u0627\u062A",
        ext: "MP4",
        sizeLabel: null,
        available: false,
        copyCommand: safeYtUrl ? `yt-dlp -f "bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/best[height<=1080]" --merge-output-format mp4 "${safeYtUrl}"` : void 0
      },
      {
        id: "video_720",
        preset: "video_720",
        category: "video",
        label: "720p",
        quality: "HD",
        sublabel: "\u0627\u0646\u0633\u062E \u0627\u0644\u0623\u0645\u0631 \u0644\u062A\u0646\u0632\u064A\u0644 \u0627\u0644\u0641\u064A\u062F\u064A\u0648 \u0628\u062F\u0642\u0629 720p \u0639\u0644\u0649 \u062C\u0647\u0627\u0632\u0643 \u0645\u0628\u0627\u0634\u0631\u0629 \u0628\u062F\u0648\u0646 \u0625\u0639\u0644\u0627\u0646\u0627\u062A",
        ext: "MP4",
        sizeLabel: null,
        available: false,
        copyCommand: safeYtUrl ? `yt-dlp -f "bestvideo[height<=720][ext=mp4]+bestaudio[ext=m4a]/best[height<=720]" --merge-output-format mp4 "${safeYtUrl}"` : void 0
      },
      {
        id: "video_360",
        preset: "video_360",
        category: "video",
        label: "360p",
        quality: "SD",
        sublabel: "\u0627\u0646\u0633\u062E \u0627\u0644\u0623\u0645\u0631 \u0644\u062A\u0646\u0632\u064A\u0644 \u0627\u0644\u0641\u064A\u062F\u064A\u0648 \u0628\u062F\u0642\u0629 360p \u0628\u062D\u062C\u0645 \u062E\u0641\u064A\u0641 \u0639\u0644\u0649 \u062C\u0647\u0627\u0632\u0643",
        ext: "MP4",
        sizeLabel: null,
        available: false,
        copyCommand: safeYtUrl ? `yt-dlp -f "bestvideo[height<=360][ext=mp4]+bestaudio[ext=m4a]/best[height<=360]" --merge-output-format mp4 "${safeYtUrl}"` : void 0
      },
      {
        id: "audio_mp3_320",
        preset: "audio_mp3_320",
        category: "audio",
        label: "320 kbps",
        quality: "MP3 HD",
        sublabel: "\u0627\u0646\u0633\u062E \u0627\u0644\u0623\u0645\u0631 \u0644\u0627\u0633\u062A\u062E\u0631\u0627\u062C \u0635\u0648\u062A MP3 \u0639\u0627\u0644\u064A \u0627\u0644\u0646\u0642\u0627\u0621 \u0639\u0644\u0649 \u062C\u0647\u0627\u0632\u0643",
        ext: "MP3",
        sizeLabel: null,
        available: false,
        copyCommand: safeYtUrl ? `yt-dlp -f bestaudio -x --audio-format mp3 --audio-quality 320K "${safeYtUrl}"` : void 0
      },
      {
        id: "audio_mp3_128",
        preset: "audio_mp3_128",
        category: "audio",
        label: "128 kbps",
        quality: "MP3",
        sublabel: "\u0627\u0646\u0633\u062E \u0627\u0644\u0623\u0645\u0631 \u0644\u0627\u0633\u062A\u062E\u0631\u0627\u062C \u0635\u0648\u062A MP3 \u0628\u062D\u062C\u0645 \u062E\u0641\u064A\u0641",
        ext: "MP3",
        sizeLabel: null,
        available: false,
        copyCommand: safeYtUrl ? `yt-dlp -f bestaudio -x --audio-format mp3 --audio-quality 128K "${safeYtUrl}"` : void 0
      },
      {
        id: "audio_m4a",
        preset: "audio_m4a",
        category: "audio",
        label: "\u0623\u0635\u0644\u064A",
        quality: "M4A",
        sublabel: "\u0627\u0646\u0633\u062E \u0627\u0644\u0623\u0645\u0631 \u0644\u0627\u0633\u062A\u062E\u0631\u0627\u062C \u0627\u0644\u0635\u0648\u062A \u0627\u0644\u0623\u0635\u0644\u064A \u0628\u062F\u0648\u0646 \u0625\u0639\u0627\u062F\u0629 \u062A\u0631\u0645\u064A\u0632",
        ext: "M4A",
        sizeLabel: null,
        available: false,
        copyCommand: safeYtUrl ? `yt-dlp -f "bestaudio[ext=m4a]/bestaudio" -x --audio-format m4a "${safeYtUrl}"` : void 0
      }
    ];
    if (chosenThumb) {
      options.push({
        id: "image_cover",
        preset: "image",
        category: "image",
        label: chosenThumb.includes("maxresdefault") ? "1280\xD7720" : "480\xD7360",
        sublabel: "\u0635\u0648\u0631\u0629 \u0627\u0644\u063A\u0644\u0627\u0641 \u0627\u0644\u0645\u0635\u063A\u0631\u0629 \u0639\u0627\u0644\u064A\u0629 \u0627\u0644\u0648\u0636\u0648\u062D \u0645\u062A\u0627\u062D\u0629 \u0644\u0644\u062A\u0646\u0632\u064A\u0644 \u0627\u0644\u0622\u0646",
        quality: "\u0635\u0648\u0631\u0629",
        ext: "JPG",
        sizeLabel: null,
        available: true,
        assetUrl: chosenThumb
      });
    }
    return {
      id: videoId || crypto.randomUUID(),
      platform: "youtube",
      platformLabel: getPlatformLabel("youtube"),
      sourceUrl: url.toString(),
      title: (data.title || "\u0641\u064A\u062F\u064A\u0648 \u064A\u0648\u062A\u064A\u0648\u0628").slice(0, 140),
      author: data.author_name || null,
      duration: null,
      durationLabel: null,
      thumbnailUrl: makeThumbnailProxyUrl(chosenThumb),
      mediaKind: chosenThumb ? "image" : "video",
      maxHeight: null,
      notice: isBotBlocked ? "\u064A\u0648\u062A\u064A\u0648\u0628 \u064A\u0645\u0646\u0639 \u0627\u0644\u062E\u0648\u0627\u062F\u0645 \u0627\u0644\u0633\u062D\u0627\u0628\u064A\u0629 \u062D\u0627\u0644\u064A\u0627\u064B \u0645\u0646 \u062A\u0646\u0632\u064A\u0644 \u0645\u0644\u0641\u0627\u062A \u0627\u0644\u0641\u064A\u062F\u064A\u0648 \u0648\u0627\u0644\u0635\u0648\u062A \u0645\u0628\u0627\u0634\u0631\u0629 \u0628\u062F\u0648\u0646 \u062A\u062D\u0642\u0642. \u064A\u0645\u0643\u0646\u0643 \u062A\u0646\u0632\u064A\u0644 \u0635\u0648\u0631\u0629 \u0627\u0644\u063A\u0644\u0627\u0641 \u0627\u0644\u0622\u0646 \u0645\u0646 \u062A\u0628\u0648\u064A\u0628 \xAB\u0635\u0648\u0631\xBB\u060C \u0623\u0648 \u0646\u0633\u062E \u0623\u0645\u0631 \u0627\u0644\u062A\u0646\u0632\u064A\u0644 \u0627\u0644\u0645\u0628\u0627\u0634\u0631 \u0628\u0627\u0644\u062C\u0648\u062F\u0629 \u0627\u0644\u0645\u0637\u0644\u0648\u0628\u0629 (360p / 720p / 1080p / MP3) \u0648\u062A\u0634\u063A\u064A\u0644\u0647 \u0639\u0644\u0649 \u062C\u0647\u0627\u0632\u0643 \u0627\u0644\u0634\u062E\u0635\u064A \u0628\u062F\u0648\u0646 \u0623\u064A \u0625\u0639\u0644\u0627\u0646." : "\u062A\u0645 \u062C\u0644\u0628 \u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0641\u064A\u062F\u064A\u0648 \u0648\u0635\u0648\u0631\u0629 \u0627\u0644\u063A\u0644\u0627\u0641 \u0628\u0646\u062C\u0627\u062D. \u064A\u0645\u0643\u0646\u0643 \u062A\u0646\u0632\u064A\u0644 \u0635\u0648\u0631\u0629 \u0627\u0644\u063A\u0644\u0627\u0641 \u0645\u0628\u0627\u0634\u0631\u0629 \u0623\u0648 \u0646\u0633\u062E \u0623\u0645\u0631 \u0627\u0644\u062A\u0646\u0632\u064A\u0644 \u0644\u0644\u062C\u0648\u062F\u0629 \u0627\u0644\u0645\u0637\u0644\u0648\u0628\u0629.",
      options
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
function mapExtractionErrorToArabic(err, platform) {
  const msg = err instanceof Error ? err.message.toLowerCase() : "";
  if (msg.includes("timeout")) {
    return "\u0627\u0633\u062A\u063A\u0631\u0642 \u0641\u062D\u0635 \u0627\u0644\u0631\u0627\u0628\u0637 \u0648\u0642\u062A\u0627\u064B \u0623\u0637\u0648\u0644 \u0645\u0646 \u0627\u0644\u0645\u0639\u062A\u0627\u062F. \u062D\u0627\u0648\u0644 \u0645\u0631\u0629 \u0623\u062E\u0631\u0649 \u0628\u0639\u062F \u0644\u062D\u0638\u0627\u062A.";
  }
  if (msg.includes("not a bot") || msg.includes("confirm you\u2019re not") || msg.includes("confirm you're not")) {
    return "\u064A\u0648\u062A\u064A\u0648\u0628 \u064A\u0637\u0644\u0628 \u062A\u062D\u0642\u0642\u0627\u064B \u0625\u0636\u0627\u0641\u064A\u0627\u064B \u0645\u0646 \u0639\u0646\u0648\u0627\u0646 \u0627\u0644\u062E\u0627\u062F\u0645 \u0627\u0644\u062D\u0627\u0644\u064A\u060C \u0644\u0630\u0644\u0643 \u064A\u062A\u0639\u0630\u0631 \u0633\u062D\u0628 \u0627\u0644\u0641\u064A\u062F\u064A\u0648 \u0645\u0628\u0627\u0634\u0631\u0629 \u0627\u0644\u0622\u0646.";
  }
  if (msg.includes("private") || msg.includes("login") || msg.includes("sign in") || msg.includes("cookies")) {
    return `\u0647\u0630\u0627 \u0627\u0644\u0645\u062D\u062A\u0648\u0649 \u0639\u0644\u0649 ${getPlatformLabel(platform)} \u062E\u0627\u0635 \u0623\u0648 \u064A\u062A\u0637\u0644\u0628 \u062A\u0633\u062C\u064A\u0644 \u062F\u062E\u0648\u0644\u060C \u0644\u0630\u0644\u0643 \u0644\u0627 \u064A\u0645\u0643\u0646 \u062A\u0646\u0632\u064A\u0644\u0647.`;
  }
  if (msg.includes("unavailable") || msg.includes("removed") || msg.includes("not exist") || msg.includes("404")) {
    return "\u0627\u0644\u0631\u0627\u0628\u0637 \u063A\u064A\u0631 \u0645\u062A\u0627\u062D \u0623\u0648 \u062A\u0645 \u062D\u0630\u0641 \u0627\u0644\u0645\u0646\u0634\u0648\u0631 \u0645\u0646 \u0627\u0644\u0645\u0646\u0635\u0629.";
  }
  if (msg.includes("geo") || msg.includes("country")) {
    return "\u0647\u0630\u0627 \u0627\u0644\u0641\u064A\u062F\u064A\u0648 \u0645\u0642\u064A\u062F \u062C\u063A\u0631\u0627\u0641\u064A\u0627\u064B \u0641\u064A \u0647\u0630\u0647 \u0627\u0644\u0645\u0646\u0637\u0642\u0629.";
  }
  if (msg.includes("no video formats") || msg.includes("no video could be found")) {
    return "\u0644\u0645 \u0646\u062C\u062F \u0641\u064A\u062F\u064A\u0648 \u0641\u064A \u0647\u0630\u0627 \u0627\u0644\u0631\u0627\u0628\u0637. \u062A\u0623\u0643\u062F \u0623\u0646\u0647 \u0631\u0627\u0628\u0637 \u0641\u064A\u062F\u064A\u0648 \u0623\u0648 \u0645\u0646\u0634\u0648\u0631 \u0635\u0648\u0631\u0629 \u0639\u0627\u0645.";
  }
  return "\u062A\u0639\u0630\u0651\u0631 \u0642\u0631\u0627\u0621\u0629 \u0647\u0630\u0627 \u0627\u0644\u0631\u0627\u0628\u0637 \u0627\u0644\u0622\u0646. \u062A\u0623\u0643\u062F \u0623\u0646 \u0627\u0644\u0631\u0627\u0628\u0637 \u0639\u0627\u0645 \u0648\u0635\u062D\u064A\u062D \u062B\u0645 \u0623\u0639\u062F \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629.";
}
async function fetchValidatedImage(rawUrl) {
  let currentUrl = rawUrl;
  let res = null;
  for (let hops = 0; hops < 4; hops++) {
    const check = validateAssetUrl(currentUrl);
    if (!check.ok) {
      throw new Error(check.error);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12e3);
    try {
      res = await fetch(check.url.toString(), {
        signal: controller.signal,
        redirect: "manual",
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; SafiMediaTool/1.0)"
        }
      });
    } finally {
      clearTimeout(timer);
    }
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) throw new Error("\u062A\u062D\u0648\u064A\u0644 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D.");
      currentUrl = new URL(loc, check.url).toString();
      continue;
    }
    break;
  }
  if (!res || !res.ok) {
    throw new Error("\u062A\u0639\u0630\u0631 \u062C\u0644\u0628 \u0627\u0644\u0635\u0648\u0631\u0629.");
  }
  const contentType = (res.headers.get("content-type") || "").toLowerCase();
  if (!contentType.startsWith("image/")) {
    throw new Error("\u0627\u0644\u0631\u0627\u0628\u0637 \u0644\u0627 \u064A\u0634\u064A\u0631 \u0625\u0644\u0649 \u0635\u0648\u0631\u0629.");
  }
  const contentLength = Number(res.headers.get("content-length") || "0");
  if (contentLength > MAX_IMAGE_BYTES) {
    throw new Error("\u062D\u062C\u0645 \u0627\u0644\u0635\u0648\u0631\u0629 \u0623\u0643\u0628\u0631 \u0645\u0646 \u0627\u0644\u062D\u062F \u0627\u0644\u0645\u0633\u0645\u0648\u062D.");
  }
  const arrayBuffer = await res.arrayBuffer();
  if (arrayBuffer.byteLength > MAX_IMAGE_BYTES) {
    throw new Error("\u062D\u062C\u0645 \u0627\u0644\u0635\u0648\u0631\u0629 \u0623\u0643\u0628\u0631 \u0645\u0646 \u0627\u0644\u062D\u062F \u0627\u0644\u0645\u0633\u0645\u0648\u062D.");
  }
  return {
    buffer: Buffer.from(arrayBuffer),
    contentType: contentType.split(";")[0] || "image/jpeg",
    ext: getImageExtFromMime(contentType)
  };
}
function getYtDlpArgsForPreset(preset, outputTemplate, url) {
  const baseArgs = [
    "--no-playlist",
    "--no-warnings",
    "--no-part",
    "--socket-timeout",
    "20",
    "--retries",
    "3",
    "--max-filesize",
    "450M",
    "--ffmpeg-location",
    FFMPEG_BIN,
    ...getOptionalProxyArgs(),
    ...getOptionalCookieArgs(),
    "-o",
    outputTemplate
  ];
  switch (preset) {
    case "video_1080":
      return {
        args: [
          ...baseArgs,
          "-f",
          "bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=1080]+bestaudio/best[height<=1080][ext=mp4]/best[height<=1080]/best",
          "--merge-output-format",
          "mp4",
          "--",
          url
        ],
        expectedContentType: "video/mp4",
        defaultExt: "mp4"
      };
    case "video_720":
      return {
        args: [
          ...baseArgs,
          "-f",
          "bestvideo[height<=720][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=720]+bestaudio/best[height<=720][ext=mp4]/best[height<=720]/best",
          "--merge-output-format",
          "mp4",
          "--",
          url
        ],
        expectedContentType: "video/mp4",
        defaultExt: "mp4"
      };
    case "video_360":
      return {
        args: [
          ...baseArgs,
          "-f",
          "bestvideo[height<=360][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=360]+bestaudio/best[height<=360][ext=mp4]/best[height<=360]/best",
          "--merge-output-format",
          "mp4",
          "--",
          url
        ],
        expectedContentType: "video/mp4",
        defaultExt: "mp4"
      };
    case "audio_mp3_320":
      return {
        args: [
          ...baseArgs,
          "-f",
          "bestaudio/best",
          "-x",
          "--audio-format",
          "mp3",
          "--audio-quality",
          "320K",
          "--",
          url
        ],
        expectedContentType: "audio/mpeg",
        defaultExt: "mp3"
      };
    case "audio_mp3_128":
      return {
        args: [
          ...baseArgs,
          "-f",
          "bestaudio/best",
          "-x",
          "--audio-format",
          "mp3",
          "--audio-quality",
          "128K",
          "--",
          url
        ],
        expectedContentType: "audio/mpeg",
        defaultExt: "mp3"
      };
    case "audio_m4a":
      return {
        args: [
          ...baseArgs,
          "-f",
          "bestaudio[ext=m4a]/bestaudio/best",
          "-x",
          "--audio-format",
          "m4a",
          "--",
          url
        ],
        expectedContentType: "audio/mp4",
        defaultExt: "m4a"
      };
    default:
      throw new Error("UNSUPPORTED_PRESET");
  }
}
function getContentTypeByExt(ext, fallback) {
  switch (ext.toLowerCase()) {
    case "mp4":
      return "video/mp4";
    case "webm":
      return "video/webm";
    case "mkv":
      return "video/x-matroska";
    case "mp3":
      return "audio/mpeg";
    case "m4a":
      return "audio/mp4";
    case "opus":
      return "audio/ogg";
    case "wav":
      return "audio/wav";
    default:
      return fallback;
  }
}
async function cleanupDir(dir) {
  if (!isPathInsideDir(dir, TEMP_ROOT)) return;
  try {
    await fs.promises.rm(dir, { recursive: true, force: true });
  } catch {
  }
}
var app = express();
app.set("trust proxy", true);
app.disable("x-powered-by");
app.use(express.json({ limit: "16kb" }));
var DEFAULT_ALLOWED_ORIGINS = /* @__PURE__ */ new Set([
  "https://irisjasmine066-ctrl.github.io",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:5173"
]);
var EXTRA_ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "").split(",").map((item) => item.trim().replace(/\/+$/, "")).filter(Boolean);
for (const origin of EXTRA_ALLOWED_ORIGINS) {
  DEFAULT_ALLOWED_ORIGINS.add(origin);
}
app.use("/api", (req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  const reqOrigin = req.headers.origin;
  if (reqOrigin && DEFAULT_ALLOWED_ORIGINS.has(reqOrigin)) {
    res.setHeader("Access-Control-Allow-Origin", reqOrigin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Expose-Headers", "Content-Disposition, Content-Length");
  }
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  next();
});
app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});
app.post("/api/inspect", async (req, res) => {
  const clientIp = req.ip || "unknown";
  if (!checkRateLimit(clientIp, 25, 6e4)) {
    res.status(429).json({ error: "\u062A\u0645 \u062A\u062C\u0627\u0648\u0632 \u0639\u062F\u062F \u0627\u0644\u0637\u0644\u0628\u0627\u062A \u0627\u0644\u0645\u0633\u0645\u0648\u062D. \u0627\u0646\u062A\u0638\u0631 \u062F\u0642\u064A\u0642\u0629 \u062B\u0645 \u062D\u0627\u0648\u0644 \u0645\u062C\u062F\u062F\u0627\u064B." });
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
    if (validated.platform === "twitter") {
      const twExtra = await inspectTwitterFallback(validated.url);
      if (twExtra) {
        const photoOptions = twExtra.options.filter((o) => o.category === "image");
        if (photoOptions.length > 0) {
          const withoutCover = options.filter((o) => o.category !== "image");
          options.length = 0;
          options.push(...withoutCover, ...photoOptions);
        }
      }
    }
    const duration = typeof effective.duration === "number" ? effective.duration : null;
    const response = {
      id: effective.id || crypto.randomUUID(),
      platform: validated.platform,
      platformLabel: getPlatformLabel(validated.platform),
      sourceUrl: validated.url.toString(),
      title: (effective.title || `\u0645\u0642\u0637\u0639 \u0645\u0646 ${getPlatformLabel(validated.platform)}`).slice(0, 140),
      author: effective.uploader || effective.channel || effective.creator || null,
      duration,
      durationLabel: formatDuration(duration),
      thumbnailUrl: makeThumbnailProxyUrl(thumbnailUrl),
      mediaKind: options.some((o) => o.category === "video" && o.available) ? "video" : "image",
      maxHeight,
      options
    };
    res.json(response);
  } catch (err) {
    if (validated.platform === "twitter") {
      const twFallback = await inspectTwitterFallback(validated.url);
      if (twFallback) {
        res.json(twFallback);
        return;
      }
    }
    if (validated.platform === "facebook") {
      const fbFallback = await inspectFacebookImageFallback(validated.url);
      if (fbFallback) {
        res.json(fbFallback);
        return;
      }
    }
    if (validated.platform === "youtube") {
      const msg = err instanceof Error ? err.message.toLowerCase() : "";
      const isBotBlocked = msg.includes("not a bot") || msg.includes("confirm you\u2019re not") || msg.includes("confirm you're not");
      const ytFallback = await inspectYouTubeOEmbedFallback(validated.url, isBotBlocked);
      if (ytFallback) {
        res.json(ytFallback);
        return;
      }
    }
    res.status(422).json({ error: mapExtractionErrorToArabic(err, validated.platform) });
  }
});
app.get("/api/thumbnail", async (req, res) => {
  const rawUrl = typeof req.query.url === "string" ? req.query.url : "";
  const check = validateAssetUrl(rawUrl);
  if (!check.ok) {
    res.status(400).end();
    return;
  }
  try {
    const img = await fetchValidatedImage(check.url.toString());
    res.setHeader("Content-Type", img.contentType);
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.setHeader("Content-Length", String(img.buffer.length));
    res.send(img.buffer);
  } catch {
    res.status(404).end();
  }
});
app.get("/api/download", async (req, res) => {
  const clientIp = req.ip || "unknown";
  if (!checkRateLimit(clientIp, 20, 6e4)) {
    res.status(429).json({ error: "\u0637\u0644\u0628\u0627\u062A \u0643\u062B\u064A\u0631\u0629 \u0645\u062A\u062A\u0627\u0644\u064A\u0629. \u0627\u0646\u062A\u0638\u0631 \u0642\u0644\u064A\u0644\u0627\u064B \u062B\u0645 \u0623\u0639\u062F \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629." });
    return;
  }
  const presetRaw = typeof req.query.preset === "string" ? req.query.preset : "";
  if (!ALLOWED_PRESETS.has(presetRaw)) {
    res.status(400).json({ error: "\u0635\u064A\u063A\u0629 \u0627\u0644\u062A\u0646\u0632\u064A\u0644 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D\u0629." });
    return;
  }
  const preset = presetRaw;
  const rawTitle = typeof req.query.title === "string" ? req.query.title : void 0;
  if (preset === "image") {
    const assetRaw = typeof req.query.assetUrl === "string" ? req.query.assetUrl : "";
    const check = validateAssetUrl(assetRaw);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }
    try {
      const img = await fetchValidatedImage(check.url.toString());
      const base = sanitizeDownloadBaseName(rawTitle, "safi-image");
      res.setHeader("Content-Type", img.contentType);
      res.setHeader("Content-Disposition", buildContentDisposition(base, img.ext));
      res.setHeader("Content-Length", String(img.buffer.length));
      res.send(img.buffer);
    } catch {
      res.status(422).json({ error: "\u062A\u0639\u0630\u0651\u0631 \u062A\u0646\u0632\u064A\u0644 \u0627\u0644\u0635\u0648\u0631\u0629 \u0641\u064A \u0627\u0644\u0648\u0642\u062A \u0627\u0644\u062D\u0627\u0644\u064A." });
    }
    return;
  }
  const validated = validateMediaUrl(req.query.url);
  if (!validated.ok) {
    res.status(400).json({ error: validated.error });
    return;
  }
  if (activeJobs >= MAX_CONCURRENT_JOBS) {
    res.status(503).json({ error: "\u0627\u0644\u062E\u0627\u062F\u0645 \u064A\u0639\u0627\u0644\u062C \u0639\u062F\u0629 \u062A\u0646\u0632\u064A\u0644\u0627\u062A \u0627\u0644\u0622\u0646. \u062D\u0627\u0648\u0644 \u0628\u0639\u062F \u062B\u0648\u0627\u0646\u064D." });
    return;
  }
  activeJobs += 1;
  const jobDir = path2.resolve(TEMP_ROOT, crypto.randomUUID());
  let cleaned = false;
  let clientClosed = false;
  let child = null;
  const finalizeCleanup = () => {
    if (cleaned) return;
    cleaned = true;
    activeJobs = Math.max(0, activeJobs - 1);
    void cleanupDir(jobDir);
  };
  req.on("close", () => {
    if (!res.writableEnded) {
      clientClosed = true;
      if (child && !child.killed) {
        child.kill("SIGTERM");
      }
      finalizeCleanup();
    }
  });
  try {
    await fs.promises.mkdir(jobDir, { recursive: true });
    const outputTemplate = path2.join(jobDir, "media.%(ext)s");
    const { args, expectedContentType, defaultExt } = getYtDlpArgsForPreset(
      preset,
      outputTemplate,
      validated.url.toString()
    );
    await new Promise((resolve, reject) => {
      child = spawn(YT_DLP_BIN, args, {
        shell: false,
        stdio: ["ignore", "ignore", "pipe"]
      });
      const stderrChunks = [];
      const timer = setTimeout(() => {
        if (child && !child.killed) {
          child.kill("SIGKILL");
        }
        reject(new Error("TIMEOUT"));
      }, 15e4);
      child.stderr?.on("data", (chunk) => {
        if (stderrChunks.reduce((sum, b) => sum + b.length, 0) < 256 * 1024) {
          stderrChunks.push(chunk);
        }
      });
      child.on("error", (err) => {
        clearTimeout(timer);
        reject(err);
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        if (clientClosed) {
          reject(new Error("ABORTED"));
          return;
        }
        if (code !== 0) {
          const stderr = Buffer.concat(stderrChunks).toString("utf8").trim();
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
    const mediaFile = files.find((name) => name.startsWith("media.") && !name.endsWith(".part"));
    if (!mediaFile) {
      res.status(422).json({ error: "\u062A\u0639\u0630\u0651\u0631 \u062A\u062C\u0647\u064A\u0632 \u0627\u0644\u0645\u0644\u0641 \u0644\u0644\u062A\u0646\u0632\u064A\u0644." });
      finalizeCleanup();
      return;
    }
    const fullPath = path2.resolve(jobDir, mediaFile);
    if (!isPathInsideDir(fullPath, jobDir)) {
      res.status(400).json({ error: "\u0645\u0633\u0627\u0631 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D." });
      finalizeCleanup();
      return;
    }
    const stat = await fs.promises.stat(fullPath);
    if (stat.size <= 0 || stat.size > MAX_DOWNLOAD_BYTES) {
      res.status(422).json({ error: "\u062D\u062C\u0645 \u0627\u0644\u0645\u0644\u0641 \u064A\u062A\u062C\u0627\u0648\u0632 \u0627\u0644\u062D\u062F \u0627\u0644\u0645\u0633\u0645\u0648\u062D \u0628\u0647 \u0644\u0644\u062A\u0646\u0632\u064A\u0644 \u0627\u0644\u0645\u0628\u0627\u0634\u0631." });
      finalizeCleanup();
      return;
    }
    const ext = path2.extname(mediaFile).replace(/^\./, "") || defaultExt;
    const qualityTag = preset === "video_1080" ? "1080p" : preset === "video_720" ? "720p" : preset === "video_360" ? "360p" : preset === "audio_mp3_320" ? "320kbps" : preset === "audio_mp3_128" ? "128kbps" : "audio";
    const baseName = `${sanitizeDownloadBaseName(rawTitle, "safi-media")} (${qualityTag})`;
    res.setHeader("Content-Type", getContentTypeByExt(ext, expectedContentType));
    res.setHeader("Content-Length", String(stat.size));
    res.setHeader("Content-Disposition", buildContentDisposition(baseName, ext));
    const stream = fs.createReadStream(fullPath);
    stream.on("error", () => {
      if (!res.headersSent) {
        res.status(500).end();
      } else {
        res.end();
      }
      finalizeCleanup();
    });
    stream.on("end", finalizeCleanup);
    res.on("finish", finalizeCleanup);
    stream.pipe(res);
  } catch (err) {
    if (!clientClosed && !res.headersSent && validated.platform === "twitter" && (preset === "video_1080" || preset === "video_720" || preset === "video_360")) {
      const statusId = extractTwitterStatusId(validated.url);
      if (statusId) {
        try {
          const fxRes = await fetch(`https://api.fxtwitter.com/status/${statusId}`, {
            headers: { "User-Agent": "SafiMediaTool/1.0" }
          });
          if (fxRes.ok) {
            const fxData = await fxRes.json();
            const vid = fxData.tweet?.media?.videos?.[0];
            const mp4Variants = (vid?.variants || []).filter((v) => v.content_type === "video/mp4" && v.url).sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
            let chosenUrl = vid?.url;
            if (mp4Variants.length > 0) {
              if (preset === "video_360") {
                chosenUrl = mp4Variants[mp4Variants.length - 1].url;
              } else if (preset === "video_720" && mp4Variants.length >= 2) {
                chosenUrl = mp4Variants[Math.floor(mp4Variants.length / 2)].url;
              } else {
                chosenUrl = mp4Variants[0].url;
              }
            }
            const assetCheck = validateAssetUrl(chosenUrl);
            if (assetCheck.ok) {
              const mediaRes = await fetch(assetCheck.url.toString(), {
                headers: { "User-Agent": "Mozilla/5.0 (compatible; SafiMediaTool/1.0)" }
              });
              if (mediaRes.ok && mediaRes.body) {
                const qualityTag = preset === "video_1080" ? "1080p" : preset === "video_720" ? "720p" : "360p";
                const baseName = `${sanitizeDownloadBaseName(rawTitle, "safi-twitter")} (${qualityTag})`;
                res.setHeader("Content-Type", "video/mp4");
                const cl = mediaRes.headers.get("content-length");
                if (cl) res.setHeader("Content-Length", cl);
                res.setHeader("Content-Disposition", buildContentDisposition(baseName, "mp4"));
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
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path2.resolve(__dirname, "dist");
    const resolvedDist = fs.existsSync(distDir) ? distDir : path2.resolve(process.cwd(), "dist");
    app.use(express.static(resolvedDist));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api/")) {
        next();
        return;
      }
      res.sendFile(path2.join(resolvedDist, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Safi server running on http://0.0.0.0:${PORT}`);
  });
}
void startServer();
