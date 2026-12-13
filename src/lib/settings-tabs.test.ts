import { getSettingsSavePayload, isRegionalSettingsConfigured, parseSettingsTab } from './settings-tabs';

describe('settings tabs', () => {
  it('maps valid URL sections and falls back to overview', () => {
    expect(parseSettingsTab('account')).toBe('account');
    expect(parseSettingsTab('profile')).toBe('profile');
    expect(parseSettingsTab('notifications')).toBe('notifications');
    expect(parseSettingsTab('security')).toBe('security');
    expect(parseSettingsTab('unknown')).toBe('overview');
    expect(parseSettingsTab(null)).toBe('overview');
  });

  it('saves only fields belonging to the active Settings tab', () => {
    const formData = {
      username: 'new-user',
      displayName: 'New Display',
      bio: 'New bio',
      countryCode: 'US',
      timezone: 'America/New_York',
    };

    expect(getSettingsSavePayload('account', formData)).toEqual({
      username: 'new-user',
      country_code: 'US',
      timezone: 'America/New_York',
    });
    expect(getSettingsSavePayload('profile', formData)).toEqual({
      display_name: 'New Display',
      bio: 'New bio',
    });
  });

  it('requires both country and timezone for regional settings readiness', () => {
    expect(isRegionalSettingsConfigured('US', 'America/New_York')).toBe(true);
    expect(isRegionalSettingsConfigured('', 'America/New_York')).toBe(false);
    expect(isRegionalSettingsConfigured('US', '')).toBe(false);
    expect(isRegionalSettingsConfigured(null, null)).toBe(false);
  });
});
