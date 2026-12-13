'use client';

import { fetchWithAuth } from '@/lib/fetch-with-auth';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { CheckCircle, X } from 'lucide-react';
import { useToast } from '@/components/Toast';
import { useAccessibleDialog } from '@/components/use-accessible-dialog';

interface ScoringRule {
  id: number;
  season_id: number;
  rule_name: string;
  rule_key: string;
  value: number;
  is_enabled: boolean;
}

interface RuleVersion {
  version: number;
  is_published: boolean;
  effective_from_gameweek_id?: number | null;
  rules: ScoringRule[];
}

interface BalanceRoleRow {
  role: string;
  sampleSize: number;
  averagePoints: number;
  medianPoints: number;
  bottomTenPercentPoints: number;
  topTenPercentPoints: number;
  averagePrice: number;
  averageOwnershipPercentage: number;
  averagePriceToPointRatio: number;
  captainImpact: number;
}

interface BalanceReport {
  report: BalanceRoleRow[];
}

interface HistoricalReport {
  playerPerformances: number;
  totals: { averagePoints: number; highestPoints: number };
  roleBreakdown: Array<Pick<BalanceRoleRow, 'role' | 'sampleSize' | 'averagePoints' | 'medianPoints' | 'topTenPercentPoints'>>;
}

