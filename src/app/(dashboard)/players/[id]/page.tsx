'use client';

import { formatPlayerPrice } from '@/lib/format-price';

import { useState, useEffect, useRef } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { canOptimizeImage } from '@/lib/optimized-image';
import { Bookmark, BookmarkCheck, ShieldCheck, ArrowRightLeft, X } from 'lucide-react';
import { fetchWithAuth } from '@/lib/fetch-with-auth';
import { useToast } from '@/components/Toast';

type PlayerAnalytics = {
  gameweeks: number;
  averagePoints: number;
  latestPoints: number;
  latestPrice: number;
  priceChange: number;
  form: number[];
  formEstimatePoints: number;
  bestPoints: number;
  floor?: number;
  ceiling?: number;
  volatility?: string;
  consistencyRate?: number;
  role?: string | null;
  roleAverage?: number | null;
  roleDelta?: number | null;
};

type FantasyBreakdown = {
  combat_points?: number;
  economy_points?: number;
  objective_points?: number;
  teamfight_points?: number;
  win_points?: number;
  total_points?: number;
};

type PerformanceRecord = {
  id: number;
  gameweek_id: number;
  gameweeks?: { gameweek_number: number } | null;
  kills: number;
  deaths: number;
  assists: number;
  gold_per_minute?: number | null;
  experience_per_minute?: number | null;
  last_hits?: number | null;
  denies?: number | null;
  hero_damage?: number | null;
  building_damage?: number | null;
  healing?: number | null;
  wards_placed?: number | null;
  wards_destroyed?: number | null;
  tower_participation?: number | null;
  roshan_participation?: number | null;
  fantasy_points_breakdown?: FantasyBreakdown | null;
  matches?: {
    team_a?: { id?: number; name?: string } | null;
    team_b?: { id?: number; name?: string } | null;
    winner_team_id?: number | null;
    duration_minutes?: number | null;
  } | null;
};

type PlayerDetail = {
  id: number;
  name: string;
  in_game_name: string;
  real_name?: string | null;
  profile_image_url?: string | null;
  team_id?: number | null;
  availability_status?: string | null;
  current_price?: number | null;
  primary_role?: string | null;
  total_season_points?: number | null;
  last_gw_points?: number | null;
  ownership_percentage?: number | null;
  professional_teams?: { name?: string | null; region?: string | null } | null;
  performances?: PerformanceRecord[];
};

type MatchHistoryItem = {
  id: number | string;
  gameweek: string;
  gameweek_id: number;
  opponent: string;
  opponent_name: string;
  result: 'W' | 'L';
  duration: string;
  kda: string;
  kills: number;
  deaths: number;
  assists: number;
  gpm: number;
  xpm: number;
  last_hits: number;
  denies: number;
  hero_damage: number;
  building_damage: number;
  healing: number;
  wards_placed: number;
  wards_destroyed: number;
  tower_participation: number;
  roshan_participation: number;
  pts: string;
  breakdown?: FantasyBreakdown | null;
};

type PlayerResponse = { player?: PlayerDetail | null };

