'use client';

import { fetchWithAuth } from '@/lib/fetch-with-auth';
import { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { canOptimizeImage } from '@/lib/optimized-image';
import {
  BANNER_THEMES,
  DEFAULT_BANNER_THEME_ID,
  getBannerTheme,
  type BannerThemeId,
} from './components/bannerThemes';
import { BannerThemeSelector } from './components/BannerThemeSelector';
import { AccountHealthProgress } from './components/AccountHealthProgress';
import { isRegionalSettingsConfigured } from '@/lib/settings-tabs';
import { ProfileAchievements } from './components/ProfileAchievements';
import { computeAchievements, getSeasonRankTier } from './components/achievementsData';

type Profile = {
  username: string;
  email: string;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  country_code: string | null;
  timezone: string | null;
  banner_theme?: string | null;
  role?: string | null;
  member_since?: string | null;
  created_at: string;
  fantasy_team?: {
    name: string;
    total_points: number;
    global_rank: number | null;
  } | null;
};

const BANNER_STORAGE_KEY = 'dota_fantasy_profile_banner_theme';

function formatCountryLabel(code: string | null | undefined): string {
  if (!code) return 'Country not set';
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

function formatTimezoneLabel(timezone: string | null | undefined): string {
  if (!timezone) return 'UTC';
  try {
    const now = new Date();
    const longName = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      timeZoneName: 'longGeneric',
    })
      .formatToParts(now)
      .find((part) => part.type === 'timeZoneName')?.value;
    const offset = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      timeZoneName: 'shortOffset',
    })
      .formatToParts(now)
      .find((part) => part.type === 'timeZoneName')?.value
      ?.replace('GMT', 'UTC');

    if (longName && offset) return `${longName} (${offset})`;
    if (longName) return longName;
    if (offset) return `${timezone} (${offset})`;
    return timezone;
  } catch {
    return timezone;
  }
}

