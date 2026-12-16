export default function StudioLoading() {
  return (
    <div className="min-h-screen bg-[#f8fafc] lg:flex">
      <aside className="hidden w-80 shrink-0 bg-slate-900 p-6 lg:block">
        <div className="h-10 w-44 animate-pulse rounded-xl bg-slate-800" />
        <div className="mt-8 h-11 w-full animate-pulse rounded-xl bg-slate-800" />
        <div className="mt-8 space-y-3">
          <div className="h-14 w-full animate-pulse rounded-xl bg-slate-800/70" />
          <div className="h-14 w-full animate-pulse rounded-xl bg-slate-800/70" />
        </div>
      </aside>
      <div className="flex-1 p-6 md:p-10">
        <div className="mx-auto max-w-5xl rounded-3xl border border-slate-200 bg-white p-6 shadow-card md:p-10">
          <div className="h-8 w-64 animate-pulse rounded-lg bg-slate-200" />
          <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
            <div className="h-60 animate-pulse rounded-2xl bg-slate-100" />
            <div className="h-60 animate-pulse rounded-2xl bg-slate-100" />
            <div className="h-60 animate-pulse rounded-2xl bg-slate-100" />
          </div>
          <div className="mt-8 h-24 animate-pulse rounded-2xl bg-slate-900/90" />
        </div>
      </div>
    </div>
  );
}
