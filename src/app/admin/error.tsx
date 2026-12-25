'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, RefreshCw, Shield } from 'lucide-react';

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Unhandled Admin Error:', error);
  }, [error]);

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 py-12">
      <div className="max-w-md w-full rounded-2xl border border-slate-700 bg-slate-900 p-8 text-center shadow-xl">
        <div className="w-16 h-16 rounded-full bg-red-500/10 border border-red-500/20 text-red-400 flex items-center justify-center mx-auto mb-6">
          <AlertTriangle className="w-8 h-8" aria-hidden="true" />
        </div>

        <h2 className="text-2xl font-bold text-white mb-2">Admin view error</h2>
        <p className="text-slate-400 text-sm mb-6">
          An unexpected error occurred in the admin console. Retry the view or return to Admin Overview.
        </p>

        {error.message && process.env.NODE_ENV === 'development' && (
          <div className="mb-6 p-3 rounded-lg bg-slate-950 border border-slate-800 text-left">
            <p className="text-xs font-mono text-red-300 wrap-break-word">{error.message}</p>
            {error.digest && (
              <p className="text-[10px] font-mono text-slate-500 mt-1">Digest: {error.digest}</p>
            )}
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg font-semibold text-sm bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            Try Again
          </button>

          <Link
            href="/admin"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg font-semibold text-sm border border-slate-600 bg-slate-800 hover:bg-slate-700 text-white transition-colors"
          >
            <Shield className="w-4 h-4" aria-hidden="true" />
            Admin Home
          </Link>
        </div>
      </div>
    </div>
  );
}
