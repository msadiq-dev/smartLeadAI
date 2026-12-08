export default function OverviewLoading() {
  return (
    <section aria-label="Loading workspace overview" className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-2">
          <div className="h-7 w-32 animate-pulse rounded bg-slate-200" />
          <div className="h-4 w-72 max-w-full animate-pulse rounded bg-slate-200" />
        </div>
        <div className="flex flex-wrap gap-2.5">
          <div className="h-11 w-28 animate-pulse rounded-lg bg-slate-200" />
          <div className="h-11 w-28 animate-pulse rounded-lg bg-slate-200" />
          <div className="h-11 w-40 animate-pulse rounded-lg bg-slate-200" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white" />
        <div className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white" />
        <div className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white" />
        <div className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" />
        <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />
        <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>
    </section>
  );
}
