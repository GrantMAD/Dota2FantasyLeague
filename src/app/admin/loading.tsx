export default function AdminLoading() {
  return (
    <div className="space-y-6 p-2 sm:p-4" aria-busy="true" aria-label="Loading admin view">
      <div className="space-y-2">
        <div className="h-8 w-56 animate-pulse rounded-lg bg-slate-800" />
        <div className="h-4 w-80 max-w-full animate-pulse rounded bg-slate-800/70" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
            <div className="h-3 w-24 animate-pulse rounded bg-slate-800" />
            <div className="h-7 w-16 animate-pulse rounded bg-slate-800" />
          </div>
        ))}
      </div>
      <div className="space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-20 animate-pulse rounded-xl border border-slate-800 bg-slate-900/50" />
        ))}
      </div>
    </div>
  );
}
