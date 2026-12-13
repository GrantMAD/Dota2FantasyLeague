'use client';

import { useRef } from 'react';
import Image from 'next/image';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Minus,
  Plus,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { PriceSparkline } from '@/components/PriceSparkline';
import { canOptimizeImage } from '@/lib/optimized-image';
import { formatPlayerPrice } from '@/lib/format-price';
import type { FantasyPlayer as TransferPlayer } from '@/types/fantasy';
import {
  ROLE_ACCENTS,
  type TransferSortBy,
} from '../transfer-types';

interface TransferMarketTableProps {
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  displayedPlayers: TransferPlayer[];
  ownedPlayerIds: number[];
  buildingSelections: ReadonlyMap<number, TransferPlayer>;
  selectedPlayerIn: number | null;
  selectedPlayerOut: number | null;
  isBuilding: boolean;
  spotsRemaining: number;
  totalPlayers: number;
  page: number;
  pageSize: number;
  sortBy: TransferSortBy;
  sortDesc: boolean;
  onSortChange: (sortBy: TransferSortBy) => void;
  onPageChange: (page: number) => void;
  onPlayerOpen: (player: TransferPlayer) => void;
  onPlayerAction: (
    playerId: number,
    player: TransferPlayer,
    event: React.MouseEvent<HTMLButtonElement>,
  ) => void;
}

