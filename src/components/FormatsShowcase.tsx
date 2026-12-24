import { useState } from 'react';
import { Film, Image as ImageIcon, Music } from 'lucide-react';
import formatAudioImg from '../assets/images/format_audio_studio_1798141585681.jpg';
import formatImageImg from '../assets/images/format_image_studio_1798141584470.jpg';
import formatVideoImg from '../assets/images/format_video_studio_1798141582432.jpg';

const FORMAT_CARDS = [
  {
    id: 'video',
    index: '01.',
    title: 'الفيديو والمقاطع بدقة كاملة',
    meta: '360p · 720p · 1080p · MP4',
    description:
      'احفظ الفيديوهات الطويلة ومقاطع Shorts وReels بصيغة MP4 متوافقة مع الهواتف والحاسوب مع دمج الصوت والصورة تلقائياً.',
    image: formatVideoImg,
    alt: 'تمثيل بصري نظيف لجودة الفيديو العالية',
  },
  {
    id: 'audio',
    index: '02.',
    title: 'استخراج المقاطع الصوتية',
    meta: 'MP3 320 kbps · 128 kbps · M4A',
    description:
      'حوّل أي فيديو من يوتيوب أو فيسبوك أو تويتر إلى ملف صوتي صافي للاستماع دون اتصال أو حفظ المحاضرات والبودكاست.',
    image: formatAudioImg,
    alt: 'سماعات استوديو تمثل استخراج الصوت النقي',
  },
  {
    id: 'image',
    index: '03.',
    title: 'الصور واللقطات الأصلية',
    meta: 'JPG · PNG · WEBP',
    description:
      'نزّل صور منشورات تويتر وفيسبوك والأغلفة المصغرة عالية الوضوح بدقتها الأصلية بدون ضغط أو علامات مائية.',
    image: formatImageImg,
    alt: 'عدسة كاميرا ومطبوعات تمثل تنزيل الصور بدقة أصلية',
  },
];

export function FormatsShowcase() {
  const [failedIds, setFailedIds] = useState<Record<string, boolean>>({});

  return (
    <section id="formats" className="border-t border-slate-200 bg-white py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-xl">
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl [text-wrap:balance]">
            كل صيغ الوسائط في مكان واحد
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-600 sm:text-[15px]">
            واجهة مباشرة بدون إعلانات مزعجة أو صفحات تحويل، لتصل إلى ملفك خلال ثوانٍ.
          </p>
        </div>

        <div className="mt-10 grid gap-8 md:grid-cols-3">
          {FORMAT_CARDS.map((card) => (
            <article key={card.id} className="flex flex-col">
              <div className="aspect-[4/3] overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                {!failedIds[card.id] ? (
                  <img
                    src={card.image}
                    alt={card.alt}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedIds((prev) => ({
                        ...prev,
                        [card.id]: true,
                      }))
                    }
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-slate-100 to-slate-200 text-slate-500">
                    {card.id === 'video' && <Film className="h-8 w-8" aria-hidden="true" />}
                    {card.id === 'audio' && <Music className="h-8 w-8" aria-hidden="true" />}
                    {card.id === 'image' && <ImageIcon className="h-8 w-8" aria-hidden="true" />}
                    <span className="text-xs font-medium text-slate-600">{card.meta}</span>
                  </div>
                )}
              </div>
              <div className="mt-4">
                <p className="font-mono text-xs text-slate-500">{card.meta}</p>
                <h3 className="font-display mt-1.5 text-lg font-semibold text-slate-900">
                  {card.index} {card.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{card.description}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
