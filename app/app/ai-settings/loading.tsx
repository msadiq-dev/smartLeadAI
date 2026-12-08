export default function AiSettingsLoading() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading AI settings">
      <div className="space-y-2">
        <div className="h-7 w-52 animate-pulse rounded-md bg-slate-200" />
        <div className="h-4 w-80 animate-pulse rounded-md bg-slate-100" />
      </div>
      <div className="h-80 animate-pulse rounded-xl border border-slate-200 bg-white" />
    </div>
  );
}
