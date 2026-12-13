'use client';
import { formatPlayerPrice } from '@/lib/format-price';

import { fetchWithAuth } from '@/lib/fetch-with-auth';
import { fetchFixtureDifficulty } from '@/lib/fetch-fixture-difficulty';
import { FixtureDifficultyBadge } from '@/components/FixtureDifficultyBadge';
import type { FixtureDifficultyResult } from '@/lib/fixture-difficulty';
import { useState, useEffect, useCallback, useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { canOptimizeImage } from '@/lib/optimized-image';
import { ArrowRight, Check, CircleAlert, Info, UserCheck, TrendingUp, TrendingDown, Minus, Clock, ShieldCheck, Lock, Sparkles, ChevronDown, Users, Zap } from 'lucide-react';
import { useToast } from '@/components/Toast';
import { useAccessibleDialog } from '@/components/use-accessible-dialog';
import { formatLineupSlotName, isPlayerRoleCompatibleWithSlot, LINEUP_STARTER_SLOTS } from '@/lib/lineup-roles';
import type { ChipType, ChipStatus, FantasyPlayer as LineupPlayer, LineupEntry } from '@/types/fantasy';

interface LineupGameweekOption {
  id: number;
  gameweekNumber: number;
  status: string;
  deadline: string | null;
  isLocked: boolean;
}

interface LineupFixture {
  id: number;
  scheduled_time: string;
  team_a_id: number | null;
  team_b_id: number | null;
  radiant_team?: { name: string } | null;
  dire_team?: { name: string } | null;
  tournaments?: { name: string } | null;
}

interface LineupMatchesResponse {
  matches?: LineupFixture[];
  pagination?: { totalPages?: number };
  error?: string;
}

interface LineupFixtureDetailsProps {
  player: LineupPlayer;
  fixturesByTeam: Map<number, LineupFixture[]>;
  difficultyByTeam: Map<number, FixtureDifficultyResult>;
  loading: boolean;
}

function formatFixtureDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Time to be confirmed';
  return date.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function LineupFixtureDetails({
  player,
  fixturesByTeam,
  difficultyByTeam,
  loading,
}: LineupFixtureDetailsProps) {
  const teamId = player.professional_teams?.id ?? player.team_id ?? null;
  if (teamId === null) {
    return <p className="mt-3 text-xs text-[var(--text-muted)]">No team schedule available.</p>;
  }
  if (loading) {
    return <p role="status" className="mt-3 text-xs text-[var(--text-muted)]">Loading selected-gameweek fixtures…</p>;
  }

  const fixtures = fixturesByTeam.get(teamId) ?? [];
  if (fixtures.length === 0) {
    return <p className="mt-3 text-xs text-[var(--text-muted)]">No scheduled fixture for this team in this gameweek.</p>;
  }

  return (
    <div className="mt-3 space-y-2 border-t border-[var(--border)] pt-3">
      <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Selected gameweek fixtures</p>
      {fixtures.map((fixture) => {
        const isTeamA = fixture.team_a_id === teamId;
        const opponentId = isTeamA ? fixture.team_b_id : fixture.team_a_id;
        const opponentName = isTeamA
          ? fixture.dire_team?.name || 'Opponent TBA'
          : fixture.radiant_team?.name || 'Opponent TBA';
        return (
          <div key={fixture.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <p className="truncate font-medium text-[var(--text-primary)]">vs {opponentName}</p>
              <p className="mt-0.5 text-[var(--text-muted)]">
                {formatFixtureDate(fixture.scheduled_time)}
                {fixture.tournaments?.name ? ` · ${fixture.tournaments.name}` : ''}
              </p>
            </div>
            <FixtureDifficultyBadge
              difficulty={opponentId === null ? undefined : difficultyByTeam.get(opponentId)}
            />
          </div>
        );
      })}
    </div>
  );
}

const SpinnerIcon = () => (
  <svg className="animate-spin h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
  </svg>
);

function formatTimeUntilDeadline(value: string): string {
  const deadlineTime = new Date(value).getTime();
  if (!Number.isFinite(deadlineTime)) return 'soon';
  const minutesRemaining = Math.max(0, Math.ceil((deadlineTime - Date.now()) / 60_000));
  const hours = Math.floor(minutesRemaining / 60);
  const minutes = minutesRemaining % 60;
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}

function formatPoints(value: number): string {
  return Number(value.toFixed(2)).toString();
}

function getLineupSignature(entries: LineupEntry[]): string {
  return JSON.stringify(entries
    .map(({ slot, player_id, is_captain, is_vice_captain }) => ({
      slot,
      player_id,
      is_captain,
      is_vice_captain,
    }))
    .sort((left, right) => left.slot.localeCompare(right.slot)));
}

export default function LineupsPage() {
  const toast = useToast();
  const [tcStatus, setTcStatus] = useState<ChipStatus | null>(null);
  const [bbStatus, setBbStatus] = useState<ChipStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [failedGameweekId, setFailedGameweekId] = useState<number | null>(null);
  const [hasLoadedFantasyContext, setHasLoadedFantasyContext] = useState(false);
  const [activeModal, setActiveModal] = useState<ChipType>(null);
  const [activating, setActivating] = useState(false);
  const chipCancelRef = useRef<HTMLButtonElement>(null);
  const closeChipModal = () => {
    if (!activating) setActiveModal(null);
  };
  const chipDialogRef = useAccessibleDialog<HTMLDivElement>({
    open: activeModal !== null,
    onClose: closeChipModal,
    initialFocusRef: chipCancelRef,
  });

  const [fantasySeasonId, setFantasySeasonId] = useState<number | null>(null);
  const [gameweekId, setGameweekId] = useState<number | null>(null);
  const [defaultGameweekId, setDefaultGameweekId] = useState<number | null>(null);
  const [availableGameweeks, setAvailableGameweeks] = useState<LineupGameweekOption[]>([]);
  const [lineupLocked, setLineupLocked] = useState(false);
  const [hasUpcomingGw, setHasUpcomingGw] = useState(false);
  const [lineup, setLineup] = useState<LineupEntry[]>([]);
  const [savedLineup, setSavedLineup] = useState<LineupEntry[]>([]);
  const [pendingGameweekId, setPendingGameweekId] = useState<number | null>(null);
  const [ownedPlayers, setOwnedPlayers] = useState<LineupPlayer[]>([]);
  const [fixturesByTeam, setFixturesByTeam] = useState<Map<number, LineupFixture[]>>(new Map());
  const [fixtureDifficultyByTeam, setFixtureDifficultyByTeam] = useState<Map<number, FixtureDifficultyResult>>(new Map());
  const [fixtureLoading, setFixtureLoading] = useState(false);
  const [fixtureError, setFixtureError] = useState<string | null>(null);
  const [fixtureDifficultyError, setFixtureDifficultyError] = useState<string | null>(null);
  const [fixtureReloadCount, setFixtureReloadCount] = useState(0);
  const fixtureRequestId = useRef(0);
  const [saving, setSaving] = useState(false);
  const [confirmDeadlineSave, setConfirmDeadlineSave] = useState(false);
  const deadlineSaveCancelRef = useRef<HTMLButtonElement>(null);
  const deadlineSaveDialogRef = useAccessibleDialog<HTMLDivElement>({
    open: confirmDeadlineSave,
    onClose: () => setConfirmDeadlineSave(false),
    initialFocusRef: deadlineSaveCancelRef,
  });
  const gameweekChangeCancelRef = useRef<HTMLButtonElement>(null);
  const gameweekChangeDialogRef = useAccessibleDialog<HTMLDivElement>({
    open: pendingGameweekId !== null,
    onClose: () => setPendingGameweekId(null),
    initialFocusRef: gameweekChangeCancelRef,
  });
  const lineupIsDirty = getLineupSignature(lineup) !== getLineupSignature(savedLineup);

  const loadFantasyContext = useCallback(async (requestedGameweekId?: number) => {
    setLoading(true);
    setLoadError(null);
    setFailedGameweekId(null);
    try {
      const endpoint = requestedGameweekId
        ? `/api/fantasy/context?gameweekId=${requestedGameweekId}`
        : '/api/fantasy/context';
      const res = await fetchWithAuth(endpoint);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load fantasy context');

      setFixturesByTeam(new Map());
      setFixtureDifficultyByTeam(new Map());
      setFixtureLoading(false);
      setFixtureError(null);
      setFixtureDifficultyError(null);
      setFantasySeasonId(data.fantasySeasonId);
      setGameweekId(data.gameweek?.id ?? null);
      setLineupLocked(Boolean(data.gameweek?.isLocked));
      setHasUpcomingGw(Boolean(data.gameweek?.hasUpcoming));
      setDefaultGameweekId(data.defaultGameweekId ?? null);
      setAvailableGameweeks(data.availableGameweeks ?? []);
      const loadedLineup: LineupEntry[] = data.lineup || [];
      setLineup(loadedLineup);
      setSavedLineup(loadedLineup);
      setOwnedPlayers(data.ownedPlayers || []);
      setTcStatus(data.chips ? {
        tripleCaptainUsed: data.chips.tripleCaptainUsed,
        tripleCaptainGameweekId: data.chips.tripleCaptainGameweekId,
        tripleCaptainGameweekNumber: data.chips.tripleCaptainGameweekNumber,
      } : null);
      setBbStatus(data.chips ? {
        benchBoostUsed: data.chips.benchBoostUsed,
        benchBoostGameweekId: data.chips.benchBoostGameweekId,
        benchBoostGameweekNumber: data.chips.benchBoostGameweekNumber,
      } : null);
      setHasLoadedFantasyContext(true);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load fantasy lineup');
      setFailedGameweekId(requestedGameweekId ?? null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const queryGameweekId = new URLSearchParams(window.location.search).get('gameweekId');
    const parsedGameweekId = queryGameweekId === null ? null : Number(queryGameweekId);
    const requestedGameweekId = parsedGameweekId !== null
      && Number.isSafeInteger(parsedGameweekId)
      && parsedGameweekId > 0
      ? parsedGameweekId
      : undefined;
    const timeoutId = window.setTimeout(() => {
      void loadFantasyContext(requestedGameweekId);
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [loadFantasyContext]);

  useEffect(() => {
    const requestId = ++fixtureRequestId.current;
    const teamIds = [...new Set(ownedPlayers
      .map((player) => player.professional_teams?.id ?? player.team_id)
      .filter((teamId): teamId is number => teamId != null))];

    if (gameweekId === null || teamIds.length === 0) {
      return;
    }

    const loadGameweekFixtures = async () => {
      setFixtureLoading(true);
      setFixtureError(null);
      setFixtureDifficultyError(null);
      setFixturesByTeam(new Map());
      setFixtureDifficultyByTeam(new Map());
      try {
        const fetchPage = async (page: number): Promise<LineupMatchesResponse> => {
          const params = new URLSearchParams({
            teamIds: teamIds.join(','),
            gameweekId: String(gameweekId),
            status: 'scheduled',
            order: 'asc',
            page: String(page),
            limit: '100',
          });
          const response = await fetchWithAuth(`/api/matches?${params}`);
          const data = await response.json() as LineupMatchesResponse;
          if (!response.ok) {
            throw new Error(data.error || `Unable to load gameweek fixtures (${response.status})`);
          }
          return data;
        };

        const firstPage = await fetchPage(1);
        const totalPages = Math.max(1, firstPage.pagination?.totalPages ?? 1);
        const remainingPages = await Promise.allSettled(
          Array.from({ length: totalPages - 1 }, (_, index) => fetchPage(index + 2)),
        );
        if (requestId !== fixtureRequestId.current) return;

        const matches = [...(firstPage.matches ?? [])];
        let hasPartialFailure = false;
        for (const result of remainingPages) {
          if (result.status === 'fulfilled') matches.push(...(result.value.matches ?? []));
          else hasPartialFailure = true;
        }

        const teamIdSet = new Set(teamIds);
        const fixtures = matches.filter((match) => {
          const scheduledTime = new Date(match.scheduled_time).getTime();
          return Number.isFinite(scheduledTime)
            && scheduledTime >= Date.now()
            && (teamIdSet.has(match.team_a_id ?? -1) || teamIdSet.has(match.team_b_id ?? -1));
        }).sort((a, b) => new Date(a.scheduled_time).getTime() - new Date(b.scheduled_time).getTime());
        const groupedFixtures = new Map(teamIds.map((teamId) => [teamId, [] as LineupFixture[]]));
        for (const fixture of fixtures) {
          for (const fixtureTeamId of [fixture.team_a_id, fixture.team_b_id]) {
            if (fixtureTeamId === null) continue;
            const teamFixtures = groupedFixtures.get(fixtureTeamId);
            if (teamFixtures && !teamFixtures.some((item) => item.id === fixture.id)) {
              teamFixtures.push(fixture);
            }
          }
        }
        setFixturesByTeam(groupedFixtures);
        if (hasPartialFailure) {
          setFixtureError('Some gameweek fixtures could not be loaded. Showing the fixtures that were available.');
        }

        const opponentIds = [...new Set(fixtures.flatMap((fixture) => {
          const opponents: number[] = [];
          if (fixture.team_a_id !== null && teamIdSet.has(fixture.team_a_id) && fixture.team_b_id !== null) {
            opponents.push(fixture.team_b_id);
          }
          if (fixture.team_b_id !== null && teamIdSet.has(fixture.team_b_id) && fixture.team_a_id !== null) {
            opponents.push(fixture.team_a_id);
          }
          return opponents;
        }))];
        try {
          const ratings = await fetchFixtureDifficulty(opponentIds);
          if (requestId === fixtureRequestId.current) setFixtureDifficultyByTeam(ratings);
        } catch (difficultyError: unknown) {
          if (requestId === fixtureRequestId.current) {
            setFixtureDifficultyError(
              difficultyError instanceof Error ? difficultyError.message : 'Unable to load fixture difficulty.',
            );
          }
        }
      } catch (loadError: unknown) {
        if (requestId === fixtureRequestId.current) {
          setFixtureError(loadError instanceof Error ? loadError.message : 'Unable to load gameweek fixtures.');
        }
      } finally {
        if (requestId === fixtureRequestId.current) setFixtureLoading(false);
      }
    };

    void loadGameweekFixtures();
    return () => {
      fixtureRequestId.current += 1;
    };
  }, [gameweekId, ownedPlayers, fixtureReloadCount]);

  const loadGameweek = (selectedGameweekId: number) => {
    setLoading(true);
    setFixturesByTeam(new Map());
    setFixtureDifficultyByTeam(new Map());
    setFixtureLoading(true);
    void loadFantasyContext(selectedGameweekId);
  };

  const handleGameweekChange = (value: string) => {
    const selectedGameweekId = Number(value);
    if (!Number.isInteger(selectedGameweekId) || selectedGameweekId <= 0 || selectedGameweekId === gameweekId) return;
    if (lineupIsDirty) {
      setPendingGameweekId(selectedGameweekId);
      return;
    }
    loadGameweek(selectedGameweekId);
  };

  const confirmGameweekChange = () => {
    if (pendingGameweekId === null) return;
    const selectedGameweekId = pendingGameweekId;
    setPendingGameweekId(null);
    loadGameweek(selectedGameweekId);
  };

  const retryFantasyContext = () => {
    void loadFantasyContext(failedGameweekId ?? undefined);
  };

  const clearSlot = (slot: string) => {
    if (lineupLocked) return;
    const removed = lineup.find((entry) => entry.slot === slot);
    setLineup((current) => current.filter((entry) => entry.slot !== slot));
    if (removed?.is_captain || removed?.is_vice_captain) {
      toast.info('Leadership Assignment Removed', 'Clearing this slot removed a captain or vice-captain. Choose new assignments before saving.');
    }
  };

  const updateSlot = (slot: string, playerId: number) => {
    if (lineupLocked) return;
    const player = ownedPlayers.find((entry) => entry.id === playerId);
    if (!player) {
      toast.error('Cannot Assign Player', 'This player is no longer in your squad.');
      return;
    }

    const targetEntry = lineup.find((entry) => entry.slot === slot);
    const sourceEntry = lineup.find((entry) => entry.player_id === playerId);
    if (sourceEntry?.slot === slot) return;

    const leadershipMovedToBench = sourceEntry
      ? (slot.startsWith('bench') && (sourceEntry.is_captain || sourceEntry.is_vice_captain))
        || (sourceEntry.slot.startsWith('bench')
          && targetEntry
          && (targetEntry.is_captain || targetEntry.is_vice_captain))
      : Boolean(targetEntry?.is_captain || targetEntry?.is_vice_captain);

    setLineup((current) => {
      const currentTarget = current.find((entry) => entry.slot === slot);
      const currentSource = current.find((entry) => entry.player_id === playerId);
      if (currentSource?.slot === slot) return current;

      if (!currentSource) {
        return [
          ...current.filter((entry) => entry.slot !== slot),
          {
            slot,
            player_id: playerId,
            is_starter: !slot.startsWith('bench'),
            is_captain: false,
            is_vice_captain: false,
            professional_players: player,
          },
        ];
      }

      const remaining = current.filter((entry) => (
        entry.slot !== slot && entry.slot !== currentSource.slot
      ));
      const movedSource: LineupEntry = {
        ...currentSource,
        slot,
        is_starter: !slot.startsWith('bench'),
        ...(slot.startsWith('bench') ? { is_captain: false, is_vice_captain: false } : {}),
      };
      const movedTarget = currentTarget
        ? {
          ...currentTarget,
          slot: currentSource.slot,
          is_starter: !currentSource.slot.startsWith('bench'),
          ...(currentSource.slot.startsWith('bench') ? { is_captain: false, is_vice_captain: false } : {}),
        }
        : null;
      return [...remaining, movedSource, ...(movedTarget ? [movedTarget] : [])];
    });

    if (leadershipMovedToBench) {
      toast.info('Leadership Assignment Needs Review', 'A captain or vice-captain assignment was cleared. Review the leadership selections before saving.');
    }
  };

  const setCaptain = (playerId: number, vice = false) => {
    if (lineupLocked) return;
    setLineup((current) => {
      const selected = current.find((entry) => entry.player_id === playerId);
      if (!selected) return current;

      const currentCaptain = current.find((entry) => entry.is_captain);
      const currentViceCaptain = current.find((entry) => entry.is_vice_captain);

      return current.map((entry) => {
        if (entry.player_id === playerId) {
          return {
            ...entry,
            is_captain: !vice,
            is_vice_captain: vice,
          };
        }

        if (!vice && selected.is_vice_captain && entry.player_id === currentCaptain?.player_id) {
          return { ...entry, is_captain: false, is_vice_captain: true };
        }

        if (vice && selected.is_captain && entry.player_id === currentViceCaptain?.player_id) {
          return { ...entry, is_captain: true, is_vice_captain: false };
        }

        return {
          ...entry,
          is_captain: vice ? entry.is_captain : false,
          is_vice_captain: vice ? false : entry.is_vice_captain,
        };
      });
    });
  };

  const saveLineup = async (confirmedNearDeadline = false) => {
    if (lineupLocked) {
      toast.error('Cannot Save Lineup', 'The gameweek deadline has passed. Lineup changes are locked.');
      return;
    }

    const starterSlots = ['carry', 'mid', 'offlane', 'support', 'hard_support'];
    const missingStarters = starterSlots.filter((slot) => !lineup.some((entry) => entry.slot === slot));
    const duplicatePlayers = new Set(lineup.map((entry) => entry.player_id)).size !== lineup.length;
    const captainCount = lineup.filter((entry) => entry.is_captain).length;
    const viceCaptainCount = lineup.filter((entry) => entry.is_vice_captain).length;

    if (!gameweekId || missingStarters.length > 0) {
      toast.error('Cannot Save Lineup', 'Fill all 5 starting slots (Carry, Mid, Offlane, Support, Hard Support) before saving.');
      return;
    }
    if (duplicatePlayers) {
      toast.error('Cannot Save Lineup', 'Each player can only be assigned to one lineup slot.');
      return;
    }
    if (captainCount !== 1 || viceCaptainCount !== 1) {
      toast.error('Cannot Save Lineup', 'Select exactly one captain and one vice-captain before saving.');
      return;
    }

    const mismatchedStarter = lineup.find((entry) =>
      LINEUP_STARTER_SLOTS.includes(entry.slot as (typeof LINEUP_STARTER_SLOTS)[number])
      && entry.professional_players
      && !isPlayerRoleCompatibleWithSlot(entry.professional_players.primary_role, entry.slot)
    );
    if (mismatchedStarter?.professional_players) {
      const playerName = mismatchedStarter.professional_players.in_game_name || mismatchedStarter.professional_players.name;
      const roleDetail = mismatchedStarter.professional_players.primary_role
        ? ` (${mismatchedStarter.professional_players.primary_role})`
        : '';
      toast.error(
        'Role Mismatch in Lineup',
        `${playerName}${roleDetail} does not match the ${formatLineupSlotName(mismatchedStarter.slot)} role. Replace this starter before saving.`,
      );
      return;
    }

    const selectedDeadline = availableGameweeks.find((gameweek) => gameweek.id === gameweekId)?.deadline;
    if (selectedDeadline) {
      const timeUntilDeadline = new Date(selectedDeadline).getTime() - Date.now();
      if (timeUntilDeadline <= 0) {
        setConfirmDeadlineSave(false);
        setLineupLocked(true);
        toast.error('Cannot Save Lineup', 'The gameweek deadline has passed. Lineup changes are locked.');
        return;
      }
      if (timeUntilDeadline <= 2 * 60 * 60 * 1000 && !confirmedNearDeadline) {
        setConfirmDeadlineSave(true);
        return;
      }
    }

    setConfirmDeadlineSave(false);
    setSaving(true);
    const lineupBeingSaved = lineup;
    try {
      const response = await fetchWithAuth('/api/fantasy/lineup', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gameweekId, lineup: lineup.map((entry) => ({ playerId: entry.player_id, slot: entry.slot, isCaptain: entry.is_captain, isViceCaptain: entry.is_vice_captain })) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to save lineup');
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fantasy:stats-updated'));
      }
      setSavedLineup(lineupBeingSaved);
      toast.success('Lineup Saved', 'Your starting 5 has been updated.');
    } catch (err) {
      toast.error('Lineup Not Saved', err instanceof Error ? err.message : 'Failed to save lineup');
    } finally {
      setSaving(false);
    }
  };

  const openModal = (chip: ChipType) => {
    setActiveModal(chip);
  };

  const handleActivate = async () => {
    if (!activeModal) return;
    if (!chipActivationAvailable) {
      toast.error('Chip Activation Unavailable', 'Switch to the default gameweek before activating a chip.');
      return;
    }
    if (!fantasySeasonId) {
      toast.error('Chip Activation Failed', 'Create a fantasy squad before activating a chip.');
      return;
    }
    setActivating(true);

    const isTripleCaptain = activeModal === 'triple-captain';
    const endpoint = isTripleCaptain ? '/api/fantasy/triple-captain' : '/api/fantasy/bench-boost';

    try {
      const res = await fetchWithAuth(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fantasySeasonId }),
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || `Failed to activate ${isTripleCaptain ? 'Triple Captain' : 'Bench Boost'}`);
      }

      if (isTripleCaptain) {
        toast.success('Triple Captain Active', 'Your captain earns 3× points this gameweek.');
        setTcStatus({
          ...tcStatus,
          tripleCaptainUsed: true,
          tripleCaptainGameweekId: data.gameweekId,
          tripleCaptainGameweekNumber: availableGameweeks.find((gameweek) => gameweek.id === data.gameweekId)?.gameweekNumber ?? null,
        });
      } else {
        toast.success('Bench Boost Active', 'All bench players score full points this gameweek.');
        setBbStatus({
          ...bbStatus,
          benchBoostUsed: true,
          benchBoostGameweekId: data.gameweekId,
          benchBoostGameweekNumber: availableGameweeks.find((gameweek) => gameweek.id === data.gameweekId)?.gameweekNumber ?? null,
        });
      }
    } catch (err: unknown) {
      toast.error('Chip Activation Failed', err instanceof Error ? err.message : 'Activation failed');
    } finally {
      setActivating(false);
      setActiveModal(null);
    }
  };

  const starterSlots = ['carry', 'mid', 'offlane', 'support', 'hard_support'];
  const missingStarterSlots = starterSlots.filter((slot) =>
    !lineup.some((entry) => entry.slot === slot && entry.player_id != null)
  );
  const hasAllStarters = missingStarterSlots.length === 0;
  const startingPlayers = lineup.filter((entry) => starterSlots.includes(entry.slot) && entry.player_id);
  const startingPlayerDetails = Array.from(new Map(
    startingPlayers
      .map((entry) => ownedPlayers.find((player) => player.id === entry.player_id) || entry.professional_players)
      .filter((player): player is LineupPlayer => Boolean(player))
      .map((player) => [player.id, player]),
  ).values());
  const captainEntries = lineup.filter((entry) => entry.is_captain);
  const viceCaptainEntries = lineup.filter((entry) => entry.is_vice_captain);
  const hasCaptainAndVice = captainEntries.length === 1
    && viceCaptainEntries.length === 1
    && captainEntries[0].player_id !== viceCaptainEntries[0].player_id
    && starterSlots.includes(captainEntries[0].slot)
    && starterSlots.includes(viceCaptainEntries[0].slot);
  const isLineupReady = hasAllStarters && hasCaptainAndVice;
  const captainPlayer = startingPlayerDetails.find((player) =>
    lineup.some((entry) => entry.player_id === player.id && entry.is_captain)
  );
  const viceCaptainPlayer = startingPlayerDetails.find((player) =>
    lineup.some((entry) => entry.player_id === player.id && entry.is_vice_captain)
  );
  const selectedGameweek = availableGameweeks.find((gameweek) => gameweek.id === gameweekId);
  const pendingGameweek = availableGameweeks.find((gameweek) => gameweek.id === pendingGameweekId);
  const deadlineCountdown = selectedGameweek?.deadline
    ? formatTimeUntilDeadline(selectedGameweek.deadline)
    : null;
  const chipActivationAvailable = gameweekId !== null && gameweekId === defaultGameweekId;

  // Filter owned players matching a specific slot role
  // Support and Hard Support both accept Support & Hard Support players interchangeably
  const getEligiblePlayersForSlot = (slot: string) => {
    return ownedPlayers.filter((player) => isPlayerRoleCompatibleWithSlot(player.primary_role, slot));
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
      {/* Top Page Header */}
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl sm:text-3xl font-extrabold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl shadow-md" style={{ background: 'color-mix(in srgb, #06b6d4 15%, transparent)', color: '#06b6d4' }}>
              <UserCheck className="h-6 w-6" aria-hidden="true" />
            </div>
            Lineups &amp; Tactics
          </h1>
          <p className="mt-1 text-xs sm:text-sm" style={{ color: 'var(--text-muted)' }}>
            Set your 5 core starters, appoint your Captain (2×) &amp; Vice-Captain, and order your bench before the deadline.
          </p>
        </div>
      </div>

      {/* Gameweek Command Header Banner */}
      <div
        className="relative overflow-hidden rounded-2xl border p-4 sm:p-5 shadow-sm transition-all"
        style={{
          background: 'var(--surface)',
          borderColor: 'var(--border)',
        }}
      >
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-500 via-cyan-500 to-emerald-500" />
        
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            {/* Gameweek selector dropdown */}
            <div className="relative inline-flex items-center">
              <label htmlFor="lineup-gameweek" className="sr-only">Choose gameweek</label>
              <select
                id="lineup-gameweek"
                value={gameweekId ?? ''}
                onChange={(event) => handleGameweekChange(event.target.value)}
                disabled={loading}
                className="appearance-none rounded-xl border py-2 pl-3.5 pr-9 text-sm font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                style={{
                  background: 'var(--surface-raised)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-primary)',
                }}
              >
                {availableGameweeks.map((gameweek) => (
                  <option key={gameweek.id} value={gameweek.id}>
                    Gameweek {gameweek.gameweekNumber} {gameweek.status === 'active'
                      ? gameweek.isLocked ? '(Active · Locked)' : '(Active)'
                      : '(Upcoming)'}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-[var(--text-muted)]" />
            </div>

            {/* Lock / Active Status Badge */}
            {lineupLocked ? (
              <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold text-rose-700 dark:text-rose-300 bg-rose-500/10 border border-rose-500/30">
                <Lock className="h-3.5 w-3.5" />
                Lineup Locked
              </span>
            ) : selectedGameweek?.status === 'active' ? (
              <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/30">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                Active Gameweek
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold text-cyan-700 dark:text-cyan-300 bg-cyan-500/10 border border-cyan-500/30">
                <Clock className="h-3.5 w-3.5" />
                Planning Ahead
              </span>
            )}

            {selectedGameweek?.status === 'upcoming' && !lineupLocked && (
              <p className="mt-2 text-xs font-semibold text-cyan-600 dark:text-cyan-400" role="status">
                Planning ahead · this lineup is saved separately for Gameweek {selectedGameweek.gameweekNumber}.
              </p>
            )}

            {/* Deadline Countdown */}
            {selectedGameweek?.deadline && !lineupLocked && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                <Clock className="h-3.5 w-3.5 text-amber-500" />
                Deadline: <span className="font-mono text-amber-500 dark:text-amber-400 font-bold">{new Date(selectedGameweek.deadline).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span> ({deadlineCountdown})
              </span>
            )}
          </div>

          {/* Action CTA Button */}
          <div className="flex flex-col gap-2 md:items-end">
            {lineupIsDirty && !lineupLocked && (
              <p role="status" className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                Unsaved changes
              </p>
            )}
            <button
              type="button"
              data-guide="lineup-save-btn"
              data-tour="lineup-save-btn"
              onClick={() => void saveLineup()}
              disabled={saving || !isLineupReady || lineupLocked}
              className="inline-flex self-start items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-amber-500/20 transition-all hover:scale-102 active:scale-98 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer md:self-auto"
              style={{
                background: 'linear-gradient(135deg, #f59e0b, #d97706)',
              }}
            >
              {saving ? (
                <><SpinnerIcon /> Saving...</>
              ) : lineupLocked ? (
                <><Lock className="h-4 w-4" /> Lineup Locked</>
              ) : (
                <><ShieldCheck className="h-4 w-4" /> Save Lineup</>
              )}
            </button>
            {!loading && ownedPlayers.length > 0 && !lineupLocked && !isLineupReady && (
              <div role="status" aria-live="polite" className="space-y-1 text-xs text-[var(--text-secondary)] md:max-w-xs md:text-right">
                {!hasAllStarters ? (
                  <p className="flex items-start gap-1.5 md:justify-end">
                    <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                    <span>
                      Choose a player for each starting slot: {missingStarterSlots
                        .map((slot) => slot.replace('_', ' ').replace(/\b\w/g, (character) => character.toUpperCase()))
                        .join(', ')}.
                    </span>
                  </p>
                ) : (
                  <p className="flex items-center gap-1.5 md:justify-end">
                    <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <span>All 5 starting slots are set.</span>
                  </p>
                )}
                {!hasCaptainAndVice ? (
                  <p className="flex items-start gap-1.5 md:justify-end">
                    <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                    <span>Select one Captain and one Vice-Captain from your starting five.</span>
                  </p>
                ) : (
                  <p className="flex items-center gap-1.5 md:justify-end">
                    <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <span>Captain and Vice-Captain are set.</span>
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--text-muted)]">
        <div className="flex items-start gap-2.5 text-sm text-[var(--text-secondary)]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
          <span>
            Historical opponent form uses win rate from up to 10 recent completed matches; it is not a prediction of the upcoming fixture. A rating of 1 indicates very weak recent form and 5 very strong recent form. At least 5 results are required.
          </span>
        </div>
        {fixtureLoading && <span role="status">Loading selected-gameweek fixtures…</span>}
        {!fixtureLoading && (fixtureError || fixtureDifficultyError) && (
          <div className="flex items-center gap-2">
            <span role="alert" className="text-amber-600 dark:text-amber-300">
              {fixtureError || fixtureDifficultyError}
            </span>
            <button
              type="button"
              onClick={() => setFixtureReloadCount((current) => current + 1)}
              className="shrink-0 rounded-lg border border-amber-500/40 px-2.5 py-1 font-semibold text-amber-700 hover:bg-amber-500/10 dark:text-amber-200"
            >
              Retry
            </button>
          </div>
        )}
      </div>

      {/* Chip Readiness Horizontal Bar */}
      <div
        className="rounded-2xl border p-4 shadow-sm"
        style={{
          background: 'var(--surface)',
          borderColor: 'var(--border)',
        }}
      >
        <div className="mb-3 flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-widest text-cyan-500 flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5" />
            Special Chips Readiness
          </span>
          {defaultGameweekId !== null && !chipActivationAvailable && (
            <span className="text-[11px] text-amber-500 font-medium">Switch to default GW to activate chips</span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Triple Captain Chip Card */}
          <div
            className="flex items-center justify-between rounded-xl border p-3.5 transition-all"
            style={{
              background: 'var(--surface-raised)',
              borderColor: 'var(--border)',
            }}
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-500/15 border border-purple-500/30 text-purple-400">
                <Sparkles className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-purple-400">Triple Captain</h3>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Captain scores 3× points instead of 2×</p>
              </div>
            </div>
            <div>
              {tcStatus?.tripleCaptainUsed ? (
                <span className="rounded-lg bg-purple-500/15 border border-purple-500/30 px-2.5 py-1 text-[11px] font-bold text-purple-300">
                  {tcStatus.tripleCaptainGameweekNumber != null
                    ? `Used GW ${tcStatus.tripleCaptainGameweekNumber}`
                    : 'Used · gameweek unavailable'}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => openModal('triple-captain')}
                  disabled={!hasUpcomingGw || !chipActivationAvailable}
                  className="rounded-xl border border-purple-500/40 bg-purple-500/20 px-3.5 py-1.5 text-xs font-bold text-purple-400 transition-colors hover:bg-purple-500/30 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  Play Chip
                </button>
              )}
            </div>
          </div>

          {/* Bench Boost Chip Card */}
          <div
            className="flex items-center justify-between rounded-xl border p-3.5 transition-all"
            style={{
              background: 'var(--surface-raised)',
              borderColor: 'var(--border)',
            }}
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                <Zap className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-emerald-400">Bench Boost</h3>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>All 3 bench players score full points</p>
              </div>
            </div>
            <div>
              {bbStatus?.benchBoostUsed ? (
                <span className="rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
                  {bbStatus.benchBoostGameweekNumber != null
                    ? `Used GW ${bbStatus.benchBoostGameweekNumber}`
                    : 'Used · gameweek unavailable'}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => openModal('bench-boost')}
                  disabled={!hasUpcomingGw || !chipActivationAvailable}
                  className="rounded-xl border border-emerald-500/40 bg-emerald-500/20 px-3.5 py-1.5 text-xs font-bold text-emerald-400 transition-colors hover:bg-emerald-500/30 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  Play Chip
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Roster Lineup Container */}
      <div className="w-full">
        <div className="rounded-2xl border p-4 sm:p-6 shadow-sm" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
            {loadError && (
              <div role="alert" className="mb-6 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-800 dark:text-rose-200">
                <p>{loadError}</p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {hasLoadedFantasyContext
                    ? 'Your last successfully loaded lineup is still shown.'
                    : 'Your squad could not be loaded, so an empty-squad message is not available.'}
                </p>
                <button
                  type="button"
                  onClick={retryFantasyContext}
                  disabled={loading}
                  className="mt-3 rounded-lg border border-rose-500/40 px-3 py-1.5 font-semibold hover:bg-rose-500/10 disabled:cursor-wait disabled:opacity-60"
                >
                  {loading ? 'Retrying…' : 'Retry'}
                </button>
              </div>
            )}
            {lineupLocked && (
              <div
                className="mb-6 flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-800 dark:text-red-200"
                role="status"
              >
                <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
                <div>
                  <p className="font-bold text-red-950 dark:text-red-100">Lineup locked for Gameweek {selectedGameweek?.gameweekNumber ?? gameweekId}</p>
                  <p className="mt-0.5 text-xs leading-5 text-red-800/90 dark:text-red-300">
                    The deadline has passed. Your saved lineup is read-only and can no longer be changed.
                  </p>
                </div>
              </div>
            )}

            {loading ? (
              <div className="animate-pulse space-y-6" role="status" aria-label="Loading lineup">
                <div className="grid grid-cols-1 gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-4 md:grid-cols-2">
                  <div className="h-10 rounded-xl bg-[var(--surface)]" />
                  <div className="h-10 rounded-xl bg-[var(--surface)]" />
                </div>
                <div className="space-y-3">
                  {[1, 2, 3, 4, 5].map((slot) => (
                    <div key={slot} className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-4">
                      <div className="mb-3 h-3 w-24 rounded bg-[var(--surface)]" />
                      <div className="h-10 rounded bg-[var(--surface)]" />
                      <div className="mt-3 h-10 w-40 rounded bg-[var(--surface)]" />
                    </div>
                  ))}
                </div>
                <div className="border-t border-[var(--border)] pt-6">
                  <div className="mb-3 h-3 w-36 rounded bg-[var(--surface-raised)]" />
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    {[1, 2, 3].map((slot) => (
                      <div key={slot} className="h-24 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)]" />
                    ))}
                  </div>
                </div>
              </div>
            ) : loadError && !hasLoadedFantasyContext ? (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-5 py-10 text-center text-sm text-[var(--text-secondary)]">
                Retry loading your squad to view or edit your lineup.
              </div>
            ) : ownedPlayers.length === 0 ? (
              <div data-guide="lineup-empty" className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface-raised)] px-6 py-12 text-center sm:px-10">
                <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-cyan-500/25 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300">
                  <Users className="h-7 w-7" aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-lg font-bold text-[var(--text-primary)]">Your lineup starts with a squad</h3>
                <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[var(--text-secondary)]">
                  Add players to your squad first, then return here to choose your starters and captain.
                </p>
                <Link
                  href="/transfers"
                  className="mt-5 inline-flex items-center gap-2 rounded-xl bg-cyan-600 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-cyan-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
                >
                  Build your squad
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            ) : (
              <div className="space-y-8">
                {/* Starting 5 */}
                <div data-guide="lineup-starters" data-tour="lineup-starters">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--accent-primary)' }}>
                      <span className="h-2 w-2 rounded-full bg-emerald-400"></span>
                      Starting Five (Active)
                    </h3>
                    <span className="text-xs text-[var(--text-muted)]">Active point scorers</span>
                  </div>

                  <div
                    role="group"
                    aria-label="Leadership selections"
                    className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border px-3 py-2 text-xs"
                    style={{ background: 'var(--surface-raised)', borderColor: 'var(--border)' }}
                  >
                    <span className="text-[var(--text-secondary)]">
                      Captain: <strong className="font-semibold text-[var(--text-primary)]">{captainPlayer?.in_game_name || captainPlayer?.name || 'Not selected'}</strong>
                    </span>
                    <span className="text-[var(--text-secondary)]">
                      Vice-Captain: <strong className="font-semibold text-[var(--text-primary)]">{viceCaptainPlayer?.in_game_name || viceCaptainPlayer?.name || 'Not selected'}</strong>
                    </span>
                  </div>

                  {/* Informational Guidance Notice */}
                  <div
                    className="mb-4 flex items-start gap-2.5 rounded-lg border p-3.5 text-sm leading-relaxed text-[var(--text-secondary)]"
                    style={{
                      background: 'color-mix(in srgb, #f59e0b 7%, var(--surface))',
                      borderColor: 'color-mix(in srgb, #f59e0b 30%, var(--border))',
                    }}
                  >
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                    <div>
                      <p className="mb-0.5 font-semibold text-[var(--text-primary)]">Lineup Selection Order</p>
                      <p>
                        Please assign your <span className="text-[var(--text-primary)] font-medium">5 core starting players</span> in the slots below first. Once selected, you can appoint your <span className="text-amber-600 dark:text-amber-400 font-semibold">Captain</span> and <span className="text-cyan-600 dark:text-cyan-400 font-semibold">Vice-Captain</span> from your starting lineup.
                      </p>
                      <p className="mt-1 text-[var(--text-muted)]">
                        Player points and form are from the latest gameweek with recorded scores, not necessarily the selected lineup gameweek. Current-gameweek scores appear as matches are processed.
                      </p>
                    </div>
                  </div>

                  {/* Captain & Vice-Captain Controls */}
                  <div data-guide="lineup-captain-controls" data-tour="lineup-captain-controls" className="mb-4 grid grid-cols-1 gap-4 rounded-xl border p-4 md:grid-cols-2" style={{ background: "var(--surface-raised)", borderColor: "var(--border)" }}>
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label htmlFor="lineup-captain" className="block text-xs font-bold uppercase tracking-wider text-amber-400">Captain · 2x points</label>
                        {startingPlayerDetails.length === 0 && (
                          <span className="text-[11px] text-amber-400/70 italic">Pick starting 5 first</span>
                        )}
                      </div>
                      <select
                        id="lineup-captain"
                        value={lineup.find((entry) => entry.is_captain)?.player_id ?? ''}
                        onChange={(event) => event.target.value && setCaptain(Number(event.target.value), false)}
                        disabled={lineupLocked || startingPlayerDetails.length === 0}
                        className="w-full rounded-xl border border-amber-500/40 px-3.5 py-2 text-sm font-medium focus:border-amber-500 focus:outline-none disabled:opacity-50" style={{ background: "var(--surface)", color: "var(--text-primary)" }}
                      >
                        <option value="">{startingPlayerDetails.length === 0 ? 'Assign starting players below first' : 'Select captain'}</option>
                        {startingPlayerDetails.map((player) => {
                          const trendSymbol = player.form_trend === 'up' ? '▲' : player.form_trend === 'down' ? '▼' : '▬';
                          const gwPtsStr = player.last_gw_points != null ? `${formatPoints(player.last_gw_points)} pts ${trendSymbol}` : '';
                          const details = [player.primary_role, gwPtsStr].filter(Boolean).join(' · ');
                          return (
                            <option key={player.id} value={player.id}>
                              {player.in_game_name || player.name} {details ? `(${details})` : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label htmlFor="lineup-vice-captain" className="block text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">Vice-Captain · backup</label>
                        {startingPlayerDetails.length === 0 && (
                          <span className="text-[11px] text-[var(--text-muted)] italic">Pick starting 5 first</span>
                        )}
                      </div>
                      <select
                        id="lineup-vice-captain"
                        value={lineup.find((entry) => entry.is_vice_captain)?.player_id ?? ''}
                        onChange={(event) => event.target.value && setCaptain(Number(event.target.value), true)}
                        disabled={lineupLocked || startingPlayerDetails.length === 0}
                        className="w-full rounded-xl border px-3.5 py-2 text-sm font-medium focus:border-cyan-500 focus:outline-none disabled:opacity-50" style={{ background: "var(--surface)", borderColor: "var(--border)", color: "var(--text-primary)" }}
                      >
                        <option value="">{startingPlayerDetails.length === 0 ? 'Assign starting players below first' : 'Select vice-captain'}</option>
                        {startingPlayerDetails.map((player) => {
                          const trendSymbol = player.form_trend === 'up' ? '▲' : player.form_trend === 'down' ? '▼' : '▬';
                          const gwPtsStr = player.last_gw_points != null ? `${formatPoints(player.last_gw_points)} pts ${trendSymbol}` : '';
                          const details = [player.primary_role, gwPtsStr].filter(Boolean).join(' · ');
                          return (
                            <option key={player.id} value={player.id}>
                              {player.in_game_name || player.name} {details ? `(${details})` : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {['carry', 'mid', 'offlane', 'support', 'hard_support'].map((slot, index) => {
                      const selected = lineup.find((entry) => entry.slot === slot);
                      const eligiblePlayers = getEligiblePlayersForSlot(slot);
                      const roleMismatch = Boolean(
                        selected?.professional_players
                        && !isPlayerRoleCompatibleWithSlot(selected.professional_players.primary_role, slot),
                      );
                      const displayRole = slot === 'support' ? 'Support (Pos 4)' : slot === 'hard_support' ? 'Hard Support (Pos 5)' : slot.charAt(0).toUpperCase() + slot.slice(1);
                      return (
                        <div
                          key={slot}
                          data-guide={index === 0 ? 'lineup-first-slot' : undefined}
                          className={`rounded-xl border p-4 transition-all ${
                            roleMismatch
                              ? 'border-rose-400/70 dark:border-rose-500/50'
                              : 'hover:border-cyan-500/40'
                          }`}
                          style={{
                            background: 'var(--surface-raised)',
                            borderColor: roleMismatch ? undefined : 'var(--border)',
                          }}
                        >
                          <div className="flex items-center justify-between gap-2 mb-2">
                            <label htmlFor={`lineup-${slot}`} className="block text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                              {displayRole}
                            </label>
                            {roleMismatch ? (
                              <span className="rounded-full border border-rose-300 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300">
                                Role mismatch ({selected?.professional_players?.primary_role || 'Unassigned'})
                              </span>
                            ) : eligiblePlayers.length === 0 ? (
                              <span className="text-[11px] text-amber-400/80">No {displayRole} in your squad</span>
                            ) : null}
                          </div>
                          <select
                            id={`lineup-${slot}`}
                            value={selected?.player_id ?? ''}
                            disabled={lineupLocked}
                            onChange={(event) => {
                              if (!event.target.value) {
                                clearSlot(slot);
                              } else {
                                updateSlot(slot, Number(event.target.value));
                              }
                            }}
                            className="w-full rounded-xl border px-3.5 py-2 text-sm font-medium focus:border-cyan-500 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50" style={{ background: "var(--surface)", borderColor: "var(--border)", color: "var(--text-primary)" }}
                          >
                            <option value="">Select player ({displayRole})</option>
                            {roleMismatch && selected?.professional_players ? (
                              <option value={selected.player_id} disabled>
                                {selected.professional_players.in_game_name || selected.professional_players.name} ({selected.professional_players.primary_role || 'Unassigned'} — replace starter)
                              </option>
                            ) : null}
                            {eligiblePlayers.map((player) => {
                              const trendSymbol = player.form_trend === 'up' ? '▲' : player.form_trend === 'down' ? '▼' : '▬';
                              const priceStr = player.current_price != null ? formatPlayerPrice(player.current_price) : '';
                              const gwPtsStr = player.last_gw_points != null ? `${formatPoints(player.last_gw_points)} pts` : '';
                              const currentSlot = lineup.find((entry) => entry.player_id === player.id)?.slot;
                              const extras = [
                                player.primary_role,
                                priceStr,
                                gwPtsStr ? `Latest GW: ${gwPtsStr} ${trendSymbol}` : '',
                                currentSlot ? `Currently in ${formatLineupSlotName(currentSlot)}` : '',
                              ].filter(Boolean).join(' · ');
                              return (
                                <option key={player.id} value={player.id}>
                                  {player.in_game_name || player.name} {extras ? `(${extras})` : ''}
                                </option>
                              );
                            })}
                          </select>
                          {selected?.professional_players && (
                            <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border p-3.5 shadow-sm" style={{ background: "var(--surface)", borderColor: "var(--border)" }}>
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-secondary)]">
                                  {selected.professional_players.profile_image_url ? (
                                    <Image src={selected.professional_players.profile_image_url} alt={selected.professional_players.in_game_name || selected.professional_players.name} width={40} height={40} unoptimized={!canOptimizeImage(selected.professional_players.profile_image_url)} className="h-full w-full object-cover" />
                                  ) : (
                                    <span className="player-avatar-initials text-xs font-bold">{(selected.professional_players.in_game_name || selected.professional_players.name || 'P').slice(0, 2).toUpperCase()}</span>
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex min-w-0 items-center gap-2">
                                    <p className="truncate text-sm font-bold" style={{ color: "var(--text-primary)" }}>{selected.professional_players.in_game_name || selected.professional_players.name}</p>
                                    {selected.is_captain && (
                                      <span
                                        aria-label="Captain"
                                        title="Captain · earns 2× points"
                                        className="inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-white shadow-md"
                                        style={{
                                          background: 'linear-gradient(135deg, #f59e0b, #d97706)',
                                          boxShadow: '0 2px 8px rgba(245, 158, 11, 0.45)',
                                        }}
                                      >
                                        <span>C</span>
                                        <span className="text-[9px] font-bold opacity-90">2×</span>
                                      </span>
                                    )}
                                    {selected.is_vice_captain && !selected.is_captain && (
                                      <span
                                        aria-label="Vice-captain"
                                        title="Vice-captain · backup captain"
                                        className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black text-white shadow-md"
                                        style={{
                                          background: 'linear-gradient(135deg, #06b6d4, #0284c7)',
                                          boxShadow: '0 2px 6px rgba(6, 182, 212, 0.35)',
                                        }}
                                      >
                                        V
                                      </span>
                                    )}
                                  </div>
                                  <p className="truncate text-xs text-[var(--text-muted)]">{selected.professional_players.professional_teams?.name || 'Free Agent'} · <span className="text-amber-400/90 font-medium">{formatPlayerPrice(selected.professional_players.current_price)}</span></p>
                                </div>
                              </div>
                              <div className="flex items-center gap-3 shrink-0 text-right">
                                <div className="text-right">
                                  <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Latest GW</div>
                                  <div className="text-xs font-mono font-bold text-[var(--text-primary)] flex items-center justify-end gap-1">
                                    {formatPoints(selected.professional_players.last_gw_points ?? 0)} pts
                                    {selected.professional_players.form_trend === 'up' && (
                                      <TrendingUp className="w-3.5 h-3.5 text-emerald-400 inline" />
                                    )}
                                    {selected.professional_players.form_trend === 'down' && (
                                      <TrendingDown className="w-3.5 h-3.5 text-red-400 inline" />
                                    )}
                                    {(!selected.professional_players.form_trend || selected.professional_players.form_trend === 'flat') && (
                                      <Minus className="w-3.5 h-3.5 text-[var(--text-muted)] inline" />
                                    )}
                                  </div>
                                </div>
                                <div className="text-right border-l border-[var(--border)] pl-3">
                                  <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Avg</div>
                                  <div className="text-xs font-mono font-semibold text-[var(--text-secondary)]">
                                    {formatPoints(selected.professional_players.recent_points ?? 0)}
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}
                          {selected?.professional_players && (
                            <LineupFixtureDetails
                              player={selected.professional_players}
                              fixturesByTeam={fixturesByTeam}
                              difficultyByTeam={fixtureDifficultyByTeam}
                              loading={fixtureLoading}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                  </div>

                {/* Bench Substitutes */}
                <div data-guide="lineup-bench" data-tour="lineup-bench" className="border-t border-[var(--border)] pt-6">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-amber-400"></span>
                      Bench Substitutes (Reserves)
                    </h3>
                    <span className="text-xs text-[var(--text-muted)]">Auto-sub in order if starters miss</span>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    {['bench_1', 'bench_2', 'bench_3'].map((slot, index) => {
                      const selected = lineup.find((entry) => entry.slot === slot);
                      return (
                        <div
                          key={slot}
                          data-guide={index === 0 ? 'lineup-first-bench' : undefined}
                          className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-4"
                        >
                          <label htmlFor={`lineup-${slot}`} className="mb-2 block text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                            {slot.replace('_', ' ')}
                          </label>
                          <select
                            id={`lineup-${slot}`}
                            value={selected?.player_id ?? ''}
                            disabled={lineupLocked}
                            onChange={(event) => {
                              if (!event.target.value) {
                                clearSlot(slot);
                              } else {
                                updateSlot(slot, Number(event.target.value));
                              }
                            }}
                            className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] focus:border-cyan-500 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <option value="">Select player</option>
                            {ownedPlayers.map((player) => {
                              const trendSymbol = player.form_trend === 'up' ? '▲' : player.form_trend === 'down' ? '▼' : '▬';
                              const priceStr = player.current_price != null ? formatPlayerPrice(player.current_price) : '';
                              const gwPtsStr = player.last_gw_points != null ? `${formatPoints(player.last_gw_points)} pts` : '';
                              const currentSlot = lineup.find((entry) => entry.player_id === player.id)?.slot;
                              const extras = [
                                player.primary_role,
                                priceStr,
                                gwPtsStr ? `GW: ${gwPtsStr} ${trendSymbol}` : '',
                                currentSlot ? `Currently in ${formatLineupSlotName(currentSlot)}` : '',
                              ].filter(Boolean).join(' · ');
                              return (
                                <option key={player.id} value={player.id}>
                                  {player.in_game_name || player.name} {extras ? `(${extras})` : ''}
                                </option>
                              );
                            })}
                          </select>
                          {selected?.professional_players && (
                            <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border p-2.5 shadow-sm" style={{ background: "var(--surface)", borderColor: "var(--border)" }}>
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-secondary)]">
                                  {selected.professional_players.profile_image_url ? (
                                    <Image src={selected.professional_players.profile_image_url} alt={selected.professional_players.in_game_name || selected.professional_players.name} width={32} height={32} unoptimized={!canOptimizeImage(selected.professional_players.profile_image_url)} className="h-full w-full object-cover" />
                                  ) : (
                                    <span className="player-avatar-initials text-xs font-bold">{(selected.professional_players.in_game_name || selected.professional_players.name || 'P').slice(0, 2).toUpperCase()}</span>
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <p className="truncate text-xs font-bold" style={{ color: "var(--text-primary)" }}>{selected.professional_players.in_game_name || selected.professional_players.name}</p>
                                  <p className="truncate text-[11px] text-[var(--text-muted)]">{formatPlayerPrice(selected.professional_players.current_price)}</p>
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <div className="text-[9px] uppercase tracking-wider text-[var(--text-muted)]">Latest GW</div>
                                <div className="text-xs font-mono font-bold text-[var(--text-primary)] flex items-center justify-end gap-1">
                                  {formatPoints(selected.professional_players.last_gw_points ?? 0)}
                                  {selected.professional_players.form_trend === 'up' && (
                                    <TrendingUp className="w-3 h-3 text-emerald-400 inline" />
                                  )}
                                  {selected.professional_players.form_trend === 'down' && (
                                    <TrendingDown className="w-3 h-3 text-red-400 inline" />
                                  )}
                                  {(!selected.professional_players.form_trend || selected.professional_players.form_trend === 'flat') && (
                                    <Minus className="w-3 h-3 text-[var(--text-muted)] inline" />
                                  )}
                                </div>
                              </div>
                            </div>
                          )}
                          {selected?.professional_players && (
                            <LineupFixtureDetails
                              player={selected.professional_players}
                              fixturesByTeam={fixturesByTeam}
                              difficultyByTeam={fixtureDifficultyByTeam}
                              loading={fixtureLoading}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
      </div>

      {pendingGameweekId !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 py-6 backdrop-blur-sm">
          <div
            ref={gameweekChangeDialogRef}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="gameweek-change-title"
            aria-describedby="gameweek-change-description"
            tabIndex={-1}
            className="w-full max-w-md rounded-2xl border shadow-2xl"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-start gap-3 border-b border-[var(--border)] px-5 py-4">
              <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" aria-hidden="true" />
              <div>
                <h2 id="gameweek-change-title" className="text-lg font-bold text-[var(--text-primary)]">
                  Unsaved lineup changes
                </h2>
                <p id="gameweek-change-description" className="mt-1 text-sm leading-6 text-[var(--text-secondary)]">
                  Switching gameweeks will discard your unsaved lineup changes.
                  {pendingGameweek
                    ? ` Switch to Gameweek ${pendingGameweek.gameweekNumber}?`
                    : ''}
                </p>
              </div>
            </div>
            <div className="flex flex-col-reverse gap-2 px-5 py-4 sm:flex-row sm:justify-end">
              <button
                ref={gameweekChangeCancelRef}
                type="button"
                onClick={() => setPendingGameweekId(null)}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-4 py-2.5 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-muted)]"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={confirmGameweekChange}
                className="rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-amber-500"
              >
                Discard and Switch
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDeadlineSave && selectedGameweek && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 py-6 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setConfirmDeadlineSave(false);
          }}
        >
          <div
            ref={deadlineSaveDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="deadline-save-title"
            aria-describedby="deadline-save-description"
            tabIndex={-1}
            className="w-full max-w-md rounded-2xl border shadow-2xl" style={{ background: "var(--surface)", borderColor: "var(--border)" }}
          >
            <div className="flex items-start gap-3 border-b border-[var(--border)] px-5 py-4">
              <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" aria-hidden="true" />
              <div>
                <h2 id="deadline-save-title" className="text-lg font-bold text-[var(--text-primary)]">Deadline approaching</h2>
                <p className="mt-1 text-sm text-amber-700 dark:text-amber-300">
                  Deadline is in {deadlineCountdown ?? 'less than two hours'} for Gameweek {selectedGameweek.gameweekNumber}.
                </p>
              </div>
            </div>
            <div className="space-y-4 p-5">
              <p id="deadline-save-description" className="text-sm leading-6 text-[var(--text-secondary)]">
                Are you sure you want to save these lineup changes before the deadline locks your team?
                {selectedGameweek.deadline
                  ? ` Deadline: ${new Date(selectedGameweek.deadline).toLocaleString()}.`
                  : ''}
              </p>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  ref={deadlineSaveCancelRef}
                  type="button"
                  onClick={() => setConfirmDeadlineSave(false)}
                  className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-4 py-2.5 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-muted)]"
                >
                  Keep Editing
                </button>
                <button
                  type="button"
                  onClick={() => void saveLineup(true)}
                  disabled={saving}
                  className="rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-amber-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Lineup'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Chip Activation Modal */}
      {activeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm px-4">
          <div
            ref={chipDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="chip-activation-title"
            aria-describedby="chip-activation-description chip-activation-warning"
            tabIndex={-1}
            style={{ background: "var(--surface)", borderColor: "var(--border)" }}
            className={`border rounded-2xl shadow-2xl max-w-md w-full overflow-hidden ${
            activeModal === 'triple-captain'
              ? 'border-purple-500/30'
              : 'border-emerald-500/30'
          }`}
          >
            {/* Modal header */}
            <div className={`px-6 py-4 border-b ${
              activeModal === 'triple-captain'
                ? 'bg-purple-900/40 border-purple-500/20'
                : 'bg-emerald-900/40 border-emerald-500/20'
            }`}>
              <h2 id="chip-activation-title" className="text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
                <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${activeModal === 'triple-captain' ? 'bg-purple-500/15 text-purple-300' : 'bg-emerald-500/15 text-emerald-300'}`}>
                  {activeModal === 'triple-captain' ? <Sparkles className="h-4 w-4" aria-hidden="true" /> : <Zap className="h-4 w-4" aria-hidden="true" />}
                </span>
                {activeModal === 'triple-captain' ? 'Activate Triple Captain' : 'Activate Bench Boost'}
              </h2>
            </div>

            {/* Modal body */}
            <div className="p-6 space-y-4">
              {activeModal === 'triple-captain' ? (
                <p id="chip-activation-description" className="text-[var(--text-secondary)] text-sm leading-relaxed">
                  Your captain will earn <strong className="text-purple-400">3x points</strong> instead of the usual 2x for the upcoming gameweek.
                </p>
              ) : (
                <p id="chip-activation-description" className="text-[var(--text-secondary)] text-sm leading-relaxed">
                  All three of your bench players will <strong className="text-emerald-400">score their full points</strong> for the upcoming gameweek, in addition to your starting five.
                </p>
              )}

              <div id="chip-activation-warning" className="bg-amber-500/10 border border-amber-500/30 rounded p-3 text-xs text-amber-800 dark:text-amber-200">
                <strong>Warning:</strong> You can only use this chip once per season. This action cannot be undone once the gameweek deadline passes.
              </div>
            </div>

            {/* Modal footer */}
            <div className="px-6 py-4 flex justify-end gap-3 border-t" style={{ background: "var(--surface-raised)", borderColor: "var(--border)" }}>
              <button
                ref={chipCancelRef}
                type="button"
                onClick={closeChipModal}
                disabled={activating}
                className="px-4 py-2 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleActivate}
                disabled={activating}
                className={`text-white text-sm font-semibold px-6 py-2 rounded-lg transition-colors disabled:opacity-50 flex items-center gap-2 ${
                  activeModal === 'triple-captain'
                    ? 'bg-purple-600 hover:bg-purple-500 shadow-lg shadow-purple-900/20'
                    : 'bg-emerald-600 hover:bg-emerald-500 shadow-lg shadow-emerald-900/20'
                }`}
              >
                {activating ? (
                  <><SpinnerIcon /> Activating...</>
                ) : 'Confirm Activation'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
