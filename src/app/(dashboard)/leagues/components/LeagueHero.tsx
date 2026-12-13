'use client';

import { Trophy, Users, Star, Copy, Check, Swords } from 'lucide-react';
import { useState } from 'react';
import { useToast } from '@/components/Toast';
import type { LeagueRecord, StandingEntry } from '@/app/(dashboard)/leagues/types';

interface LeagueHeroProps {
  league: LeagueRecord;
  onOpen: (trigger: HTMLButtonElement) => void;
}

export function LeagueHero({ league, onOpen }: LeagueHeroProps) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);

  const isH2H = league.type === 'h2h';
  const topEntry = [...(league.standings ?? [])]
    .sort((a: StandingEntry, b: StandingEntry) => (a.rank ?? 999) - (b.rank ?? 999)
      || (b.scoreDifference ?? 0) - (a.scoreDifference ?? 0)
      || (b.h2hPointsFor ?? 0) - (a.h2hPointsFor ?? 0)
      || a.manager.localeCompare(b.manager))[0];

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (league.inviteCode) {
      void navigator.clipboard.writeText(league.inviteCode);
      setCopied(true);
      toast.info('Copied to Clipboard', `Invite code ${league.inviteCode} copied.`);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="mb-8 overflow-hidden rounded-3xl border border-amber-500/30 bg-[radial-gradient(circle_at_top_left,rgba(251,191,36,0.18),transparent_40%),linear-gradient(135deg,var(--surface-raised),var(--surface))] p-6 shadow-xl">
      <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-amber-700 dark:text-amber-300">
            <Trophy className="h-3.5 w-3.5" />
            {isH2H ? 'Head-to-Head League' : 'Classic League'}
          </div>
          <h2 className="text-3xl font-black tracking-tight text-[var(--text-primary)]">{league.name}</h2>
          {league.description && (
            <p className="mt-1 text-sm text-[var(--text-secondary)]">{league.description}</p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-3">
          {league.inviteCode && (
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2 text-sm text-[var(--text-secondary)] transition hover:border-amber-500/50 hover:text-amber-600 dark:hover:text-amber-300 shadow-xs"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-emerald-500 dark:text-emerald-400" />
                  <span className="font-mono text-emerald-600 dark:text-emerald-400 text-xs">{league.inviteCode}</span>
                  <span className="text-emerald-600 dark:text-emerald-400 text-xs">Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  <span className="font-mono text-xs">{league.inviteCode}</span>
                  <span className="text-xs text-[var(--text-muted)]">Copy Invite</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={(event) => onOpen(event.currentTarget)}
            className="inline-flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm font-semibold text-amber-700 dark:text-amber-300 transition hover:border-amber-400 hover:bg-amber-500/20 shadow-xs"
          >
            View League
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-raised)] p-4 shadow-xs">
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-[var(--text-muted)]">
            <Users className="h-3.5 w-3.5" />
            Managers
          </div>
          <div className="mt-2 text-2xl font-black text-[var(--text-primary)]">{league.currentParticipants}</div>
          <div className="mt-0.5 text-xs text-[var(--text-muted)]">of {league.maxParticipants} spots</div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
            <div
              className="h-full rounded-full bg-amber-500"
              style={{ width: `${Math.min(100, (league.currentParticipants / league.maxParticipants) * 100)}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-raised)] p-4 shadow-xs">
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-[var(--text-muted)]">
            {isH2H ? <Swords className="h-3.5 w-3.5" /> : <Trophy className="h-3.5 w-3.5" />}
            Format
          </div>
          <div className="mt-2 text-lg font-bold text-[var(--text-primary)]">{isH2H ? 'Head-to-Head' : 'Classic'}</div>
          <div className="mt-0.5 text-xs text-[var(--text-muted)]">{isH2H ? '3pts Win / 1pt Draw' : 'Total Points'}</div>
        </div>

        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-raised)] p-4 shadow-xs">
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-[var(--text-muted)]">
            <Star className="h-3.5 w-3.5" />
            Privacy
          </div>
          <div className="mt-2 text-lg font-bold capitalize text-[var(--text-primary)]">{league.privacyLevel}</div>
          <div className="mt-0.5 text-xs text-[var(--text-muted)]">{league.privacyLevel === 'private' ? 'Invite code required' : 'Open to all'}</div>
        </div>

        {topEntry && (
          <div className="rounded-2xl border border-amber-500/30 bg-white dark:bg-amber-500/[0.08] p-4 shadow-sm">
            <div className="text-[10px] uppercase tracking-[0.2em] font-semibold text-amber-700 dark:text-amber-400/90">
              {isH2H ? 'League Leader · League Points' : 'League Leader · Total Points'}
            </div>
            <div className="mt-2 truncate text-base font-bold text-[var(--text-primary)]">{topEntry.manager}</div>
            <div className="mt-0.5 font-mono text-2xl font-black text-amber-600 dark:text-amber-400">
              {isH2H ? topEntry.leaguePoints ?? 0 : topEntry.points}
              <span className="ml-1 text-xs font-sans text-amber-700 dark:text-amber-300/80">pts</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
