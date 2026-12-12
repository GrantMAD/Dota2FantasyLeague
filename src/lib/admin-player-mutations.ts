import type { getSupabaseServerClient } from '@/lib/db/supabase-server';

type SupabaseClient = ReturnType<typeof getSupabaseServerClient>;

export const ADMIN_PLAYER_ROLES = [
  'Carry',
  'Mid',
  'Offlane',
  'Support',
  'Hard Support',
] as const;

export function buildAdminPlayerSlug(name: string): string {
  const normalizedName = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  return `admin-${Date.now()}-${normalizedName || 'player'}`;
}

export async function resolveAdminPlayerTeamId(
  supabase: SupabaseClient,
  teamName: string,
): Promise<number | null> {
  const normalizedTeamName = teamName.trim();
  if (!normalizedTeamName || normalizedTeamName.toLowerCase() === 'free agent') {
    return null;
  }

  const { data, error } = await supabase
    .from('professional_teams')
    .select('id')
    .eq('name', normalizedTeamName)
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  if (!data) {
    throw new Error(`Team "${normalizedTeamName}" was not found.`);
  }

  return data.id as number;
}