export default function ProfilePage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedThemeId, setSelectedThemeId] = useState<BannerThemeId>(DEFAULT_BANNER_THEME_ID);

  const handleSelectTheme = async (themeId: BannerThemeId) => {
    setSelectedThemeId(themeId);
    try {
      localStorage.setItem(BANNER_STORAGE_KEY, themeId);
    } catch {
      // Ignore localStorage errors
    }
    try {
      const res = await fetchWithAuth('/api/user/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ banner_theme: themeId }),
      });
      if (!res.ok) {
        console.error('Failed to persist banner theme to database', await res.text());
      }
    } catch (err) {
      console.error('Error persisting banner theme:', err);
    }
  };

  useEffect(() => {
    async function fetchProfile() {
      try {
        const res = await fetchWithAuth('/api/user/profile');
        if (!res.ok) throw new Error('Failed to load profile');
        const data = (await res.json()) as { profile: Profile | null };
        setProfile(data.profile);
        const theme = data.profile?.banner_theme;
        const nextTheme =
          theme && BANNER_THEMES.some((t) => t.id === theme)
            ? (theme as BannerThemeId)
            : DEFAULT_BANNER_THEME_ID;
        setSelectedThemeId(nextTheme);
        try {
          localStorage.setItem(BANNER_STORAGE_KEY, nextTheme);
        } catch {
          // Ignore localStorage availability issues
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to load profile');
      } finally {
        setLoading(false);
      }
    }

    void fetchProfile();
  }, []);

  const bannerTheme = useMemo(() => getBannerTheme(selectedThemeId), [selectedThemeId]);

  const achievements = useMemo(() => {
    if (!profile) return [];
    return computeAchievements({
      hasSquad: Boolean(profile.fantasy_team),
      squadName: profile.fantasy_team?.name,
      totalPoints: Number(profile.fantasy_team?.total_points ?? 0),
      globalRank: profile.fantasy_team?.global_rank ?? null,
      hasBio: Boolean(profile.bio?.trim()),
      memberSince: profile.member_since || profile.created_at,
      timezone: profile.timezone,
      countryCode: profile.country_code,
    });
  }, [profile]);

  if (error && !loading) {
    return <div className="mx-auto max-w-5xl px-4 py-12 text-rose-600 dark:text-rose-400">{error}</div>;
  }

  const initials = profile ? (profile.display_name || profile.username || 'U').slice(0, 1).toUpperCase() : 'U';
  const memberSince = profile ? new Date(profile.member_since || profile.created_at).toLocaleDateString([], { month: 'short', year: 'numeric' }) : '';
  const hasBio = Boolean(profile?.bio?.trim());
  const hasFantasyTeam = Boolean(profile?.fantasy_team);
  const seasonRank = profile?.fantasy_team?.global_rank ?? null;
  const seasonRankTier = getSeasonRankTier(seasonRank);
  const totalPoints = Number(profile?.fantasy_team?.total_points ?? 0);
  const managerStatus = seasonRank
    ? `Ranked #${seasonRank}`
    : hasFantasyTeam
      ? 'Squad active'
      : 'Getting started';

  const accountHealthItems: Array<[string, boolean]> = profile ? [
    ['Profile identity', Boolean(profile.display_name || profile.username)],
    ['Fantasy squad', hasFantasyTeam],
    ['Bio added', hasBio],
    ['Regional settings', isRegionalSettingsConfigured(profile.country_code, profile.timezone)],
  ] : [];
  const completedHealthCount = accountHealthItems.filter(([, complete]) => complete).length;

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 space-y-8">
      {/* Page Header */}
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.28em] text-cyan-700 dark:text-cyan-300">Manager identity</p>
          <h1 className="text-3xl font-black text-[var(--text-primary)]">Profile</h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">Your competitive identity, hero styling, and fantasy career snapshots.</p>
        </div>
        <div className="flex items-center gap-3">
          <BannerThemeSelector currentTheme={bannerTheme} onSelectTheme={handleSelectTheme} />
          <Link
            href="/settings?section=profile"
            className="inline-flex w-fit items-center gap-2 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-4 py-2 text-sm font-semibold text-cyan-800 transition hover:bg-cyan-500/20 dark:text-cyan-300"
          >
            Edit profile
          </Link>
        </div>
      </div>

      {/* Hero Banner Card */}
      {loading ? (
        <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl animate-pulse">
          <div className="h-36 md:h-44 bg-[var(--surface-muted)]" />
          <div className="px-5 pb-6 md:px-8">
            <div className="-mt-12 flex flex-col gap-4 sm:flex-row sm:items-end md:gap-6">
              <div className="h-24 w-24 shrink-0 rounded-full border-4 border-[var(--surface)] bg-[var(--surface-raised)] md:h-28 md:w-28" />
              <div className="space-y-2 pb-1">
                <div className="h-6 w-48 rounded bg-[var(--surface-raised)]" />
                <div className="h-4 w-36 rounded bg-[var(--surface-raised)]" />
              </div>
            </div>
            <div className="mt-7 grid gap-3 sm:grid-cols-3">
              <div className="h-20 rounded-xl border border-[var(--border)] bg-[var(--surface-raised)]" />
              <div className="h-20 rounded-xl border border-[var(--border)] bg-[var(--surface-raised)]" />
              <div className="h-20 rounded-xl border border-[var(--border)] bg-[var(--surface-raised)]" />
            </div>
          </div>
        </section>
      ) : profile ? (
        <section className={`overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl transition-all duration-300 ${bannerTheme.glowClass}`}>
        {/* Dynamic Dota Hero Theme Banner */}
        <div
          className="relative h-48 md:h-56 transition-all duration-500"
          style={{ background: bannerTheme.gradientStyle }}
        >
          <div className="pointer-events-none absolute inset-0 bg-linear-to-b from-transparent via-black/10 to-black/50" />
        </div>

        <div className="relative z-10 px-5 pb-6 md:px-8">
          <div className="-mt-14 flex flex-col gap-4 sm:flex-row sm:items-center md:gap-6">
            <div className="relative z-20 flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-full border-4 border-[var(--surface)] bg-[var(--surface-raised)] shadow-2xl ring-2 ring-[var(--border)] md:h-28 md:w-28">
              {profile.avatar_url ? (
                <Image src={profile.avatar_url} alt={profile.username} width={112} height={112} unoptimized={!canOptimizeImage(profile.avatar_url)} className="h-full w-full object-cover" />
              ) : (
                <span className="text-4xl font-black text-cyan-700 dark:text-cyan-300">{initials}</span>
              )}
            </div>
            <div className="pt-2 sm:pt-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="profile-banner-title text-2xl font-bold" style={{ color: '#ffffff' }}>
                  {profile.display_name || profile.username}
                </h2>
                <span
                  className="profile-banner-badge rounded-full border border-white/40 bg-white/15 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em]"
                  style={{ color: '#ffffff', borderColor: 'rgba(255,255,255,0.4)', backgroundColor: 'rgba(255,255,255,0.15)' }}
                >
                  {managerStatus}
                </span>
              </div>
              <p className="profile-banner-meta mt-1 text-sm font-medium" style={{ color: 'rgba(255, 255, 255, 0.92)' }}>
                @{profile.username} · Member since {memberSince}
              </p>
              <div className="mt-3 inline-flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-white/20 bg-black/30 px-3 py-2 backdrop-blur-sm">
                <span className="text-xs font-bold uppercase tracking-[0.12em]" style={{ color: '#fcd34d' }}>{seasonRankTier}</span>
                <span className="h-4 w-px bg-white/30" aria-hidden="true" />
                <span className="profile-banner-points text-sm font-bold" style={{ color: '#ffffff' }}>{totalPoints.toLocaleString()} season points</span>
              </div>
            </div>
          </div>

          <div className="mt-7 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-[var(--text-muted)]">Fantasy squad</p>
              <p className="mt-2 truncate text-lg font-bold text-[var(--text-primary)]">{profile.fantasy_team?.name || 'No squad yet'}</p>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-[var(--text-muted)]">Total points</p>
              <p className="mt-2 text-2xl font-black text-amber-700 dark:text-amber-300">{totalPoints.toLocaleString()}</p>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-[var(--text-muted)]">Global rank</p>
              <p className="mt-2 text-2xl font-black text-emerald-700 dark:text-emerald-300">{seasonRank ?? '—'}</p>
            </div>
          </div>
        </div>
      </section>
      ) : null}

      {/* Manager Bio & Account Health Progress */}
      <div className="grid gap-6 lg:grid-cols-[1.35fr_0.65fr]">
        <section className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
          <div>
            <div className="mb-5 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-[var(--text-primary)]">About this manager</h2>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">The identity shown across your fantasy community.</p>
              </div>
              <Link href="/settings?section=profile" className="text-sm font-semibold text-cyan-800 hover:text-cyan-700 dark:text-cyan-300 dark:hover:text-cyan-200">Edit</Link>
            </div>
            {loading ? (
              <div className="space-y-2 animate-pulse py-2">
                <div className="h-4 w-full rounded bg-[var(--surface-raised)]" />
                <div className="h-4 w-3/4 rounded bg-[var(--surface-raised)]" />
              </div>
            ) : hasBio ? (
              <p className="min-h-16 text-sm leading-7 text-[var(--text-secondary)]">{profile?.bio}</p>
            ) : (
              <Link
                href="/settings?section=profile"
                className="inline-flex min-h-16 items-start text-sm leading-7 text-[var(--text-secondary)] underline decoration-dotted underline-offset-4 transition hover:text-[var(--text-primary)]"
              >
                Add a short bio to tell your league rivals who they are competing against.
              </Link>
            )}
          </div>
          <div className="mt-5 flex flex-wrap gap-2 text-xs text-[var(--text-secondary)]">
            <Link
              href="/settings?section=account"
              className="rounded-full border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-1.5 transition hover:border-cyan-500/40 hover:text-[var(--text-primary)]"
              title="Edit country in account settings"
              aria-label="Edit country in account settings"
            >
              {formatCountryLabel(profile?.country_code)}
            </Link>
            <Link
              href="/settings?section=account"
              className="rounded-full border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-1.5 transition hover:border-cyan-500/40 hover:text-[var(--text-primary)]"
              title="Edit timezone in account settings"
              aria-label="Edit timezone in account settings"
            >
              {formatTimezoneLabel(profile?.timezone)}
            </Link>
            <span className="rounded-full border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-1.5">{profile?.role === 'admin' ? 'Admin access' : 'Manager account'}</span>
          </div>
        </section>

        {/* Account Health with Circular Progress Ring */}
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[var(--text-primary)]">Account health</h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">Profile readiness for competition.</p>
            </div>
            {/* Circular Progress Ring */}
            <AccountHealthProgress completed={completedHealthCount} total={accountHealthItems.length || 4} size={88} strokeWidth={8} />
          </div>

          <div className="mt-5 space-y-2.5">
            {loading ? (
              [1, 2, 3, 4].map((item) => (
                <div key={item} className="h-10 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] animate-pulse" />
              ))
            ) : (
              accountHealthItems.map(([label, complete]) => (
                <div key={String(label)} className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2.5">
                  <span className="text-sm text-[var(--text-secondary)]">{String(label)}</span>
                  <span className={`text-xs font-semibold ${complete ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}>
                    {complete ? 'Ready' : 'Review'}
                  </span>
                </div>
              ))
            )}
          </div>
          <Link href="/settings?section=account" className="mt-5 inline-flex text-sm font-semibold text-cyan-800 hover:text-cyan-700 dark:text-cyan-300 dark:hover:text-cyan-200">Manage account details →</Link>
        </section>
      </div>

      {/* Achievement & Badge Section */}
      <ProfileAchievements achievements={achievements} />
    </div>
  );
}
