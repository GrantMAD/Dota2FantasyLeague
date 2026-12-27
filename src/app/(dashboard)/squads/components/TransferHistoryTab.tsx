'use client';

import { useMemo } from 'react';
import { ArrowRight, TrendingDown } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { PageSkeleton } from '@/components/PageSkeleton';

export interface TransferHistoryRecord {
  id: number;
  createdAt: string;
  gameweekNumber: number | null;
  penaltyPoints: number | null;
  budgetImpact: number | null;
  moves: Array<{
    playerOut: string | null;
    playerIn: string | null;
    budgetImpact: number | null;
    netPointsNextThreeGameweeks: number | null;
    scoredGameweeks: number;
    scoringGameweeks: number[];
  }>;
}

export interface TransferInsight {
  playerOut: string;
  playerIn: string;
  netPoints: number;
  gameweekNumbers: number[];
}

export interface TransferHistoryAnalytics {
  netBudgetChange: number | null;
  pricedTransactions: number;
  totalTransactions: number;
  squadValueHistory: Array<{ gameweekNumber: number; value: number | null }>;
  bestTransfer: TransferInsight | null;
  worstTransfer: TransferInsight | null;
}

interface TransferHistoryTabProps {
  transferHistory: TransferHistoryRecord[];
  transferAnalytics: TransferHistoryAnalytics;
  historyLoading: boolean;
  historyError: string | null;
}

