import { discoverTournaments } from '../discover-tournaments';

const mockSupabaseServer = jest.fn();
const mockGetMatchDataProvider = jest.fn();
const mockGetOpenDotaProvider = jest.fn();

jest.mock('@/lib/db/supabase-server', () => ({
  getSupabaseServerClient: () => mockSupabaseServer(),
}));

jest.mock('../../data-providers/provider-config', () => ({
  getMatchDataProvider: (...args: unknown[]) => mockGetMatchDataProvider(...args),
  getOpenDotaProvider: (...args: unknown[]) => mockGetOpenDotaProvider(...args),
}));

interface TournamentRow {
  id: number;
  season_id: number;
  name: string;
  slug: string;
  status: string;
  tier: string;
  start_date: string;
  end_date: string;
  eligible: boolean;
  data_provider_id: string;
  data_provider: 'stratz' | 'opendota';
}

function createSupabaseClient(rows: TournamentRow[]) {
  const upsertedRows: Array<Record<string, unknown>> = [];
  let nextTournamentId = 1;

  return {
    upsertedRows,
    client: {
      from: (table: string) => {
        const query: Record<string, jest.Mock> = {};
        let result: { data: unknown; error: null } = { data: null, error: null };
        const returnThis = () => query;

        query.select = jest.fn(returnThis);
        query.order = jest.fn(returnThis);
        query.limit = jest.fn(returnThis);
        query.eq = jest.fn(returnThis);
        query.insert = jest.fn(returnThis);
        query.update = jest.fn(returnThis);
        query.maybeSingle = jest.fn().mockResolvedValue({ data: { id: 1 }, error: null });
        query.single = jest.fn(() => Promise.resolve(result));
        query.upsert = jest.fn((values: Record<string, unknown>) => {
          upsertedRows.push(values);
          const existing = rows.find((row) => (
            row.season_id === values.season_id && row.slug === values.slug
          ));
          if (existing) {
            Object.assign(existing, values);
            result = { data: existing, error: null };
          } else {
            const created = {
              id: nextTournamentId++,
              ...values,
            } as TournamentRow;
            rows.push(created);
            result = { data: created, error: null };
          }
          return query;
        });
        query.then = jest.fn((resolve: (value: unknown) => unknown) => {
          const data = table === 'tournaments' ? rows : { id: 'job-1' };
          return Promise.resolve({ data, error: null }).then(resolve);
        });

        return query;
      },
    },
  };
}

function tournament(id: string, startDate: string, endDate: string, tier: string) {
  return {
    id,
    name: id === '42' ? 'Shared Invitational' : `Tournament ${id}`,
    startDate: new Date(`${startDate}T00:00:00.000Z`),
    endDate: new Date(`${endDate}T00:00:00.000Z`),
    status: 'active' as const,
    teams: [],
    tier,
  };
}

describe('discoverTournaments', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('creates distinct same-name editions, matches them again on rerun, and only discovers Tier 1 STRATZ tiers', async () => {
    const firstEdition = tournament('42', '2026-10-01', '2026-10-10', 'MAJOR');
    const secondEdition = tournament('42', '2026-11-01', '2026-11-10', 'INTERNATIONAL');
    const stratzTournaments = [
      firstEdition,
      secondEdition,
      tournament('minor', '2026-10-01', '2026-10-10', 'MINOR'),
      tournament('professional', '2026-10-01', '2026-10-10', 'PROFESSIONAL'),
      tournament('dpc-league', '2026-10-01', '2026-10-10', 'DPC_LEAGUE'),
      tournament('dpc-finals', '2026-10-01', '2026-10-10', 'DPC_LEAGUE_FINALS'),
    ];
    const rows: TournamentRow[] = [];
    const { client, upsertedRows } = createSupabaseClient(rows);
    mockSupabaseServer.mockReturnValue(client);
    mockGetMatchDataProvider.mockResolvedValue({
      fetchTournaments: jest.fn().mockResolvedValue(stratzTournaments),
    });
    mockGetOpenDotaProvider.mockReturnValue({
      fetchTournaments: jest.fn().mockResolvedValue([
        tournament('opendota-only', '2026-10-01', '2026-10-10', 'Professional'),
      ]),
    });

    const firstRun = await discoverTournaments();
    expect(firstRun).toMatchObject({ discovered: 2, updated: 0, errors: [] });
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.slug)).toEqual([
      'stratz-42-shared-invitational-2026-10-01',
      'stratz-42-shared-invitational-2026-11-01',
    ]);

    const secondRun = await discoverTournaments();
    expect(secondRun).toMatchObject({ discovered: 0, updated: 2, errors: [] });
    expect(upsertedRows).toHaveLength(2);
    expect(rows).toHaveLength(2);
  });
});
