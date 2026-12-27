'use client';

import { Suspense, useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  ArrowLeftRight,
  Sparkles,
  Zap,
} from 'lucide-react';
import { fetchWithAuth } from '@/lib/fetch-with-auth';
import { useToast } from '@/components/Toast';
import { useAccessibleDialog } from '@/components/use-accessible-dialog';
import { DifferentialScoutPanel } from '@/components/DifferentialScoutPanel';
import { DataFreshnessBadge } from '@/components/DataFreshnessBadge';
import { PageSkeleton } from '@/components/PageSkeleton';
import type { FantasyPlayer as TransferPlayer } from '@/types/fantasy';
import { TransferMarketFilters } from './components/TransferMarketFilters';
import { TransferMarketTable } from './components/TransferMarketTable';
import { TransferSquadPanel } from './components/TransferSquadPanel';
import dynamic from 'next/dynamic';
import { TransferSuggestionsPanel } from './components/TransferSuggestionsPanel';

const TransferPlayerDetailsModal = dynamic(
  () => import('./components/TransferPlayerDetailsModal').then((mod) => mod.TransferPlayerDetailsModal),
);
import {
  STARTER_ROLES,
  SQUAD_MAX_SIZE,
  type StarterRole,
  type TransferOwnershipFilter,
  type TransferSortBy,
  type TransferSuggestion,
  type TransferSuggestionSummary,
} from './transfer-types';

