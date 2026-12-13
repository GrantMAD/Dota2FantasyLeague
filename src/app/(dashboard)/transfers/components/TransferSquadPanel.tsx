'use client';

import { Info } from 'lucide-react';
import { formatPlayerPrice } from '@/lib/format-price';
import type { FantasyPlayer as TransferPlayer } from '@/types/fantasy';
import { STARTER_ROLES, SQUAD_MAX_SIZE, type StarterRole } from '../transfer-types';

interface SquadPanelEntry {
  player: TransferPlayer;
  isOwned: boolean;
}

interface SquadBuildState {
  totalSelected: number;
  spotsRemaining: number;
  selectedRolesFilled: ReadonlyMap<StarterRole, SquadPanelEntry>;
  buildingSelections: ReadonlyMap<number, TransferPlayer>;
  benchSlotsTotal: number;
  benchSelections: SquadPanelEntry[];
  selectionCost: number;
  neededStarterRoles: StarterRole[];
  onRemoveSelection: (playerId: number) => void;
  onSubmit: () => void;
}

interface TransferReviewState {
  selectedPlayerIn: number | null;
  selectedPlayerInDetails: TransferPlayer | undefined;
  selectedPlayerOutDetails: TransferPlayer | null | undefined;
  rolesMatch: boolean;
  outgoingPlayerCost: number | undefined;
  incomingPlayerPrice: number | null | undefined;
  outgoingRecentForm: number | null | undefined;
  incomingRecentForm: number | null | undefined;
  freeTransfers: number;
  selectedTransferBudgetAfter: number | null;
  selectedRecentFormDelta: number | null;
  onSubmit: () => void;
}

interface TransferSquadPanelProps {
  isBuilding: boolean;
  ownedPlayerIds: number[];
  ownedPlayersMap: ReadonlyMap<number, TransferPlayer>;
  players: TransferPlayer[];
  selectedPlayerOut: number | null;
  actionLoading: boolean;
  onSelectPlayerOut: (playerId: number | null) => void;
  build: SquadBuildState;
  review: TransferReviewState;
}