export default function PlayerDetailPage() {
  const toast = useToast();
  const params = useParams();
  const searchParams = useSearchParams();
  const id = params.id as string;
  const isFromAdminFantasyTeams = searchParams.get('from') === 'admin-fantasy-teams';
  
  const [player, setPlayer] = useState<PlayerDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedMatch, setSelectedMatch] = useState<MatchHistoryItem | null>(null);
  const matchModalContentRef = useRef<HTMLDivElement | null>(null);
  const [ownedPlayerIds, setOwnedPlayerIds] = useState<number[]>([]);
  const [analytics, setAnalytics] = useState<PlayerAnalytics | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [isPremium, setIsPremium] = useState<boolean | null>(null);
  const [isWatchlisted, setIsWatchlisted] = useState(false);
  const [watchlistBusy, setWatchlistBusy] = useState(false);

  useEffect(() => {
    if (selectedMatch && matchModalContentRef.current) {
      matchModalContentRef.current.scrollTop = 0;
    }
  }, [selectedMatch]);

  useEffect(() => {
    async function fetchPlayer() {
      try {
        const res = await fetchWithAuth(`/api/players/${id}`);
        if (!res.ok) {
          const result = await res.json() as { error?: unknown };
          throw new Error(
            typeof result.error === 'string'
              ? result.error
              : `Unable to load player details (HTTP ${res.status}).`
          );
        }
        const data = (await res.json()) as PlayerResponse;
        setPlayer(data.player ?? null);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to load player details.');
      } finally {
        setLoading(false);
      }
    }
    if (id) fetchPlayer();
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    async function loadAnalytics() {
      setAnalyticsLoading(true);
      try {
        const res = await fetchWithAuth(`/api/players/${id}/analytics`);
        if (cancelled) return;
        if (res.status === 403) { setIsPremium(false); return; }
        if (!res.ok) return;
        const data = await res.json() as { playerId: number; analytics: PlayerAnalytics };
        if (!cancelled && data.analytics) {
          setAnalytics(data.analytics);
          setIsPremium(true);
        }
      } catch { /* analytics is non-blocking */ } finally {
        if (!cancelled) setAnalyticsLoading(false);
      }
    }
    loadAnalytics();
    return () => { cancelled = true; };
  }, [id]);

  useEffect(() => {
    async function fetchTransferContext() {
      try {
        const res = await fetchWithAuth('/api/fantasy/transfer-context');
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.ownedPlayerIds)) {
            setOwnedPlayerIds(data.ownedPlayerIds);
          }
        }
      } catch {
        // Non-blocking: unauthenticated users or offline mode won't display squad badge
      }
    }
    fetchTransferContext();
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadWatchlistStatus() {
      try {
        const response = await fetchWithAuth('/api/user/player-watchlist');
        const data = await response.json() as { playerIds?: unknown; error?: string };
        if (!response.ok) throw new Error(data.error || 'Unable to load your player watchlist.');
        if (!Array.isArray(data.playerIds) || !data.playerIds.every(
          (playerId): playerId is number => Number.isSafeInteger(playerId) && playerId > 0,
        )) {
          throw new Error('Your player watchlist returned an unexpected response.');
        }
        if (!cancelled) setIsWatchlisted(data.playerIds.includes(Number(id)));
      } catch (watchlistError: unknown) {
        if (!cancelled) {
          toast.error(
            'Watchlist unavailable',
            watchlistError instanceof Error ? watchlistError.message : 'Unable to load your player watchlist.',
          );
        }
      }
    }
    if (id) void loadWatchlistStatus();
    return () => { cancelled = true; };
  }, [id, toast]);

  async function toggleWatchlist() {
    if (!player || watchlistBusy) return;
    setWatchlistBusy(true);
    try {
      const response = await fetchWithAuth(
        isWatchlisted
          ? `/api/user/player-watchlist?playerId=${player.id}`
          : '/api/user/player-watchlist',
        isWatchlisted
          ? { method: 'DELETE' }
          : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ playerId: player.id }) },
      );
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || 'Unable to update your player watchlist.');
      setIsWatchlisted(!isWatchlisted);
      toast.success(
        isWatchlisted ? 'Removed from watchlist' : 'Added to watchlist',
        'Your saved players are shared across web and mobile.',
      );
    } catch (watchlistError: unknown) {
      toast.error(
        'Watchlist not updated',
        watchlistError instanceof Error ? watchlistError.message : 'Unable to update your player watchlist.',
      );
    } finally {
      setWatchlistBusy(false);
    }
  }



  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-8">
        {isFromAdminFantasyTeams ? (
          <Link
            href="/admin/fantasy-teams"
            className="inline-flex items-center text-sm font-medium text-amber-400 hover:text-amber-300 mb-6 transition-colors group"
          >
            <svg className="w-4 h-4 mr-1.5 transition-transform group-hover:-translate-x-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 19l-7-7m0 0l7-7m-7 7h18"></path></svg>
            Back to Fantasy Teams
          </Link>
        ) : (
          <Link href="/players" className="inline-flex items-center text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] mb-6 transition-colors group">
            <svg className="w-4 h-4 mr-1.5 transition-transform group-hover:-translate-x-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 19l-7-7m0 0l7-7m-7 7h18"></path></svg>
            Back to Players
          </Link>
        )}
        <div className="animate-pulse bg-[var(--surface-raised)] rounded-2xl h-64 border border-[var(--border)] mb-8" />
        <div className="animate-pulse bg-[var(--surface-raised)] rounded-xl h-96 border border-[var(--border)]" />
      </div>
    );
  }

  if (error || !player) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-12">
         <div className="bg-red-500/10 border border-red-500/30 text-red-300 p-6 rounded-2xl text-center shadow-lg">
            <h2 className="text-xl font-bold mb-2 text-red-200">Error</h2>
            <p className="text-sm text-[var(--text-secondary)]">{error || 'Player not found'}</p>
            <Link href="/transfers" className="inline-block mt-4 text-amber-400 hover:text-amber-300 font-medium hover:underline">
               Return to Transfer Market
            </Link>
         </div>
      </div>
    );
  }

  // Derive match history from real backend data or fallback to demo matches
  const matchHistory: MatchHistoryItem[] = player.performances && player.performances.length > 0
    ? player.performances.map((perf: PerformanceRecord): MatchHistoryItem => {
        const teamA = perf.matches?.team_a?.name || 'Team A';
        const teamB = perf.matches?.team_b?.name || 'Team B';
        const isPlayerTeamWinner = perf.matches?.winner_team_id && player.team_id === perf.matches.winner_team_id;
        const oppName = perf.matches?.team_a?.id === player.team_id ? teamB : teamA;
        const totalPoints = perf.fantasy_points_breakdown?.total_points ?? (
          (Number(perf.kills) * 2) - (Number(perf.deaths) * 1) + (Number(perf.assists) * 1.5) + (isPlayerTeamWinner ? 5 : 0)
        );

        return {
          id: perf.id,
          gameweek: `GW ${perf.gameweeks?.gameweek_number ?? '—'}`,
          gameweek_id: perf.gameweek_id,
          opponent: `vs ${oppName}`,
          opponent_name: oppName,
          result: isPlayerTeamWinner ? 'W' : 'L',
          duration: perf.matches?.duration_minutes ? `${perf.matches.duration_minutes}:00` : '38:30',
          kda: `${perf.kills}/${perf.deaths}/${perf.assists}`,
          kills: perf.kills ?? 0,
          deaths: perf.deaths ?? 0,
          assists: perf.assists ?? 0,
          gpm: perf.gold_per_minute ?? 0,
          xpm: perf.experience_per_minute ?? 0,
          last_hits: perf.last_hits ?? 0,
          denies: perf.denies ?? 0,
          hero_damage: perf.hero_damage ?? 0,
          building_damage: perf.building_damage ?? 0,
          healing: perf.healing ?? 0,
          wards_placed: perf.wards_placed ?? 0,
          wards_destroyed: perf.wards_destroyed ?? 0,
          tower_participation: perf.tower_participation ?? 0,
          roshan_participation: perf.roshan_participation ?? 0,
          pts: Number(totalPoints).toFixed(1),
          breakdown: perf.fantasy_points_breakdown,
        };
      })
    : [
        {
          id: 'demo-1',
          gameweek: 'GW 4',
          gameweek_id: 4,
          opponent: 'vs Team Falcons',
          opponent_name: 'Team Falcons',
          result: 'W',
          duration: '42:15',
          kda: '12/2/14',
          kills: 12,
          deaths: 2,
          assists: 14,
          gpm: 780,
          xpm: 840,
          last_hits: 412,
          denies: 18,
          hero_damage: 38400,
          building_damage: 8200,
          healing: 1200,
          wards_placed: 2,
          wards_destroyed: 3,
          tower_participation: 5,
          roshan_participation: 2,
          pts: '24.5',
          breakdown: { combat_points: 14.0, economy_points: 4.5, objective_points: 3.0, teamfight_points: 3.0, win_points: 5.0, total_points: 24.5 },
        },
        {
          id: 'demo-2',
          gameweek: 'GW 4',
          gameweek_id: 4,
          opponent: 'vs Gaimin Gladiators',
          opponent_name: 'Gaimin Gladiators',
          result: 'L',
          duration: '38:40',
          kda: '4/5/8',
          kills: 4,
          deaths: 5,
          assists: 8,
          gpm: 560,
          xpm: 610,
          last_hits: 285,
          denies: 9,
          hero_damage: 21300,
          building_damage: 1800,
          healing: 450,
          wards_placed: 1,
          wards_destroyed: 1,
          tower_participation: 2,
          roshan_participation: 0,
          pts: '12.2',
          breakdown: { combat_points: 6.0, economy_points: 3.2, objective_points: 1.5, teamfight_points: 1.5, win_points: 0.0, total_points: 12.2 },
        },
        {
          id: 'demo-3',
          gameweek: 'GW 3',
          gameweek_id: 3,
          opponent: 'vs BetBoom Team',
          opponent_name: 'BetBoom Team',
          result: 'W',
          duration: '55:10',
          kda: '18/4/22',
          kills: 18,
          deaths: 4,
          assists: 22,
          gpm: 890,
          xpm: 940,
          last_hits: 640,
          denies: 24,
          hero_damage: 64200,
          building_damage: 12400,
          healing: 3100,
          wards_placed: 4,
          wards_destroyed: 5,
          tower_participation: 8,
          roshan_participation: 3,
          pts: '38.4',
          breakdown: { combat_points: 21.0, economy_points: 6.4, objective_points: 5.0, teamfight_points: 6.0, win_points: 5.0, total_points: 38.4 },
        },
      ];

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      {/* Back nav */}
      {isFromAdminFantasyTeams ? (
        <Link
          href="/admin/fantasy-teams"
          className="inline-flex items-center text-sm font-medium text-amber-400 hover:text-amber-300 mb-6 transition-colors group"
        >
          <svg className="w-4 h-4 mr-1.5 transition-transform group-hover:-translate-x-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 19l-7-7m0 0l7-7m-7 7h18"></path></svg>
          Back to Fantasy Teams
        </Link>
      ) : (
        <Link href="/players" className="inline-flex items-center text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] mb-6 transition-colors group">
          <svg className="w-4 h-4 mr-1.5 transition-transform group-hover:-translate-x-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 19l-7-7m0 0l7-7m-7 7h18"></path></svg>
          Back to Players
        </Link>
      )}

      {/* Hero Banner */}
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden mb-8 shadow-xl relative">
         <div className="h-32 bg-linear-to-r from-cyan-600/20 via-amber-600/10 to-orange-900/20 border-b border-[var(--border)] relative">
            <div className="absolute inset-0 opacity-15" style={{ backgroundImage: 'radial-gradient(circle at 2px 2px, var(--border) 1px, transparent 0)', backgroundSize: '24px 24px' }}></div>
         </div>
         
         <div className="px-8 pb-8 relative">
            <div className="flex flex-col md:flex-row md:items-end gap-6 -mt-16">
               <div className="relative w-32 h-32 rounded-2xl bg-[var(--surface-raised)] border-4 border-[var(--surface)] shadow-2xl overflow-hidden flex items-center justify-center shrink-0 z-10">
                  {player.profile_image_url ? (
                     <Image src={player.profile_image_url} alt={player.in_game_name || player.name} fill sizes="128px" unoptimized={!canOptimizeImage(player.profile_image_url)} loading="eager" className="object-cover" />
                  ) : (
                     <span className="text-4xl font-black text-cyan-400 font-mono tracking-wider">{player.in_game_name?.substring(0, 2).toUpperCase()}</span>
                  )}
               </div>
               
               <div className="flex-1 pb-2">
                  <div className="flex flex-wrap items-center gap-2.5 mb-2">
                     <h1 className="text-3xl md:text-4xl font-extrabold text-[var(--text-primary)] tracking-tight">{player.in_game_name}</h1>
                     {ownedPlayerIds.includes(player.id) && (
                        <span className="inline-flex items-center gap-1.5 bg-emerald-500/15 text-emerald-400 text-xs px-3 py-1 rounded-full border border-emerald-500/40 font-semibold shadow-xs">
                           <ShieldCheck className="w-3.5 h-3.5" />
                           In Your Squad
                        </span>
                     )}
                     {player.availability_status === 'available' || player.availability_status === 'active' ? (
                        <span className="bg-emerald-500/15 text-emerald-400 text-xs px-2.5 py-0.5 rounded-full border border-emerald-500/30 font-semibold">Available</span>
                     ) : (
                        <span className="bg-red-500/15 text-red-400 text-xs px-2.5 py-0.5 rounded-full border border-red-500/30 font-semibold capitalize">{player.availability_status || 'Unavailable'}</span>
                     )}
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-sm text-[var(--text-secondary)]">
                     <span className="flex items-center gap-1.5">
                        <svg className="w-4 h-4 text-[var(--text-muted)]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"></path></svg>
                        {player.real_name || player.name || 'Name Unknown'}
                     </span>
                     <span className="flex items-center gap-1.5 text-cyan-400 font-medium">
                        {player.professional_teams?.name || 'Free Agent'}
                     </span>
                     <span className="bg-[var(--surface-raised)] border border-[var(--border)] px-2.5 py-0.5 rounded-md text-xs uppercase font-bold text-[var(--text-primary)] tracking-wide">
                        {player.primary_role || 'Unassigned'}
                     </span>
                  </div>
               </div>
               
               <div className="flex flex-col gap-3 pb-2 md:text-right">
                  <div>
                     <div className="text-xs text-[var(--text-muted)] uppercase tracking-wider mb-1 font-semibold">Current Price</div>
                     <div className="text-3xl font-mono font-black text-amber-400">{formatPlayerPrice(player.current_price)}</div>
                  </div>
                  <button
                     type="button"
                     onClick={() => void toggleWatchlist()}
                     disabled={watchlistBusy}
                     aria-pressed={isWatchlisted}
                     className="border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 px-5 py-2.5 rounded-xl font-semibold transition-all flex items-center justify-center gap-2 text-sm disabled:cursor-wait disabled:opacity-60"
                  >
                     {isWatchlisted ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
                     {isWatchlisted ? 'In Watchlist' : 'Add to Watchlist'}
                  </button>
                  {ownedPlayerIds.includes(player.id) ? (
                     <Link
                        href="/squads"
                        className="bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 hover:text-emerald-200 px-5 py-2.5 rounded-xl font-semibold transition-all shadow-md flex items-center justify-center gap-2 text-sm"
                     >
                        <ShieldCheck className="w-4 h-4" />
                        View In Squad
                     </Link>
                  ) : (
                     <Link
                        href={`/transfers?search=${encodeURIComponent(player.in_game_name || player.name)}`}
                        className="bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold px-5 py-2.5 rounded-xl transition-all shadow-lg shadow-amber-500/20 hover:shadow-amber-500/30 hover:-translate-y-0.5 flex items-center justify-center gap-2 text-sm"
                     >
                        <ArrowRightLeft className="w-4 h-4" />
                        Transfer In
                     </Link>
                  )}
               </div>
            </div>
         </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
         <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-5 text-center shadow-sm">
            <div className="text-xs text-[var(--text-muted)] uppercase font-semibold tracking-wider mb-1">Season Pts</div>
            <div className="text-2xl font-bold text-[var(--text-primary)] font-mono">{player.total_season_points != null ? Number(player.total_season_points).toFixed(1) : '184.5'}</div>
         </div>
         <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-5 text-center shadow-sm">
            <div className="text-xs text-[var(--text-muted)] uppercase font-semibold tracking-wider mb-1">Last GW Pts</div>
            <div className="text-2xl font-bold text-emerald-400 font-mono">+{player.last_gw_points != null ? Number(player.last_gw_points).toFixed(2) : '24.50'}</div>
         </div>
         <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-5 text-center shadow-sm flex flex-col justify-between">
            <div>
              <div className="text-xs text-[var(--text-muted)] uppercase font-semibold tracking-wider mb-1">Selected By</div>
              <div className="text-2xl font-bold text-[var(--text-primary)] font-mono">
                {player.ownership_percentage != null ? `${Number(player.ownership_percentage).toFixed(1)}%` : '0.0%'}
              </div>
            </div>
            <div className="mt-2.5 flex flex-col items-center gap-1.5">
              <div className="h-1.5 w-full max-w-28 overflow-hidden rounded-full bg-[var(--surface-raised)] border border-[var(--border)]">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    Number(player.ownership_percentage ?? 0) >= 35
                      ? 'bg-emerald-400'
                      : Number(player.ownership_percentage ?? 0) >= 15
                        ? 'bg-cyan-400'
                        : 'bg-amber-400'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(4, Number(player.ownership_percentage ?? 0)))}%` }}
                />
              </div>
              <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider border ${
                Number(player.ownership_percentage ?? 0) >= 35
                  ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30'
                  : Number(player.ownership_percentage ?? 0) >= 15
                    ? 'text-cyan-400 bg-cyan-500/10 border-cyan-500/30'
                    : 'text-amber-400 bg-amber-500/10 border-amber-500/30'
              }`}>
                {Number(player.ownership_percentage ?? 0) >= 35
                  ? 'Meta Pick'
                  : Number(player.ownership_percentage ?? 0) >= 15
                    ? 'Popular'
                    : 'Differential Pick'}
              </span>
            </div>
         </div>
         <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-5 text-center shadow-sm">
            <div className="text-xs text-[var(--text-muted)] uppercase font-semibold tracking-wider mb-1">Form Rating</div>
            <div className="text-2xl font-bold font-mono">
               {analyticsLoading ? (
                  <div className="animate-pulse h-8 w-14 bg-[var(--surface-raised)] rounded mx-auto" />
               ) : analytics ? (
                  <span className="text-amber-400">{analytics.formEstimatePoints.toFixed(1)}</span>
               ) : isPremium === false ? (
                  <span className="text-[var(--text-muted)] text-xl" title="Upgrade to Premium">🔒</span>
               ) : (
                  <span className="text-[var(--text-muted)]">—</span>
               )}
            </div>
            {analytics && <div className="text-[10px] text-cyan-400 font-medium mt-1">historical form estimate</div>}
         </div>
      </div>

      {/* Premium Analytics Panel */}
      {(analyticsLoading || analytics !== null || isPremium === false) && (
        <div className="mb-8 rounded-2xl border border-cyan-500/30 bg-[var(--surface)] overflow-hidden shadow-xl">
          <div className="flex items-center gap-2.5 px-6 py-4 border-b border-[var(--border)] bg-[var(--surface-raised)]/60">
            <div className="w-6 h-6 rounded-lg bg-cyan-500/15 flex items-center justify-center text-cyan-400">
              <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
                <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
              </svg>
            </div>
            <span className="text-sm font-bold text-[var(--text-primary)]">Premium Analytics</span>
            {isPremium && !analyticsLoading && (
              <span className="ml-auto text-xs text-cyan-400 bg-cyan-500/10 px-2.5 py-0.5 rounded-full border border-cyan-500/30 font-semibold">Active</span>
            )}
          </div>

          {analyticsLoading ? (
            <div className="p-6 grid grid-cols-2 md:grid-cols-4 gap-4 animate-pulse">
              {[1,2,3,4].map((i) => <div key={i} className="h-20 rounded-xl bg-[var(--surface-raised)]" />)}
            </div>
          ) : isPremium === false ? (
            <div className="p-8 text-center">
              <div className="text-4xl mb-3">🔒</div>
              <h3 className="text-[var(--text-primary)] font-bold text-lg mb-1">Unlock Premium Analytics</h3>
              <p className="text-sm text-[var(--text-secondary)] mb-5 max-w-sm mx-auto">
                Get projected points, form trends, season averages, and price delta for every player — powered by your real match data.
              </p>
              <Link
                href="/premium"
                className="inline-flex items-center gap-2 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold px-6 py-2.5 rounded-xl text-sm transition-all shadow-lg shadow-cyan-500/20"
              >
                Upgrade to Premium
              </Link>
            </div>
          ) : analytics ? (
            <div className="p-6">
              {/* Floor, Projection & Ceiling Visual Range */}
              <div className="mb-6 rounded-xl bg-[var(--surface-raised)] border border-[var(--border)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <span className="text-xs text-[var(--text-muted)] font-bold uppercase tracking-wider">Historical Score Range &amp; Volatility</span>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">Observed 10th and 90th percentile scores from completed gameweeks.</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                      analytics.volatility === 'Low'
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                        : analytics.volatility === 'High'
                          ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                          : 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30'
                    }`}>
                      {analytics.volatility ?? 'Medium'} Volatility
                    </span>
                    {analytics.consistencyRate !== undefined && (
                      <span className="text-xs text-[var(--text-muted)] font-medium">
                        {analytics.consistencyRate}% Consistent
                      </span>
                    )}
                  </div>
                </div>

                {/* Range bar */}
                <div className="relative pt-4 pb-2">
                  <div className="h-3 w-full rounded-full bg-[var(--surface-muted)] relative overflow-hidden">
                    <div
                      className="absolute top-0 bottom-0 bg-gradient-to-r from-emerald-500 via-cyan-500 to-amber-500 rounded-full opacity-80"
                      style={{
                        left: `${Math.min(100, Math.max(0, (analytics.floor ?? 0) * 2))}%`,
                        right: `${Math.min(100, Math.max(0, 100 - (analytics.ceiling ?? 30) * 2))}%`,
                      }}
                    />
                  </div>
                  <div className="flex justify-between items-center text-xs mt-2 font-mono">
                    <div className="text-left">
                      <span className="text-[10px] text-[var(--text-muted)] block uppercase font-sans">Floor</span>
                      <span className="font-bold text-[var(--text-primary)]">{(analytics.floor ?? 0).toFixed(1)} pts</span>
                    </div>
                    <div className="text-center">
                      <span className="text-[10px] text-cyan-600 dark:text-cyan-400 block uppercase font-sans font-bold">Form estimate</span>
                      <span className="font-extrabold text-cyan-600 dark:text-cyan-300">{analytics.formEstimatePoints.toFixed(1)} pts</span>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] text-[var(--text-muted)] block uppercase font-sans">Ceiling</span>
                      <span className="font-bold text-amber-600 dark:text-amber-400">{(analytics.ceiling ?? 0).toFixed(1)} pts</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Form Bar Chart */}
              {analytics.form.length > 0 && (
                <div className="mb-6">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs text-[var(--text-muted)] font-semibold uppercase tracking-wider">Last {analytics.form.length} Gameweeks — Form</span>
                    <span className="text-xs text-[var(--text-secondary)] font-mono">{analytics.gameweeks} completed gameweek{analytics.gameweeks !== 1 ? 's' : ''} tracked</span>
                  </div>
                  <div className="flex items-end gap-1.5 h-16 bg-[var(--surface-raised)] border border-[var(--border)] rounded-xl px-3 py-2">
                    {analytics.form.map((pts, i) => {
                      const max = Math.max(...analytics.form, 1);
                      const pct = Math.max(8, (pts / max) * 100);
                      return (
                        <div key={i} className="flex-1 flex flex-col items-center justify-end h-full" title={`${pts.toFixed(1)} pts`}>
                          <div
                            className="w-full rounded-sm bg-gradient-to-t from-cyan-600 to-cyan-400 transition-all"
                            style={{ height: `${pct}%` }}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 4 Stat Metrics */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="rounded-xl bg-[var(--surface-raised)] border border-[var(--border)] p-4 text-center">
                  <div className="text-xs text-[var(--text-muted)] font-semibold uppercase mb-1.5">Avg / Gameweek</div>
                  <div className="text-xl font-bold text-[var(--text-primary)] font-mono">{analytics.averagePoints.toFixed(1)}</div>
                  {analytics.roleDelta !== null && analytics.roleDelta !== undefined && (
                    <div className={`text-[10px] font-semibold mt-1 ${
                      analytics.roleDelta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                    }`}>
                      {analytics.roleDelta >= 0 ? '+' : ''}{analytics.roleDelta.toFixed(1)} vs {analytics.role ?? 'role'} avg
                    </div>
                  )}
                </div>
                <div className="rounded-xl bg-[var(--surface-raised)] border border-[var(--border)] p-4 text-center">
                  <div className="text-xs text-[var(--text-muted)] font-semibold uppercase mb-1.5">Recent Best</div>
                  <div className="text-xl font-bold text-amber-600 dark:text-amber-400 font-mono">{analytics.bestPoints.toFixed(1)}</div>
                </div>
                <div className="rounded-xl bg-cyan-500/10 border border-cyan-500/30 p-4 text-center">
                  <div className="text-xs text-cyan-700 dark:text-cyan-300 font-semibold uppercase mb-1.5">Historical Form Estimate</div>
                  <div className="text-xl font-bold text-cyan-700 dark:text-cyan-200 font-mono">{analytics.formEstimatePoints.toFixed(1)}</div>
                </div>
                <div className="rounded-xl bg-[var(--surface-raised)] border border-[var(--border)] p-4 text-center">
                  <div className="text-xs text-[var(--text-muted)] font-semibold uppercase mb-1.5">Price Δ</div>
                  <div className={`text-xl font-bold font-mono ${
                    analytics.priceChange > 0 ? 'text-emerald-600 dark:text-emerald-400' :
                    analytics.priceChange < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-[var(--text-secondary)]'
                  }`}>
                    {analytics.priceChange > 0 ? '+' : ''}{analytics.priceChange.toFixed(2)}M
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* Match History */}
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden shadow-sm">
         <div className="px-6 py-4 border-b border-[var(--border)] bg-[var(--surface-raised)]/60 flex items-center justify-between">
            <div>
              <h3 className="font-bold text-[var(--text-primary)]">Recent Match History</h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">Click any match to view the complete fantasy scoring breakdown & performance metrics</p>
            </div>
            <span className="text-xs text-cyan-400 font-semibold bg-cyan-500/10 px-2.5 py-0.5 rounded-full border border-cyan-500/30">Interactive</span>
         </div>
         <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
               <thead>
                  <tr className="bg-[var(--surface-raised)]/30 border-b border-[var(--border)]">
                     <th className="px-6 py-3.5 text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider">GW</th>
                     <th className="px-6 py-3.5 text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider">Opponent</th>
                     <th className="px-6 py-3.5 text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider text-center">Result</th>
                     <th className="px-6 py-3.5 text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider text-right">Mins</th>
                     <th className="px-6 py-3.5 text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider text-right">K/D/A</th>
                     <th className="px-6 py-3.5 text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider text-right">Pts</th>
                     <th className="px-6 py-3.5 text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider text-center">Details</th>
                  </tr>
               </thead>
               <tbody className="divide-y divide-[var(--border)]">
                  {matchHistory.map((m: MatchHistoryItem) => (
                    <tr
                      key={m.id}
                      onClick={() => setSelectedMatch(m)}
                      className="hover:bg-[var(--surface-raised)]/50 transition-colors cursor-pointer group"
                    >
                       <td className="px-6 py-4 text-sm text-[var(--text-primary)] font-medium font-mono">{m.gameweek}</td>
                       <td className="px-6 py-4 text-sm text-[var(--text-secondary)] group-hover:text-cyan-400 transition-colors font-semibold">
                          {m.opponent}
                       </td>
                       <td className="px-6 py-4 text-center">
                          <span className={`inline-block w-6 h-6 rounded-md text-xs font-bold leading-6 border ${
                            m.result === 'W'
                              ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                              : 'bg-red-500/20 text-red-400 border-red-500/30'
                          }`}>
                            {m.result}
                          </span>
                       </td>
                       <td className="px-6 py-4 text-sm text-[var(--text-muted)] text-right font-mono">{m.duration}</td>
                       <td className="px-6 py-4 text-sm text-[var(--text-secondary)] text-right font-mono font-medium">{m.kda}</td>
                       <td className="px-6 py-4 text-sm font-bold text-amber-400 text-right font-mono">{m.pts}</td>
                       <td className="px-6 py-4 text-center">
                          <span className="text-xs text-cyan-400 group-hover:underline font-semibold">View →</span>
                       </td>
                    </tr>
                  ))}
               </tbody>
            </table>
         </div>
      </div>

      {/* Match Details Modal */}
      {selectedMatch && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/80 p-4 py-8 backdrop-blur-sm sm:items-center animate-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedMatch(null);
          }}
        >
          <div
            ref={matchModalContentRef}
            className="player-match-modal animate-modal-content relative my-auto max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-start justify-between border-b border-[var(--border)] pb-4">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold uppercase text-amber-400 border border-amber-500/30">
                    {selectedMatch.gameweek}
                  </span>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase border ${
                    selectedMatch.result === 'W'
                      ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                      : 'bg-red-500/20 text-red-400 border-red-500/30'
                  }`}>
                    {selectedMatch.result === 'W' ? 'Victory' : 'Defeat'}
                  </span>
                </div>
                <h2 className="text-2xl font-bold text-[var(--text-primary)]">{player.in_game_name} {selectedMatch.opponent}</h2>
                <p className="text-xs text-[var(--text-muted)] mt-1 font-mono">Match Duration: {selectedMatch.duration} mins</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMatch(null)}
                aria-label="Close match details"
                className="rounded-lg p-2 text-[var(--text-muted)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)] transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Total Points Highlight */}
            <div className="my-6 rounded-2xl border border-[var(--border)] bg-gradient-to-r from-amber-500/10 via-[var(--surface-raised)] to-[var(--surface-raised)] p-5 flex items-center justify-between">
              <div>
                <div className="text-xs text-[var(--text-muted)] uppercase tracking-wider font-semibold">Fantasy Points Earned</div>
                <div className="text-3xl font-mono font-black text-amber-400 mt-1">{selectedMatch.pts} <span className="text-base text-amber-300 font-sans font-semibold">pts</span></div>
              </div>
              <div className="text-right">
                <div className="text-xs text-[var(--text-muted)] uppercase tracking-wider font-semibold">Combat K / D / A</div>
                <div className="text-xl font-mono font-bold text-[var(--text-primary)] mt-1">{selectedMatch.kda}</div>
              </div>
            </div>

            {/* In-Game Combat & Economy Stats Grid */}
            <div className="mb-6">
              <h3 className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-3">In-Game Performance Stats</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-3 text-center">
                  <div className="text-[11px] text-[var(--text-muted)] uppercase font-semibold">GPM / XPM</div>
                  <div className="text-base font-bold text-[var(--text-primary)] font-mono mt-1">{selectedMatch.gpm} / {selectedMatch.xpm}</div>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-3 text-center">
                  <div className="text-[11px] text-[var(--text-muted)] uppercase font-semibold">Last Hits / Denies</div>
                  <div className="text-base font-bold text-[var(--text-primary)] font-mono mt-1">{selectedMatch.last_hits} / {selectedMatch.denies}</div>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-3 text-center">
                  <div className="text-[11px] text-[var(--text-muted)] uppercase font-semibold">Hero Damage</div>
                  <div className="text-base font-bold text-amber-400 font-mono mt-1">{Number(selectedMatch.hero_damage).toLocaleString()}</div>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-3 text-center">
                  <div className="text-[11px] text-[var(--text-muted)] uppercase font-semibold">Tower / Roshan</div>
                  <div className="text-base font-bold text-[var(--text-primary)] font-mono mt-1">{selectedMatch.tower_participation} / {selectedMatch.roshan_participation}</div>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-3 text-center">
                  <div className="text-[11px] text-[var(--text-muted)] uppercase font-semibold">Building Damage</div>
                  <div className="text-sm font-bold text-[var(--text-primary)] font-mono mt-1">{Number(selectedMatch.building_damage).toLocaleString()}</div>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-3 text-center">
                  <div className="text-[11px] text-[var(--text-muted)] uppercase font-semibold">Healing Provided</div>
                  <div className="text-sm font-bold text-emerald-400 font-mono mt-1">{Number(selectedMatch.healing).toLocaleString()}</div>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-3 text-center col-span-2 sm:col-span-1">
                  <div className="text-[11px] text-[var(--text-muted)] uppercase font-semibold">Wards (Placed / Cut)</div>
                  <div className="text-sm font-bold text-[var(--text-primary)] font-mono mt-1">{selectedMatch.wards_placed} / {selectedMatch.wards_destroyed}</div>
                </div>
              </div>
            </div>

            {/* Fantasy Point Breakdown */}
            {selectedMatch.breakdown && (
              <div className="mb-6">
                <h3 className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider mb-3">Fantasy Scoring Breakdown</h3>
                <div className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--surface-raised)]/40 text-xs overflow-hidden">
                  <div className="flex items-center justify-between p-3.5">
                    <span className="text-[var(--text-secondary)]">Combat Points (Kills, Deaths, Assists)</span>
                    <span className="font-mono font-bold text-[var(--text-primary)]">+{selectedMatch.breakdown.combat_points ?? 0}</span>
                  </div>
                  <div className="flex items-center justify-between p-3.5">
                    <span className="text-[var(--text-secondary)]">Economy Points (Normalized GPM/XPM vs Duration)</span>
                    <span className="font-mono font-bold text-[var(--text-primary)]">+{selectedMatch.breakdown.economy_points ?? 0}</span>
                  </div>
                  <div className="flex items-center justify-between p-3.5">
                    <span className="text-[var(--text-secondary)]">Objective Points (Towers, Roshan & Building Damage)</span>
                    <span className="font-mono font-bold text-[var(--text-primary)]">+{selectedMatch.breakdown.objective_points ?? 0}</span>
                  </div>
                  <div className="flex items-center justify-between p-3.5">
                    <span className="text-[var(--text-secondary)]">Teamfight & Support Points (Healing, Warding, Fight %)</span>
                    <span className="font-mono font-bold text-[var(--text-primary)]">+{selectedMatch.breakdown.teamfight_points ?? 0}</span>
                  </div>
                  <div className="flex items-center justify-between p-3.5">
                    <span className="text-[var(--text-secondary)]">Match Victory Bonus</span>
                    <span className="font-mono font-bold text-emerald-400">+{selectedMatch.breakdown.win_points ?? 0}</span>
                  </div>
                  <div className="flex items-center justify-between p-3.5 bg-[var(--surface-raised)] font-bold text-sm">
                    <span className="text-[var(--text-primary)]">Total Calculated Points</span>
                    <span className="font-mono text-amber-400">={selectedMatch.pts} pts</span>
                  </div>
                </div>
              </div>
            )}

            {/* Modal Footer */}
            <div className="flex justify-end border-t border-[var(--border)] pt-4">
              <button
                type="button"
                onClick={() => setSelectedMatch(null)}
                className="rounded-xl bg-[var(--surface-raised)] hover:bg-[var(--surface-raised)]/80 border border-[var(--border)] px-6 py-2.5 text-sm font-semibold text-[var(--text-primary)] transition-colors shadow-xs"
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