export function TransferMarketTable({
  loading,
  error,
  onRetry,
  displayedPlayers,
  ownedPlayerIds,
  buildingSelections,
  selectedPlayerIn,
  selectedPlayerOut,
  isBuilding,
  spotsRemaining,
  totalPlayers,
  page,
  pageSize,
  sortBy,
  sortDesc,
  onSortChange,
  onPageChange,
  onPlayerOpen,
  onPlayerAction,
}: TransferMarketTableProps) {
  const tableContainerRef = useRef<HTMLDivElement>(null);

  return (
        <div className="lg:col-span-3">
          {error && (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-rose-500/10 border border-rose-500/30 text-rose-800 dark:text-rose-200 px-4 py-3 rounded-xl mb-6 text-sm" role="alert">
              <span>{error}</span>
              <button
                type="button"
                onClick={onRetry}
                disabled={loading}
                className="shrink-0 rounded-lg border border-rose-500/40 px-3 py-1.5 font-semibold hover:bg-rose-500/10 disabled:cursor-wait disabled:opacity-60"
              >
                {loading ? 'Retrying…' : 'Retry'}
              </button>
            </div>
          )}

          {/* Market table */}
          <div ref={tableContainerRef} data-tour="transfers-table" className="bg-[var(--surface)] border border-[var(--border)] rounded-xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full table-fixed text-left border-collapse xl:table-auto">
                <thead>
                  <tr className="bg-[var(--surface-raised)] border-b border-[var(--border)]">
                    <th
                      scope="col"
                      aria-sort={sortBy === 'name' ? (sortDesc ? 'descending' : 'ascending') : 'none'}
                      className="w-[46%] px-3 py-3 text-xs font-semibold text-[var(--text-primary)] uppercase tracking-wider xl:w-auto xl:px-4"
                    >
                      <button
                        type="button"
                        onClick={() => onSortChange('name')}
                        aria-label={`Sort by player name${sortBy === 'name' ? `, currently ${sortDesc ? 'descending' : 'ascending'}` : ''}`}
                        className="flex items-center gap-1 rounded-sm hover:text-amber-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:hover:text-amber-400"
                      >
                        <span>Player</span>
                        {sortBy === 'name' && (
                          sortDesc ? <ArrowDown className="h-3 w-3 text-amber-500 dark:text-amber-400" /> : <ArrowUp className="h-3 w-3 text-amber-500 dark:text-amber-400" />
                        )}
                      </button>
                    </th>
                    <th scope="col" className="hidden px-4 py-3 text-xs font-semibold text-[var(--text-primary)] uppercase tracking-wider text-center xl:table-cell">Role</th>
                    <th
                      scope="col"
                      aria-sort={sortBy === 'price' ? (sortDesc ? 'descending' : 'ascending') : 'none'}
                      className="w-[28%] px-3 py-3 text-xs font-semibold text-[var(--text-primary)] uppercase tracking-wider text-right xl:w-auto xl:px-4"
                    >
                      <button
                        type="button"
                        onClick={() => onSortChange('price')}
                        aria-label={`Sort by price${sortBy === 'price' ? `, currently ${sortDesc ? 'descending' : 'ascending'}` : ''}`}
                        className="ml-auto flex items-center gap-1 rounded-sm hover:text-amber-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:hover:text-amber-400"
                      >
                        <span>Price</span>
                        {sortBy === 'price' && (
                          sortDesc ? <ArrowDown className="h-3 w-3 text-amber-500 dark:text-amber-400" /> : <ArrowUp className="h-3 w-3 text-amber-500 dark:text-amber-400" />
                        )}
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={sortBy === 'points' ? (sortDesc ? 'descending' : 'ascending') : 'none'}
                      className="hidden px-4 py-3 text-xs font-semibold text-[var(--text-primary)] uppercase tracking-wider text-right xl:table-cell"
                    >
                      <button
                        type="button"
                        onClick={() => onSortChange('points')}
                        aria-label={`Sort by form average${sortBy === 'points' ? `, currently ${sortDesc ? 'descending' : 'ascending'}` : ''}`}
                        className="ml-auto flex items-center gap-1 rounded-sm hover:text-amber-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:hover:text-amber-400"
                      >
                        <span>Form (Avg)</span>
                        {sortBy === 'points' && (
                          sortDesc ? <ArrowDown className="h-3 w-3 text-amber-500 dark:text-amber-400" /> : <ArrowUp className="h-3 w-3 text-amber-500 dark:text-amber-400" />
                        )}
                      </button>
                    </th>
                    <th
                      scope="col"
                      aria-sort={sortBy === 'ownership' ? (sortDesc ? 'descending' : 'ascending') : 'none'}
                      className="hidden px-4 py-3 text-xs font-semibold text-[var(--text-primary)] uppercase tracking-wider text-right xl:table-cell"
                    >
                      <button
                        type="button"
                        onClick={() => onSortChange('ownership')}
                        aria-label={`Sort by ownership${sortBy === 'ownership' ? `, currently ${sortDesc ? 'descending' : 'ascending'}` : ''}`}
                        className="ml-auto flex items-center gap-1 rounded-sm hover:text-amber-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:hover:text-amber-400"
                      >
                        <span>Own %</span>
                        {sortBy === 'ownership' && (
                          sortDesc ? <ArrowDown className="h-3 w-3 text-amber-500 dark:text-amber-400" /> : <ArrowUp className="h-3 w-3 text-amber-500 dark:text-amber-400" />
                        )}
                      </button>
                    </th>
                    <th scope="col" className="hidden px-4 py-3 text-xs font-semibold text-[var(--text-primary)] uppercase tracking-wider text-right xl:table-cell">Last GW</th>
                    <th scope="col" className="w-[26%] px-3 py-3 text-xs font-semibold text-[var(--text-primary)] uppercase tracking-wider text-center xl:w-auto xl:px-4">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {loading ? (
                    [1, 2, 3, 4, 5, 6].map((row) => (
                      <tr key={`transfer-skeleton-${row}`} className="animate-pulse">
                        <td className="px-3 py-3 xl:px-4">
                          <div className="flex items-center gap-3">
                            <div className="h-9 w-9 shrink-0 rounded-full bg-[var(--surface-muted)] xl:h-10 xl:w-10" />
                            <div className="space-y-2">
                              <div className="h-4 w-32 max-w-[30vw] rounded bg-[var(--surface-muted)]" />
                              <div className="h-3 w-20 rounded bg-[var(--surface-raised)]" />
                            </div>
                          </div>
                        </td>
                        <td className="hidden px-4 py-3 xl:table-cell"><div className="mx-auto h-6 w-16 rounded-full bg-[var(--surface-muted)]" /></td>
                        <td className="px-3 py-3 xl:px-4"><div className="ml-auto h-4 w-16 rounded bg-[var(--surface-muted)]" /></td>
                        <td className="hidden px-4 py-3 xl:table-cell"><div className="ml-auto h-4 w-12 rounded bg-[var(--surface-muted)]" /></td>
                        <td className="hidden px-4 py-3 xl:table-cell"><div className="ml-auto h-4 w-12 rounded bg-[var(--surface-muted)]" /></td>
                        <td className="hidden px-4 py-3 xl:table-cell"><div className="ml-auto h-4 w-12 rounded bg-[var(--surface-muted)]" /></td>
                        <td className="px-3 py-3 xl:px-4"><div className="mx-auto h-8 w-8 rounded-lg bg-[var(--surface-muted)] xl:h-8 xl:w-20" /></td>
                      </tr>
                    ))
                  ) : error ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-[var(--text-muted)]">
                        The player market could not be loaded.
                      </td>
                    </tr>
                  ) : displayedPlayers.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-[var(--text-muted)]">No players found matching your criteria.</td>
                    </tr>
                  ) : (
                    displayedPlayers.map((player, index) => {
                      const isOwned = ownedPlayerIds.includes(player.id);
                      const isSelected = buildingSelections.has(player.id) || selectedPlayerIn === player.id;
                      const priceChange = typeof player.price_change === 'number' ? player.price_change : null;
                      const roleAccent = ROLE_ACCENTS[player.primary_role || ''] || 'var(--border)';
                      return (
                        <tr
                          key={player.id}
                          onClick={() => onPlayerOpen(player)}
                          style={{
                            borderLeftColor: roleAccent,
                            boxShadow: `inset 3px 0 8px -4px color-mix(in srgb, ${roleAccent} 75%, transparent)`,
                            animationDelay: `${Math.min(index, 12) * 65}ms`,
                          }}
                          className={`animate-stagger-item group cursor-pointer border-l-[3px] transition-colors ${
                            isSelected
                              ? 'bg-amber-500/10 ring-1 ring-inset ring-amber-400/60'
                              : isOwned
                                ? 'bg-emerald-500/10 hover:bg-emerald-500/15'
                                : 'hover:bg-[var(--surface-raised)]'
                          }`}
                        >
                          <td className="px-3 py-3 xl:px-4">
                            <div className="flex items-center gap-2 xl:gap-3">
                              <div className={`h-9 w-9 xl:h-10 xl:w-10 rounded-full border overflow-hidden shrink-0 flex items-center justify-center ${
                                isOwned ? 'bg-[var(--surface)] border-emerald-500/50' : 'bg-[var(--surface-raised)] border-[var(--border)]'
                              }`}>
                                {player.profile_image_url ? (
                                  <Image src={player.profile_image_url} alt={player.in_game_name || player.name} width={40} height={40} unoptimized={!canOptimizeImage(player.profile_image_url)} className="w-full h-full object-cover" />
                                ) : (
                                  <span className="player-avatar-initials text-xs font-bold text-[var(--text-primary)]">
                                    {(player.in_game_name || player.name || '').substring(0, 2).toUpperCase()}
                                  </span>
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex min-w-0 items-center gap-1.5 font-bold text-[var(--text-primary)] transition-colors group-hover:text-amber-500">
                                  <button
                                    type="button"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      onPlayerOpen(player);
                                    }}
                                    aria-label={`View ${player.in_game_name || player.name} details`}
                                    className="min-w-0 truncate rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                                    title={player.in_game_name || player.name}
                                  >
                                    {player.in_game_name || player.name}
                                  </button>
                                  {isOwned && (
                                    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-emerald-500/30 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                                      <CheckCircle2 className="h-3 w-3 shrink-0" />
                                      In Squad
                                    </span>
                                  )}
                                  {isSelected && (
                                    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-amber-500/30 bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                      <CheckCircle2 className="h-3 w-3 shrink-0" />
                                      Selected
                                    </span>
                                  )}
                                </div>
                                <div className="truncate text-xs text-[var(--text-muted)]">{player.professional_teams?.name || 'Free Agent'}</div>
                                <span
                                  className="transfer-role-badge mt-1 inline-block rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase xl:hidden"
                                  style={{
                                    color: roleAccent,
                                    borderColor: roleAccent,
                                    backgroundColor: `color-mix(in srgb, ${roleAccent} 12%, transparent)`,
                                  }}
                                >
                                  {player.primary_role || 'Flexible'}
                                </span>
                                <div className="mt-1 flex flex-wrap gap-x-2 text-[10px] text-[var(--text-muted)] xl:hidden">
                                  <span>Form {player.recent_points ?? '—'}</span>
                                  <span>
                                    Own {player.ownership_percentage != null
                                      ? `${Number(player.ownership_percentage).toFixed(1)}%`
                                      : '—'}
                                  </span>
                                  <span>Last GW {player.gameweek_points ?? '—'}</span>
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="hidden px-4 py-3 text-center xl:table-cell">
                            <span
                              className="transfer-role-badge inline-block rounded border px-2 py-1 text-[10px] font-bold uppercase"
                              style={{
                                color: roleAccent,
                                borderColor: roleAccent,
                                backgroundColor: `color-mix(in srgb, ${roleAccent} 12%, transparent)`,
                              }}
                            >
                              {player.primary_role || 'Flexible'}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-right xl:px-4">
                            <div className="flex flex-col items-end gap-1">
                              <span className="text-xs font-mono font-bold text-amber-700 dark:text-amber-300 xl:text-base">{formatPlayerPrice(player.current_price)}</span>
                              <div className="hidden items-center gap-1.5 xl:flex">
                                <PriceSparkline data={player.price_history} width={48} height={14} themeAware />
                                {priceChange !== null && priceChange !== 0 ? (
                                  <span
                                    title={`Price ${priceChange > 0 ? 'increased' : 'decreased'} by ${Math.abs(priceChange).toFixed(1)}M`}
                                    className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[10px] font-mono font-bold ${
                                    priceChange > 0
                                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                      : 'border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                  }`}>
                                    {priceChange > 0 ? (
                                      <>
                                        <TrendingUp className="h-2.5 w-2.5 shrink-0" />
                                        +${Math.abs(priceChange).toFixed(1)}M
                                      </>
                                    ) : (
                                      <>
                                        <TrendingDown className="h-2.5 w-2.5 shrink-0" />
                                        -${Math.abs(priceChange).toFixed(1)}M
                                      </>
                                    )}
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-mono text-[var(--text-muted)]">—</span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="hidden px-4 py-3 text-right xl:table-cell">
                            <div className="transfer-form-average text-sm text-[var(--text-primary)] font-mono">{player.recent_points ?? '-'}</div>
                          </td>
                          <td className="hidden px-4 py-3 text-right xl:table-cell">
                            <div className="text-sm text-[var(--text-secondary)] font-mono">
                              {player.ownership_percentage != null ? `${Number(player.ownership_percentage).toFixed(1)}%` : '—'}
                            </div>
                          </td>
                          <td className="hidden px-4 py-3 text-right xl:table-cell">
                            <div className="text-sm font-bold text-[var(--text-primary)] font-mono">{player.gameweek_points ?? '-'}</div>
                          </td>
                          <td className="px-3 py-3 text-center xl:px-4" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={(e) => onPlayerAction(player.id, player, e)}
                              disabled={!isOwned && isBuilding && spotsRemaining <= 0}
                              aria-label={
                                isOwned
                                  ? `Remove ${player.in_game_name || player.name} from squad`
                                  : isBuilding && spotsRemaining <= 0
                                    ? `Select ${player.in_game_name || player.name}; squad is full`
                                    : `Select ${player.in_game_name || player.name}`
                              }
                              className={`transfer-action-button inline-flex min-h-11 min-w-11 items-center justify-center p-2 rounded-lg font-medium text-xs transition-all shadow-sm xl:min-h-8 xl:min-w-8 ${
                                isOwned
                                  ? selectedPlayerOut === player.id
                                    ? 'bg-red-600 text-white ring-2 ring-red-400'
                                    : 'bg-[var(--surface-raised)] hover:bg-red-600 text-[var(--text-secondary)] hover:text-white border border-[var(--border)]'
                                  : isBuilding
                                  ? buildingSelections.has(player.id)
                                    ? 'bg-amber-500 text-slate-950 ring-2 ring-amber-300 font-bold'
                                    : spotsRemaining <= 0
                                    ? 'bg-[var(--surface-muted)] text-[var(--text-muted)] cursor-not-allowed border border-[var(--border)]'
                                    : 'bg-[var(--surface-raised)] hover:bg-emerald-600 text-[var(--text-primary)] hover:text-white border border-[var(--border)]'
                                  : selectedPlayerIn === player.id
                                  ? 'bg-amber-500 text-slate-950 ring-2 ring-amber-300 font-bold'
                                  : 'bg-[var(--surface-raised)] hover:bg-emerald-600 text-[var(--text-primary)] hover:text-white border border-[var(--border)]'
                              }`}
                              title={
                                isOwned ? 'In your squad' :
                                isSelected ? 'Click to deselect' :
                                isBuilding && spotsRemaining <= 0 ? undefined :
                                isBuilding ? 'Click to select' : 'Select to buy'
                              }
                            >
                              {isOwned ? (
                                <Minus className="w-4 h-4" />
                              ) : isSelected ? (
                                <CheckCircle2 className="w-4 h-4" />
                              ) : (
                                <Plus className="w-4 h-4" />
                              )}
                            </button>
                            {!isOwned && isBuilding && spotsRemaining <= 0 && (
                              <span className="mt-1 block text-[10px] font-medium text-[var(--text-muted)]">
                                Squad full
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 px-6 py-4 border-t border-[var(--border)] bg-[var(--surface-raised)]">
              <div className="text-xs text-[var(--text-secondary)]">
                Showing{' '}
                <span className="font-semibold text-[var(--text-primary)]">
                  {totalPlayers === 0 ? 0 : (page - 1) * pageSize + 1}
                </span>{' '}
                to{' '}
                <span className="font-semibold text-[var(--text-primary)]">
                  {Math.min(page * pageSize, totalPlayers)}
                </span>{' '}
                of <span className="font-semibold text-[var(--text-primary)]">{totalPlayers}</span> players
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1 || loading}
                  onClick={() => {
                    onPageChange(Math.max(1, page - 1));
                    tableContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-muted)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  ← Previous
                </button>

                <div className="flex items-center gap-1 text-xs text-[var(--text-secondary)]">
                  <span className="px-2 py-1 rounded bg-[var(--surface-muted)] font-mono font-bold text-amber-500 dark:text-amber-400">
                    {page}
                  </span>
                  <span className="text-[var(--text-muted)]">/</span>
                  <span className="font-mono text-[var(--text-muted)]">
                    {Math.max(1, Math.ceil(totalPlayers / pageSize))}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={page >= Math.ceil(totalPlayers / pageSize) || loading}
                  onClick={() => {
                    onPageChange(page + 1);
                    tableContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-muted)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Next →
                </button>
              </div>
            </div>
          </div>
        </div>
  );
}
