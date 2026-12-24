const PLATFORMS = [
  {
    name: 'يوتيوب',
    english: 'youtube.com · youtu.be',
    summary:
      'تنزيل الفيديوهات العادية ومقاطع Shorts بدقة 360p و720p و1080p مع خيارات صوت MP3 وM4A وصورة الغلاف عالية الدقة.',
    supported: 'فيديو MP4 · Shorts · صوت MP3 / M4A · صورة الغلاف',
  },
  {
    name: 'فيسبوك',
    english: 'facebook.com · fb.watch',
    summary:
      'حفظ مقاطع الفيديو العامة والريلز والصور المنشورة بروابط مباشرة وبنفس الدقة المتاحة من المصدر بدون تسجيل دخول.',
    supported: 'فيديو عام · Reels · صوت · صور عامة',
  },
  {
    name: 'تويتر / X',
    english: 'x.com · twitter.com',
    summary:
      'دعم كامل لمقاطع الفيديو والتغريدات التي تحتوي على صورة واحدة أو عدة صور، مع إمكانية تنزيل كل صورة بدقتها الكاملة.',
    supported: 'فيديو التغريدات · صور متعددة · صوت MP3',
  },
];

export function PlatformsSection() {
  return (
    <section id="platforms" className="border-t border-slate-200 bg-[#F8FAFC] py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl [text-wrap:balance]">
              المنصات المدعومة
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-[15px]">
              انسخ الرابط العام من المتصفح أو التطبيق والصقه في الحقل بالأعلى. يتعرف الموقع تلقائياً
              على المنصة ويعرض الجودات المتوفرة.
            </p>
          </div>

          <div className="divide-y divide-slate-200 border-t border-b border-slate-200 lg:col-span-8">
            {PLATFORMS.map((platform) => (
              <div
                key={platform.name}
                className="grid gap-2 py-6 sm:grid-cols-12 sm:items-baseline sm:gap-6"
              >
                <div className="sm:col-span-4">
                  <h3 className="font-display text-lg font-semibold text-slate-900">
                    {platform.name}
                  </h3>
                  <p className="mt-0.5 font-mono text-xs text-slate-500" dir="ltr">
                    {platform.english}
                  </p>
                </div>
                <div className="sm:col-span-8">
                  <p className="text-sm leading-relaxed text-slate-600">{platform.summary}</p>
                  <p className="mt-2 text-xs font-medium text-emerald-800">{platform.supported}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
