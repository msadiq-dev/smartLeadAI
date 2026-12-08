export default function LeadsLoading() {
  return (
    <section aria-label="Loading leads" className="space-y-5">
      <div>
        <div className="h-7 w-28 animate-pulse rounded-md bg-slate-200" />
        <div className="mt-2 h-4 w-44 animate-pulse rounded-md bg-slate-100" />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="h-11 w-full animate-pulse rounded-lg bg-slate-100" />
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="h-11 animate-pulse rounded-lg bg-slate-100"
            />
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="divide-y divide-slate-200">
          {Array.from({ length: 8 }).map((_, index) => (
            <div key={index} className="flex items-center justify-between px-4 py-4">
              <div className="space-y-2">
                <div className="h-4 w-40 animate-pulse rounded bg-slate-200" />
                <div className="h-3 w-32 animate-pulse rounded bg-slate-100" />
              </div>
              <div className="h-5 w-20 animate-pulse rounded bg-slate-100" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
