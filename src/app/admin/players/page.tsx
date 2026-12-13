'use client';

import { fetchWithAuth } from '@/lib/fetch-with-auth';
import { useMemo, useState, useEffect } from 'react';
import { Plus, Search, Pencil, Trash2, Users } from 'lucide-react';
import { useToast } from '@/components/Toast';
import { ADMIN_PLAYER_ROLES } from '@/lib/admin-player-mutations';


interface PlayerRecord {
  id: number;
  name: string;
  team: string;
  role: string;
  price: number;
  fantasyPoints: number;
}

interface PlayerApiRow {
  id: number;
  name: string;
  in_game_name?: string | null;
  professional_teams?: { name?: string | null } | null;
  primary_role?: string | null;
  current_price?: number | null;
  gameweek_points?: number | null;
}

export default function AdminPlayersPage() {
  const toast = useToast();
  const [players, setPlayers] = useState<PlayerRecord[]>([]);
  const [query, setQuery] = useState('');
  const [rosteredOnly, setRosteredOnly] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [draft, setDraft] = useState<PlayerRecord>({
    id: 0,
    name: '',
    team: '',
    role: 'Carry',
    price: 0,
    fantasyPoints: 0,
  });

  useEffect(() => {
    async function loadPlayers() {
      try {
        const params = new URLSearchParams({
          limit: '100',
        });
        if (rosteredOnly) {
          params.append('rostered', 'true');
        }

        const res = await fetchWithAuth(`/api/players?${params.toString()}`);
        if (res.ok) {
          const json = (await res.json()) as { data?: PlayerApiRow[] };
          const items = Array.isArray(json.data) ? json.data : [];
          setPlayers(
            items.map((p) => ({
              id: p.id,
              name: p.in_game_name || p.name,
              team: p.professional_teams?.name || 'Free Agent',
              role: p.primary_role || 'Carry',
              price: Number(p.current_price ?? 0),
              fantasyPoints: p.gameweek_points || 0,
            }))
          );
        }
      } catch (err) {
        console.error('Failed to load players', err);
      }
    }
    loadPlayers();
  }, [rosteredOnly]);

  const filteredPlayers = useMemo(() => {
    return players.filter((player) => {
      const matchesQuery = `${player.name} ${player.team} ${player.role}`
        .toLowerCase()
        .includes(query.toLowerCase());
      const matchesRostered = !rosteredOnly || player.team !== 'Free Agent';
      return matchesQuery && matchesRostered;
    });
  }, [players, query, rosteredOnly]);

  const totalValue = players.reduce((sum, player) => sum + player.price, 0);

  const handleSave = async () => {
    const name = draft.name.trim();
    const team = draft.team.trim();
    if (!name || !team) {
      setFormError('Name and team are required.');
      return;
    }
    if (!ADMIN_PLAYER_ROLES.includes(draft.role as (typeof ADMIN_PLAYER_ROLES)[number])) {
      setFormError('Choose a valid player role.');
      return;
    }
    if (!Number.isFinite(draft.price) || draft.price < 0) {
      setFormError('Price must be zero or greater.');
      return;
    }

    setSaving(true);
    setFormError(null);
    const isEditing = draft.id > 0;
    const payload = {
      name,
      in_game_name: name,
      team_name: team,
      primary_role: draft.role,
      current_price: draft.price,
    };

    try {
      const res = await fetchWithAuth(
        isEditing ? `/api/players/${draft.id}` : '/api/players',
        {
          method: isEditing ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
      );
      const data = (await res.json()) as {
        player?: { id: number };
        data?: Array<{ id: number }>;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Unable to save player');

      const savedId = data.player?.id ?? data.data?.[0]?.id;
      const savedPlayer = { ...draft, id: savedId ?? draft.id };
      setPlayers((current) => (
        isEditing
          ? current.map((player) => (player.id === draft.id ? savedPlayer : player))
          : [savedPlayer, ...current]
      ));
      setDraft({
        id: 0,
        name: '',
        team: '',
        role: 'Carry',
        price: 0,
        fantasyPoints: 0,
      });
      setShowForm(false);
      toast.success(isEditing ? 'Player Updated' : 'Player Added', `${name} has been saved.`);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unable to save player';
      setFormError(message);
      toast.error('Save Failed', message);
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (player: PlayerRecord) => {
    setDraft(player);
    setFormError(null);
    setShowForm(true);
  };

  const handleDelete = async (player: PlayerRecord) => {
    if (!window.confirm(`Delete ${player.name}? This cannot be undone.`)) return;

    try {
      const res = await fetchWithAuth(`/api/players/${player.id}`, { method: 'DELETE' });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Unable to delete player');
      setPlayers((current) => current.filter((currentPlayer) => currentPlayer.id !== player.id));
      toast.success('Player Deleted', `${player.name} has been removed.`);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unable to delete player';
      toast.error('Delete Failed', message);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-3 text-3xl font-bold text-white"><Users className="h-8 w-8 text-amber-400" />Players Management</h1>
          <p className="mt-1 text-gray-400">Review, edit, and curate professional player data</p>
        </div>
        <button
          onClick={() => {
            setFormError(null);
            setDraft({
              id: 0,
              name: '',
              team: '',
              role: 'Carry',
              price: 0,
              fantasyPoints: 0,
            });
            setShowForm(true);
          }}
          className="flex items-center gap-2 rounded bg-amber-500/20 px-4 py-2 font-medium text-amber-400 hover:bg-amber-500/30"
        >
          <Plus className="h-5 w-5" />
          Add Player
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <StatCard label="Total Players" value={players.length} />
        <StatCard label="Rostered" value={players.filter((p) => p.team !== 'Free Agent').length} />
        <StatCard label="Market Value" value={`$${totalValue.toFixed(1)}M`} />
      </div>

      <div className="rounded-lg border border-gray-700 bg-gray-800/50 p-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex-1 rounded border border-gray-700 bg-gray-900/40 px-4 py-3">
            <div className="flex items-center gap-3">
              <Search className="h-5 w-5 text-gray-400" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                type="text"
                placeholder="Search players, teams, or roles..."
                className="w-full bg-transparent text-white placeholder-gray-500 outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setRosteredOnly(!rosteredOnly)}
              aria-pressed={rosteredOnly}
              className={`flex items-center gap-2 rounded px-3 py-2 text-sm font-semibold border transition ${
                rosteredOnly
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                  : 'border-gray-700 bg-gray-900/60 text-gray-400 hover:text-white'
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${rosteredOnly ? 'bg-amber-400' : 'bg-gray-600'}`} />
              <span>Signed Rosters Only</span>
            </button>
          </div>
        </div>
      </div>

      {showForm && (
        <div className="rounded-lg border border-gray-700 bg-gray-800/60 p-6">
          <h2 className="mb-4 text-xl font-semibold text-white">{draft.id ? 'Edit Player' : 'Add Player'}</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field label="Name">
              <input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} className="w-full rounded border border-gray-600 bg-gray-900 px-3 py-2 text-white outline-none focus:border-amber-500" />
            </Field>
            <Field label="Team">
              <input value={draft.team} onChange={(event) => setDraft({ ...draft, team: event.target.value })} className="w-full rounded border border-gray-600 bg-gray-900 px-3 py-2 text-white outline-none focus:border-amber-500" />
            </Field>
            <Field label="Role">
              <select value={draft.role} onChange={(event) => setDraft({ ...draft, role: event.target.value })} className="w-full rounded border border-gray-600 bg-gray-900 px-3 py-2 text-white outline-none focus:border-amber-500">
                {ADMIN_PLAYER_ROLES.map((role) => <option key={role}>{role}</option>)}
              </select>
            </Field>
            <Field label="Price">
              <input type="number" value={draft.price} onChange={(event) => setDraft({ ...draft, price: Number(event.target.value) })} className="w-full rounded border border-gray-600 bg-gray-900 px-3 py-2 text-white outline-none focus:border-amber-500" />
            </Field>
            <Field label="Fantasy Points">
              <input type="number" value={draft.fantasyPoints} readOnly className="w-full rounded border border-gray-600 bg-gray-900 px-3 py-2 text-gray-400 outline-none" />
            </Field>
          </div>
          {formError && <p role="alert" className="mt-4 text-sm text-red-400">{formError}</p>}
          <div className="mt-5 flex justify-end gap-3">
            <button onClick={() => setShowForm(false)} disabled={saving} className="rounded border border-gray-600 px-4 py-2 text-gray-300 hover:bg-gray-700 disabled:opacity-60">Cancel</button>
            <button onClick={() => void handleSave()} disabled={saving} className="rounded bg-amber-500 px-4 py-2 font-medium text-gray-950 hover:bg-amber-400 disabled:opacity-60">{saving ? 'Saving...' : 'Save'}</button>
          </div>
        </div>
      )}

      <div className="space-y-3">
        {filteredPlayers.length === 0 ? (
          <div className="rounded-lg border border-gray-700 bg-gray-800/50 p-12 text-center text-gray-400">
            No players match the current filters.
          </div>
        ) : (
          filteredPlayers.map((player) => (
            <div key={player.id} className="rounded-lg border border-gray-700 bg-gray-800/50 p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-2">
                  <div className="flex items-center gap-3">
                    <h3 className="text-xl font-semibold text-white">{player.name}</h3>
                  </div>
                  <div className="flex flex-wrap gap-3 text-sm text-gray-400">
                    <span>{player.team}</span>
                    <span>•</span>
                    <span>{player.role}</span>
                    <span>•</span>
                    <span>{player.fantasyPoints} FP</span>
                  </div>
                </div>

                <div className="flex items-center gap-6">
                  <div className="text-right">
                    <p className="text-xs uppercase tracking-wide text-gray-500">Price</p>
                    <p className="text-lg font-semibold text-white">${Number(player.price).toFixed(2)}M</p>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => handleEdit(player)} aria-label={`Edit ${player.name}`} className="rounded border border-gray-600 p-2 text-gray-300 hover:bg-gray-700">
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button onClick={() => void handleDelete(player)} aria-label={`Delete ${player.name}`} className="rounded border border-red-500/40 p-2 text-red-400 hover:bg-red-500/10">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-lg border border-gray-700 bg-gray-800/50 p-5">
      <p className="text-sm text-gray-400">{label}</p>
      <p className="mt-2 text-2xl font-bold text-white">{value}</p>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm text-gray-400">{label}</span>
      {children}
    </label>
  );
}
