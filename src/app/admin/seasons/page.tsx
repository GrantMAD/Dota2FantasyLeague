'use client';

import { fetchWithAuth } from '@/lib/fetch-with-auth';
import { useEffect, useRef, useState } from 'react';
import { Calendar, Plus, ChevronDown, Check, X, Loader2, Clock, Trash2, Sparkles } from 'lucide-react';
import { useAccessibleDialog } from '@/components/use-accessible-dialog';

interface GameweekRecord {
  id: number;
  season_id: number;
  gameweek_number: number;
  start_date: string | null;
  end_date: string | null;
  deadline_date: string | null;
  status: string;
  is_international_break?: boolean;
}

interface DraftGameweek {
  gameweek_number: number;
  start_date: string;
  end_date: string;
  deadline: string;
  is_international_break: boolean;
}

function toDateInputValue(d: Date): string {
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function buildWeeklyDrafts(startIso: string, endIso: string, startingNumber: number): DraftGameweek[] {
  const start = new Date(`${startIso.slice(0, 10)}T00:00:00Z`);
  const end = new Date(`${endIso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return [];

  const drafts: DraftGameweek[] = [];
  const cursor = new Date(start);
  let num = startingNumber;

  while (cursor <= end && drafts.length < 60) {
    const weekStart = new Date(cursor);
    const weekEnd = new Date(cursor);
    weekEnd.setUTCDate(weekEnd.getUTCDate() + 6);
    if (weekEnd > end) weekEnd.setTime(end.getTime());

    drafts.push({
      gameweek_number: num++,
      start_date: toDateInputValue(weekStart),
      end_date: toDateInputValue(weekEnd),
      deadline: toDateInputValue(weekStart),
      is_international_break: false,
    });
    cursor.setUTCDate(cursor.getUTCDate() + 7);
  }
  return drafts;
}

// ─── Add Gameweeks Modal ──────────────────────────────────────────────────────
function AddGameweeksModal({
  season,
  onClose,
  onAdded,
}: {
  season: SeasonRecord;
  onClose: () => void;
  onAdded: (seasonId: number, added: GameweekRecord[]) => void;
}) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useAccessibleDialog<HTMLDivElement>({
    open: true,
    onClose,
    initialFocusRef: closeButtonRef,
  });

  const nextGwNumber =
    season.gameweeks.reduce((max, gw) => Math.max(max, gw.gameweek_number), 0) + 1;

  const [genStart, setGenStart] = useState(() =>
    season.start_date ? season.start_date.slice(0, 10) : toDateInputValue(new Date()),
  );
  const [genEnd, setGenEnd] = useState(() =>
    season.end_date ? season.end_date.slice(0, 10) : toDateInputValue(new Date(Date.now() + 27 * 86400000)),
  );
  const [drafts, setDrafts] = useState<DraftGameweek[]>(() => {
    if (season.start_date && season.end_date) {
      return buildWeeklyDrafts(season.start_date, season.end_date, nextGwNumber);
    }
    return [
      {
        gameweek_number: nextGwNumber,
        start_date: toDateInputValue(new Date()),
        end_date: toDateInputValue(new Date(Date.now() + 6 * 86400000)),
        deadline: toDateInputValue(new Date()),
        is_international_break: false,
      },
    ];
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function handleGenerate() {
    setError('');
    const generated = buildWeeklyDrafts(genStart, genEnd, nextGwNumber);
    if (generated.length === 0) {
      setError('Enter a valid start and end date range to generate gameweeks.');
      return;
    }
    setDrafts(generated);
  }

  function addSingleRow() {
    const last = drafts[drafts.length - 1];
    const nextNum = last ? last.gameweek_number + 1 : nextGwNumber;
    const baseStart = last?.end_date
      ? new Date(new Date(`${last.end_date}T00:00:00Z`).getTime() + 86400000)
      : new Date();
    const baseEnd = new Date(baseStart.getTime() + 6 * 86400000);
    setDrafts((prev) => [
      ...prev,
      {
        gameweek_number: nextNum,
        start_date: toDateInputValue(baseStart),
        end_date: toDateInputValue(baseEnd),
        deadline: toDateInputValue(baseStart),
        is_international_break: false,
      },
    ]);
  }

  function updateDraft(index: number, patch: Partial<DraftGameweek>) {
    setDrafts((prev) => prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)));
  }

  function removeDraft(index: number) {
    setDrafts((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (drafts.length === 0) {
      setError('Add at least one gameweek before saving.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        season_id: season.id,
        gameweeks: drafts.map((row) => ({
          gameweek_number: Number(row.gameweek_number),
          start_date: `${row.start_date}T00:00:00.000Z`,
          end_date: `${row.end_date}T23:59:59.000Z`,
          deadline: `${row.deadline || row.start_date}T00:00:00.000Z`,
          is_international_break: row.is_international_break,
        })),
      };
      const res = await fetchWithAuth('/api/admin/gameweeks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
        data?: Array<GameweekRecord & { deadline?: string | null }>;
      } | null;
      if (!res.ok) {
        setError(json?.error || 'Failed to save gameweeks.');
        return;
      }
      const created = (json?.data ?? []).map((gw) => ({
        ...gw,
        deadline_date: gw.deadline ?? gw.deadline_date ?? null,
      }));
      onAdded(season.id, created);
      onClose();
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40" onClick={onClose} />
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-gameweeks-title"
          tabIndex={-1}
          className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col"
        >
          <div className="flex items-center justify-between p-5 border-b border-slate-700">
            <div>
              <h2 id="add-gameweeks-title" className="text-lg font-bold text-white flex items-center gap-2">
                <Clock className="w-5 h-5 text-amber-400" /> Add Gameweeks — {season.name}
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Generate weekly gameweeks, leave date gaps, or toggle Break Week to skip deadline reminders and transfer rollover.
              </p>
            </div>
            <button
              ref={closeButtonRef}
              aria-label="Close add gameweeks dialog"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
            <div className="p-5 border-b border-slate-800 flex flex-wrap items-end gap-3 bg-slate-800/40">
              <div>
                <label className="block text-xs text-slate-400 uppercase tracking-wider mb-1">Range Start</label>
                <input
                  type="date"
                  value={genStart}
                  onChange={(e) => setGenStart(e.target.value)}
                  className="px-3 py-1.5 bg-slate-800 border border-slate-600 rounded-lg text-white text-sm focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 uppercase tracking-wider mb-1">Range End</label>
                <input
                  type="date"
                  value={genEnd}
                  onChange={(e) => setGenEnd(e.target.value)}
                  className="px-3 py-1.5 bg-slate-800 border border-slate-600 rounded-lg text-white text-sm focus:outline-none focus:border-amber-500"
                />
              </div>
              <button
                type="button"
                onClick={handleGenerate}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-sm font-medium transition-colors"
              >
                <Sparkles className="w-4 h-4 text-amber-400" /> Generate Weekly
              </button>
              <button
                type="button"
                onClick={addSingleRow}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-600 hover:border-slate-500 text-slate-200 text-sm font-medium transition-colors ml-auto"
              >
                <Plus className="w-4 h-4" /> Add Week
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-2">
              {drafts.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-8">
                  No gameweeks drafted yet. Generate a range or click Add Week.
                </p>
              ) : (
                <div className="space-y-2">
                  <div className="hidden md:grid md:grid-cols-12 gap-2 px-2 text-xs text-slate-500 uppercase tracking-wider">
                    <span className="col-span-1">GW #</span>
                    <span className="col-span-3">Start Date</span>
                    <span className="col-span-3">End Date</span>
                    <span className="col-span-2">Deadline</span>
                    <span className="col-span-2">Break Week</span>
                    <span className="col-span-1 text-right">Del</span>
                  </div>
                  {drafts.map((row, index) => (
                    <div
                      key={`${row.gameweek_number}-${index}`}
                      className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center rounded-lg border border-slate-700/80 bg-slate-800/50 p-2"
                    >
                      <input
                        type="number"
                        min={1}
                        aria-label={`Gameweek number row ${index + 1}`}
                        value={row.gameweek_number}
                        onChange={(e) => updateDraft(index, { gameweek_number: Number(e.target.value) })}
                        className="md:col-span-1 px-2 py-1.5 bg-slate-900 border border-slate-600 rounded text-white text-sm"
                      />
                      <input
                        type="date"
                        aria-label={`Start date for GW${row.gameweek_number}`}
                        value={row.start_date}
                        onChange={(e) => updateDraft(index, { start_date: e.target.value })}
                        className="md:col-span-3 px-2 py-1.5 bg-slate-900 border border-slate-600 rounded text-white text-sm"
                      />
                      <input
                        type="date"
                        aria-label={`End date for GW${row.gameweek_number}`}
                        value={row.end_date}
                        onChange={(e) => updateDraft(index, { end_date: e.target.value })}
                        className="md:col-span-3 px-2 py-1.5 bg-slate-900 border border-slate-600 rounded text-white text-sm"
                      />
                      <input
                        type="date"
                        aria-label={`Deadline for GW${row.gameweek_number}`}
                        value={row.deadline}
                        onChange={(e) => updateDraft(index, { deadline: e.target.value })}
                        className="md:col-span-2 px-2 py-1.5 bg-slate-900 border border-slate-600 rounded text-white text-sm"
                      />
                      <label className="md:col-span-2 flex items-center gap-2 text-xs text-slate-300 px-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={row.is_international_break}
                          onChange={(e) => updateDraft(index, { is_international_break: e.target.checked })}
                          className="accent-amber-500 h-4 w-4"
                        />
                        <span>Break Week</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => removeDraft(index)}
                        aria-label={`Remove GW${row.gameweek_number}`}
                        className="md:col-span-1 justify-self-end p-1.5 rounded text-slate-400 hover:text-red-400 hover:bg-red-500/10"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {error && (
              <div className="px-5 pt-2">
                <p role="alert" className="text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
                  {error}
                </p>
              </div>
            )}

            <div className="flex items-center justify-end gap-3 p-5 border-t border-slate-700">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-slate-600 text-slate-300 hover:text-white hover:border-slate-500 text-sm transition-colors"
              >
                Skip for now
              </button>
              <button
                type="submit"
                disabled={saving || drafts.length === 0}
                className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-900 font-semibold text-sm transition-colors disabled:opacity-60 flex items-center gap-2"
              >
                {saving ? <><Loader2 className="w-4 h-4 animate-spin" /> Saving…</> : `Save ${drafts.length} Gameweek${drafts.length !== 1 ? 's' : ''}`}
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}

interface SeasonRecord {
  id: number;
  name: string;
  status: 'planning' | 'active' | 'ended' | 'archived';
  start_date: string | null;
  end_date: string | null;
  gameweeks: GameweekRecord[];
}

interface SeasonApiRecord {
  id: number;
  name: string;
  status: string;
  start_date: string | null;
  end_date: string | null;
}

type UiStatus = 'planning' | 'active' | 'ended' | 'archived';

const STATUS_LABELS: Record<UiStatus, string> = {
  planning: 'Planning',
  active: 'Active',
  ended: 'Ended',
  archived: 'Archived',
};

const STATUS_STYLES: Record<UiStatus, string> = {
  planning: 'bg-gray-500/10 text-gray-300 border-gray-500/30',
  active: 'bg-green-500/10 text-green-400 border-green-500/30',
  ended: 'bg-blue-500/10 text-blue-400 border-blue-500/30',
  archived: 'bg-slate-700/50 text-slate-500 border-slate-600',
};

const STATUS_CYCLE: UiStatus[] = ['planning', 'active', 'ended', 'archived'];

function formatDate(d: string | null) {
  if (!d) return 'N/A';
  try {
    return new Date(d).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return d;
  }
}

// ─── New Season Modal ─────────────────────────────────────────────────────────
function NewSeasonModal({ onClose, onCreated }: { onClose: () => void; onCreated: (s: SeasonRecord) => void }) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useAccessibleDialog<HTMLDivElement>({
    open: true,
    onClose,
    initialFocusRef: closeButtonRef,
  });
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) { setError('Season name is required.'); return; }
    setSaving(true);
    setError('');
    try {
      const res = await fetchWithAuth('/api/seasons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          status: 'planning',
          start_date: startDate || null,
          end_date: endDate || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) { setError(json.error || 'Failed to create season.'); return; }
      const created = Array.isArray(json.data) ? json.data[0] : json.data;
      onCreated({ ...created, gameweeks: [] });
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40" onClick={onClose} />
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-season-title"
          tabIndex={-1}
          className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl w-full max-w-md"
        >
          <div className="flex items-center justify-between p-5 border-b border-slate-700">
            <h2 id="new-season-title" className="text-lg font-bold text-white flex items-center gap-2">
              <Plus className="w-5 h-5 text-amber-400" /> New Season
            </h2>
            <button ref={closeButtonRef} aria-label="Close new season dialog" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700 transition-colors">
              <X className="w-4 h-4" />
            </button>
          </div>
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <div>
              <label className="block text-xs text-slate-400 uppercase tracking-wider mb-1.5">Season Name *</label>
              <input
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="e.g. DPC Season 2026"
                className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-white text-sm placeholder-slate-500 focus:outline-none focus:border-amber-500"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 uppercase tracking-wider mb-1.5">Start Date</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={e => setStartDate(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-white text-sm focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 uppercase tracking-wider mb-1.5">End Date</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={e => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-white text-sm focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>
            {error && <p className="text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">{error}</p>}
            <div className="flex gap-3 pt-1">
              <button type="button" onClick={onClose} className="flex-1 px-4 py-2 rounded-lg border border-slate-600 text-slate-300 hover:text-white hover:border-slate-500 text-sm transition-colors">
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-900 font-semibold text-sm transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {saving ? <><Loader2 className="w-4 h-4 animate-spin" /> Creating…</> : 'Create Season'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}

// ─── Season Card ──────────────────────────────────────────────────────────────
function SeasonCard({
  season,
  onStatusChange,
  onAddGameweeks,
}: {
  season: SeasonRecord;
  onStatusChange: (id: number, status: UiStatus) => void;
  onAddGameweeks: (season: SeasonRecord) => void;
}) {
  const [updating, setUpdating] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [confirmStatusChange, setConfirmStatusChange] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const confirmButtonRef = useRef<HTMLButtonElement>(null);
  const statusDialogRef = useAccessibleDialog<HTMLDivElement>({
    open: confirmStatusChange,
    onClose: () => {
      if (!updating) setConfirmStatusChange(false);
    },
    initialFocusRef: confirmButtonRef,
  });
  const nextStatus = STATUS_CYCLE[(STATUS_CYCLE.indexOf(season.status) + 1) % STATUS_CYCLE.length];

  async function updateStatus() {
    setUpdating(true);
    setStatusError(null);
    try {
      const res = await fetchWithAuth('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'season', id: season.id, status: nextStatus }),
      });
      const data = await res.json().catch(() => null) as { error?: string } | null;
      if (!res.ok) throw new Error(data?.error || 'Failed to update season status.');
      onStatusChange(season.id, nextStatus);
      setConfirmStatusChange(false);
    } catch (error: unknown) {
      setStatusError(error instanceof Error ? error.message : 'Failed to update season status.');
    } finally {
      setUpdating(false);
    }
  }

  const gwList = season.gameweeks.sort((a, b) => a.gameweek_number - b.gameweek_number);

  return (
    <div className="rounded-xl border border-slate-700 bg-slate-800/50 overflow-hidden">
      {/* Card header */}
      <div className="p-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-4">
          <div className="w-10 h-10 rounded-lg bg-amber-500/20 flex items-center justify-center shrink-0 mt-0.5">
            <Calendar className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-lg font-semibold text-white">{season.name}</h3>
              <span className={`rounded border px-2 py-0.5 text-xs font-medium capitalize ${STATUS_STYLES[season.status]}`}>
                {STATUS_LABELS[season.status]}
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-400">
              {formatDate(season.start_date)} → {formatDate(season.end_date)}
            </p>
            {gwList.length > 0 && (
              <p className="mt-0.5 text-xs text-slate-500">{gwList.length} gameweek{gwList.length !== 1 ? 's' : ''}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {gwList.length > 0 && (
            <button
              onClick={() => setExpanded(v => !v)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700 text-sm transition-colors"
            >
              <Clock className="w-4 h-4" />
              Gameweeks
              <ChevronDown className={`w-4 h-4 transition-transform ${expanded ? 'rotate-180' : ''}`} />
            </button>
          )}
          <button
            type="button"
            onClick={() => onAddGameweeks(season)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-600 text-slate-200 hover:text-white hover:bg-slate-700 text-sm transition-colors"
          >
            <Plus className="w-4 h-4" />
            Add Gameweeks
          </button>
          <button
            onClick={() => {
              setStatusError(null);
              setConfirmStatusChange(true);
            }}
            disabled={updating}
            aria-label={`Change status for ${season.name}`}
            className="flex items-center gap-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 px-4 py-2 font-medium text-amber-400 text-sm transition-colors disabled:opacity-60"
          >
            <Check className="w-4 h-4" />
            Update Status
          </button>
        </div>
      </div>

      {/* Gameweeks expandable */}
      {expanded && gwList.length > 0 && (
        <div className="border-t border-slate-700 divide-y divide-slate-700/50">
          <div className="px-5 py-2 bg-slate-800/80 grid grid-cols-4 text-xs text-slate-500 uppercase tracking-wider">
            <span>GW</span><span>Start</span><span>End</span><span>Status</span>
          </div>
          {gwList.map(gw => (
            <div key={gw.id} className="px-5 py-2.5 grid grid-cols-4 text-sm hover:bg-slate-700/20 transition-colors">
              <span className="text-white font-medium">GW{gw.gameweek_number}</span>
              <span className="text-slate-400">{formatDate(gw.start_date)}</span>
              <span className="text-slate-400">{formatDate(gw.end_date)}</span>
              <span className={`capitalize text-xs font-medium ${
                gw.status === 'active' ? 'text-green-400' :
                gw.status === 'upcoming' ? 'text-amber-400' :
                gw.status === 'completed' ? 'text-blue-400' : 'text-slate-500'
              }`}>{gw.status}</span>
            </div>
          ))}
        </div>
      )}

      {confirmStatusChange && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div
            ref={statusDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={`season-status-title-${season.id}`}
            tabIndex={-1}
            className="w-full max-w-md rounded-xl border border-amber-500/30 bg-slate-900 p-6 shadow-2xl"
          >
            <h2 id={`season-status-title-${season.id}`} className="text-lg font-semibold text-white">
              Confirm season status change
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-300">
              Change <span className="font-semibold text-white">{season.name}</span> from{' '}
              <span className="font-semibold text-white">{STATUS_LABELS[season.status]}</span> to{' '}
              <span className="font-semibold text-amber-300">{STATUS_LABELS[nextStatus]}</span>?
            </p>
            {statusError && <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{statusError}</p>}
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmStatusChange(false)}
                disabled={updating}
                className="rounded-lg border border-slate-600 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                ref={confirmButtonRef}
                type="button"
                onClick={() => void updateStatus()}
                disabled={updating}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {updating && <Loader2 className="h-4 w-4 animate-spin" />}
                {updating ? 'Saving…' : 'Confirm status change'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────
export default function AdminSeasonsPage() {
  const [seasons, setSeasons] = useState<SeasonRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);
  const [gameweeksModalSeason, setGameweeksModalSeason] = useState<SeasonRecord | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    async function loadSeasons() {
      try {
        const res = await fetchWithAuth('/api/admin/settings');
        if (!res.ok) { setError('Failed to load seasons.'); return; }
        const json = (await res.json()) as { seasons?: SeasonApiRecord[]; gameweeks?: GameweekRecord[] };
        const rawSeasons = Array.isArray(json.seasons) ? json.seasons : [];
        const rawGameweeks = Array.isArray(json.gameweeks) ? json.gameweeks : [];

        setSeasons(
          rawSeasons.map((s) => ({
            id: s.id,
            name: s.name,
            status: (['planning', 'active', 'ended', 'archived'].includes(s.status) ? s.status : 'planning') as UiStatus,
            start_date: s.start_date ?? null,
            end_date: s.end_date ?? null,
            gameweeks: rawGameweeks.filter(gw => gw.season_id === s.id),
          }))
        );
      } catch {
        setError('Network error loading seasons.');
      } finally {
        setLoading(false);
      }
    }
    loadSeasons();
  }, []);

  function handleStatusChange(id: number, status: UiStatus) {
    setSeasons(prev => prev.map(s => s.id === id ? { ...s, status } : s));
  }

  function handleCreated(season: SeasonRecord) {
    setSeasons(prev => [season, ...prev]);
    setShowNew(false);
    setGameweeksModalSeason(season);
  }

  function handleGameweeksAdded(seasonId: number, added: GameweekRecord[]) {
    setSeasons(prev =>
      prev.map(s =>
        s.id === seasonId ? { ...s, gameweeks: [...s.gameweeks, ...added] } : s,
      ),
    );
  }

  const activeCount = seasons.filter(s => s.status === 'active').length;
  const planningCount = seasons.filter(s => s.status === 'planning').length;
  const endedCount = seasons.filter(s => s.status === 'ended' || s.status === 'archived').length;

  return (
    <div className="space-y-8 max-w-5xl mx-auto py-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="flex items-center gap-3 text-3xl font-bold text-white">
            <Calendar className="h-8 w-8 text-amber-400" />Seasons Management
          </h1>
          <p className="mt-1 text-slate-400">Create and manage fantasy season lifecycle</p>
        </div>
        <button
          onClick={() => setShowNew(true)}
          className="flex items-center gap-2 rounded-lg bg-amber-500 hover:bg-amber-400 px-4 py-2 font-semibold text-slate-900 text-sm transition-colors"
        >
          <Plus className="w-4 h-4" /> New Season
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[
          { label: 'Active', value: activeCount, color: 'text-green-400' },
          { label: 'Planning', value: planningCount, color: 'text-amber-400' },
          { label: 'Ended / Archived', value: endedCount, color: 'text-slate-400' },
        ].map(({ label, value, color }) => (
          <div key={label} className="rounded-xl border border-slate-700 bg-slate-800/50 p-5">
            <p className="text-xs text-slate-400 uppercase tracking-wider mb-1">{label}</p>
            <p className={`text-3xl font-bold ${color}`}>{value}</p>
          </div>
        ))}
      </div>

      {/* Content */}
      {loading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading seasons">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="rounded-xl border border-slate-700 bg-slate-800/50 p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex-1 space-y-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="h-6 w-40 animate-pulse rounded bg-slate-700/60" />
                    <div className="h-5 w-20 animate-pulse rounded-full bg-slate-700/50" />
                  </div>
                  <div className="h-4 w-full max-w-md animate-pulse rounded bg-slate-700/40" />
                </div>
                <div className="flex gap-2">
                  <div className="h-9 w-24 animate-pulse rounded bg-slate-700/50" />
                  <div className="h-9 w-28 animate-pulse rounded bg-slate-700/50" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="py-12 text-center text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl">
          {error}
        </div>
      ) : seasons.length === 0 ? (
        <div className="py-16 text-center text-slate-500 bg-slate-800/30 border border-slate-700 rounded-xl">
          No seasons found. Create your first season to get started.
        </div>
      ) : (
        <div className="space-y-3">
          {seasons.map(season => (
            <SeasonCard
              key={season.id}
              season={season}
              onStatusChange={handleStatusChange}
              onAddGameweeks={setGameweeksModalSeason}
            />
          ))}
        </div>
      )}

      {showNew && <NewSeasonModal onClose={() => setShowNew(false)} onCreated={handleCreated} />}
      {gameweeksModalSeason && (
        <AddGameweeksModal
          season={gameweeksModalSeason}
          onClose={() => setGameweeksModalSeason(null)}
          onAdded={handleGameweeksAdded}
        />
      )}
    </div>
  );
}