function TransfersPageContent() {
  const toast = useToast();
  const searchParams = useSearchParams();
  const quickAddPlayerIdParam = searchParams.get('playerId');
  const quickAddPlayerId = quickAddPlayerIdParam ? Number(quickAddPlayerIdParam) : null;
  const quickAddPlayerOutIdParam = searchParams.get('playerOutId') ?? searchParams.get('sellPlayerId');
  const quickAddPlayerOutId = quickAddPlayerOutIdParam ? Number(quickAddPlayerOutIdParam) : null;
  const lastHandledQuickAddPlayerId = useRef<number | null>(null);
  const lastHandledQuickAddPlayerOutId = useRef<number | null>(null);
  const currentQuickAddPlayerId = useRef<number | null>(quickAddPlayerId);
  const currentQuickAddPlayerOutId = useRef<number | null>(quickAddPlayerOutId);
  const [players, setPlayers] = useState<TransferPlayer[]>([]);
  const [loading, setLoading] = useState(true);
  const [marketError, setMarketError] = useState<string | null>(null);
  const [marketRetryCount, setMarketRetryCount] = useState(0);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>(() => {
    const requestedRole = searchParams.get('role');
    return STARTER_ROLES.find((role) => role === requestedRole) ?? '';
  });
  const [ownershipFilter, setOwnershipFilter] = useState<TransferOwnershipFilter>('all');
  const [pinOwnedFirst, setPinOwnedFirst] = useState(true);
  const [sortBy, setSortBy] = useState<TransferSortBy>('price');
  const [sortDesc, setSortDesc] = useState(true);
  const [fantasySeasonId, setFantasySeasonId] = useState<number | null>(null);
  const [budget, setBudget] = useState<number | null>(null);
  const [freeTransfers, setFreeTransfers] = useState(2);
  const [wildcardUsed, setWildcardUsed] = useState(false);
  const [wildcardUsedGameweekNumber, setWildcardUsedGameweekNumber] = useState<number | null>(null);
  const [ownedPlayerIds, setOwnedPlayerIds] = useState<number[]>([]);
  const [ownedPlayerCosts, setOwnedPlayerCosts] = useState<Map<number, number>>(new Map());
  const [transferContextReady, setTransferContextReady] = useState(false);
  const [transferContextError, setTransferContextError] = useState<string | null>(null);
  const [transferContextRetryCount, setTransferContextRetryCount] = useState(0);
  const [transferSuggestions, setTransferSuggestions] = useState<TransferSuggestion[]>([]);
  const [transferSuggestionsSummary, setTransferSuggestionsSummary] = useState<TransferSuggestionSummary | null>(null);
  const [transferSuggestionsLoading, setTransferSuggestionsLoading] = useState(false);
  const [transferSuggestionsError, setTransferSuggestionsError] = useState<string | null>(null);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [quickAddPlayer, setQuickAddPlayer] = useState<TransferPlayer | null>(null);
  // Building mode: multi-select keyed by player ID so details survive filter/page changes
  const [buildingSelections, setBuildingSelections] = useState<Map<number, TransferPlayer>>(new Map());
  // Transfer mode: single swap
  const [selectedPlayerIn, setSelectedPlayerIn] = useState<number | null>(null);
  const [selectedPlayerOut, setSelectedPlayerOut] = useState<number | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [wildcardConfirmationOpen, setWildcardConfirmationOpen] = useState(false);
  const wildcardCancelRef = useRef<HTMLButtonElement>(null);
  const closeWildcardConfirmation = () => {
    if (!actionLoading) setWildcardConfirmationOpen(false);
  };
  const wildcardConfirmationDialogRef = useAccessibleDialog<HTMLDivElement>({
    open: wildcardConfirmationOpen,
    onClose: closeWildcardConfirmation,
    initialFocusRef: wildcardCancelRef,
  });

  // Pagination state
  const [page, setPage] = useState(1);
  const [totalPlayers, setTotalPlayers] = useState(0);
  const pageSize = 20;

  // Stored details for selected owned players in case they are on a different market page
  const [ownedPlayersMap, setOwnedPlayersMap] = useState<Map<number, TransferPlayer>>(new Map());

  // Player Detail Modal state
  const [modalPlayer, setModalPlayer] = useState<TransferPlayer | null>(null);
  const [modalLoading, setModalLoading] = useState(false);

  // 1. Initial transfer context
  useEffect(() => {
    let cancelled = false;
    async function fetchContext() {
      setTransferContextReady(false);
      setTransferContextError(null);
      try {
        const contextRes = await fetchWithAuth('/api/fantasy/transfer-context');
        const context = await contextRes.json();
        if (!contextRes.ok) throw new Error(context.error || 'Failed to load transfer context');
        if (cancelled) return;

        const ownedIds: number[] = context.ownedPlayerIds || [];
        setFantasySeasonId(context.fantasySeasonId);
        setBudget(context.budget || 0);
        setFreeTransfers(context.freeTransfers || 0);
        setWildcardUsed(context.wildcardUsed || false);
        setWildcardUsedGameweekNumber(context.wildcardUsedGameweekNumber ?? null);
        setOwnedPlayerIds(ownedIds);
        setOwnedPlayerCosts(new Map<number, number>(
          (context.ownedPlayerCosts || [])
            .filter((entry: { playerId: number; cost: number | null }) => Number.isFinite(entry.cost))
            .map((entry: { playerId: number; cost: number }) => [entry.playerId, entry.cost])
        ));
        const basicOwnedPlayers = (context.ownedPlayers || []) as TransferPlayer[];
        setOwnedPlayersMap(new Map(basicOwnedPlayers.map((player) => [player.id, player])));

        if (ownedIds.length > 0) {
          void (async () => {
            try {
              const ownedRes = await fetchWithAuth(`/api/players?ids=${ownedIds.join(',')}&show_all=true`);
              const ownedData = await ownedRes.json();
              if (!ownedRes.ok) {
                throw new Error(ownedData.error || 'Failed to load owned player details.');
              }
              if (cancelled) return;

              const enrichedPlayers = new Map<number, TransferPlayer>();
              for (const player of (ownedData.data || [])) {
                enrichedPlayers.set(player.id, player);
              }
              setOwnedPlayersMap((current) => new Map([...current, ...enrichedPlayers]));
            } catch (err: unknown) {
              if (!cancelled) {
                console.error('Failed to enrich current squad player details', err);
              }
            }
          })();
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setTransferContextError(err instanceof Error ? err.message : 'Failed to load transfer context');
        }
      } finally {
        if (!cancelled) setTransferContextReady(true);
      }
    }

    void fetchContext();
    return () => {
      cancelled = true;
    };
  }, [transferContextRetryCount]);

  useEffect(() => {
    currentQuickAddPlayerId.current = quickAddPlayerId;
  }, [quickAddPlayerId]);

  useEffect(() => {
    currentQuickAddPlayerOutId.current = quickAddPlayerOutId;
  }, [quickAddPlayerOutId]);

  useEffect(() => {
    if (!Number.isInteger(quickAddPlayerOutId) || !quickAddPlayerOutId || quickAddPlayerOutId <= 0) {
      lastHandledQuickAddPlayerOutId.current = null;
      return;
    }
    if (!transferContextReady || lastHandledQuickAddPlayerOutId.current === quickAddPlayerOutId) return;

    if (ownedPlayerIds.length < SQUAD_MAX_SIZE) {
      lastHandledQuickAddPlayerOutId.current = quickAddPlayerOutId;
      return;
    }

    if (!ownedPlayerIds.includes(quickAddPlayerOutId)) {
      lastHandledQuickAddPlayerOutId.current = quickAddPlayerOutId;
      toast.info('Player not in squad', 'Only players currently in your squad can be selected for transfer out.');
      return;
    }

    lastHandledQuickAddPlayerOutId.current = quickAddPlayerOutId;
    const outgoing = players.find((player) => player.id === quickAddPlayerOutId) || ownedPlayersMap.get(quickAddPlayerOutId);
    const outgoingRole = outgoing?.primary_role ?? null;

    setTimeout(() => {
      setSelectedPlayerOut(quickAddPlayerOutId);
      if (outgoingRole) {
        setRoleFilter(outgoingRole);
        setPage(1);
      }
      toast.info('Player selected to transfer out', 'Choose a replacement player to complete the transfer.');
    }, 0);
  }, [fantasySeasonId, ownedPlayerIds, ownedPlayersMap, players, quickAddPlayerOutId, toast, transferContextReady]);

  const ownedPlayerIdsKey = ownedPlayerIds.join(',');

  useEffect(() => {
    if (!transferContextReady || !fantasySeasonId || ownedPlayerIds.length < SQUAD_MAX_SIZE) {
      return;
    }

    let cancelled = false;
    async function fetchSuggestions() {
      setTransferSuggestionsLoading(true);
      setTransferSuggestionsError(null);
      try {
        const response = await fetchWithAuth('/api/fantasy/transfer-suggestions');
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Failed to load transfer suggestions.');
        if (
          !Array.isArray(data.recommendations) ||
          typeof data.status !== 'string' ||
          !Number.isInteger(data.completed_gameweeks) ||
          !Number.isInteger(data.required_gameweeks) ||
          !Number.isInteger(data.priced_role_matched_candidates)
        ) {
          throw new Error('Transfer suggestions were returned in an unexpected format.');
        }
        if (!cancelled) {
          setTransferSuggestions(data.recommendations as TransferSuggestion[]);
          setTransferSuggestionsSummary({
            status: data.status,
            completed_gameweeks: data.completed_gameweeks,
            required_gameweeks: data.required_gameweeks,
            priced_role_matched_candidates: data.priced_role_matched_candidates,
          });
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setTransferSuggestionsError(err instanceof Error ? err.message : 'Failed to load transfer suggestions.');
          setSuggestionsOpen(true);
        }
      } finally {
        if (!cancelled) setTransferSuggestionsLoading(false);
      }
    }
    void fetchSuggestions();

    return () => {
      cancelled = true;
    };
  }, [fantasySeasonId, ownedPlayerIds.length, ownedPlayerIdsKey, transferContextReady]);

  useEffect(() => {
    if (!Number.isInteger(quickAddPlayerId) || !quickAddPlayerId || quickAddPlayerId <= 0) {
      lastHandledQuickAddPlayerId.current = null;
      return;
    }
    if (!transferContextReady || lastHandledQuickAddPlayerId.current === quickAddPlayerId) return;

    const playerId = quickAddPlayerId;
    lastHandledQuickAddPlayerId.current = playerId;

    async function selectQuickAddPlayer() {
      try {
        if (!fantasySeasonId) {
          throw new Error('Create a fantasy team before selecting players for your squad.');
        }
        if (ownedPlayerIds.includes(playerId)) {
          toast.info('Already in squad', 'This player is already part of your squad.');
          return;
        }

        const response = await fetchWithAuth(`/api/players?ids=${playerId}&show_all=true`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Failed to load the selected player.');
        const player = (data.data as TransferPlayer[] | undefined)?.find((item) => item.id === playerId);
        if (!player) throw new Error('This player could not be found in the transfer market.');
        if (player.availability_status?.toLowerCase() !== 'available') {
          throw new Error('This player is currently unavailable for selection.');
        }
        if (currentQuickAddPlayerId.current !== playerId) return;

        setQuickAddPlayer(player);

        if (ownedPlayerIds.length < SQUAD_MAX_SIZE) {
          if (ownedPlayerIds.length + buildingSelections.size >= SQUAD_MAX_SIZE) {
            toast.info('Squad full', 'Remove a selected player before adding another.');
            return;
          }
          setBuildingSelections((current) => new Map(current).set(player.id, player));
          toast.success('Player selected', `${player.in_game_name || player.name} is ready to add to your squad.`);
        } else {
          setSelectedPlayerIn(player.id);
          toast.info('Player selected', 'Choose a player from your squad to sell, then confirm the transfer.');
        }
      } catch (err: unknown) {
        if (currentQuickAddPlayerId.current === playerId) {
          toast.error('Unable to select player', err instanceof Error ? err.message : 'Please try again.');
        }
      }
    }

    void selectQuickAddPlayer();
  }, [buildingSelections.size, fantasySeasonId, ownedPlayerIds, quickAddPlayerId, toast, transferContextReady]);

  // 2. Fetch paginated players with debounce
  useEffect(() => {
    let cancelled = false;
    const timeoutId = setTimeout(async () => {
      try {
        setLoading(true);
        setMarketError(null);
        const queryParams = new URLSearchParams({
          limit: pageSize.toString(),
          offset: ((page - 1) * pageSize).toString(),
          sort: sortBy,
          desc: sortDesc ? 'true' : 'false',
        });
        if (search.trim()) queryParams.set('search', search.trim());
        if (roleFilter) queryParams.set('role', roleFilter);

        const playersRes = await fetchWithAuth(`/api/players?${queryParams.toString()}`);
        const data = await playersRes.json();
        if (!playersRes.ok) throw new Error(data.error || 'Failed to load players');
        if (cancelled) return;

        setPlayers(data.data || []);
        setTotalPlayers(data.total || 0);
      } catch (err: unknown) {
        if (!cancelled) {
          setMarketError(err instanceof Error ? err.message : 'Failed to load players');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
    };
  }, [search, roleFilter, page, sortBy, sortDesc, marketRetryCount]);

  const openPlayerModal = async (playerSummary: TransferPlayer) => {
    setModalPlayer(playerSummary);
    setModalLoading(true);
    try {
      const res = await fetchWithAuth(`/api/players/${playerSummary.id}`);
      if (res.ok) {
        const data = await res.json();
        setModalPlayer(data.player);
      }
    } catch {
      // Keep baseline playerSummary if detailed fetch fails
    } finally {
      setModalLoading(false);
    }
  };

  // Support and Hard Support are grouped together since pro data doesn't always
  // distinguish Pos 4 from Pos 5 — matches the API's .in() filter behaviour.
  const roleMatches = (playerRole: string | null | undefined, filter: string): boolean => {
    if (!filter) return true;
    if (!playerRole) return false;
    const supportGroup = ['Support', 'Hard Support'];
    if (supportGroup.includes(filter)) return supportGroup.includes(playerRole);
    return playerRole === filter;
  };

  const filteredPlayers = players.filter((p) => {
    if (search && !(p.in_game_name || p.name || '').toLowerCase().includes(search.toLowerCase())) return false;
    if (roleFilter && !roleMatches(p.primary_role, roleFilter)) return false;
    const isOwned = ownedPlayerIds.includes(p.id);
    if (ownershipFilter === 'owned' && !isOwned) return false;
    if (ownershipFilter === 'available' && isOwned) return false;
    return true;
  });

  // Keep a quick-added selection visible above the owned-squad pin and paginated market results.
  const displayedPlayers = (() => {
    const pinnedSelection = quickAddPlayer && (
      buildingSelections.has(quickAddPlayer.id) || selectedPlayerIn === quickAddPlayer.id
    ) ? quickAddPlayer : null;
    const availablePlayers = filteredPlayers.filter((player) => player.id !== pinnedSelection?.id);

    // Get all owned players from our map that match search and role filters
    const matchingOwnedSquad: TransferPlayer[] = [];
    if (pinOwnedFirst && ownershipFilter !== 'available') {
      ownedPlayersMap.forEach((p) => {
        if (search && !(p.in_game_name || p.name || '').toLowerCase().includes(search.toLowerCase())) return;
        if (roleFilter && !roleMatches(p.primary_role, roleFilter)) return;
        matchingOwnedSquad.push(p);
      });
    }

    const ownedIdSet = new Set(matchingOwnedSquad.map((p) => p.id));
    const marketPlayers = pinOwnedFirst && ownershipFilter !== 'available'
      ? availablePlayers.filter((p) => !ownedIdSet.has(p.id) && !ownedPlayerIds.includes(p.id))
      : availablePlayers;

    return [...(pinnedSelection ? [pinnedSelection] : []), ...matchingOwnedSquad, ...marketPlayers];
  })();

  // Normalise player role for squad slot purposes:
  // 'Hard Support' and 'Support' both map to the 'Support' slot since the DB
  // stores support players under either label interchangeably.
  const normaliseSlotRole = (role?: string | null): StarterRole | '' => {
    if (!role) return '';
    if (role === 'Hard Support') return 'Support';
    return role as StarterRole;
  };

  // Building mode: squad is below max size
  const isBuilding = ownedPlayerIds.length < SQUAD_MAX_SIZE;

  const selectedPlayerInDetails = players.find((player) => player.id === selectedPlayerIn) ||
    (quickAddPlayer?.id === selectedPlayerIn ? quickAddPlayer : undefined);
  const selectedPlayerOutDetails = players.find((player) => player.id === selectedPlayerOut) || (selectedPlayerOut ? ownedPlayersMap.get(selectedPlayerOut) : null);
  const rolesMatch = Boolean(
    selectedPlayerInDetails &&
    selectedPlayerOutDetails &&
    normaliseSlotRole(selectedPlayerInDetails.primary_role) === normaliseSlotRole(selectedPlayerOutDetails.primary_role)
  );
  const outgoingPlayerCost = selectedPlayerOut !== null ? ownedPlayerCosts.get(selectedPlayerOut) : undefined;
  const incomingPlayerPrice = selectedPlayerInDetails?.current_price;
  const selectedTransferBudgetAfter =
    budget !== null &&
    outgoingPlayerCost !== undefined &&
    incomingPlayerPrice !== null &&
    incomingPlayerPrice !== undefined &&
    Number.isFinite(incomingPlayerPrice)
      ? budget + outgoingPlayerCost - incomingPlayerPrice
      : null;
  const insufficientBank = selectedTransferBudgetAfter !== null && selectedTransferBudgetAfter < 0;
  const hasMobileActionBar = isBuilding
    ? buildingSelections.size > 0
    : selectedPlayerIn !== null || selectedPlayerOut !== null;
  const outgoingRecentForm = selectedPlayerOutDetails?.recent_points;
  const incomingRecentForm = selectedPlayerInDetails?.recent_points;
  const selectedRecentFormDelta =
    typeof outgoingRecentForm === 'number' &&
    Number.isFinite(outgoingRecentForm) &&
    typeof incomingRecentForm === 'number' &&
    Number.isFinite(incomingRecentForm)
      ? incomingRecentForm - outgoingRecentForm
      : null;

  const handlePlayerAction = (playerId: number, player?: TransferPlayer, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (ownedPlayerIds.includes(playerId)) {
      if (!isBuilding) setSelectedPlayerOut(selectedPlayerOut === playerId ? null : playerId);
    } else if (isBuilding) {
      const spotsLeft = SQUAD_MAX_SIZE - ownedPlayerIds.length - buildingSelections.size;
      setBuildingSelections((prev) => {
        const next = new Map(prev);
        if (next.has(playerId)) {
          next.delete(playerId);
        } else if (spotsLeft > 0 && player) {
          next.set(playerId, player);
        }
        return next;
      });
    } else {
      setSelectedPlayerIn(selectedPlayerIn === playerId ? null : playerId);
    }
  };

  // Derive role slots from both already-owned squad players AND building selections.
  // Owned players take precedence in starter slots.
  // Support-type players ('Support' or 'Hard Support') can fill EITHER the Support OR
  // Hard Support starter slot — first selected fills Support, second fills Hard Support.
  type SlotEntry = { player: TransferPlayer; isOwned: boolean };
  const selectedRolesFilled = new Map<StarterRole, SlotEntry>(); // slot -> player
  const benchSelections: SlotEntry[] = [];
  const SUPPORT_GROUP: StarterRole[] = ['Support', 'Hard Support'];

  // 1. First assign already owned players from the squad
  const allSquadCandidates: SlotEntry[] = [
    ...ownedPlayerIds.map((id) => {
      const p = ownedPlayersMap.get(id) || players.find((x) => x.id === id);
      return p ? { player: p, isOwned: true } : null;
    }).filter((x): x is SlotEntry => x !== null),
    ...[...buildingSelections.values()].map((p) => ({ player: p, isOwned: false })),
  ];

  for (const entry of allSquadCandidates) {
    const rawRole = entry.player.primary_role as StarterRole | undefined;
    const isSupportType = rawRole && SUPPORT_GROUP.includes(rawRole);

    if (isSupportType) {
      if (!selectedRolesFilled.has('Support')) {
        selectedRolesFilled.set('Support', entry);
      } else if (!selectedRolesFilled.has('Hard Support')) {
        selectedRolesFilled.set('Hard Support', entry);
      } else {
        benchSelections.push(entry);
      }
    } else if (rawRole && STARTER_ROLES.includes(rawRole) && !selectedRolesFilled.has(rawRole)) {
      selectedRolesFilled.set(rawRole, entry);
    } else {
      benchSelections.push(entry);
    }
  }
  const neededStarterRoles = STARTER_ROLES.filter((r) => !selectedRolesFilled.has(r));
  const benchSlotsTotal = SQUAD_MAX_SIZE - STARTER_ROLES.length; // 3
  const totalSelected = buildingSelections.size;
  const spotsRemaining = SQUAD_MAX_SIZE - ownedPlayerIds.length - totalSelected;
  const selectionCost = [...buildingSelections.values()].reduce(
    (sum, p) => sum + (p.current_price ?? 0),
    0
  );


  const submitAddToSquad = async () => {
    if (!fantasySeasonId || buildingSelections.size === 0) {
      toast.info('Select Players', 'Select the players you want in your squad, then confirm.');
      return;
    }
    const selectedIds = [...buildingSelections.keys()];
    setActionLoading(true);
    try {
      const response = await fetchWithAuth('/api/fantasy/squad/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fantasySeasonId, playerIds: selectedIds }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to add players');
      setBudget(Number(data.budget ?? budget));
      setOwnedPlayerIds((current) => [...current, ...selectedIds]);
      setBuildingSelections(new Map());
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fantasy:stats-updated'));
      }
      toast.success('Squad Updated', `${selectedIds.length} player${selectedIds.length > 1 ? 's' : ''} added! (${data.squadSize}/${data.squadMaxSize})`);
    } catch (err) {
      toast.error('Failed to Add Players', err instanceof Error ? err.message : 'Could not add players');
    } finally {
      setActionLoading(false);
    }
  };

  const submitTransfer = async () => {
    if (!fantasySeasonId || selectedPlayerIn === null || selectedPlayerOut === null) {
      toast.info('Select Players', 'Select one player to buy and one player to sell.');
      return;
    }
    if (selectedTransferBudgetAfter !== null && selectedTransferBudgetAfter < 0) {
      toast.error('Insufficient bank', 'Choose a cheaper player before confirming this transfer.');
      return;
    }
    setActionLoading(true);
    try {
      const response = await fetchWithAuth('/api/fantasy/transfer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fantasySeasonId, transfersIn: [selectedPlayerIn], transfersOut: [selectedPlayerOut] }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Transfer failed');
      setBudget(Number(data.budget ?? budget));
      setFreeTransfers(Number(data.free_transfers_remaining ?? freeTransfers));
      // Update owned IDs: remove outgoing, add incoming
      setOwnedPlayerIds((current) => [...current.filter((id) => id !== selectedPlayerOut), selectedPlayerIn]);
      // Update cost map: remove outgoing, add incoming at its current market price
      const incomingPlayer = players.find((p) => p.id === selectedPlayerIn);
      setOwnedPlayerCosts((current) => {
        const next = new Map(current);
        next.delete(selectedPlayerOut);
        if (incomingPlayer?.current_price != null) next.set(selectedPlayerIn, incomingPlayer.current_price);
        return next;
      });
      // Update players map: remove outgoing, add incoming so the new player pins correctly
      setOwnedPlayersMap((current) => {
        const next = new Map(current);
        next.delete(selectedPlayerOut);
        if (incomingPlayer) next.set(selectedPlayerIn, incomingPlayer);
        return next;
      });
      setSelectedPlayerIn(null);
      setSelectedPlayerOut(null);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fantasy:stats-updated'));
      }
      const playerInName = players.find((p) => p.id === selectedPlayerIn)?.in_game_name || 'The player';
      toast.success('Transfer Complete', `${playerInName} is now in your squad.`);
    } catch (err) {
      toast.error('Transfer Failed', err instanceof Error ? err.message : 'Transfer failed');
    } finally {
      setActionLoading(false);
    }
  };

  const selectSuggestedTransfer = async (suggestion: TransferSuggestion) => {
    setActionLoading(true);
    try {
      const response = await fetchWithAuth(
        `/api/players?ids=${suggestion.player_out_id},${suggestion.player_in_id}&show_all=true`,
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to load the suggested players.');
      const matchingPlayers = (data.data as TransferPlayer[] | undefined) ?? [];
      const outgoing = matchingPlayers.find((player) => player.id === suggestion.player_out_id);
      const incoming = matchingPlayers.find((player) => player.id === suggestion.player_in_id);
      if (!outgoing || !incoming) throw new Error('A suggested player is no longer available.');
      if (incoming.availability_status?.toLowerCase() !== 'available') {
        throw new Error('The suggested replacement is no longer available.');
      }

      setOwnedPlayersMap((current) => new Map(current).set(outgoing.id, outgoing));
      setQuickAddPlayer(incoming);
      setPlayers((current) => [
        ...current.filter((player) => player.id !== incoming.id),
        incoming,
      ]);
      setSelectedPlayerOut(outgoing.id);
      setSelectedPlayerIn(incoming.id);
      setSearch('');
      setRoleFilter('');
      setOwnershipFilter('all');
      setPage(1);
      toast.info('Suggested swap selected', 'Review the transfer details before confirming.');
    } catch (err: unknown) {
      toast.error('Unable to select suggestion', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setActionLoading(false);
    }
  };

  const selectScoutPlayer = async (playerId: number) => {
    let incoming = players.find((player) => player.id === playerId) ||
      (quickAddPlayer?.id === playerId ? quickAddPlayer : null);

    if (!incoming) {
      const response = await fetchWithAuth(`/api/players?ids=${playerId}&show_all=true`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to load the selected player.');
      const matchingPlayers = Array.isArray(data.data) ? data.data as TransferPlayer[] : [];
      incoming = matchingPlayers.find((player) => player.id === playerId) ?? null;
    }

    if (!incoming) throw new Error('The selected player is no longer available.');
    if (ownedPlayerIds.includes(playerId)) {
      throw new Error('This player is already in your squad.');
    }
    if (incoming.availability_status?.toLowerCase() !== 'available') {
      throw new Error('This player is no longer available for transfer.');
    }

    setQuickAddPlayer(incoming);
    setSelectedPlayerIn(playerId);
  };

  const activateWildcard = async () => {
    if (!fantasySeasonId) {
      toast.info('No Squad', 'Create a fantasy team before using the wildcard.');
      return;
    }
    if (wildcardUsed) {
      toast.info('Wildcard Already Used', 'Your season Wildcard has already been played.');
      setWildcardConfirmationOpen(false);
      return;
    }
    setActionLoading(true);
    try {
      const response = await fetchWithAuth('/api/fantasy/wildcard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fantasySeasonId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Wildcard activation failed');
      setWildcardUsed(true);
      setWildcardUsedGameweekNumber(
        Number.isInteger(data.gameweekNumber) ? data.gameweekNumber : null,
      );
      setFreeTransfers(99);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fantasy:stats-updated'));
      }
      setWildcardConfirmationOpen(false);
      toast.success('Wildcard Played', 'Unlimited free transfers are now active.');
    } catch (err) {
      toast.error('Wildcard Failed', err instanceof Error ? err.message : 'Wildcard activation failed');
    } finally {
      setActionLoading(false);
    }
  };

  const requestWildcardActivation = () => {
    if (!fantasySeasonId) {
      toast.info('No Squad', 'Create a fantasy team before using the wildcard.');
      return;
    }
    setWildcardConfirmationOpen(true);
  };

  if (transferContextError || !transferContextReady) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12">
        {!transferContextError ? (
          <PageSkeleton label="Loading transfer context" lines={5} className="mx-auto max-w-2xl" />
        ) : null}
        {transferContextError ? (
          <div role="alert" className="mx-auto mt-4 max-w-2xl rounded-xl border border-rose-500/30 bg-rose-500/10 p-5 text-sm text-rose-800 dark:text-rose-200">
            <p>{transferContextError}</p>
            <button
              type="button"
              onClick={() => setTransferContextRetryCount((count) => count + 1)}
              className="mt-3 rounded-lg border border-rose-500/40 px-3 py-1.5 font-semibold hover:bg-rose-500/10"
            >
              Retry
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end mb-8 gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3 mb-2">
            <h1 className="text-3xl font-bold text-[var(--text-primary)] flex items-center gap-3">
              <ArrowLeftRight className="w-8 h-8 text-amber-400 shrink-0" />
              <span>Transfer Market</span>
            </h1>
            <DataFreshnessBadge page="transfers" />
          </div>
          <p className="text-[var(--text-secondary)]">Click any player to inspect full stats, form, and match performance history</p>
        </div>
        <div className="bg-[var(--surface-raised)] border border-[var(--border)] rounded-lg px-4 py-2 flex items-center gap-4 shadow-sm">
          <div className="text-center">
            <div className="text-xs text-[var(--text-muted)] uppercase">Bank</div>
            {budget === null
              ? <div className="h-6 w-16 animate-pulse rounded bg-[var(--surface-muted)] mt-0.5" />
              : <div className="text-lg font-mono font-bold text-emerald-700 dark:text-emerald-300">${(budget).toFixed(1)}M</div>
            }
          </div>
          <div className="w-px h-8 bg-[var(--border)]"></div>
          <div className="text-center">
            <div className="text-xs text-[var(--text-muted)] uppercase">Free Transfers</div>
            <div className="text-lg font-bold text-[var(--text-primary)]">{freeTransfers}</div>
          </div>
        </div>
      </div>

      {/* Wildcard Alert Banner */}
      {!wildcardUsed ? (
        <div data-guide="transfer-wildcard" className="mb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-xl border border-amber-500/40 bg-linear-to-r from-amber-500/15 via-amber-500/10 to-transparent p-4 shadow-sm backdrop-blur-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30 shadow-inner">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-amber-400">Wildcard Chip Available</h3>
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300 border border-amber-500/30">
                  Ready
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                You can play your season Wildcard this gameweek to make unlimited free transfers with zero point deductions.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={actionLoading}
            onClick={requestWildcardActivation}
            className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 transition-colors shadow-md disabled:opacity-50"
          >
            <Zap className="h-3.5 w-3.5 fill-current" />
            Play Wildcard
          </button>
        </div>
      ) : (
        <div data-guide="transfer-wildcard" className="mb-6 flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--text-secondary)] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-500 dark:text-amber-300" />
            <div>
              <p className="font-semibold text-[var(--text-primary)]">
                {wildcardUsedGameweekNumber !== null
                  ? `Wildcard used in Gameweek ${wildcardUsedGameweekNumber}.`
                  : 'Wildcard has been used this season.'}
              </p>
              <p className="mt-1 text-[var(--text-muted)]">
                Wildcard is available once per season. You will have a new Wildcard when you join the next season.
                Standard transfer allowances apply now.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono text-[var(--text-muted)] uppercase tracking-wider">Used</span>
        </div>
      )}

      {wildcardConfirmationOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4 backdrop-blur-sm">
          <div
            ref={wildcardConfirmationDialogRef}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="wildcard-confirmation-title"
            aria-describedby="wildcard-confirmation-description wildcard-confirmation-warning"
            tabIndex={-1}
            className="w-full max-w-md overflow-hidden rounded-2xl border border-amber-500/30 bg-[var(--surface)] shadow-2xl"
          >
            <div className="border-b border-[var(--border)] bg-[var(--surface-raised)] px-6 py-4">
              <h2 id="wildcard-confirmation-title" className="flex items-center gap-2 text-lg font-bold text-[var(--text-primary)]">
                <Sparkles className="h-5 w-5 text-amber-400" aria-hidden="true" />
                Confirm Wildcard Activation
              </h2>
            </div>
            <div className="space-y-4 p-6">
              <p id="wildcard-confirmation-description" className="text-sm leading-relaxed text-[var(--text-secondary)]">
                Playing the Wildcard activates unlimited free transfers for this gameweek.
              </p>
              <div id="wildcard-confirmation-warning" className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
                <strong>Once-per-season chip:</strong> Confirming uses your Wildcard immediately. This action cannot be undone.
              </div>
            </div>
            <div className="flex justify-end gap-3 border-t border-[var(--border)] bg-[var(--surface-raised)] px-6 py-4">
              <button
                ref={wildcardCancelRef}
                type="button"
                onClick={closeWildcardConfirmation}
                disabled={actionLoading}
                className="rounded-lg border border-[var(--border)] px-4 py-2 text-sm font-semibold text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void activateWildcard()}
                disabled={actionLoading}
                className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {actionLoading ? 'Activating...' : 'Confirm Wildcard'}
              </button>
            </div>
          </div>
        </div>
      )}

      <TransferMarketFilters
        search={search}
        roleFilter={roleFilter}
        ownershipFilter={ownershipFilter}
        sortBy={sortBy}
        sortDesc={sortDesc}
        pinOwnedFirst={pinOwnedFirst}
        onSearchChange={(value) => {
          setSearch(value);
          setPage(1);
        }}
        onRoleChange={(value) => {
          setRoleFilter(value);
          setPage(1);
        }}
        onOwnershipChange={(value) => {
          setOwnershipFilter(value);
          setPage(1);
        }}
        onSortChange={(value) => {
          if (sortBy === value) setSortDesc((previous) => !previous);
          else {
            setSortBy(value);
            setSortDesc(value !== 'name');
          }
          setPage(1);
        }}
        onTogglePinOwnedFirst={() => setPinOwnedFirst((previous) => !previous)}
        onClear={() => {
          setSearch('');
          setRoleFilter('');
          setOwnershipFilter('all');
          setPage(1);
        }}
      />

      <DifferentialScoutPanel
        selectedPlayerInId={selectedPlayerIn}
        onSelectPlayerIn={selectScoutPlayer}
        defaultCollapsed
      />

      {ownedPlayerIds.length >= SQUAD_MAX_SIZE && fantasySeasonId ? (
        <TransferSuggestionsPanel
          suggestions={transferSuggestions}
          summary={transferSuggestionsSummary}
          loading={transferSuggestionsLoading}
          error={transferSuggestionsError}
          actionLoading={actionLoading}
          isOpen={suggestionsOpen}
          onToggle={() => setSuggestionsOpen((open) => !open)}
          onSelect={(suggestion) => void selectSuggestedTransfer(suggestion)}
        />
      ) : null}

      <div className={`grid grid-cols-1 gap-8 lg:grid-cols-4 ${hasMobileActionBar ? 'pb-28 lg:pb-0' : ''}`}>
        <TransferSquadPanel
          isBuilding={isBuilding}
          ownedPlayerIds={ownedPlayerIds}
          ownedPlayersMap={ownedPlayersMap}
          players={players}
          selectedPlayerOut={selectedPlayerOut}
          actionLoading={actionLoading}
          onSelectPlayerOut={setSelectedPlayerOut}
          build={{
            totalSelected,
            spotsRemaining,
            selectedRolesFilled,
            buildingSelections,
            benchSlotsTotal,
            benchSelections,
            selectionCost,
            neededStarterRoles,
            onRemoveSelection: (playerId) => {
              setBuildingSelections((previous) => {
                const next = new Map(previous);
                next.delete(playerId);
                return next;
              });
            },
            onSubmit: submitAddToSquad,
          }}
          review={{
            selectedPlayerIn,
            selectedPlayerInDetails,
            selectedPlayerOutDetails,
            rolesMatch,
            outgoingPlayerCost,
            incomingPlayerPrice,
            outgoingRecentForm,
            incomingRecentForm,
            freeTransfers,
            selectedTransferBudgetAfter,
            selectedRecentFormDelta,
            onSubmit: submitTransfer,
          }}
        />
        <TransferMarketTable
          loading={loading}
          error={marketError}
          onRetry={() => setMarketRetryCount((count) => count + 1)}
          displayedPlayers={displayedPlayers}
          ownedPlayerIds={ownedPlayerIds}
          buildingSelections={buildingSelections}
          selectedPlayerIn={selectedPlayerIn}
          selectedPlayerOut={selectedPlayerOut}
          isBuilding={isBuilding}
          spotsRemaining={spotsRemaining}
          totalPlayers={totalPlayers}
          page={page}
          pageSize={pageSize}
          sortBy={sortBy}
          sortDesc={sortDesc}
          onSortChange={(value) => {
            if (sortBy === value) setSortDesc((previous) => !previous);
            else {
              setSortBy(value);
              setSortDesc(value !== 'name');
            }
            setPage(1);
          }}
          onPageChange={setPage}
          onPlayerOpen={openPlayerModal}
          onPlayerAction={handlePlayerAction}
        />
      </div>

      {hasMobileActionBar && (
        <div
          role="region"
          aria-label="Mobile transfer actions"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[var(--surface)]/95 px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(15,23,42,0.12)] backdrop-blur-md lg:hidden"
        >
          {isBuilding ? (
            <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                  {totalSelected} selected · ${selectionCost.toFixed(1)}M
                </p>
                <p className="truncate text-[10px] text-[var(--text-muted)]">
                  {spotsRemaining} squad spot{spotsRemaining === 1 ? '' : 's'} remaining
                </p>
              </div>
              <button
                type="button"
                onClick={() => void submitAddToSquad()}
                disabled={actionLoading || buildingSelections.size === 0}
                className="min-h-11 shrink-0 rounded-lg bg-[var(--accent-primary)] px-4 text-xs font-bold text-white shadow-md transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {actionLoading ? 'Adding…' : `Add ${totalSelected} player${totalSelected === 1 ? '' : 's'}`}
              </button>
            </div>
          ) : (
            <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[var(--text-primary)]">Trade review</p>
                <p className="truncate text-[10px] text-[var(--text-secondary)]">
                  {selectedPlayerInDetails
                    ? `In: ${selectedPlayerInDetails.in_game_name || selectedPlayerInDetails.name}`
                    : 'Choose a player in'}
                  {' · '}
                  {selectedPlayerOutDetails
                    ? `Out: ${selectedPlayerOutDetails.in_game_name || selectedPlayerOutDetails.name}`
                    : 'Choose a player out'}
                </p>
                <p className={`truncate text-[10px] ${
                  insufficientBank || (selectedPlayerIn !== null && selectedPlayerOut !== null && !rolesMatch)
                    ? 'text-rose-700 dark:text-rose-300'
                    : 'text-[var(--text-muted)]'
                }`}>
                  {selectedTransferBudgetAfter !== null
                    ? `Bank after $${selectedTransferBudgetAfter.toFixed(1)}M`
                    : 'Bank after —'}
                  {' · '}
                  {selectedPlayerIn !== null && selectedPlayerOut !== null
                    ? !rolesMatch
                      ? 'Role mismatch'
                      : `${Math.max(0, 1 - freeTransfers) * 4}-point hit`
                    : `${freeTransfers} free transfer${freeTransfers === 1 ? '' : 's'} available`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void submitTransfer()}
                disabled={
                  actionLoading ||
                  selectedPlayerIn === null ||
                  selectedPlayerOut === null ||
                  !rolesMatch ||
                  insufficientBank
                }
                className="min-h-11 shrink-0 rounded-lg bg-[var(--accent-primary)] px-4 text-xs font-bold text-white shadow-md transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {actionLoading
                  ? 'Processing…'
                  : insufficientBank
                    ? 'Insufficient bank'
                    : selectedPlayerIn !== null && selectedPlayerOut !== null && !rolesMatch
                      ? 'Role mismatch'
                      : 'Confirm Transfer'}
              </button>
            </div>
          )}
        </div>
      )}

      {modalPlayer && (
        <TransferPlayerDetailsModal
          player={modalPlayer}
          loading={modalLoading}
          owned={ownedPlayerIds.includes(modalPlayer.id)}
          onClose={() => setModalPlayer(null)}
          onSelect={() => {
            handlePlayerAction(modalPlayer.id);
            setModalPlayer(null);
          }}
        />
      )}
    </div>
  );
}

export default function TransfersPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-12">
          <PageSkeleton label="Loading transfer market" lines={5} className="mx-auto max-w-2xl" />
        </div>
      }
    >
      <TransfersPageContent />
    </Suspense>
  );
}
