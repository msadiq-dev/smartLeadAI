export default function LeadDetailLoading() {
  return (
    <section aria-label="Loading lead details" className="space-y-6">
      <div className="space-y-2">
        <div className="h-5 w-28 animate-pulse rounded bg-slate-200" />
        <div className="h-8 w-56 animate-pulse rounded bg-slate-200" />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="h-32 animate-pulse rounded-xl border border-slate-200 bg-white" />
          <div className="h-80 animate-pulse rounded-xl border border-slate-200 bg-white" />
          <div className="h-44 animate-pulse rounded-xl border border-slate-200 bg-white" />
        </div>
        <div className="space-y-6">
          <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" />
          <div className="h-60 animate-pulse rounded-xl border border-slate-200 bg-white" />
        </div>
      </div>
    </section>
  );
}
