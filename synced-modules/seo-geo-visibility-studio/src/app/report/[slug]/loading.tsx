export default function ReportLoading() {
  return (
    <div className="min-h-screen bg-[#f8fafc] px-6 py-10">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="h-16 animate-pulse rounded-2xl bg-slate-900/90" />
        <div className="h-44 animate-pulse rounded-3xl bg-slate-900/80" />
        <div className="h-72 animate-pulse rounded-3xl border border-slate-200 bg-white" />
      </div>
    </div>
  );
}