export function TransferSquadPanel({
  isBuilding,
  ownedPlayerIds,
  ownedPlayersMap,
  players,
  selectedPlayerOut,
  actionLoading,
  onSelectPlayerOut,
  build,
  review,
}: TransferSquadPanelProps) {
  const {
    totalSelected,
    spotsRemaining,
    selectedRolesFilled,
    buildingSelections,
    benchSlotsTotal,
    benchSelections,
    selectionCost,
    neededStarterRoles,
    onRemoveSelection,
    onSubmit: submitAddToSquad,
  } = build;
  const {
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
  } = review;
  const transferSelected = selectedPlayerIn !== null && selectedPlayerOut !== null;
  const transferHitPoints = Math.max(0, 1 - freeTransfers) * 4;
  const freeTransfersAfter = Math.max(0, freeTransfers - 1);
  const insufficientBank = selectedTransferBudgetAfter !== null && selectedTransferBudgetAfter < 0;

  return (
<div className="lg:col-span-1 space-y-6">
          {!isBuilding && ownedPlayerIds.length > 0 && (
            <section className="rounded-xl border border-emerald-500/35 bg-[var(--surface)] p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">Your Squad</h3>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">Select a player to choose them for a transfer out.</p>
                </div>
                <span className="shrink-0 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  {ownedPlayerIds.length}/{SQUAD_MAX_SIZE}
                </span>
              </div>
              <ul className="space-y-1.5">
                {ownedPlayerIds.map((playerId) => {
                  const player = ownedPlayersMap.get(playerId) || players.find((entry) => entry.id === playerId);
                  const selected = selectedPlayerOut === playerId;
                  return (
                    <li key={playerId}>
                      <button
                        type="button"
                        disabled={!player || actionLoading}
                        onClick={() => onSelectPlayerOut(selected ? null : playerId)}
                        aria-pressed={selected}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors disabled:cursor-wait disabled:opacity-60 ${
                          selected
                            ? 'border-rose-500/50 bg-rose-500/10'
                            : 'border-[var(--border)] bg-[var(--surface-raised)] hover:border-emerald-500/40'
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-semibold text-[var(--text-primary)]">
                            {player ? player.in_game_name || player.name : 'Loading player…'}
                          </span>
                          <span className="block truncate text-[10px] text-[var(--text-muted)]">
                            {player?.primary_role || 'Role unavailable'}
                          </span>
                        </span>
                        <span className={`shrink-0 text-[10px] font-bold ${selected ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300'}`}>
                          {selected ? 'Selected out' : 'Owned'}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {isBuilding ? (
            // ── BUILDING MODE PANEL ────────────────────────────────────────────
            <div className="bg-[var(--surface)] border border-amber-500/40 rounded-xl p-5 shadow-sm">
              <h4 className="text-sm font-semibold text-amber-500 dark:text-amber-400 mb-1">Build Your Squad</h4>
              <p className="text-xs text-[var(--text-secondary)] mb-4">
                {ownedPlayerIds.length + totalSelected}/{SQUAD_MAX_SIZE} players · {spotsRemaining > 0 ? `${spotsRemaining} spot${spotsRemaining !== 1 ? 's' : ''} left` : 'Squad full!'}
              </p>

              {/* Starter role slots */}
              <div className="space-y-1.5 mb-3">
                {STARTER_ROLES.map((role) => {
                  const entry = selectedRolesFilled.get(role);
                  const p = entry?.player;
                  const isOwned = entry?.isOwned;
                  // Label the Support slot to hint it accepts Pos 4 & 5 players
                  const label = role === 'Support' ? 'Support (Pos 4)' : role === 'Hard Support' ? 'Hard Support (Pos 5)' : role;
                  return (
                    <div key={role} className={`flex items-center justify-between rounded-lg px-3 py-2 text-xs ${
                      p ? 'bg-emerald-500/10 border border-emerald-500/30' : 'bg-[var(--surface-raised)] border border-[var(--border)]'
                    }`}>
                      <span className={`font-semibold uppercase tracking-wider ${p ? 'text-emerald-700 dark:text-emerald-400' : 'text-[var(--text-muted)]'}`}>
                        {label}
                      </span>
                      {p ? (
                        <div className="flex items-center gap-2">
                          <span className="text-[var(--text-primary)] font-medium">{p.in_game_name || p.name}</span>
                          {isOwned ? (
                            <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/30">
                              Owned
                            </span>
                          ) : (
                            <button
                              onClick={() => onRemoveSelection(p.id)}
                              className="text-[var(--text-muted)] hover:text-rose-500 transition-colors"
                            >✕</button>
                          )}
                        </div>
                      ) : (
                        <span className="text-[var(--text-muted)] italic">Needed</span>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Support slot explainer */}
              <div className="flex items-start gap-2 bg-[var(--surface-raised)] border border-[var(--border)] rounded-lg px-3 py-2 mb-3">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-500 dark:text-amber-400" aria-hidden="true" />
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  <span className="text-[var(--text-primary)] font-medium">Support slots:</span> Pick any support-type player for both Pos 4 &amp; Pos 5 — your 1st pick fills <span className="text-[var(--text-primary)] font-semibold">Support (Pos 4)</span>, your 2nd fills <span className="text-[var(--text-primary)] font-semibold">Hard Support (Pos 5)</span>.
                </p>
              </div>

              {/* Bench slots */}
              <div className="space-y-1.5 mb-4">
                {Array.from({ length: benchSlotsTotal }).map((_, i) => {
                  const entry = benchSelections[i];
                  const p = entry?.player;
                  const isOwned = entry?.isOwned;
                  return (
                    <div key={`bench-${i}`} className={`flex items-center justify-between rounded-lg px-3 py-2 text-xs ${
                      p ? 'bg-[var(--surface-raised)] border border-[var(--border)]' : 'bg-[var(--surface-muted)]/40 border border-[var(--border)]'
                    }`}>
                      <span className="text-[var(--text-muted)] font-semibold uppercase tracking-wider">Bench {i + 1}</span>
                      {p ? (
                        <div className="flex items-center gap-2">
                          <span className="text-[var(--text-primary)]">{p.in_game_name || p.name}</span>
                          {isOwned ? (
                            <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/30">
                              Owned
                            </span>
                          ) : (
                            <button
                              onClick={() => onRemoveSelection(p.id)}
                              className="text-[var(--text-muted)] hover:text-rose-500 transition-colors"
                            >✕</button>
                          )}
                        </div>
                      ) : (
                        <span className="text-[var(--text-muted)] italic">Optional</span>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Cost summary */}
              {totalSelected > 0 && (
                <div className="flex justify-between text-xs mb-4 px-1">
                  <span className="text-[var(--text-secondary)]">Selection cost</span>
                  <span className="font-mono text-amber-500 dark:text-amber-400 font-bold">${selectionCost.toFixed(1)}M</span>
                </div>
              )}

              {neededStarterRoles.length > 0 && totalSelected > 0 && (
                <p className="text-xs text-amber-300/80 mb-3 bg-amber-900/20 border border-amber-700/30 rounded-lg px-3 py-2">
                  Still needed: {neededStarterRoles.join(', ')}
                </p>
              )}

              <button
                disabled={actionLoading || buildingSelections.size === 0}
                onClick={submitAddToSquad}
                className="hidden w-full bg-[var(--accent-primary)] text-white text-xs font-bold py-2.5 rounded-lg transition-opacity hover:opacity-90 disabled:opacity-50 shadow-md lg:block"
              >
                {actionLoading ? 'Adding...' : totalSelected === 0 ? 'Select players from the list →' : `Confirm ${totalSelected} Player${totalSelected !== 1 ? 's' : ''}`}
              </button>
            </div>
          ) : (selectedPlayerIn !== null || selectedPlayerOut !== null) && (
            // ── TRANSFER MODE PANEL ────────────────────────────────────────────
            <div id="trade-review-section" className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-lg lg:sticky lg:top-24">
              <div className="mb-4 flex items-center justify-between gap-3">
                <h4 className="text-sm font-bold text-[var(--text-primary)]">Trade review</h4>
                {selectedPlayerInDetails && selectedPlayerOutDetails && (
                  <span className={`rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${
                    rolesMatch
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                  }`}>
                    {rolesMatch ? 'Role match' : 'Role mismatch'}
                  </span>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-rose-500/35 bg-rose-500/5 p-3 shadow-[inset_0_1px_0_rgba(244,63,94,0.12)]">
                  <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-rose-700 dark:text-rose-300">Player out</p>
                  {selectedPlayerOutDetails ? (
                    <>
                      <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                        {selectedPlayerOutDetails.in_game_name || selectedPlayerOutDetails.name}
                      </p>
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">
                        {selectedPlayerOutDetails.primary_role || 'Role unknown'}
                      </p>
                      <div className="mt-3 flex justify-between gap-2 text-xs">
                        <span className="text-[var(--text-muted)]">Current sell value</span>
                        <span className="font-mono font-semibold text-[var(--text-primary)]">
                          {outgoingPlayerCost !== undefined ? formatPlayerPrice(outgoingPlayerCost) : 'Unavailable'}
                        </span>
                      </div>
                      <div className="mt-1 flex justify-between gap-2 text-xs">
                        <span className="text-[var(--text-muted)]">Recent form avg.</span>
                        <span className="font-mono text-[var(--text-primary)]">
                          {typeof outgoingRecentForm === 'number' ? `${outgoingRecentForm.toFixed(2)} pts` : '—'}
                        </span>
                      </div>
                    </>
                  ) : (
                    <p className="py-3 text-xs text-[var(--text-muted)]">Choose a squad player to sell.</p>
                  )}
                </div>
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-3 shadow-[inset_0_1px_0_rgba(16,185,129,0.12)]">
                  <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-emerald-700 dark:text-emerald-300">Player in</p>
                  {selectedPlayerInDetails ? (
                    <>
                      <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                        {selectedPlayerInDetails.in_game_name || selectedPlayerInDetails.name}
                      </p>
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">
                        {selectedPlayerInDetails.primary_role || 'Role unknown'}
                      </p>
                      <div className="mt-3 flex justify-between gap-2 text-xs">
                        <span className="text-[var(--text-muted)]">Market price</span>
                        <span className="font-mono font-semibold text-[var(--text-primary)]">
                          {typeof incomingPlayerPrice === 'number' ? formatPlayerPrice(incomingPlayerPrice) : 'Unavailable'}
                        </span>
                      </div>
                      <div className="mt-1 flex justify-between gap-2 text-xs">
                        <span className="text-[var(--text-muted)]">Recent form avg.</span>
                        <span className="font-mono text-[var(--text-primary)]">
                          {typeof incomingRecentForm === 'number' ? `${incomingRecentForm.toFixed(2)} pts` : '—'}
                        </span>
                      </div>
                    </>
                  ) : (
                    <p className="py-3 text-xs text-[var(--text-muted)]">Choose a player to buy.</p>
                  )}
                </div>
              </div>
              <div className="mt-3 grid gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-3 sm:grid-cols-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Estimated bank after</p>
                  <p className={`mt-1 font-mono text-lg font-bold ${insufficientBank ? 'text-rose-700 dark:text-rose-300' : 'text-[var(--text-primary)]'}`}>
                    {selectedTransferBudgetAfter !== null ? `$${selectedTransferBudgetAfter.toFixed(1)}M` : '—'}
                  </p>
                  <p className="text-[10px] leading-4 text-[var(--text-muted)]">
                    Uses the current market sell value for the outgoing player and incoming market price; the server confirms the final balance.
                  </p>
                </div>
                <div className="sm:border-l sm:border-[var(--border)] sm:pl-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Transfer impact</p>
                  <p className={`mt-1 inline-flex rounded-full border px-2 py-1 text-[10px] font-bold uppercase tracking-wide ${
                    !transferSelected
                      ? 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)]'
                      : transferHitPoints > 0
                        ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                        : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  }`}>
                    {!transferSelected
                      ? 'Select both players'
                      : transferHitPoints > 0
                        ? `${transferHitPoints}-point hit`
                        : 'No points hit'}
                  </p>
                  <p className="text-[10px] leading-4 text-[var(--text-muted)]">
                    {freeTransfers} free transfer{freeTransfers === 1 ? '' : 's'} available; {freeTransfersAfter} after this swap.
                  </p>
                </div>
                <div className="sm:border-l sm:border-[var(--border)] sm:pl-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Recent-form difference</p>
                  <p className={`mt-1 font-mono text-lg font-bold ${
                    selectedRecentFormDelta === null
                      ? 'text-[var(--text-primary)]'
                      : selectedRecentFormDelta >= 0
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-rose-700 dark:text-rose-300'
                  }`}>
                    {selectedRecentFormDelta === null
                      ? '—'
                      : `${selectedRecentFormDelta > 0 ? '+' : ''}${selectedRecentFormDelta.toFixed(2)} pts`}
                  </p>
                  <p className="text-[10px] leading-4 text-[var(--text-muted)]">
                    Difference between recent scoring averages, not a projected gameweek score.
                  </p>
                </div>
              </div>
              {insufficientBank && (
                <p role="alert" className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-800 dark:text-rose-200">
                  Insufficient bank. Choose a cheaper player to keep your estimated balance at or above zero.
                </p>
              )}
              {selectedPlayerIn !== null && selectedPlayerOut !== null && !rolesMatch && (
                <p className="mt-3 rounded border border-red-500/30 bg-red-500/10 p-2 text-xs text-red-300">
                  Transfers must be role-for-role. Select a {selectedPlayerOutDetails?.primary_role || 'matching'} to buy.
                </p>
              )}
              <button
                data-tour="transfers-action"
                disabled={actionLoading || selectedPlayerIn === null || selectedPlayerOut === null || !rolesMatch || insufficientBank}
                onClick={submitTransfer}
                className="mt-4 hidden w-full rounded-lg bg-[var(--accent-primary)] py-2.5 text-xs font-bold text-white shadow-md transition-opacity hover:opacity-90 disabled:opacity-50 lg:block"
              >
                {actionLoading ? 'Processing...' : 'Confirm Transfer'}
              </button>
            </div>
          )}
        </div>
  );
}
