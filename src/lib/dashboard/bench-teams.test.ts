import { getBenchAndReserveIds, resolveBenchTeamIds } from './bench-teams';

describe('bench-teams', () => {
  it('collects non-starter bench slot and unassigned reserve player IDs without duplicates', () => {
    const ids = getBenchAndReserveIds(
      {
        bench_1_id: 178,
        bench_2_id: null,
        bench_3_id: 42,
      },
      [280, 73, 389, 333, 1],
      [280, 73, 389, 333, 1, 178, 42, 341],
    );

    expect(ids).toEqual([178, 42, 341]);
  });

  it('resolves unique positive team IDs for bench and reserve players', () => {
    const playerMap = new Map([
      [178, { team_id: 2 }],
      [42, { team_id: 2 }],
      [341, { team_id: 24 }],
      [999, { team_id: null }],
    ]);

    expect(resolveBenchTeamIds([178, 42, 341, 999], playerMap)).toEqual([2, 24]);
  });
});
