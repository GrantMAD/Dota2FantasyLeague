export type PremiumFeature = 'advanced-analytics' | 'ai-recommendations' | 'extended-history';

/**
 * Global feature flag controlling whether user-facing Premium UI and routes are shown.
 * Defaults to false so Premium can be launched later by setting NEXT_PUBLIC_PREMIUM_ENABLED=true.
 */
export const PREMIUM_ENABLED = process.env.NEXT_PUBLIC_PREMIUM_ENABLED === 'true';

export function isPremiumUser(profile: { is_premium?: boolean; subscription_tier?: string | null } | null | undefined): boolean {
  return profile?.is_premium === true || profile?.subscription_tier === 'premium' || profile?.subscription_tier === 'pro';
}

export function canUsePremiumFeature(profile: { is_premium?: boolean; subscription_tier?: string | null } | null | undefined, feature: PremiumFeature): boolean {
  return isPremiumUser(profile) && ['advanced-analytics', 'ai-recommendations', 'extended-history'].includes(feature);
}
