import { isSeparateTournamentEdition, isTier1Tournament } from '../tournament-edition';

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

describe('isTier1Tournament', () => {
  it('accepts Tier 1 STRATZ tiers and rejects generic Professional or OpenDota-only leagues', () => {
    expect(isTier1Tournament('MAJOR', 'stratz')).toBe(true);
    expect(isTier1Tournament('INTERNATIONAL', 'stratz')).toBe(true);
    expect(isTier1Tournament('PROFESSIONAL', 'stratz')).toBe(false);
    expect(isTier1Tournament('Professional', 'opendota')).toBe(false);
    expect(isTier1Tournament(null, 'stratz')).toBe(false);
  });
});
