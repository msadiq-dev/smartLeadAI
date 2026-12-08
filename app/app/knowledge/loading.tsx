export default function KnowledgeBaseLoading() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading knowledge base">
      <div className="space-y-2">
        <div className="h-7 w-44 animate-pulse rounded-md bg-slate-200" />
        <div className="h-4 w-72 animate-pulse rounded-md bg-slate-100" />
      </div>
      <div className="h-14 animate-pulse rounded-xl border border-slate-200 bg-white" />
      <div className="h-40 animate-pulse rounded-xl border border-slate-200 bg-white" />
      <div className="h-40 animate-pulse rounded-xl border border-slate-200 bg-white" />
    </div>
  );
}
