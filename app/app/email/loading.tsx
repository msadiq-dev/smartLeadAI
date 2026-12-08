export default function EmailSettingsLoading() {
  return (
    <section aria-label="Loading email settings" className="space-y-5">
      <div className="space-y-2">
        <div className="h-7 w-44 animate-pulse rounded bg-slate-200" />
        <div className="h-4 w-96 max-w-full animate-pulse rounded bg-slate-200" />
      </div>
      <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />
      <div className="h-56 animate-pulse rounded-xl border border-slate-200 bg-white" />
    </section>
  );
}
