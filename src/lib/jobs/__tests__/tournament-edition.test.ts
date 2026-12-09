import { isSeparateTournamentEdition } from '../tournament-edition';

describe('isSeparateTournamentEdition', () => {
  it('treats overlapping or nearby dates within 21 days as the same edition', () => {
    expect(isSeparateTournamentEdition('2026-11-05', '2026-11-10')).toBe(false);
    expect(isSeparateTournamentEdition('2026-11-05', '2026-11-26')).toBe(false);
  });

  it('treats a tournament starting more than 21 days after the prior end date as a separate edition', () => {
    expect(isSeparateTournamentEdition('2026-11-05', '2026-12-08')).toBe(true);
    expect(isSeparateTournamentEdition('2026-11-05', '2026-11-27')).toBe(true);
  });

  it('handles missing or invalid dates safely', () => {
    expect(isSeparateTournamentEdition(null, '2026-12-08')).toBe(false);
    expect(isSeparateTournamentEdition('invalid-date', '2026-12-08')).toBe(false);
  });
});
