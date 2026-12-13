'use client';

import { fetchWithAuth } from '@/lib/fetch-with-auth';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Image from 'next/image';
import { Crown, Medal, RefreshCw, Star } from 'lucide-react';
import { DataFreshnessBadge } from '@/components/DataFreshnessBadge';
import { useAccessibleDialog } from '@/components/use-accessible-dialog';
import type { LeaderboardData } from '@/lib/leaderboard-data';
import { canOptimizeImage } from '@/lib/optimized-image';
import { replaceUrlQueryParams } from '@/lib/url-query-state';

type LeaderboardEntry = {
   id: number;
   rank: number;
   previous_rank: number | null;
   total_points: number;
   gameweek_points: number;
   is_pinned?: boolean;
   fantasy_teams?: {
      id?: number;
      name?: string;
      user_id?: string;
      profiles?: {
         username?: string | null;
         display_name?: string | null;
         avatar_url?: string | null;
         country?: string | null;
         country_code?: string | null;
         bio?: string | null;
      } | null;
   } | null;
};

type SelectedManager = {
   fantasySeasonId: number;
   manager: string;
   username?: string;
   displayName?: string | null;
   avatarUrl?: string | null;
   bio?: string | null;
   points: number;
   gwPoints?: number;
   rank: number | null;
   teamName?: string;
   country?: string | null;
};

type ManagerDetails = {
   manager: {
      username: string | null;
      displayName: string | null;
      avatarUrl: string | null;
      bio: string | null;
      country: string | null;
      countryCode: string | null;
      memberSince: string | null;
      teamName: string;
      totalPoints: number;
      globalRank: number | null;
      gameweekPoints: number;
   };
   squad: Array<{
      id: number;
      name: string;
      role: string;
      team: string | null;
      profileImageUrl: string | null;
   }>;
   recentGameweeks: Array<{
      gameweekNumber: number | null;
      status: string | null;
      points: number;
   }>;
};

function getCountryFlag(countryCode?: string | null) {
   if (!countryCode || !/^[a-z]{2}$/i.test(countryCode)) return null;
   return String.fromCodePoint(
      ...countryCode.toUpperCase().split('').map((character) => 127397 + character.charCodeAt(0))
   );
}

type LeaderboardPageProps = {
  initialData: LeaderboardData | null;
};

