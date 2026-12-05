import { resolveSyncedPrimaryRole } from '../sync-players';

describe('resolveSyncedPrimaryRole', () => {
  it('preserves manually corrected non-Carry roles when provider does not resolve a role', () => {
    expect(
      resolveSyncedPrimaryRole({
        existingRole: 'Support',
        existingName: 'rue',
        resolvedRole: null,
      }),
    ).toBe('Support');
  });

  it('upgrades fallback Carry role when provider supplies a resolved role', () => {
    expect(
      resolveSyncedPrimaryRole({
        existingRole: 'Carry',
        existingName: 'rue',
        resolvedRole: 'Support',
      }),
    ).toBe('Support');
  });

  it('upgrades placeholder player roles when provider resolves a role', () => {
    expect(
      resolveSyncedPrimaryRole({
        existingRole: 'Carry',
        existingName: 'Player (Bane)',
        resolvedRole: 'Hard Support',
      }),
    ).toBe('Hard Support');
  });

  it('falls back to Carry only when neither existing nor resolved role is present', () => {
    expect(
      resolveSyncedPrimaryRole({
        existingRole: null,
        existingName: 'New Pro',
        resolvedRole: null,
      }),
    ).toBe('Carry');
  });
});
