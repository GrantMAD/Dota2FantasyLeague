'use client';

import { memo, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeftRight, Clock, Crown, Lock, Wallet } from 'lucide-react';
import type { QuickStats } from './header-types';

export const QuickStatsBar = memo(function QuickStatsBar({
  quickStats,
  isPremium = false,
  hideGameweek = false,
}: {
  quickStats: QuickStats | null;
  isPremium?: boolean;
  hideGameweek?: boolean;
}) {
  const [currentTime, setCurrentTime] = useState(0);

  useEffect(() => {
    if (!quickStats?.gameweek?.deadline) return;
    setCurrentTime(Date.now());
    const interval = window.setInterval(() => setCurrentTime(Date.now()), 60_000);
    return () => window.clearInterval(interval);
  }, [quickStats?.gameweek?.deadline]);

  const gw = quickStats?.gameweek;
  let isDeadlinePassed = false;
  let deadlineCountdown: string | null = null;
  let tooltipText = '';

  if (gw?.deadline && currentTime) {
    const deadlineMs = new Date(gw.deadline).getTime();
    const diff = deadlineMs - currentTime;
    if (diff <= 0) {
      isDeadlinePassed = true;
      tooltipText = `Gameweek ${gw.gameweek_number} deadline has passed. Lineup changes and transfers for this gameweek are locked. Matches are currently live and scoring.`;
    } else {
      const hours = Math.floor(diff / (1000 * 60 * 60));
      const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      deadlineCountdown = hours < 24
        ? `${hours}h ${mins}m`
        : `${Math.floor(hours / 24)}d ${hours % 24}h`;
      tooltipText = `Gameweek ${gw.gameweek_number} deadline locks in ${deadlineCountdown}. Finalize your starters, captain, and transfers before the deadline.`;
    }
  } else if (gw) {
    tooltipText = `Gameweek ${gw.gameweek_number} · View fixtures and standings`;
  }

  return (
    <div className="hidden items-center gap-2 xl:flex">
      {gw && !hideGameweek && (
        <div className="relative group">
          <Link
            href="/gameweeks"
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-xs font-medium text-amber-400 transition-colors"
            aria-label={`Gameweek ${gw.gameweek_number}: ${isDeadlinePassed ? 'Live (Deadline passed)' : deadlineCountdown || 'Active'}`}
          >
            <Clock className="h-3.5 w-3.5 animate-pulse text-amber-400" />
            <span>GW{gw.gameweek_number}:</span>
            {isDeadlinePassed ? (
              <span className="flex items-center gap-1">
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">Live</span>
                <span className="flex items-center justify-center rounded-full bg-amber-500/20 p-0.5 text-amber-800 dark:bg-slate-800/90 dark:text-amber-400" title="Lineups & transfers locked">
                  <Lock className="h-3 w-3" />
                </span>
              </span>
            ) : (
              <span className="font-semibold text-amber-900 dark:text-white">{deadlineCountdown || 'Active'}</span>
            )}
          </Link>

          {/* Explanatory Tooltip on Hover / Focus */}
          <div
            role="tooltip"
            className="pointer-events-none absolute right-0 top-full mt-2 z-70 hidden w-64 rounded-lg border border-slate-200 bg-white/95 p-2.5 text-xs text-slate-700 shadow-2xl backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-300 group-hover:block group-focus-within:block transition-all"
          >
            <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white mb-1">
              <Clock className="h-3.5 w-3.5 text-amber-500 dark:text-amber-400" />
              <span>Gameweek {gw.gameweek_number} {isDeadlinePassed ? '· Live (Locked)' : '· Deadline'}</span>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
              {tooltipText}
            </p>
            {isDeadlinePassed && (
              <p className="mt-1.5 border-t border-slate-100 dark:border-slate-800 pt-1 text-[10px] text-amber-600 dark:text-amber-400/90">
                Lineup edits and transfer points hits are locked for this round.
              </p>
            )}
          </div>
        </div>
      )}
      <Link
        href="/transfers"
        className="flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-slate-300 bg-slate-100/80 hover:bg-slate-200/80 dark:border-slate-700 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 text-xs text-slate-600 dark:text-slate-300 transition-colors"
        title="Remaining Transfer Budget"
      >
        <Wallet className="h-3.5 w-3.5 text-emerald-500 dark:text-emerald-400" />
        <span className="font-semibold text-emerald-600 dark:text-emerald-400">
          ${Number(quickStats?.bankBalance ?? 45).toFixed(1)}M
        </span>
      </Link>
      <Link
        href="/transfers"
        className="flex items-center gap-1 px-2.5 py-1 rounded-full border border-slate-300 bg-slate-100/80 hover:bg-slate-200/80 dark:border-slate-700 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 text-xs text-slate-600 dark:text-slate-300 transition-colors"
        title="Available Free Transfers"
      >
        <ArrowLeftRight className="h-3 w-3 text-cyan-500 dark:text-cyan-400" />
        <span>
          <span className="font-semibold text-slate-800 dark:text-white">{quickStats?.freeTransfers ?? 2}</span> FT
        </span>
      </Link>
      {isPremium && (
        <div className="group relative">
          <span
            tabIndex={0}
            aria-label="Premium subscription"
            aria-describedby="premium-subscription-tooltip"
            className="inline-flex cursor-help items-center gap-1 rounded-full border border-amber-500/60 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-700 dark:border-amber-400/40 dark:bg-amber-500/10 dark:text-amber-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
          >
            <Crown aria-hidden="true" className="h-3.5 w-3.5 text-amber-600 dark:text-amber-300" />
            Premium
          </span>
          <span
            id="premium-subscription-tooltip"
            role="tooltip"
            className="pointer-events-none absolute right-0 top-full z-70 mt-2 hidden w-56 rounded-lg border border-slate-200 bg-white/95 p-2.5 text-xs leading-relaxed text-slate-700 shadow-2xl backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-300 group-hover:block group-focus-within:block"
          >
            Your account has an active Premium subscription.
          </span>
        </div>
      )}
    </div>
  );
});
