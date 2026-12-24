export function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-[#F8FAFC] py-8">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-center sm:flex-row sm:px-6 sm:text-right lg:px-8">
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-slate-500 sm:justify-start">
          <span className="font-display text-sm font-bold text-slate-900">صافي</span>
          <span aria-hidden="true">·</span>
          <span>أداة مجانية بدون إعلانات أو نوافذ منبثقة</span>
        </div>

        <nav className="flex items-center gap-5 text-xs text-slate-600">
          <a href="#downloader" className="hover:text-slate-900 whitespace-nowrap">
            التحميل
          </a>
          <a href="#formats" className="hover:text-slate-900 whitespace-nowrap">
            الصيغ
          </a>
          <a href="#platforms" className="hover:text-slate-900 whitespace-nowrap">
            المنصات
          </a>
          <a href="#history" className="hover:text-slate-900 whitespace-nowrap">
            السجل
          </a>
        </nav>
      </div>
    </footer>
  );
}