export default function LeaderboardPageClient({ initialData }: LeaderboardPageProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const managerId = searchParams.get('managerId');
  const initialPage = Number(searchParams.get('page'));
  const initialCountry = searchParams.get('country')?.toUpperCase() ?? '';
  const initialSeason = searchParams.get('season') ?? '';
  const initialGameweek = searchParams.get('gameweek') ?? '';
  const startsWithFilteredLeaderboard = (Number.isSafeInteger(initialPage) && initialPage > 1)
    || /^[A-Z]{2}$/.test(initialCountry)
    || Boolean(initialSeason)
    || Boolean(initialGameweek);
  const [entries, setEntries] = useState<LeaderboardEntry[]>(initialData?.leaderboard ?? []);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(initialData === null || startsWithFilteredLeaderboard);
  const [error, setError] = useState<string | null>(null);
  const [lastRecalculatedAt, setLastRecalculatedAt] = useState<string | null>(initialData?.lastRecalculatedAt ?? null);
  const lastRecalculatedAtRef = useRef<string | null>(initialData?.lastRecalculatedAt ?? null);
  const [localizedRecalculationTime, setLocalizedRecalculationTime] = useState<{
    value: string;
    label: string;
  } | null>(null);
  const [topGameweekScorer, setTopGameweekScorer] = useState<{ id: number; manager: string; points: number } | null>(initialData?.topGameweekScorer ?? null);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(Number.isSafeInteger(initialPage) && initialPage > 0 ? Math.min(initialPage, 1000) : 1);
  const [countryFilter, setCountryFilter] = useState(/^[A-Z]{2}$/.test(initialCountry) ? initialCountry : '');
  const [seasonFilter] = useState(initialSeason);
  const [gameweekFilter] = useState(initialGameweek);
  const [selectedUser, setSelectedUser] = useState<SelectedManager | null>(null);
  const [managerDetails, setManagerDetails] = useState<ManagerDetails | null>(null);
  const [managerDetailsLoading, setManagerDetailsLoading] = useState(false);
  const [managerDetailsError, setManagerDetailsError] = useState<string | null>(null);
  const [managerLinkError, setManagerLinkError] = useState<string | null>(null);
  const managerRequestId = useRef(0);
  const initialPositionLoaded = useRef(false);

  const [countries, setCountries] = useState<{ code: string; name: string }[]>([
    { code: '', name: 'Global (All)' }
  ]);

  useEffect(() => {
    replaceUrlQueryParams({
      country: countryFilter,
      page: page > 1 ? String(page) : null,
      season: seasonFilter || null,
      gameweek: gameweekFilter || null,
    });
  }, [countryFilter, page, seasonFilter, gameweekFilter]);

  useEffect(() => {
    async function fetchCountries() {
      try {
        const res = await fetchWithAuth('/api/leaderboard/countries');
        const data = await res.json() as { countries?: { code: string; name: string }[] };
        if (data.countries && data.countries.length > 0) {
          setCountries([
            { code: '', name: 'Global (All)' },
            ...data.countries
          ]);
        }
      } catch {
        // Countries list is optional (used only for filter dropdown); silently ignore failures
      }
    }
    fetchCountries();
  }, []);

  useEffect(() => {
    if (!lastRecalculatedAt) return;
    const timeout = window.setTimeout(() => {
      setLocalizedRecalculationTime({
        value: lastRecalculatedAt,
        label: new Date(lastRecalculatedAt).toLocaleString(),
      });
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [lastRecalculatedAt]);

  const fetchLeaderboard = useCallback(async (isBackgroundRefresh = false) => {
    if (isBackgroundRefresh || initialData) setRefreshing(true);
    else setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), limit: '50' });
      if (countryFilter) params.set('country', countryFilter);
      if (seasonFilter) params.set('seasonId', seasonFilter);
      if (gameweekFilter) params.set('gameweekId', gameweekFilter);

      const res = await fetchWithAuth(`/api/leaderboard?${params.toString()}`);
      const data = await res.json() as {
        leaderboard?: LeaderboardEntry[];
        error?: string;
        lastRecalculatedAt?: string | null;
        topGameweekScorer?: { id: number; manager: string; points: number } | null;
        currentUserId?: string | null;
      };
      if (!res.ok) throw new Error(data.error || 'Failed to load leaderboard');
      setEntries(data.leaderboard || []);
      setCurrentUserId(data.currentUserId ?? null);
      const recalculatedAt = data.lastRecalculatedAt ?? null;
      lastRecalculatedAtRef.current = recalculatedAt;
      setLastRecalculatedAt(recalculatedAt);
      setTopGameweekScorer(data.topGameweekScorer ?? null);
      setError(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to load leaderboard';
      setError(message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [
    page,
    countryFilter,
    seasonFilter,
    gameweekFilter,
    initialData,
    setRefreshing,
    setLoading,
    setEntries,
    setCurrentUserId,
    setLastRecalculatedAt,
    setTopGameweekScorer,
    setError,
  ]);

  const fetchCurrentUserPosition = useCallback(async () => {
    try {
      const params = new URLSearchParams({ currentUserOnly: 'true' });
      if (countryFilter) params.set('country', countryFilter);
      if (seasonFilter) params.set('seasonId', seasonFilter);
      if (gameweekFilter) params.set('gameweekId', gameweekFilter);
      const res = await fetchWithAuth(`/api/leaderboard?${params.toString()}`);
      const data = await res.json() as {
        currentUserId?: string | null;
        currentUserEntry?: LeaderboardEntry | null;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Failed to load your leaderboard position');

      setCurrentUserId(data.currentUserId ?? null);
      const currentUserEntry = data.currentUserEntry;
      if (currentUserEntry) {
        setEntries((existingEntries) => {
          const isOnCurrentPage = existingEntries.some(
            (entry) => entry.fantasy_teams?.user_id === data.currentUserId,
          );
          const currentUserRow = { ...currentUserEntry, is_pinned: !isOnCurrentPage };
          const otherEntries = existingEntries.filter(
            (entry) => entry.fantasy_teams?.user_id !== data.currentUserId,
          );
          return isOnCurrentPage
            ? existingEntries.map((entry) =>
                entry.fantasy_teams?.user_id === data.currentUserId ? currentUserRow : entry,
              )
            : [...otherEntries, currentUserRow];
        });
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to load your leaderboard position';
      setError(message);
    }
  }, [countryFilter, seasonFilter, gameweekFilter, setCurrentUserId, setEntries, setError]);

  const loadManagerDetails = useCallback(async (fantasySeasonId: number) => {
    const requestId = ++managerRequestId.current;
    setManagerDetails(null);
    setManagerDetailsError(null);
    setManagerDetailsLoading(true);
    try {
      const response = await fetchWithAuth(`/api/leaderboard/managers/${fantasySeasonId}`);
      const payload = await response.json() as ManagerDetails | { error?: string };
      if (!response.ok) {
        throw new Error('error' in payload ? payload.error || 'Unable to load manager details.' : 'Unable to load manager details.');
      }
      if (requestId === managerRequestId.current) setManagerDetails(payload as ManagerDetails);
    } catch (detailError) {
      if (requestId === managerRequestId.current) {
        setManagerDetailsError(detailError instanceof Error ? detailError.message : 'Unable to load manager details.');
      }
    } finally {
      if (requestId === managerRequestId.current) setManagerDetailsLoading(false);
    }
  }, []);

  const openManagerDetails = useCallback(async (entry: LeaderboardEntry) => {
    const team = entry.fantasy_teams;
    const profile = team?.profiles;
    const managerName = profile?.display_name || profile?.username || 'Anonymous Manager';
    const fantasySeasonId = team?.id ?? entry.id;
    setSelectedUser({
      fantasySeasonId,
      manager: managerName,
      username: profile?.username || managerName.toLowerCase().replace(/\s+/g, '_'),
      displayName: profile?.display_name || null,
      avatarUrl: profile?.avatar_url || null,
      bio: profile?.bio || null,
      points: entry.total_points || 0,
      gwPoints: entry.gameweek_points || 0,
      rank: entry.rank,
      teamName: team?.name || 'Unknown Team',
      country: profile?.country || null,
    });
    await loadManagerDetails(fantasySeasonId);
  }, [loadManagerDetails]);

  useEffect(() => {
    if (!managerId) return;
    const requestedId = managerId;
    const controller = new AbortController();
    let disposed = false;

    async function openLinkedManager() {
      try {
        const response = await fetchWithAuth(
          `/api/leaderboard?managerId=${encodeURIComponent(requestedId)}`,
          { signal: controller.signal },
        );
        const payload = await response.json() as { managerEntry?: LeaderboardEntry | null; error?: string };
        if (!response.ok) throw new Error(payload.error || 'Unable to find this manager.');
        if (!payload.managerEntry) throw new Error('This manager does not have a leaderboard entry.');
        if (!disposed) {
          setManagerLinkError(null);
          await openManagerDetails(payload.managerEntry);
        }
      } catch (error) {
        if (!disposed && !(error instanceof DOMException && error.name === 'AbortError')) {
          setManagerLinkError(error instanceof Error ? error.message : 'Unable to find this manager.');
        }
      } finally {
        if (!disposed) {
          const params = new URLSearchParams(window.location.search);
          params.delete('managerId');
          const query = params.toString();
          router.replace(query ? `/leaderboard?${query}` : '/leaderboard', { scroll: false });
        }
      }
    }

    void openLinkedManager();
    return () => {
      disposed = true;
      controller.abort();
    };
  }, [managerId, openManagerDetails, router]);

  const closeManagerDetails = () => {
    managerRequestId.current += 1;
    setSelectedUser(null);
    setManagerDetails(null);
    setManagerDetailsError(null);
    setManagerDetailsLoading(false);
  };
  const managerDialogRef = useAccessibleDialog<HTMLDivElement>({
    open: selectedUser !== null,
    onClose: closeManagerDetails,
  });

  useEffect(() => {
    let refreshTimeout: number | undefined;
    const initialLoad = window.setTimeout(() => {
      if (initialData && !initialPositionLoaded.current && page === 1 && !countryFilter && !seasonFilter && !gameweekFilter) {
        initialPositionLoaded.current = true;
        void fetchCurrentUserPosition();
      } else {
        initialPositionLoaded.current = true;
        void fetchLeaderboard(Boolean(initialData));
      }
    }, 0);
    const getRefreshInterval = () => {
      const lastRecalculatedTime = lastRecalculatedAtRef.current
        ? Date.parse(lastRecalculatedAtRef.current)
        : NaN;
      return Number.isFinite(lastRecalculatedTime) && Date.now() - lastRecalculatedTime <= 30 * 60_000
        ? 60_000
        : 5 * 60_000;
    };
    const scheduleRefresh = () => {
      if (document.visibilityState !== 'visible') return;
      refreshTimeout = window.setTimeout(() => {
        void fetchLeaderboard(true);
        scheduleRefresh();
      }, getRefreshInterval());
    };
    const handleVisibilityChange = () => {
      if (refreshTimeout !== undefined) window.clearTimeout(refreshTimeout);
      if (document.visibilityState === 'visible') {
        void fetchLeaderboard(true);
        scheduleRefresh();
      }
    };

    scheduleRefresh();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearTimeout(initialLoad);
      if (refreshTimeout !== undefined) window.clearTimeout(refreshTimeout);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [fetchCurrentUserPosition, fetchLeaderboard, initialData, page, countryFilter, seasonFilter, gameweekFilter]);

  const renderRankChange = (current: number, previous: number | null) => {
    if (!previous || current === previous) {
       const label = previous === current ? 'No rank change' : 'No previous rank available';
       return <span role="img" aria-label={label} title={label} className="text-[var(--text-muted)] font-bold text-lg select-none">-</span>;
    }
    const diff = previous - current;
    if (diff > 0) {
       return (
          <div role="img" className="animate-rank-up flex flex-col items-center justify-center" aria-label={`Up ${diff} places`} title={`Up ${diff} places`}>
             <svg className="w-4 h-4 text-emerald-500" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M14.707 12.707a1 1 0 01-1.414 0L10 9.414l-3.293 3.293a1 1 0 01-1.414-1.414l4-4a1 1 0 011.414 0l4 4a1 1 0 010 1.414z" clipRule="evenodd"></path></svg>
             <span className="text-emerald-500 text-[10px] font-bold font-mono">+{diff}</span>
          </div>
       );
    }
    return (
       <div role="img" className="animate-rank-down flex flex-col items-center justify-center" aria-label={`Down ${Math.abs(diff)} places`} title={`Down ${Math.abs(diff)} places`}>
          <svg className="w-4 h-4 text-rose-500" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd"></path></svg>
          <span className="text-rose-500 text-[10px] font-bold font-mono">-{Math.abs(diff)}</span>
       </div>
    );
  };

  const currentUserEntry = entries.find((entry) => entry.fantasy_teams?.user_id === currentUserId);
  const previousRank = currentUserEntry?.previous_rank;
  const rankChange = currentUserEntry && previousRank ? previousRank - currentUserEntry.rank : null;
  const nextRankEntry = currentUserEntry
    ? entries
        .filter((entry) => !entry.is_pinned && entry.rank < currentUserEntry.rank)
        .sort((left, right) => right.rank - left.rank)[0]
    : null;
  const pointsToNextRank = currentUserEntry && nextRankEntry
    ? Math.max(0, nextRankEntry.total_points - currentUserEntry.total_points)
    : null;
  const podiumEntries = page === 1
    ? entries.filter((entry) => !entry.is_pinned).slice(0, 3)
    : [];
  const podiumOrder = [podiumEntries[1], podiumEntries[0], podiumEntries[2]]
    .filter((entry): entry is LeaderboardEntry => entry !== undefined);

  return (
    <div className="max-w-7xl mx-auto px-4 py-12">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end mb-8 gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3 mb-2">
            <h1 className="text-3xl font-bold text-[var(--text-primary)] flex items-center gap-3">
              <Medal className="w-8 h-8 text-amber-400 shrink-0" />
              <span>Global Leaderboard</span>
            </h1>
            <DataFreshnessBadge page="leaderboard" />
          </div>
          <p className="text-[var(--text-secondary)]">See how your squad ranks against the world</p>
        </div>
        
        <div className="flex flex-col items-start gap-2 sm:items-end">
          <div className="relative rounded-lg border border-[var(--border)] bg-[var(--surface)]">
           <select 
              data-tour="leaderboard-filter"
              value={countryFilter}
              onChange={(e) => { setCountryFilter(e.target.value); setPage(1); }}
              className="w-full cursor-pointer appearance-none bg-transparent py-3 pl-4 pr-10 text-sm text-[var(--text-primary)] focus:outline-none"
           >
              {countries.map(c => (
                 <option key={c.code} value={c.code} className="bg-[var(--surface)] text-[var(--text-primary)]">
                    {c.name}
                 </option>
              ))}
           </select>
           <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-[var(--text-muted)]">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                 <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path>
              </svg>
           </div>
          </div>
           <button
             type="button"
             onClick={() => void fetchLeaderboard(true)}
             disabled={refreshing}
             className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-raised)] disabled:cursor-not-allowed disabled:opacity-50"
           >
             <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
             Refresh
           </button>
        </div>
      </div>
      <p className="-mt-5 mb-6 text-xs text-[var(--text-muted)]" aria-live="polite">
        Rankings last recalculated:{' '}
        {lastRecalculatedAt
          ? localizedRecalculationTime?.value === lastRecalculatedAt
            ? localizedRecalculationTime.label
            : lastRecalculatedAt
          : 'No completed recalculation recorded'}
        {' · '}Refreshes every minute when rankings are recent, every 5 minutes when stale, and pauses while this tab is hidden
      </p>

      {topGameweekScorer && (
        <div className="mb-6 flex items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-[var(--text-primary)]">
          <Star className="h-5 w-5 shrink-0 fill-amber-400 text-amber-400" aria-hidden="true" />
          <p>
            <span className="font-semibold text-amber-700 dark:text-amber-300">Top gameweek scorer:</span>{' '}
            {topGameweekScorer.manager} with {topGameweekScorer.points} points
          </p>
        </div>
      )}

      {error && (
        <div className="bg-red-900/50 border border-red-500/50 text-red-200 px-4 py-3 rounded-lg mb-8 text-sm">
          {error}
        </div>
      )}
      {managerLinkError && (
        <div role="alert" className="mb-8 rounded-lg border border-red-500/50 bg-red-900/50 px-4 py-3 text-sm text-red-200">
          {managerLinkError}
        </div>
      )}

      {!loading && podiumOrder.length > 0 && (
        <section aria-labelledby="leaderboard-podium-title" className="mb-6 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-xl sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-[var(--accent-primary)]">Season standings</p>
              <h2 id="leaderboard-podium-title" className="mt-1 text-xl font-bold text-[var(--text-primary)]">Top Managers</h2>
            </div>
            <Medal className="h-6 w-6 text-amber-500" aria-hidden="true" />
          </div>
          {/* Fade-in keyframes */}
          <style>{`
            @keyframes podium-in {
              from { opacity: 0; transform: translateY(12px); }
              to   { opacity: 1; transform: translateY(0); }
            }
          `}</style>
          <div className="flex flex-col gap-2">
            {/* Re-sort to display 1st, 2nd, 3rd top-to-bottom */}
            {[podiumEntries[0], podiumEntries[1], podiumEntries[2]]
              .filter((entry): entry is LeaderboardEntry => entry !== undefined)
              .map((entry, visualIndex) => {
                const profile = entry.fantasy_teams?.profiles;
                const managerName = profile?.display_name || profile?.username || 'Anonymous Manager';
                const teamName = entry.fantasy_teams?.name || 'Unknown Team';
                const podiumPlace = podiumEntries.indexOf(entry) + 1;
                const isFirst = podiumPlace === 1;
                const isSecond = podiumPlace === 2;
                const accent = isFirst ? '#f59e0b' : isSecond ? '#94a3b8' : '#b45309';
                const flag = getCountryFlag(profile?.country_code);
                const isDefending = isFirst && entry.previous_rank === 1;
                const animDelay = `${visualIndex * 80}ms`;
                const leftBorderWidth = isFirst ? '4px' : '3px';
                return (
                  <article
                    key={`podium-${entry.id}`}
                    onClick={() => void openManagerDetails(entry)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        void openManagerDetails(entry);
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    aria-label={`View ${managerName}'s manager details`}
                    className="flex items-center gap-4 rounded-xl border cursor-pointer px-4 py-3 transition-all hover:scale-[1.01] hover:shadow-lg"
                    style={{
                      borderColor: `color-mix(in srgb, ${accent} 35%, var(--border))`,
                      borderLeftColor: accent,
                      borderLeftWidth: leftBorderWidth,
                      background: `linear-gradient(100deg, color-mix(in srgb, ${accent} 12%, var(--surface-raised)), var(--surface))`,
                      boxShadow: isFirst ? `0 4px 20px color-mix(in srgb, ${accent} 15%, transparent)` : undefined,
                      animation: `podium-in 0.4s ease both`,
                      animationDelay: animDelay,
                    }}
                  >
                    {/* Rank badge */}
                    <div
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-black transition-transform"
                      style={{ color: isFirst ? '#451a03' : 'var(--text-primary)', backgroundColor: accent }}
                      aria-label={`Leaderboard podium place ${podiumPlace}; global rank ${entry.rank}`}
                    >
                      {isFirst ? <Crown className="h-4 w-4 animate-crown-shimmer" aria-hidden="true" /> : podiumPlace}
                    </div>

                    {/* Avatar */}
                    <div
                      className="h-10 w-10 shrink-0 overflow-hidden rounded-full bg-[var(--surface-raised)]"
                      style={{
                        border: `2px solid ${accent}`,
                        boxShadow: isFirst ? `0 0 0 3px color-mix(in srgb, ${accent} 25%, transparent)` : undefined,
                      }}
                    >
                      {profile?.avatar_url ? (
                        <Image
                          src={profile.avatar_url}
                          alt={`${managerName} avatar`}
                          width={40}
                          height={40}
                          priority
                          unoptimized={!canOptimizeImage(profile.avatar_url)}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="flex h-full items-center justify-center text-sm font-bold text-[var(--text-secondary)]">
                          {teamName.substring(0, 1).toUpperCase()}
                        </span>
                      )}
                    </div>

                    {/* Name / team info — grows to fill */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-bold text-[var(--text-primary)]">{teamName}</p>
                        {isDefending && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-amber-400">
                            <Crown className="h-2 w-2" aria-hidden="true" /> Defending
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                        {flag && <span className="mr-1" role="img" aria-label={profile?.country || 'Country'}>{flag}</span>}
                        {managerName}
                      </p>
                    </div>

                    {/* Points — right-aligned */}
                    <div className="shrink-0 text-right">
                      <p className="font-mono text-base font-black" style={{ color: accent }}>
                        {entry.total_points.toLocaleString('en-US')}
                        <span className="ml-0.5 text-[10px] font-semibold">pts</span>
                      </p>
                      <p className="text-[10px] text-[var(--text-muted)]">
                        GW: <span className="font-semibold text-[var(--text-secondary)]">{entry.gameweek_points ?? 0}</span>
                      </p>
                    </div>
                  </article>
                );
              })}
          </div>
        </section>
      )}

      {!loading && currentUserEntry && (
        <section aria-label="Your leaderboard position" className="mb-6 rounded-2xl border border-teal-500/40 bg-[var(--surface)] p-4 shadow-lg sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-500/15 text-sm font-black text-teal-700 ring-1 ring-teal-500/30 dark:text-teal-300">
                #{currentUserEntry.rank}
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-teal-700 dark:text-teal-300">Your global position</p>
                <p className="mt-0.5 text-sm font-semibold text-[var(--text-primary)]">
                  {currentUserEntry.fantasy_teams?.name || 'Your squad'}
                  {currentUserEntry.is_pinned && <span className="ml-2 text-xs font-normal text-[var(--text-muted)]">Pinned from another page</span>}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Rank change</p>
                <div className="mt-1 flex items-center gap-1.5">
                  {renderRankChange(currentUserEntry.rank, previousRank ?? null)}
                  <span className="text-xs font-semibold text-[var(--text-secondary)]">
                    {rankChange === null ? 'No previous rank' : rankChange > 0 ? `Up ${rankChange}` : rankChange < 0 ? `Down ${Math.abs(rankChange)}` : 'No change'}
                  </span>
                </div>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Total points</p>
                <p className="mt-1 font-mono text-lg font-bold text-amber-600 dark:text-amber-400">{currentUserEntry.total_points.toLocaleString('en-US')}</p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Gap to next rank</p>
                <p className="mt-1 font-mono text-lg font-bold text-[var(--text-primary)]">
                  {pointsToNextRank === null ? currentUserEntry.rank === 1 ? 'Top rank' : '—' : `${pointsToNextRank.toLocaleString('en-US')} pts`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => document.querySelector<HTMLElement>('[data-tour="leaderboard-you-row"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                className="rounded-lg border border-teal-500/40 bg-teal-500/10 px-3 py-2 text-xs font-semibold text-teal-700 transition hover:bg-teal-500/20 dark:text-teal-300"
              >
                Jump to my rank
              </button>
            </div>
          </div>
        </section>
      )}

      <div data-tour="leaderboard-table" className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-xl">
         <div data-testid="leaderboard-mobile-list" className="divide-y divide-[var(--border)] md:hidden">
            {loading ? (
               [1, 2, 3].map((row) => (
                  <div key={`leaderboard-mobile-skeleton-${row}`} className="animate-pulse p-4">
                     <div className="h-20 rounded-xl bg-[var(--surface-raised)]" />
                  </div>
               ))
            ) : entries.length === 0 ? (
               <p className="p-6 text-center text-sm text-[var(--text-muted)]">No rankings found for the selected criteria.</p>
            ) : entries.map((entry) => {
               const team = entry.fantasy_teams;
               const profile = team?.profiles;
               const isTopGameweekScorer = entry.id === topGameweekScorer?.id;
               const managerName = profile?.display_name || profile?.username || 'Anonymous Manager';
               const isCurrentUser = Boolean(currentUserId && team?.user_id === currentUserId);
               const countryFlag = getCountryFlag(profile?.country_code);
               return (
                  <article key={entry.id} data-testid="leaderboard-mobile-card" className="p-3">
                     <button
                        type="button"
                        onClick={() => void openManagerDetails(entry)}
                        aria-label={`View ${managerName}'s manager details`}
                        className={`w-full rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 ${
                           isCurrentUser
                              ? 'border-teal-500/40 bg-teal-500/10'
                              : isTopGameweekScorer
                                 ? 'border-amber-500/40 bg-amber-500/10'
                                 : 'border-[var(--border)] bg-[var(--surface-raised)]'
                        }`}
                     >
                        <div className="flex items-start gap-3">
                           <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                              entry.rank === 1 ? 'bg-yellow-500 text-yellow-950' :
                              entry.rank === 2 ? 'bg-slate-300 text-slate-800' :
                              entry.rank === 3 ? 'bg-amber-700 text-amber-100' :
                              isCurrentUser ? 'bg-teal-500/20 text-teal-700 dark:text-teal-300' :
                              'bg-[var(--surface-muted)] text-[var(--text-secondary)]'
                           }`}>
                              {entry.rank}
                           </span>
                           <span className="flex min-w-0 flex-1 items-center gap-3">
                              <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--border)] bg-[var(--surface)]">
                                 {profile?.avatar_url ? (
                                    <Image
                                       src={profile.avatar_url}
                                       alt=""
                                       width={40}
                                       height={40}
                                       unoptimized={!canOptimizeImage(profile.avatar_url)}
                                       className="h-full w-full object-cover"
                                    />
                                 ) : (
                                    <span className="font-bold text-[var(--text-secondary)]">
                                       {team?.name?.substring(0, 1).toUpperCase() || '?'}
                                    </span>
                                 )}
                              </span>
                              <span className="min-w-0 flex-1">
                                 <span className="flex flex-wrap items-center gap-1.5">
                                    <span className="truncate text-sm font-bold text-[var(--text-primary)]">{team?.name || 'Unknown Team'}</span>
                                    {isCurrentUser && <span className="rounded-full bg-teal-500/15 px-2 py-0.5 text-[9px] font-bold uppercase text-teal-700 dark:text-teal-300">You</span>}
                                    {entry.is_pinned && <span className="text-[9px] text-[var(--text-muted)]">Pinned</span>}
                                 </span>
                                 <span className="mt-1 block truncate text-xs text-[var(--text-secondary)]">
                                    {countryFlag && <span className="mr-1" role="img" aria-label={profile?.country || 'Country'}>{countryFlag}</span>}
                                    {managerName}
                                 </span>
                              </span>
                           </span>
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-2">
                           <span className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
                              <span className="block text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Gameweek points</span>
                              <span className={`mt-1 block font-mono text-lg font-bold ${isTopGameweekScorer ? 'text-amber-700 dark:text-amber-300' : 'text-[var(--text-secondary)]'}`}>
                                 {entry.gameweek_points || 0}
                              </span>
                           </span>
                           <span className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 text-right">
                              <span className="block text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Total points</span>
                              <span className={`mt-1 block font-mono text-lg font-bold ${isCurrentUser ? 'text-teal-700 dark:text-teal-300' : 'text-amber-700 dark:text-amber-400'}`}>
                                 {entry.total_points || 0}
                              </span>
                           </span>
                        </div>
                        <span className="mt-2 flex items-center gap-2 text-xs text-[var(--text-muted)]">
                           Rank change {renderRankChange(entry.rank, entry.previous_rank)}
                        </span>
                     </button>
                  </article>
               );
            })}
         </div>
         <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left border-collapse min-w-150">
               <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--surface-raised)] text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                     <th className="px-6 py-4 w-20 text-center">Rank</th>
                     <th className="px-2 py-4 w-16 text-center">Change</th>
                     <th className="px-6 py-4">Manager & Team</th>
                     <th className="px-6 py-4 text-right">GW Pts</th>
                     <th className="px-6 py-4 text-right text-amber-500">Total Pts</th>
                  </tr>
               </thead>
               <tbody className="divide-y divide-[var(--border)]">
                  {loading ? (
                     [1, 2, 3, 4, 5, 6].map((row) => (
                        <tr key={`ranking-skeleton-${row}`} className="animate-pulse">
                           <td className="px-6 py-4 text-center"><div className="mx-auto h-8 w-8 rounded-full bg-[var(--surface-muted)]" /></td>
                           <td className="px-2 py-4"><div className="mx-auto h-4 w-8 rounded bg-[var(--surface-muted)]" /></td>
                           <td className="px-6 py-4">
                              <div className="flex items-center gap-3">
                                 <div className="h-10 w-10 shrink-0 rounded-full border border-[var(--border)] bg-[var(--surface-muted)]" />
                                 <div className="space-y-2">
                                    <div className="h-4 w-36 max-w-[35vw] rounded bg-[var(--surface-muted)]" />
                                    <div className="h-3 w-24 rounded bg-[var(--surface-raised)]" />
                                 </div>
                              </div>
                           </td>
                           <td className="px-6 py-4"><div className="ml-auto h-4 w-12 rounded bg-[var(--surface-muted)]" /></td>
                           <td className="px-6 py-4"><div className="ml-auto h-5 w-16 rounded bg-[var(--surface-muted)]" /></td>
                        </tr>
                     ))
                  ) : entries.length === 0 ? (
                     <tr>
                        <td colSpan={5} className="px-6 py-12 text-center text-[var(--text-muted)]">
                           No rankings found for the selected criteria.
                        </td>
                     </tr>
                  ) : (
                     entries.map((entry, index) => {
                        const team = entry.fantasy_teams;
                        const profile = team?.profiles;
                        const isTop3 = entry.rank <= 3;
                        const isTopGameweekScorer = entry.id === topGameweekScorer?.id;
                        const managerName = profile?.display_name || profile?.username || 'Anonymous Manager';
                        const isCurrentUser = Boolean(currentUserId && team?.user_id === currentUserId);
                        const countryFlag = getCountryFlag(profile?.country_code);
                        const rowAnimDelay = index < 20 ? `${index * 50}ms` : undefined;
                        
                        return (
                           <tr
                              key={entry.id}
                              data-tour={isCurrentUser ? 'leaderboard-you-row' : undefined}
                              onClick={() => void openManagerDetails(entry)}
                              onKeyDown={(event) => {
                                 if (event.key === 'Enter' || event.key === ' ') {
                                    event.preventDefault();
                                    void openManagerDetails(entry);
                                 }
                              }}
                              tabIndex={0}
                              aria-label={`View ${managerName}'s manager details`}
                              style={{
                                 ...(isCurrentUser ? {
                                    backgroundColor: 'color-mix(in srgb, var(--accent-primary) 12%, var(--surface))',
                                    borderLeftColor: 'var(--accent-primary)',
                                 } : isTopGameweekScorer ? {
                                    backgroundColor: 'color-mix(in srgb, #f59e0b 10%, var(--surface))',
                                    borderLeftColor: '#f59e0b',
                                 } : {}),
                                 ...(rowAnimDelay ? { animationDelay: rowAnimDelay } : {}),
                              }}
                              className={`transition-colors group cursor-pointer animate-leaderboard-row ${
                                 isTopGameweekScorer
                                    ? 'border-l-4 hover:bg-[var(--surface-raised)]'
                                    : isCurrentUser
                                    ? 'border-l-4 hover:bg-[var(--surface-raised)]'
                                    : 'border-l-4 border-l-transparent odd:bg-[var(--surface)] even:bg-[var(--surface-raised)] hover:bg-[var(--surface-muted)]'
                              }`}
                              title="Click to view manager profile"
                           >
                              <td className="px-6 py-4 text-center">
                                 <span className={`inline-flex items-center justify-center w-8 h-8 rounded-full font-bold transition-transform group-hover:scale-105 ${
                                    entry.rank === 1 ? 'bg-yellow-500 text-yellow-950 shadow-[0_0_15px_rgba(234,179,8,0.5)]' :
                                    entry.rank === 2 ? 'bg-slate-300 text-slate-800 shadow-[0_0_10px_rgba(203,213,225,0.4)]' :
                                    entry.rank === 3 ? 'bg-amber-700 text-amber-100 shadow-[0_0_10px_rgba(180,83,9,0.4)]' :
                                    isCurrentUser ? 'text-teal-300 bg-teal-900/60 ring-1 ring-teal-500/40' :
                                    'text-[var(--text-secondary)] bg-[var(--surface-muted)]'
                                 }`}>
                                    {entry.rank}
                                 </span>
                              </td>
                              <td className="px-2 py-4">
                                 <div className="flex justify-center">
                                    {renderRankChange(entry.rank, entry.previous_rank)}
                                 </div>
                              </td>
                              <td className="px-6 py-4">
                                 <div className="flex items-center gap-3">
                                    <div className={`w-10 h-10 rounded-full bg-[var(--surface-raised)] overflow-hidden shrink-0 border ${isCurrentUser ? 'border-teal-500/70 ring-2 ring-teal-500/20' : isTop3 ? 'border-amber-500/50' : 'border-[var(--border)]'}`}>
                                       {profile?.avatar_url ? (
                                          <Image
                                            src={profile.avatar_url}
                                            alt={`${managerName} avatar`}
                                            width={40}
                                            height={40}
                                            unoptimized={!canOptimizeImage(profile.avatar_url)}
                                            className="w-full h-full object-cover"
                                          />
                                       ) : (
                                          <div className={`w-full h-full flex items-center justify-center font-bold ${isCurrentUser ? 'text-teal-700 dark:text-teal-300' : 'text-[var(--text-secondary)]'}`}>
                                             {team?.name?.substring(0, 1).toUpperCase() || '?'}
                                          </div>
                                       )}
                                    </div>
                                    <div>
                                       <div className="flex items-center gap-2">
                                          <span className={`font-bold transition-colors ${isCurrentUser ? 'text-teal-700 group-hover:text-teal-600 dark:text-teal-300 dark:group-hover:text-teal-200' : 'text-[var(--text-primary)] group-hover:text-amber-600 dark:group-hover:text-amber-400'}`}>{team?.name || 'Unknown Team'}</span>
                                          {isCurrentUser && (
                                             <span className="inline-flex items-center rounded-full border border-teal-500/30 bg-teal-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-300">
                                                You
                                             </span>
                                          )}
                                       </div>
                                       <div className="text-xs text-[var(--text-muted)] flex items-center gap-1.5 mt-0.5">
                                          {profile?.country && (
                                             <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-raised)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                                                {countryFlag && <span role="img" aria-label={profile.country}>{countryFlag}</span>}
                                                {profile.country}
                                             </span>
                                             )}
                                             <span className="text-[var(--text-secondary)]">{managerName}</span>
                                       </div>
                                    </div>
                                 </div>
                              </td>
                              <td className="px-6 py-4 text-right font-mono">
                                 <span className={`inline-flex items-center justify-end gap-1.5 font-medium ${isTopGameweekScorer ? 'text-amber-700 dark:text-amber-300' : isCurrentUser ? 'text-teal-700 dark:text-teal-200' : 'text-[var(--text-secondary)]'}`}>
                                    {isTopGameweekScorer && <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-label="Top gameweek scorer" />}
                                    {entry.gameweek_points || 0}
                                 </span>
                              </td>
                              <td className="px-6 py-4 text-right font-mono">
                                 <span className={`text-lg font-bold ${isCurrentUser ? 'text-teal-700 dark:text-teal-300' : 'text-amber-700 dark:text-amber-400'}`}>{entry.total_points || 0}</span>
                              </td>
                           </tr>
                        );
                     })
                  )}
               </tbody>
            </table>
         </div>
         
         {/* Pagination */}
         {!loading && entries.length > 0 && (
            <div className="flex flex-col gap-3 border-t border-[var(--border)] bg-[var(--surface-raised)] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
               <div className="text-sm text-[var(--text-secondary)]">
                  {entries.some((entry) => !entry.is_pinned)
                    ? `Showing top ${(page - 1) * 50 + 1} to ${(page - 1) * 50 + entries.filter((entry) => !entry.is_pinned).length}`
                    : 'No leaderboard entries on this page.'}
                  {entries.some((entry) => entry.is_pinned) && <span className="ml-2 text-teal-700 dark:text-teal-300">Your rank is pinned below.</span>}
               </div>
               <div className="flex justify-end gap-2">
                  <button 
                     onClick={() => setPage(p => Math.max(1, p - 1))}
                     disabled={page === 1}
                     className="leaderboard-pagination-button rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-muted)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                     Previous
                  </button>
                  <button 
                     onClick={() => setPage(p => p + 1)}
                     disabled={entries.length < 50}
                     className="leaderboard-pagination-button rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-muted)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                     Next
                  </button>
               </div>
            </div>
         )}
      </div>

      {/* Manager Details Modal */}
      {selectedUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={closeManagerDetails}
        >
          <div
            ref={managerDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="leaderboard-manager-title"
            tabIndex={-1}
            className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl no-scrollbar"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="border-b border-[var(--border)] pb-5">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-full bg-[var(--surface-muted)] border-2 border-amber-500/50 flex items-center justify-center overflow-hidden shrink-0 shadow-md">
                  {(managerDetails?.manager.avatarUrl || selectedUser.avatarUrl) ? (
                    <Image
                      src={(managerDetails?.manager.avatarUrl || selectedUser.avatarUrl)!}
                      alt={selectedUser.manager}
                      width={56}
                      height={56}
                      unoptimized={!canOptimizeImage(managerDetails?.manager.avatarUrl || selectedUser.avatarUrl || '')}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="text-xl font-bold text-amber-600 dark:text-amber-400">
                      {(selectedUser.displayName || selectedUser.username || selectedUser.manager).substring(0, 2).toUpperCase()}
                    </span>
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 id="leaderboard-manager-title" className="text-2xl font-bold text-[var(--text-primary)]">{selectedUser.manager}</h2>
                    {(managerDetails?.manager.globalRank ?? selectedUser.rank) && (
                      <span className="rounded bg-amber-500/20 px-2 py-0.5 text-xs font-bold text-amber-700 dark:text-amber-300 border border-amber-500/40">
                        Rank #{managerDetails?.manager.globalRank ?? selectedUser.rank}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    @{selectedUser.username || selectedUser.manager.toLowerCase().replace(/\s+/g, '_')}
                    {(managerDetails?.manager.teamName || selectedUser.teamName) && (
                      <span className="text-[var(--text-secondary)] ml-1.5">• {managerDetails?.manager.teamName || selectedUser.teamName}</span>
                    )}
                  </p>
                  {(managerDetails?.manager.country || selectedUser.country) && (
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      {managerDetails?.manager.country || selectedUser.country}
                      {managerDetails?.manager.memberSince && (
                        <span> · Member since {new Date(managerDetails.manager.memberSince).toLocaleDateString()}</span>
                      )}
                    </p>
                  )}
                </div>
              </div>

              {(managerDetails?.manager.bio || selectedUser.bio) && (
                <p className="leaderboard-manager-bio mt-4 text-sm text-[var(--text-secondary)] bg-[var(--surface-raised)] border border-[var(--border)] rounded-lg p-3 italic">
                  &quot;{managerDetails?.manager.bio || selectedUser.bio}&quot;
                </p>
              )}
            </div>

            <div className="my-6">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-3">Global Standing & Performance</h3>
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-4 text-center">
                  <div className="leaderboard-modal-label text-xs text-[var(--text-muted)] uppercase tracking-wider">Total Points</div>
                  <div className="leaderboard-total-points text-2xl font-mono font-bold text-amber-600 dark:text-amber-400 mt-1">{managerDetails?.manager.totalPoints ?? selectedUser.points} <span className="text-sm font-sans text-amber-700 dark:text-amber-300">pts</span></div>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-4 text-center">
                  <div className="leaderboard-modal-label text-xs text-[var(--text-muted)] uppercase tracking-wider">Gameweek</div>
                  <div className="leaderboard-gameweek-points text-2xl font-mono font-bold text-[var(--text-primary)] mt-1">{managerDetails?.manager.gameweekPoints ?? selectedUser.gwPoints ?? 0} <span className="leaderboard-points-label text-sm font-sans text-[var(--text-muted)]">pts</span></div>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-4 text-center">
                  <div className="leaderboard-modal-label text-xs text-[var(--text-muted)] uppercase tracking-wider">Global Rank</div>
                  <div className="leaderboard-global-rank text-2xl font-mono font-bold text-[var(--text-primary)] mt-1">#{managerDetails?.manager.globalRank ?? selectedUser.rank ?? '-'}</div>
                </div>
              </div>
            </div>

            {managerDetailsLoading && (
              <p className="py-6 text-center text-sm text-[var(--text-muted)]" role="status">Loading squad and gameweek history…</p>
            )}
            {managerDetailsError && (
              <div className="mb-5 rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-800 dark:text-red-200" role="alert">
                <p>{managerDetailsError}</p>
                <button
                  type="button"
                  onClick={() => void loadManagerDetails(selectedUser.fantasySeasonId)}
                  className="mt-3 rounded-md border border-red-400/40 px-3 py-1.5 font-semibold hover:bg-red-500/10"
                >
                  Retry
                </button>
              </div>
            )}

            {managerDetails && (
              <div className="space-y-6">
                <section>
                  <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">Current Squad ({managerDetails.squad.length})</h3>
                  {managerDetails.squad.length === 0 ? (
                    <p className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-4 text-sm text-[var(--text-muted)]">No active squad players found.</p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {managerDetails.squad.map((player) => (
                        <div key={player.id} className="flex min-w-0 items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-3">
                          {player.profileImageUrl ? (
                            <Image
                              src={player.profileImageUrl}
                              alt=""
                              width={36}
                              height={36}
                              unoptimized={!canOptimizeImage(player.profileImageUrl)}
                              className="h-9 w-9 shrink-0 rounded-full object-cover"
                            />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface-muted)] text-xs font-bold text-[var(--text-secondary)]">
                              {player.name.slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[var(--text-primary)]">{player.name}</p>
                            <p className="truncate text-xs text-[var(--text-secondary)]">{player.role}{player.team ? ` · ${player.team}` : ''}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section>
                  <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">Recent Gameweeks</h3>
                  {managerDetails.recentGameweeks.length === 0 ? (
                    <p className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-4 text-sm text-[var(--text-muted)]">No gameweek results available.</p>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {managerDetails.recentGameweeks.map((gameweek, index) => (
                        <div key={`${gameweek.gameweekNumber ?? 'week'}-${index}`} className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-3">
                          <p className="text-xs text-[var(--text-secondary)]">Gameweek {gameweek.gameweekNumber ?? '—'}</p>
                          <p className="mt-1 font-mono text-lg font-bold text-amber-500 dark:text-amber-300">{gameweek.points} <span className="text-xs font-sans font-medium text-[var(--text-muted)]">pts</span></p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            <div className="flex justify-end border-t border-[var(--border)] pt-4">
              <button
                type="button"
                onClick={closeManagerDetails}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-5 py-2 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-muted)] transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
