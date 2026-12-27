export const roleNames = ['Carry', 'Mid', 'Offlane', 'Support', 'Hard Support'] as const;
export type RoleName = (typeof roleNames)[number];

export type CalculatorField =
  | 'kills'
  | 'assists'
  | 'deaths'
  | 'gpm'
  | 'xpm'
  | 'lastHits'
  | 'denies'
  | 'heroDamage'
  | 'towerDamage'
  | 'healing'
  | 'wardsPlaced'
  | 'wardsDestroyed'
  | 'roshanKills'
  | 'duration';

export type CalculatorInputs = Record<CalculatorField, string>;

export const defaultCalculatorInputs: CalculatorInputs = {
  kills: '0',
  assists: '0',
  deaths: '0',
  gpm: '0',
  xpm: '0',
  lastHits: '0',
  denies: '0',
  heroDamage: '0',
  towerDamage: '0',
  healing: '0',
  wardsPlaced: '0',
  wardsDestroyed: '0',
  roshanKills: '0',
  duration: '40',
};

export const calculatorFields: { field: CalculatorField; label: string }[] = [
  { field: 'kills', label: 'Kills' },
  { field: 'assists', label: 'Assists' },
  { field: 'deaths', label: 'Deaths' },
  { field: 'gpm', label: 'Gold per minute' },
  { field: 'xpm', label: 'Experience per minute' },
  { field: 'lastHits', label: 'Last hits' },
  { field: 'denies', label: 'Denies' },
  { field: 'heroDamage', label: 'Hero damage' },
  { field: 'towerDamage', label: 'Tower damage' },
  { field: 'healing', label: 'Healing' },
  { field: 'wardsPlaced', label: 'Wards placed' },
  { field: 'wardsDestroyed', label: 'Wards destroyed' },
  { field: 'roshanKills', label: 'Roshan kills' },
  { field: 'duration', label: 'Match duration (minutes)' },
];

export const roleBenchmarks: Record<RoleName, {
  gpm: number;
  xpm: number;
  lastHitsPerMinute: number;
  heroDamage: number;
  towerDamage: number;
  healing: number;
}> = {
  Carry: { gpm: 550, xpm: 600, lastHitsPerMinute: 6, heroDamage: 25000, towerDamage: 3000, healing: 1000 },
  Mid: { gpm: 450, xpm: 550, lastHitsPerMinute: 5, heroDamage: 20000, towerDamage: 2000, healing: 1500 },
  Offlane: { gpm: 350, xpm: 450, lastHitsPerMinute: 3, heroDamage: 18000, towerDamage: 2500, healing: 2000 },
  Support: { gpm: 250, xpm: 350, lastHitsPerMinute: 3, heroDamage: 12000, towerDamage: 1500, healing: 5000 },
  'Hard Support': { gpm: 200, xpm: 300, lastHitsPerMinute: 3, heroDamage: 10000, towerDamage: 1000, healing: 6000 },
};

export function calculateDefaultScoreEstimate(
  inputs: CalculatorInputs,
  role: RoleName,
  teamWon: boolean,
  seriesClincher: boolean,
  previousPerformanceStreak: number,
) {
  const value = (field: CalculatorField) => {
    const parsed = Number(inputs[field]);
    return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
  };
  const benchmarks = roleBenchmarks[role];
  const gameDuration = value('duration') || 40;
  const kills = value('kills');
  const assists = value('assists');
  const deaths = value('deaths');
  const kda = deaths === 0 ? kills + assists : (kills + assists) / deaths;
  const combat = Math.max(0, kills * 1.5 + assists * 0.75 + (kda >= 5 ? 2 : kda >= 3 ? 1 : 0));
  const economy = Math.min(value('gpm') / benchmarks.gpm, 1.5) * 5
    + Math.min(value('xpm') / benchmarks.xpm, 1.5) * 4
    + Math.min(value('lastHits') / ((gameDuration / 60) * benchmarks.lastHitsPerMinute), 1.3) * 2
    + value('denies') * 0.1;
  const objective = Math.min(value('heroDamage') / benchmarks.heroDamage, 1.5) * 4
    + Math.min(value('towerDamage') / benchmarks.towerDamage, 1.5) * 2
    + Math.min(value('healing') / benchmarks.healing, 1.5) * 3
    + value('roshanKills') * 2
    + value('wardsPlaced') * 0.5
    + value('wardsDestroyed') * 0.3;
  const performanceIndex = Math.min(100, Math.max(0, ((combat + economy + objective) / 40) * 100));
  const performanceBonus = performanceIndex >= 90 ? 5 : performanceIndex >= 80 ? 3 : performanceIndex >= 70 ? 1 : 0;
  const teamfight = value('heroDamage') * 0.0004
    + value('healing') * 0.0015
    + value('towerDamage') * 0.0008;
  const components = {
    Combat: combat,
    Economy: economy,
    Objective: objective,
    Teamfight: teamfight,
    'Match win': teamWon ? 5 : 0,
    'Series clincher': teamWon && seriesClincher ? 3 : 0,
    'Performance bonus': performanceBonus,
    Consistency: performanceIndex >= 80 && previousPerformanceStreak >= 2 ? 1 : 0,
    'Death penalty': -deaths,
  };
  const round = (points: number) => Math.round(points * 100) / 100;
  const roundedComponents = {
    Combat: round(components.Combat),
    Economy: round(components.Economy),
    Objective: round(components.Objective),
    Teamfight: round(components.Teamfight),
    'Match win': round(components['Match win']),
    'Series clincher': round(components['Series clincher']),
    'Performance bonus': round(components['Performance bonus']),
    Consistency: round(components.Consistency),
    'Death penalty': round(components['Death penalty']),
  };

  return {
    performanceIndex,
    components: roundedComponents,
    total: Object.values(roundedComponents).reduce((sum, points) => sum + Number(points), 0),
  };
}
