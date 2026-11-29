import type { HeaderNotification } from './header-types';

export function notificationHref(notification: HeaderNotification) {
  const leagueId = Number(notification.metadata?.league_id);
  if (Number.isSafeInteger(leagueId) && leagueId > 0) {
    return `/leagues?leagueId=${leagueId}`;
  }

  if ([
    'live_squad_match',
    'match_finished',
    'match_data_processed',
    'fantasy_points_calculated',
  ].includes(notification.type)) {
    const matchId = Number(notification.metadata?.match_id);
    return Number.isSafeInteger(matchId) && matchId > 0 ? `/matches/${matchId}` : '/matches';
  }

  const gameweekId = Number(notification.metadata?.gameweek_id);
  if (
    ['gameweek_result', 'score_posted'].includes(notification.type) &&
    Number.isSafeInteger(gameweekId) &&
    gameweekId > 0
  ) {
    return `/gameweeks/${gameweekId}`;
  }

  const playerId = Number(notification.metadata?.player_id);
  if (notification.type === 'player_removed') {
    return '/transfers';
  }
  if (
    notification.type === 'player_unavailable' &&
    Number.isSafeInteger(playerId) &&
    playerId > 0
  ) {
    return `/players/${playerId}`;
  }

  switch (notification.type) {
    case 'gameweek_deadline':
    case 'lineup_deadline':
    case 'deadline':
      return '/lineups';
    case 'price_change':
    case 'transfer_market':
    case 'wildcard_used':
      return '/transfers';
    case 'score_posted':
    case 'gameweek_result':
    case 'rank_movement':
      return '/gameweeks';
    case 'rank_update':
      return '/leaderboard';
    case 'league_activity':
    case 'league_result':
    case 'h2h_result':
      return '/leagues';
    default:
      return '/notifications';
  }
}
