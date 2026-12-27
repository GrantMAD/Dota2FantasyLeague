export type LeaderboardEntry = {
  id: number;
  rank: number;
  previous_rank: number | null;
  total_points: number;
  gameweek_points: number;
  is_pinned?: boolean;
  fantasy_teams?: {
    id?: number;
    name?: string;
    user_id?: string;
    profiles?: {
      username?: string | null;
      display_name?: string | null;
      avatar_url?: string | null;
      country?: string | null;
      country_code?: string | null;
      bio?: string | null;
    } | null;
  } | null;
};

export type SelectedManager = {
  fantasySeasonId: number;
  manager: string;
  username?: string;
  displayName?: string | null;
  avatarUrl?: string | null;
  bio?: string | null;
  points: number;
  gwPoints?: number;
  rank: number | null;
  teamName?: string;
  country?: string | null;
};

export type ManagerDetails = {
  manager: {
    username: string | null;
    displayName: string | null;
    avatarUrl: string | null;
    bio: string | null;
    country: string | null;
    countryCode: string | null;
    memberSince: string | null;
    teamName: string;
    totalPoints: number;
    globalRank: number | null;
    gameweekPoints: number;
  };
  squad: Array<{
    id: number;
    name: string;
    role: string;
    team: string | null;
    profileImageUrl: string | null;
  }>;
  recentGameweeks: Array<{
    gameweekNumber: number | null;
    status: string | null;
    points: number;
  }>;
};

export function getCountryFlag(countryCode?: string | null) {
  if (!countryCode || !/^[a-z]{2}$/i.test(countryCode)) return null;
  return String.fromCodePoint(
    ...countryCode.toUpperCase().split('').map((character) => 127397 + character.charCodeAt(0)),
  );
}
