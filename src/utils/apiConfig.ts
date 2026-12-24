const STORAGE_KEY = 'safi_api_base_url_v1';

export function validateBackendUrl(raw: string): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'الرجاء إدخال رابط خادم التنزيل.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'صيغة الرابط غير صحيحة. يجب أن يبدأ بـ https://' };
  }

  // Handle accidental Google redirect wrapper links copied from chat/email
  if (
    (parsed.hostname === 'www.google.com' || parsed.hostname === 'google.com') &&
    parsed.pathname === '/url'
  ) {
    const inner = parsed.searchParams.get('q') || parsed.searchParams.get('url');
    if (inner) {
      return {
        ok: false,
        error: `هذا رابط تحويل من جوجل وليس رابط الخادم المباشر. الصق الرابط الأصلي مباشرة بعد نشر الخادم: ${inner}`,
      };
    }
    return {
      ok: false,
      error: 'هذا رابط تحويل من جوجل وليس رابط الخادم. الصق رابط خدمتك المباشر على Render أو Railway.',
    };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: 'الرابط غير مسموح به.' };
  }

  const isLocal =
    parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';

  if (parsed.protocol !== 'https:' && !(isLocal && parsed.protocol === 'http:')) {
    return { ok: false, error: 'يجب استخدام رابط آمن يبدأ بـ https://' };
  }

  return { ok: true, url: parsed.origin };
}

export function getSavedBackendUrl(): string | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const check = validateBackendUrl(raw);
    return check.ok ? check.url : null;
  } catch {
    return null;
  }
}

export function saveBackendUrl(raw: string): { ok: true; url: string } | { ok: false; error: string } {
  const check = validateBackendUrl(raw);
  if (!check.ok) return check;
  try {
    localStorage.setItem(STORAGE_KEY, check.url);
  } catch {
    // Ignore storage errors
  }
  return check;
}

export function clearBackendUrl(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function getApiBaseUrl(): string {
  const saved = getSavedBackendUrl();
  if (saved) return saved;

  const envUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  if (envUrl) {
    const check = validateBackendUrl(envUrl);
    if (check.ok) return check.url;
  }

  return '';
}

export function buildApiUrl(pathAndQuery: string): string {
  const base = getApiBaseUrl();
  if (!base) return pathAndQuery;
  const cleanPath = pathAndQuery.startsWith('/') ? pathAndQuery : `/${pathAndQuery}`;
  return `${base}${cleanPath}`;
}

export async function testBackendHealth(baseUrl: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const check = validateBackendUrl(baseUrl);
  if (!check.ok) return check;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(`${check.url}/api/health`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      return { ok: false, error: 'الخادم استجاب بخطأ. تأكد أن الرابط هو رابط خدمتك الفعلي وأن الخادم يعمل.' };
    }
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('application/json')) {
      return { ok: false, error: 'هذا الرابط لا يشير إلى خادم صافي (ليس استجابة JSON).' };
    }
    const data = (await res.json()) as { ok?: boolean };
    if (data.ok) {
      return { ok: true };
    }
    return { ok: false, error: 'لم يتم التحقق من جاهزية الخادم.' };
  } catch {
    return {
      ok: false,
      error:
        'تعذّر الاتصال بالخادم. تأكد أنك نشرت الخادم فعلياً على Render أو Railway وتستخدم رابطك الخاص (وليس الرابط التوضيحي)، أو انتظر دقيقة إذا كان الخادم المجاني يستيقظ.',
    };
  }
}