interface SimulationResult {
  combat: number;
  economy: number;
  objective: number;
  teamfight: number;
  win: number;
  series: number;
  performance: number;
  consistency: number;
  penalty: number;
  total: number;
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export default function AdminScoringPage() {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState<'rules' | 'balance' | 'historical' | 'simulator'>('rules');
  const [ruleVersions, setRuleVersions] = useState<RuleVersion[]>([]);
  const [selectedVersion, setSelectedVersion] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [ruleValueDrafts, setRuleValueDrafts] = useState<Record<number, string>>({});
  const [ruleUpdateErrors, setRuleUpdateErrors] = useState<Record<number, string>>({});
  const [updatingRuleIds, setUpdatingRuleIds] = useState<Set<number>>(new Set());
  const [balanceReport, setBalanceReport] = useState<BalanceReport | null>(null);
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [historicalReport, setHistoricalReport] = useState<HistoricalReport | null>(null);
  const [historicalLoading, setHistoricalLoading] = useState(false);
  const [historicalRange, setHistoricalRange] = useState({ seasonId: '1', gameweekFrom: '', gameweekTo: '' });
  // Publish modal state
  const [showPublishModal, setShowPublishModal] = useState(false);
  const publishCloseRef = useRef<HTMLButtonElement>(null);
  const publishDialogRef = useAccessibleDialog<HTMLDivElement>({
    open: showPublishModal,
    onClose: () => setShowPublishModal(false),
    initialFocusRef: publishCloseRef,
  });
  const [publishGameweekId, setPublishGameweekId] = useState('');

  // Simulator state
  const [simLoading, setSimLoading] = useState(false);
  const [simResult, setSimResult] = useState<SimulationResult | null>(null);
  const [simForm, setSimForm] = useState<Record<string, string>>({
    matchId: '1',
    playerId: '1',
    teamId: '1',
    duration_minutes: '40',
    winner_team_id: '1',
    kills: '',
    deaths: '',
    assists: '',
    gold_per_minute: '',
    experience_per_minute: '',
    last_hits: '',
    denies: '',
    hero_damage: '',
    tower_damage: '',
    healing: '',
    wards_placed: '',
    wards_destroyed: '',
    roshan_kills: ''
  });

  const fetchRules = async () => {
    try {
      setLoading(true);
      const res = await fetchWithAuth('/api/admin/scoring/rules');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to fetch rules');
      
      // API returns an array of version groups
      const versions = (Array.isArray(data) ? data as RuleVersion[] : []).sort((a, b) => b.version - a.version);
      setRuleVersions(versions);
      
      if (!selectedVersion && versions.length > 0) {
        setSelectedVersion(versions[0].version);
      }
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Failed to fetch rules'));
    } finally {
      setLoading(false);
    }
  };

  const loadRulesOnMount = useEffectEvent(() => {
    void fetchRules();
  });

  useEffect(() => {
    // This mount effect fetches remote scoring rules and updates loading state.
    loadRulesOnMount();
  }, []);

  const handleCreateDraft = async () => {
    try {
      setLoading(true);
      const res = await fetchWithAuth('/api/admin/scoring/rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || 'Failed to create draft version');
      }
      await fetchRules();
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Failed to create draft version'));
      setLoading(false);
    }
  };

  const handleUpdateRule = async (ruleId: number, field: 'value' | 'is_enabled', value: number | boolean) => {
    setUpdatingRuleIds((current) => new Set(current).add(ruleId));
    setRuleUpdateErrors((current) => {
      const next = { ...current };
      delete next[ruleId];
      return next;
    });
    try {
      const res = await fetchWithAuth(`/api/admin/scoring/rules/${ruleId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [field]: value })
      });
      const data = await res.json().catch(() => null) as { error?: string } | null;
      if (!res.ok) throw new Error(data?.error || 'Failed to update rule');
      
      // Update local state instead of full refetch for better UX
      setRuleVersions(prev => prev.map(v => {
        if (v.version !== selectedVersion) return v;
        return {
          ...v,
          rules: v.rules.map((rule) => rule.id === ruleId ? { ...rule, [field]: value } : rule)
        };
      }));
      if (field === 'value') {
        setRuleValueDrafts((current) => {
          const next = { ...current };
          delete next[ruleId];
          return next;
        });
      }
    } catch (err: unknown) {
      setRuleUpdateErrors((current) => ({
        ...current,
        [ruleId]: getErrorMessage(err, 'Failed to update rule'),
      }));
    } finally {
      setUpdatingRuleIds((current) => {
        const next = new Set(current);
        next.delete(ruleId);
        return next;
      });
    }
  };

  const saveRuleValue = (rule: ScoringRule) => {
    const rawValue = ruleValueDrafts[rule.id];
    if (rawValue === undefined) return;
    if (rawValue.trim() === '' || !Number.isFinite(Number(rawValue))) {
      setRuleUpdateErrors((current) => ({ ...current, [rule.id]: 'Enter a valid numeric value.' }));
      return;
    }

    const value = Number(rawValue);
    if (value === rule.value) {
      setRuleValueDrafts((current) => {
        const next = { ...current };
        delete next[rule.id];
        return next;
      });
      return;
    }
    void handleUpdateRule(rule.id, 'value', value);
  };

  const handlePublish = async () => {
    if (!publishGameweekId.trim()) {
      setError('Please enter a Gameweek ID.');
      toast.error('Validation Error', 'Please specify a Gameweek ID.');
      return;
    }
    try {
      setLoading(true);
      setShowPublishModal(false);
      const res = await fetchWithAuth('/api/admin/scoring/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: selectedVersion, gameweekId: publishGameweekId })
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to publish');
      }
      toast.success(
        'Scoring Rules Published',
        `Rule version ${selectedVersion} published effective from GW ${publishGameweekId}.`
      );
      setPublishGameweekId('');
      await fetchRules();
    } catch (err: unknown) {
      const msg = getErrorMessage(err, 'Failed to publish scoring rules');
      setError(msg);
      toast.error('Publish Failed', msg);
      setLoading(false);
    }
  };

  const handleSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSimLoading(true);
    setSimResult(null);
    setError(null);
    
    const toNum = (key: string, fallback = 0) => {
      const parsed = Number(simForm[key]);
      return isNaN(parsed) ? fallback : parsed;
    };

    try {
      const res = await fetchWithAuth('/api/admin/scoring/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          matchId: simForm.matchId,
          playerId: simForm.playerId,
          teamId: simForm.teamId,
          metrics: {
            duration_minutes: toNum('duration_minutes', 40),
            winner_team_id: toNum('winner_team_id', 1),
            kills: toNum('kills'),
            deaths: toNum('deaths'),
            assists: toNum('assists'),
            gold_per_minute: toNum('gold_per_minute'),
            experience_per_minute: toNum('experience_per_minute'),
            last_hits: toNum('last_hits'),
            denies: toNum('denies'),
            hero_damage: toNum('hero_damage'),
            tower_damage: toNum('tower_damage'),
            healing: toNum('healing'),
            wards_placed: toNum('wards_placed'),
            wards_destroyed: toNum('wards_destroyed'),
            roshan_kills: toNum('roshan_kills'),
          }
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setSimResult(data);
      toast.info('Simulation Calculated', `Calculated fantasy points: ${data.total ?? 0}`);
    } catch (err: unknown) {
      const msg = getErrorMessage(err, 'Failed to simulate scoring');
      setError(msg);
      toast.error('Simulation Error', msg);
    } finally {
      setSimLoading(false);
    }
  };

  const fetchBalanceReport = async () => {
    setBalanceLoading(true);
    setError(null);
    try {
      // Use the season from the first loaded rule version, fall back to 1
      const seasonId = ruleVersions[0]?.rules?.[0]?.season_id ?? 1;
      const res = await fetchWithAuth(`/api/admin/scoring/balance?seasonId=${seasonId}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load balance report');
      setBalanceReport(data);
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Failed to load balance report'));
    } finally {
      setBalanceLoading(false);
    }
  };

  const runHistoricalSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    setHistoricalLoading(true);
    setError(null);
    try {
      const res = await fetchWithAuth('/api/admin/scoring/historical-simulation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seasonId: Number(historicalRange.seasonId),
          gameweekFrom: historicalRange.gameweekFrom ? Number(historicalRange.gameweekFrom) : undefined,
          gameweekTo: historicalRange.gameweekTo ? Number(historicalRange.gameweekTo) : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Historical simulation failed');
      setHistoricalReport(data);
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Historical simulation failed'));
    } finally {
      setHistoricalLoading(false);
    }
  };

  const handleSimChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    // Store raw string so user can clear the field before typing a new value
    setSimForm(prev => ({ ...prev, [name]: value }));
  };

  const currentVersionData = ruleVersions.find(v => v.version === selectedVersion);
  const isDraft = currentVersionData && !currentVersionData.is_published;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-3 text-3xl font-bold text-white"><CheckCircle className="h-8 w-8 text-amber-400" />Scoring Management</h1>
        <p className="mt-1 text-slate-400">Manage rules versions and simulate outcomes</p>
      </div>

      {error && (
        <div className="bg-red-900/50 border border-red-500/50 text-red-200 p-4 rounded-lg">
          {error}
          <button className="float-right text-red-200 hover:text-white" onClick={() => setError(null)}>✕</button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex space-x-1 border-b border-slate-700" role="tablist" aria-label="Scoring management sections">
        <button
          type="button"
          id="scoring-tab-rules"
          role="tab"
          aria-selected={activeTab === 'rules'}
          onClick={() => setActiveTab('rules')}
          className={`px-4 py-2 text-sm font-medium ${
            activeTab === 'rules' ? 'bg-slate-800 text-white border-b-2 border-blue-500' : 'text-slate-400 hover:text-slate-300 hover:bg-slate-800/50'
          }`}
        >
          Rule Versions
        </button>
        <button
          type="button"
          id="scoring-tab-balance"
          role="tab"
          aria-selected={activeTab === 'balance'}
          onClick={() => { setActiveTab('balance'); if (!balanceReport) fetchBalanceReport(); }}
          className={`px-4 py-2 text-sm font-medium ${
            activeTab === 'balance' ? 'bg-slate-800 text-white border-b-2 border-blue-500' : 'text-slate-400 hover:text-slate-300 hover:bg-slate-800/50'
          }`}
        >
          Balance Analytics
        </button>
        <button
          type="button"
          id="scoring-tab-historical"
          role="tab"
          aria-selected={activeTab === 'historical'}
          onClick={() => setActiveTab('historical')}
          className={`px-4 py-2 text-sm font-medium ${
            activeTab === 'historical' ? 'bg-slate-800 text-white border-b-2 border-blue-500' : 'text-slate-400 hover:text-slate-300 hover:bg-slate-800/50'
          }`}
        >
          Historical Simulation
        </button>
        <button
          type="button"
          id="scoring-tab-simulator"
          role="tab"
          aria-selected={activeTab === 'simulator'}
          onClick={() => setActiveTab('simulator')}
          className={`px-4 py-2 text-sm font-medium ${
            activeTab === 'simulator' ? 'bg-slate-800 text-white border-b-2 border-blue-500' : 'text-slate-400 hover:text-slate-300 hover:bg-slate-800/50'
          }`}
        >
          Simulator
        </button>
      </div>

      {activeTab === 'balance' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between bg-slate-800 p-4 rounded-lg border border-slate-700">
            <div>
              <h2 className="text-lg font-semibold text-white">Role Balance Analytics</h2>
              <p className="text-sm text-slate-400">Historical scoring distribution, market value, ownership, and captain impact.</p>
            </div>
            <button onClick={fetchBalanceReport} className="bg-blue-600 hover:bg-blue-500 text-white text-sm px-4 py-2 rounded">Refresh</button>
          </div>
          {balanceLoading ? (
            <div className="overflow-x-auto rounded-lg border border-slate-700 bg-slate-900" aria-busy="true" aria-label="Loading role balance analytics">
              <table className="min-w-full divide-y divide-slate-800">
                <thead className="bg-slate-800/50"><tr>{['Role', 'Samples', 'Average', 'Median', 'Bottom 10%', 'Top 10%', 'Avg Price', 'Ownership', 'Price / Point', 'Captain Impact'].map((heading) => <th key={heading} className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase">{heading}</th>)}</tr></thead>
                <tbody className="divide-y divide-slate-800">
                  {Array.from({ length: 5 }).map((_, rowIndex) => (
                    <tr key={rowIndex} className="animate-pulse">
                      {Array.from({ length: 10 }).map((__, columnIndex) => (
                        <td key={columnIndex} className="px-4 py-4"><div className={`h-4 rounded bg-slate-700/50 ${columnIndex === 0 ? 'w-24' : 'w-14'}`} /></td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : balanceReport && (
            <div className="bg-slate-900 rounded-lg border border-slate-700 overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-800">
                <thead className="bg-slate-800/50"><tr>{['Role', 'Samples', 'Average', 'Median', 'Bottom 10%', 'Top 10%', 'Avg Price', 'Ownership', 'Price / Point', 'Captain Impact'].map((heading) => <th key={heading} className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase">{heading}</th>)}</tr></thead>
                <tbody className="divide-y divide-slate-800">
                  {balanceReport.report.map((row) => <tr key={row.role}>
                    <td className="px-4 py-3 text-sm font-medium text-white">{row.role}</td>
                    <td className="px-4 py-3 text-sm text-slate-300">{row.sampleSize}</td>
                    <td className="px-4 py-3 text-sm text-slate-300">{row.averagePoints.toFixed(2)}</td>
                    <td className="px-4 py-3 text-sm text-slate-300">{row.medianPoints.toFixed(2)}</td>
                    <td className="px-4 py-3 text-sm text-slate-300">{row.bottomTenPercentPoints.toFixed(2)}</td>
                    <td className="px-4 py-3 text-sm text-emerald-400">{row.topTenPercentPoints.toFixed(2)}</td>
                    <td className="px-4 py-3 text-sm text-slate-300">{row.averagePrice.toFixed(2)}</td>
                    <td className="px-4 py-3 text-sm text-slate-300">{row.averageOwnershipPercentage.toFixed(2)}%</td>
                    <td className="px-4 py-3 text-sm text-slate-300">{row.averagePriceToPointRatio.toFixed(2)}</td>
                    <td className="px-4 py-3 text-sm text-blue-400">{row.captainImpact.toFixed(2)}</td>
                  </tr>)}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'historical' && (
        <div className="space-y-6">
          <div className="bg-slate-800 rounded-lg border border-slate-700 p-6">
            <h2 className="text-lg font-semibold text-white">Historical Scoring Simulation</h2>
            <p className="text-sm text-slate-400 mt-1">Replays stored performances with the selected published rules. Live scoring data is never modified.</p>
            <form onSubmit={runHistoricalSimulation} className="grid grid-cols-1 md:grid-cols-4 gap-4 mt-5">
              <input aria-label="Season ID" type="number" min="1" value={historicalRange.seasonId} onChange={(e) => setHistoricalRange({ ...historicalRange, seasonId: e.target.value })} className="bg-slate-900 border border-slate-700 rounded p-2 text-white" placeholder="Season ID" />
              <input aria-label="Gameweek from" type="number" min="1" value={historicalRange.gameweekFrom} onChange={(e) => setHistoricalRange({ ...historicalRange, gameweekFrom: e.target.value })} className="bg-slate-900 border border-slate-700 rounded p-2 text-white" placeholder="Gameweek from" />
              <input aria-label="Gameweek to" type="number" min="1" value={historicalRange.gameweekTo} onChange={(e) => setHistoricalRange({ ...historicalRange, gameweekTo: e.target.value })} className="bg-slate-900 border border-slate-700 rounded p-2 text-white" placeholder="Gameweek to" />
              <button type="submit" disabled={historicalLoading} className="bg-blue-600 hover:bg-blue-500 text-white font-medium py-2 rounded">{historicalLoading ? 'Running...' : 'Run Historical Simulation'}</button>
            </form>
          </div>
          {historicalReport && <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-slate-800 border border-slate-700 rounded-lg p-4"><div className="text-xs text-slate-400">Performances</div><div className="text-2xl text-white font-semibold">{historicalReport.playerPerformances}</div></div>
              <div className="bg-slate-800 border border-slate-700 rounded-lg p-4"><div className="text-xs text-slate-400">Average Points</div><div className="text-2xl text-white font-semibold">{historicalReport.totals.averagePoints.toFixed(2)}</div></div>
              <div className="bg-slate-800 border border-slate-700 rounded-lg p-4"><div className="text-xs text-slate-400">Highest Points</div><div className="text-2xl text-emerald-400 font-semibold">{historicalReport.totals.highestPoints.toFixed(2)}</div></div>
            </div>
            <div className="bg-slate-900 rounded-lg border border-slate-700 overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-800"><thead className="bg-slate-800/50"><tr><th className="px-4 py-3 text-left text-xs text-slate-400 uppercase">Role</th><th className="px-4 py-3 text-left text-xs text-slate-400 uppercase">Samples</th><th className="px-4 py-3 text-left text-xs text-slate-400 uppercase">Average</th><th className="px-4 py-3 text-left text-xs text-slate-400 uppercase">Median</th><th className="px-4 py-3 text-left text-xs text-slate-400 uppercase">Top 10%</th></tr></thead>
                <tbody className="divide-y divide-slate-800">{historicalReport.roleBreakdown.map((row) => <tr key={row.role}><td className="px-4 py-3 text-sm text-white">{row.role}</td><td className="px-4 py-3 text-sm text-slate-300">{row.sampleSize}</td><td className="px-4 py-3 text-sm text-slate-300">{row.averagePoints.toFixed(2)}</td><td className="px-4 py-3 text-sm text-slate-300">{row.medianPoints.toFixed(2)}</td><td className="px-4 py-3 text-sm text-emerald-400">{row.topTenPercentPoints.toFixed(2)}</td></tr>)}</tbody>
              </table>
            </div>
          </div>}
        </div>
      )}

      {activeTab === 'rules' && (
        <div className="space-y-6">
          {/* Controls */}
          <div className="flex justify-between items-center bg-slate-800 p-4 rounded-lg border border-slate-700">
            <div className="flex items-center space-x-4">
              <label className="text-sm text-slate-400">Select Version:</label>
              <select 
                value={selectedVersion || ''} 
                onChange={(e) => setSelectedVersion(Number(e.target.value))}
                className="bg-slate-900 border border-slate-700 text-white rounded p-2 text-sm"
              >
                {ruleVersions.map(v => (
                  <option key={v.version} value={v.version}>
                    Version {v.version} {v.is_published ? '(Published)' : '(Draft)'}
                  </option>
                ))}
              </select>
              
              {currentVersionData && (
                <span className={`text-xs px-2 py-1 rounded-full ${isDraft ? 'bg-amber-900/50 text-amber-400' : 'bg-emerald-900/50 text-emerald-400'}`}>
                  {isDraft ? 'DRAFT' : currentVersionData.effective_from_gameweek_id != null ? `Active from GW ${currentVersionData.effective_from_gameweek_id}` : 'Published'}
                </span>
              )}
            </div>
            
            <div className="flex space-x-3">
              {isDraft ? (
                <button 
                  onClick={() => { setPublishGameweekId(''); setShowPublishModal(true); }}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white text-sm px-4 py-2 rounded shadow transition"
                >
                  Publish Version {selectedVersion}
                </button>
              ) : (
                <button 
                  onClick={handleCreateDraft}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white text-sm px-4 py-2 rounded shadow transition"
                >
                  Create New Draft Version
                </button>
              )}
            </div>
          </div>

          {/* Rules Table */}
          {loading ? (
            <div className="overflow-x-auto rounded-lg border border-slate-700 bg-slate-900" aria-busy="true" aria-label="Loading scoring rules">
              <table className="min-w-full divide-y divide-slate-800">
                <thead className="bg-slate-800/50">
                  <tr>
                    {['Rule', 'Value', 'Status'].map((heading) => <th key={heading} className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-400">{heading}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 bg-slate-900/50">
                  {Array.from({ length: 6 }).map((_, index) => (
                    <tr key={index} className="animate-pulse">
                      <td className="px-6 py-4"><div className="h-4 w-40 rounded bg-slate-700/50" /><div className="mt-2 h-3 w-28 rounded bg-slate-700/40" /></td>
                      <td className="px-6 py-4"><div className="h-8 w-24 rounded bg-slate-700/50" /></td>
                      <td className="px-6 py-4"><div className="h-6 w-20 rounded-full bg-slate-700/50" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : ruleVersions.length === 0 ? (
            <div className="text-center p-12 text-slate-500 bg-slate-800/30 border border-slate-700 rounded-lg">
              No scoring rule versions found. Create a draft to get started.
            </div>
          ) : currentVersionData && (
            <div className="bg-slate-900 rounded-lg border border-slate-700 overflow-x-auto">
              <table className="min-w-[32rem] w-full divide-y divide-slate-800">
                <thead className="bg-slate-800/50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">Rule</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">Value</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 bg-slate-900/50">
                  {currentVersionData.rules.map((rule) => (
                    <tr key={rule.id}>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm font-medium text-white">{rule.rule_name}</div>
                        <div className="text-xs text-slate-500 font-mono">{rule.rule_key}</div>
                        {ruleUpdateErrors[rule.id] && (
                          <p id={`scoring-rule-error-${rule.id}`} role="alert" className="mt-1 max-w-48 text-xs text-red-300">
                            {ruleUpdateErrors[rule.id]}
                          </p>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {isDraft ? (
                          <input 
                            type="number"
                            step="0.0001"
                            value={ruleValueDrafts[rule.id] ?? String(rule.value)}
                            onChange={(e) => {
                              setRuleValueDrafts((current) => ({ ...current, [rule.id]: e.target.value }));
                              setRuleUpdateErrors((current) => {
                                const next = { ...current };
                                delete next[rule.id];
                                return next;
                              });
                            }}
                            onBlur={() => saveRuleValue(rule)}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') event.currentTarget.blur();
                            }}
                            aria-label={`Rule value: ${rule.rule_name}`}
                            aria-invalid={Boolean(ruleUpdateErrors[rule.id])}
                            aria-describedby={ruleUpdateErrors[rule.id] ? `scoring-rule-error-${rule.id}` : undefined}
                            disabled={updatingRuleIds.has(rule.id)}
                            className="bg-slate-800 border border-slate-600 rounded px-2 py-1 text-sm text-white w-24 focus:border-blue-500 focus:outline-none"
                          />
                        ) : (
                          <span className="text-sm text-slate-300">{rule.value}</span>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {isDraft ? (
                          <button
                            onClick={() => handleUpdateRule(rule.id, 'is_enabled', !rule.is_enabled)}
                            disabled={updatingRuleIds.has(rule.id)}
                            aria-label={`Toggle ${rule.rule_name} scoring rule`}
                            className={`px-3 py-1 rounded-full text-xs font-medium ${
                              rule.is_enabled ? 'bg-emerald-900/30 text-emerald-400 border border-emerald-800' : 'bg-slate-800 text-slate-400 border border-slate-700'
                            }`}
                          >
                            {rule.is_enabled ? 'Enabled' : 'Disabled'}
                          </button>
                        ) : (
                          <span className={`px-2 py-1 rounded-full text-xs ${rule.is_enabled ? 'text-emerald-400' : 'text-slate-500'}`}>
                            {rule.is_enabled ? 'Enabled' : 'Disabled'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'simulator' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Input Form */}
          <div className="bg-slate-800 rounded-lg border border-slate-700 p-6">
            <h3 className="text-lg font-semibold text-white mb-4">Input Metrics</h3>
            <form onSubmit={handleSimulate} className="space-y-4">
              
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Match Duration (min)</label>
                  <input type="number" name="duration_minutes" value={simForm.duration_minutes} onChange={handleSimChange} className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Player Team ID vs Winner Team ID</label>
                  <div className="flex gap-2">
                    <input type="number" name="teamId" value={simForm.teamId} onChange={handleSimChange} className="w-1/2 bg-slate-900 border border-slate-700 rounded p-2 text-white" title="Player Team ID" />
                    <input type="number" name="winner_team_id" value={simForm.winner_team_id} onChange={handleSimChange} className="w-1/2 bg-slate-900 border border-slate-700 rounded p-2 text-white" title="Winner Team ID" />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4 pt-2 border-t border-slate-700">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Kills</label>
                  <input type="number" name="kills" value={simForm.kills} onChange={handleSimChange} className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Deaths</label>
                  <input type="number" name="deaths" value={simForm.deaths} onChange={handleSimChange} className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Assists</label>
                  <input type="number" name="assists" value={simForm.assists} onChange={handleSimChange} className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-white" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">GPM</label>
                  <input type="number" name="gold_per_minute" value={simForm.gold_per_minute} onChange={handleSimChange} className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">XPM</label>
                  <input type="number" name="experience_per_minute" value={simForm.experience_per_minute} onChange={handleSimChange} className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-white" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Last Hits</label>
                  <input type="number" name="last_hits" value={simForm.last_hits} onChange={handleSimChange} className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Denies</label>
                  <input type="number" name="denies" value={simForm.denies} onChange={handleSimChange} className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-white" />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Hero Dmg</label>
                  <input type="number" name="hero_damage" value={simForm.hero_damage} onChange={handleSimChange} className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Tower Dmg</label>
                  <input type="number" name="tower_damage" value={simForm.tower_damage} onChange={handleSimChange} className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-white" />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Healing</label>
                  <input type="number" name="healing" value={simForm.healing} onChange={handleSimChange} className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-white" />
                </div>
              </div>

              <button type="submit" disabled={simLoading} className="w-full bg-blue-600 hover:bg-blue-500 text-white font-medium py-3 rounded-lg mt-4 transition">
                {simLoading ? 'Simulating...' : 'Run Simulation'}
              </button>
            </form>
          </div>

          {/* Results Output */}
          <div className="bg-slate-900 rounded-lg border border-slate-700 p-6 font-mono">
            <h3 className="text-lg font-semibold text-white font-sans mb-4">Simulation Output</h3>
            
            {simResult ? (
              <div className="space-y-2 text-slate-300">
                <div className="flex justify-between border-b border-slate-800 pb-1">
                  <span>Combat</span>
                  <span className={(simResult.combat ?? 0) > 0 ? 'text-emerald-400' : ''}>{(simResult.combat ?? 0).toFixed(2)}</span>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-1">
                  <span>Economy</span>
                  <span className={(simResult.economy ?? 0) > 0 ? 'text-emerald-400' : ''}>{(simResult.economy ?? 0).toFixed(2)}</span>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-1">
                  <span>Objectives</span>
                  <span className={(simResult.objective ?? 0) > 0 ? 'text-emerald-400' : ''}>{(simResult.objective ?? 0).toFixed(2)}</span>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-1">
                  <span>Teamfight</span>
                  <span className={(simResult.teamfight ?? 0) > 0 ? 'text-emerald-400' : ''}>{(simResult.teamfight ?? 0).toFixed(2)}</span>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-1">
                  <span>Win</span>
                  <span className={(simResult.win ?? 0) > 0 ? 'text-emerald-400' : ''}>{(simResult.win ?? 0).toFixed(2)}</span>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-1">
                  <span>Series</span>
                  <span className={(simResult.series ?? 0) > 0 ? 'text-emerald-400' : ''}>{(simResult.series ?? 0).toFixed(2)}</span>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-1">
                  <span>Performance</span>
                  <span className={(simResult.performance ?? 0) > 0 ? 'text-emerald-400' : ''}>{(simResult.performance ?? 0).toFixed(2)}</span>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-1">
                  <span>Consistency</span>
                  <span className={(simResult.consistency ?? 0) > 0 ? 'text-emerald-400' : ''}>{(simResult.consistency ?? 0).toFixed(2)}</span>
                </div>
                <div className="flex justify-between border-b border-slate-700 pb-2 mb-2">
                  <span>Penalties</span>
                  <span className={(simResult.penalty ?? 0) > 0 ? 'text-red-400' : ''}>{(-Math.abs(simResult.penalty ?? 0)).toFixed(2)}</span>
                </div>
                
                <div className="flex justify-between text-lg font-bold text-white pt-2">
                  <span>TOTAL</span>
                  <span className="text-blue-400">
                    {((simResult.combat ?? 0) + (simResult.economy ?? 0) + (simResult.objective ?? 0) + (simResult.teamfight ?? 0) +
                      (simResult.win ?? 0) + (simResult.series ?? 0) + (simResult.performance ?? 0) + (simResult.consistency ?? 0) - Math.abs(simResult.penalty ?? 0)).toFixed(2)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex h-64 items-center justify-center text-slate-500 text-sm">
                Run a simulation to see the breakdown
              </div>
            )}
          </div>
        </div>
      )}

      {/* Publish Modal */}
      {showPublishModal && (
        <>
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40" onClick={() => setShowPublishModal(false)} />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
              ref={publishDialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="publish-scoring-title"
              tabIndex={-1}
              className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl w-full max-w-sm p-6"
            >
              <div className="flex items-center justify-between mb-4">
                <h2 id="publish-scoring-title" className="text-lg font-bold text-white">Publish Version {selectedVersion}</h2>
                <button ref={publishCloseRef} aria-label="Close publish dialog" onClick={() => setShowPublishModal(false)} className="text-slate-400 hover:text-white p-1">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-sm text-slate-400 mb-4">
                Enter the Gameweek ID from which these scoring rules should take effect.
              </p>
              <input
                type="number"
                min="1"
                value={publishGameweekId}
                onChange={e => setPublishGameweekId(e.target.value)}
                placeholder="e.g. 2"
                className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-white text-sm mb-4 focus:outline-none focus:border-emerald-500"
              />
              <div className="flex gap-3">
                <button
                  onClick={() => setShowPublishModal(false)}
                  className="flex-1 px-4 py-2 rounded-lg border border-slate-600 text-slate-300 hover:text-white text-sm transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handlePublish}
                  className="flex-1 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm transition-colors"
                >
                  Publish
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
