import {
  LayoutDashboard,
  User,
  UserPen,
  Bell,
  Shield,
} from 'lucide-react';
import { getCountryOptions } from '@/lib/country-options';
import type { SettingsTab } from '@/lib/settings-tabs';

export const inputClass =
  'w-full rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-4 py-3 text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20';

export const countryOptions = getCountryOptions();

export const countryTimezoneDefaults: Record<string, string> = {
  ZA: 'Africa/Johannesburg',
  US: 'America/New_York',
  CA: 'America/Toronto',
  GB: 'Europe/London',
  UK: 'Europe/London',
  DE: 'Europe/Berlin',
  PH: 'Asia/Manila',
  SG: 'Asia/Singapore',
};

export const tabs: Array<{
  key: SettingsTab;
  label: string;
  description: string;
  icon: typeof LayoutDashboard;
}> = [
  { key: 'overview', label: 'Overview', description: 'Account status and quick actions', icon: LayoutDashboard },
  { key: 'account', label: 'Account', description: 'Username, email, and region', icon: User },
  { key: 'profile', label: 'Edit Profile', description: 'Display name and appearance', icon: UserPen },
  { key: 'notifications', label: 'Notifications', description: 'Alert delivery preferences', icon: Bell },
  { key: 'security', label: 'Security', description: 'Password and account protection', icon: Shield },
];