export function TransferHistoryTab({
  transferHistory,
  transferAnalytics,
  historyLoading,
  historyError,
}: TransferHistoryTabProps) {
  const historySummary = useMemo(() => {
    let totalMoves = 0;
    let totalPenalty = 0;
    const gameweeks = new Set<number>();

    for (const record of transferHistory) {
      totalMoves += record.moves.length;
      if (typeof record.penaltyPoints === 'number' && record.penaltyPoints > 0) {
        totalPenalty += record.penaltyPoints;
      }
      if (record.gameweekNumber !== null) {
        gameweeks.add(record.gameweekNumber);
      }
    }

    return {
      totalTransfers: transferHistory.length,
      totalMoves,
      totalPenalty,
      totalGameweeks: gameweeks.size,
    };
  }, [transferHistory]);

  return (
    <section
      role="tabpanel"
      aria-label="Transfer history"
      className="rounded-2xl border p-4 sm:p-6 shadow-sm"
      style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
    >
      {/* History Summary Tiles */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border p-3.5" style={{ background: 'var(--surface-raised)', borderColor: 'var(--border)' }}>
          <span className="block text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Total Transactions</span>
          {historyLoading ? (
            <div className="mt-2 h-6 w-12 rounded bg-[var(--surface-muted)] animate-pulse" />
          ) : (
            <span className="mt-1 block font-mono text-xl font-bold" style={{ color: 'var(--text-primary)' }}>{historySummary.totalTransfers}</span>
          )}
        </div>
        <div className="rounded-xl border p-3.5" style={{ background: 'var(--surface-raised)', borderColor: 'var(--border)' }}>
          <span className="block text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Total Moves</span>
          {historyLoading ? (
            <div className="mt-2 h-6 w-12 rounded bg-[var(--surface-muted)] animate-pulse" />
          ) : (
            <span className="mt-1 block font-mono text-xl font-bold text-cyan-400">{historySummary.totalMoves}</span>
          )}
        </div>
        <div className="rounded-xl border p-3.5" style={{ background: 'var(--surface-raised)', borderColor: 'var(--border)' }}>
          <span className="block text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Point Deductions</span>
          {historyLoading ? (
            <div className="mt-2 h-6 w-16 rounded bg-[var(--surface-muted)] animate-pulse" />
          ) : (
            <span className={`mt-1 block font-mono text-xl font-bold ${historySummary.totalPenalty > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
              {historySummary.totalPenalty > 0 ? `-${historySummary.totalPenalty} pts` : '0 pts'}
            </span>
          )}
        </div>
        <div className="rounded-xl border p-3.5" style={{ background: 'var(--surface-raised)', borderColor: 'var(--border)' }}>
          <span className="block text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Active Gameweeks</span>
          {historyLoading ? (
            <div className="mt-2 h-6 w-12 rounded bg-[var(--surface-muted)] animate-pulse" />
          ) : (
            <span className="mt-1 block font-mono text-xl font-bold text-amber-400">{historySummary.totalGameweeks}</span>
          )}
        </div>
      </div>

      <div className="mb-8 grid gap-4 xl:grid-cols-3">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-4">
          <span className="block text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Net Budget Change
          </span>
          {historyLoading ? (
            <div className="mt-2 space-y-2 animate-pulse">
              <div className="h-7 w-24 rounded bg-[var(--surface-muted)]" />
              <div className="h-3.5 w-44 max-w-full rounded bg-[var(--surface-muted)]" />
            </div>
          ) : (
            <>
              <span className={`mt-1 block font-mono text-2xl font-bold ${
                transferAnalytics.netBudgetChange === null
                  ? 'text-[var(--text-muted)]'
                  : transferAnalytics.netBudgetChange > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : transferAnalytics.netBudgetChange < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-[var(--text-primary)]'
              }`}>
                {transferAnalytics.netBudgetChange === null
                  ? 'Unavailable'
                  : `${transferAnalytics.netBudgetChange > 0 ? '+$' : transferAnalytics.netBudgetChange < 0 ? '-$' : '$'}${Math.abs(transferAnalytics.netBudgetChange).toFixed(2)}M`}
              </span>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                {transferAnalytics.totalTransactions === 0
                  ? 'No transfer transactions are recorded.'
                  : `Based on ${transferAnalytics.pricedTransactions} of ${transferAnalytics.totalTransactions} fully priced transactions.`}
              </p>
            </>
          )}
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-4 xl:col-span-2">
          <div className="mb-3">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">Owned Squad Value</h3>
            <p className="text-xs text-[var(--text-muted)]">Historical player market value by completed gameweek, excluding bank balance.</p>
          </div>
          {historyLoading ? (
            <div className="h-52 w-full animate-pulse rounded-xl bg-[var(--surface-muted)]" />
          ) : transferAnalytics.squadValueHistory.some((point) => point.value !== null) ? (
            <div className="h-52 w-full" role="img" aria-label="Squad market value history chart">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={transferAnalytics.squadValueHistory} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
                  <XAxis
                    dataKey="gameweekNumber"
                    tickFormatter={(value: number) => `GW ${value}`}
                    stroke="var(--text-muted)"
                    tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                    tickLine={{ stroke: 'var(--border)' }}
                  />
                  <YAxis
                    stroke="var(--text-muted)"
                    tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                    tickLine={{ stroke: 'var(--border)' }}
                    tickFormatter={(value: number) => `$${value.toFixed(0)}M`}
                    width={54}
                  />
                  <Tooltip
                    labelFormatter={(value) => `Gameweek ${value}`}
                    formatter={(value) => typeof value === 'number' ? [`$${value.toFixed(1)}M`, 'Squad value'] : ['Unavailable', 'Squad value']}
                    contentStyle={{ backgroundColor: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '0.75rem', color: 'var(--text-primary)' }}
                    labelStyle={{ color: 'var(--text-primary)' }}
                    itemStyle={{ color: 'var(--accent-secondary)' }}
                  />
                  <Line
                    type="monotone"
                    dataKey="value"
                    name="Squad value"
                    stroke="var(--accent-secondary)"
                    strokeWidth={2}
                    dot={{ r: 3, fill: 'var(--accent-secondary)', stroke: 'var(--surface)', strokeWidth: 1.5 }}
                    activeDot={{ r: 5, fill: 'var(--accent-secondary)', stroke: 'var(--text-primary)', strokeWidth: 2 }}
                    connectNulls={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-8 text-center text-sm text-[var(--text-muted)]">
              Squad value history is unavailable until completed gameweeks have complete player price records.
            </p>
          )}
          {!historyLoading && transferAnalytics.squadValueHistory.some((point) => point.value === null) && (
            <p className="mt-2 text-xs text-[var(--text-muted)]">Gaps indicate missing price or ownership history for that gameweek.</p>
          )}
        </div>
      </div>

      <div className="mb-8 grid gap-4 sm:grid-cols-2">
        {[
          { title: 'Best Transfer', insight: transferAnalytics.bestTransfer, positive: true },
          { title: 'Worst Transfer', insight: transferAnalytics.worstTransfer, positive: false },
        ].map(({ title, insight, positive }) => (
          <div key={title} className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-4">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">{title}</h3>
            {historyLoading ? (
              <div className="mt-3 space-y-2.5 animate-pulse">
                <div className="flex items-center gap-2">
                  <div className="h-4 w-20 rounded bg-[var(--surface-muted)]" />
                  <div className="h-3.5 w-3.5 rounded bg-[var(--surface-muted)]" />
                  <div className="h-4 w-20 rounded bg-[var(--surface-muted)]" />
                </div>
                <div className="h-6 w-20 rounded bg-[var(--surface-muted)]" />
                <div className="h-3.5 w-44 max-w-full rounded bg-[var(--surface-muted)]" />
              </div>
            ) : insight ? (
              <>
                <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-rose-700 dark:text-rose-300">{insight.playerOut}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                  <span className="text-emerald-700 dark:text-emerald-300">{insight.playerIn}</span>
                </p>
                <p className={`mt-2 font-mono text-lg font-bold ${positive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {insight.netPoints > 0 ? '+' : ''}{insight.netPoints.toFixed(1)} pts
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  Net player points over GW {insight.gameweekNumbers.join(', ')}.
                </p>
              </>
            ) : (
              <p className="mt-2 text-sm text-[var(--text-muted)]">
                {transferHistory.length === 0
                  ? 'No transfer swaps are recorded yet.'
                  : 'No transfers have a fully completed three-gameweek scoring window yet.'}
              </p>
            )}
          </div>
        ))}
      </div>

      <div className="mb-4">
        <h2 className="text-xl font-bold text-[var(--text-primary)]">Transfer Timeline</h2>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">Chronological audit of all player transactions and penalties.</p>
      </div>

      {historyLoading ? (
        <PageSkeleton label="Loading transfer history" className="py-2">
          <div className="relative pl-6 sm:pl-8 before:absolute before:left-3 sm:before:left-4 before:top-3 before:bottom-3 before:w-0.5 before:bg-cyan-500/20">
            <div className="space-y-6">
              {[1, 2, 3].map((item) => (
                <div key={item} className="relative">
                  <div className="absolute -left-6 sm:-left-8 top-3 h-3 w-3 rounded-full border-2 border-cyan-400/50 bg-[var(--surface)]" />
                  <div
                    className="rounded-xl border p-4 relative overflow-hidden animate-pulse"
                    style={{ background: 'var(--surface-raised)', borderColor: 'var(--border)' }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3 mb-3">
                      <div className="flex items-center gap-2">
                        <div className="h-5 w-14 rounded-md bg-[var(--surface-muted)]" />
                        <div className="h-4 w-32 rounded bg-[var(--surface-muted)]" />
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="h-5 w-24 rounded-md bg-[var(--surface-muted)]" />
                        <div className="h-5 w-28 rounded-md bg-[var(--surface-muted)]" />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="h-7 w-28 rounded-lg bg-[var(--surface-muted)]" />
                      <div className="h-4 w-4 rounded bg-[var(--surface-muted)]" />
                      <div className="h-7 w-28 rounded-lg bg-[var(--surface-muted)]" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </PageSkeleton>
      ) : historyError ? (
        <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-800 dark:text-rose-200">
          {historyError}
        </p>
      ) : transferHistory.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border)] px-4 py-12 text-center text-sm text-[var(--text-muted)]">
          No transfer history is recorded yet. Completed transfers will appear here along with their points impact.
        </div>
      ) : (
        <div className="relative pl-6 sm:pl-8 before:absolute before:left-3 sm:before:left-4 before:top-3 before:bottom-3 before:w-0.5 before:bg-cyan-500/20">
          <div className="space-y-6">
            {transferHistory.map((transfer) => {
              const dateStr = new Date(transfer.createdAt).toLocaleString(undefined, {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              });

              return (
                <div key={transfer.id} className="relative group">
                  {/* Timeline Node Dot */}
                  <div className="absolute -left-6 sm:-left-8 top-3 h-3 w-3 rounded-full border-2 border-cyan-400 bg-[var(--surface)] group-hover:scale-125 transition-transform" />

                  <div className="rounded-xl border p-4 transition-all hover:shadow-md relative overflow-hidden" style={{ background: 'var(--surface-raised)', borderColor: 'var(--border)' }}>
                    <div className="absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b from-cyan-500 to-emerald-500" />
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3 mb-3">
                      <div className="flex items-center gap-2">
                        {transfer.gameweekNumber !== null ? (
                          <span className="rounded-md bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-xs font-bold text-amber-300">
                            GW {transfer.gameweekNumber}
                          </span>
                        ) : null}
                        <span className="text-xs text-[var(--text-muted)]">{dateStr}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {transfer.penaltyPoints === null ? (
                          <span className="text-xs font-medium text-[var(--text-muted)]">Free move</span>
                        ) : transfer.penaltyPoints > 0 ? (
                          <span className="rounded-md bg-rose-500/15 border border-rose-500/30 px-2.5 py-0.5 text-xs font-bold text-rose-300">
                            -{transfer.penaltyPoints} pts penalty
                          </span>
                        ) : (
                          <span className="rounded-md bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-xs font-bold text-emerald-300">
                            Free Transfer
                          </span>
                        )}
                        <span className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
                          {transfer.budgetImpact === null
                            ? 'Budget impact unavailable'
                            : `Budget ${transfer.budgetImpact > 0 ? '+$' : transfer.budgetImpact < 0 ? '-$' : '$'}${Math.abs(transfer.budgetImpact).toFixed(2)}M`}
                        </span>
                      </div>
                    </div>

                    {/* Moves List */}
                    <div className="space-y-2">
                      {transfer.moves.map((move, idx) => (
                        <div key={idx} className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500/15 border border-rose-500/30 px-2.5 py-1 text-rose-700 dark:text-rose-300">
                            <TrendingDown className="h-3.5 w-3.5 text-rose-400" />
                            <span className="font-medium">{move.playerOut ?? 'Squad addition'}</span>
                          </span>
                          <ArrowRight className="h-4 w-4 text-[var(--text-muted)]" />
                          <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 text-emerald-700 dark:text-emerald-300">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                            <span className="font-medium">{move.playerIn ?? 'Squad removal'}</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
