export type SettingsTab = 'overview' | 'account' | 'profile' | 'notifications' | 'security';

export interface SettingsFormData {
  username: string;
  displayName: string;
  bio: string;
  countryCode: string;
  timezone: string;
}

export function parseSettingsTab(section: string | null): SettingsTab {
  if (
    section === 'account'
    || section === 'profile'
    || section === 'notifications'
    || section === 'security'
  ) {
    return section;
  }
  return 'overview';
}

export function isRegionalSettingsConfigured(
  countryCode: string | null | undefined,
  timezone: string | null | undefined,
): boolean {
  return Boolean(countryCode && timezone);
}

export function getSettingsSavePayload(
  tab: 'account' | 'profile',
  formData: SettingsFormData,
): Record<string, string> {
  if (tab === 'account') {
    return {
      username: formData.username,
      country_code: formData.countryCode,
      timezone: formData.timezone,
    };
  }

  return {
    display_name: formData.displayName,
    bio: formData.bio,
  };
}
