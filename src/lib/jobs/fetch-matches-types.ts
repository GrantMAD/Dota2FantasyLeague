import type { OutOfGameweekDiagnostics } from './match-gameweek-routing';

export interface FetchResult {
  success: boolean;
  fetched: number;
  updated: number;
  scheduled: number;
  skippedOutsideGameweeks: number;
  skippedOutsideGameweekTournaments: number;
  skippedOutsideGameweeksPast: number;
  skippedOutsideGameweeksFuture: number;
  skippedOutsideGameweeksFutureExamples: OutOfGameweekDiagnostics['futureExamples'];
  errors: string[];
  duration: number;
  startedAt: Date;
  completedAt: Date;
  hasMore?: boolean;
  lastProcessedTournamentId?: number;
  liveSquadNotificationsCreated: number;
  pushNotificationsSent: number;
}

export interface GameweekReference {
  id: number;
  season_id: number;
  gameweek_number: number;
  start_date: string;
  end_date: string;
}

export interface SeriesReference {
  id: number;
  tournament_id: number;
  gameweek_id: number;
  source_series_id: string | null;
  series_number: number;
  best_of: number | null;
  team_a_id: number | null;
  team_b_id: number | null;
}

export interface TeamReference {
  id: number;
  data_provider_id: string | null;
}
