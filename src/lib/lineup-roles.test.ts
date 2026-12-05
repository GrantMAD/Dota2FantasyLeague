import {
  formatLineupSlotName,
  isPlayerRoleCompatibleWithSlot,
  normalizeLineupRole,
} from './lineup-roles';

describe('lineup-roles', () => {
  it('normalizes role labels consistently', () => {
    expect(normalizeLineupRole('Hard Support')).toBe('hard_support');
    expect(normalizeLineupRole(' Carry ')).toBe('carry');
    expect(normalizeLineupRole(null)).toBe('');
  });

  it('validates starter slot compatibility and interchangeable support slots', () => {
    expect(isPlayerRoleCompatibleWithSlot('Carry', 'carry')).toBe(true);
    expect(isPlayerRoleCompatibleWithSlot('Mid', 'mid')).toBe(true);
    expect(isPlayerRoleCompatibleWithSlot('Offlane', 'offlane')).toBe(true);
    expect(isPlayerRoleCompatibleWithSlot('Support', 'support')).toBe(true);
    expect(isPlayerRoleCompatibleWithSlot('Hard Support', 'support')).toBe(true);
    expect(isPlayerRoleCompatibleWithSlot('Support', 'hard_support')).toBe(true);
    expect(isPlayerRoleCompatibleWithSlot('Carry', 'support')).toBe(false);
    expect(isPlayerRoleCompatibleWithSlot(null, 'carry')).toBe(false);
  });

  it('allows any role on bench slots and formats slot labels cleanly', () => {
    expect(isPlayerRoleCompatibleWithSlot('Carry', 'bench_1')).toBe(true);
    expect(isPlayerRoleCompatibleWithSlot('Support', 'bench_3')).toBe(true);
    expect(formatLineupSlotName('hard_support')).toBe('hard support');
  });
});
