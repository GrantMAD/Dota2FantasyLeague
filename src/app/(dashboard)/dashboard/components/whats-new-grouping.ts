import {
  Trophy,
  TrendingUp,
  AlertTriangle,
  Radio,
  Users,
} from 'lucide-react';
import type { FriendActivity } from '@/types/friends';
import { formatRelativeTime } from '@/lib/format-relative-time';

export { formatRelativeTime };

export interface WhatsNewEvent {
  kind: 'tournament';
  id: number;
  title: string;
  startedAt: string;
  href: string;
  tier?: string | null;
  seriesCount?: number;
  matchCount?: number;
  bestOfFormats?: number[];
  deadline?: string | null;
  matchStatuses?: Record<string, number>;
}

export interface WhatsNewGameweek {
  id: number;
  number: number;
  status: string;
  startsAt: string;
  isCurrent: boolean;
  endsSoon: boolean;
  deadline: string;
  matchCount: number;
  matchStatuses: Record<string, number>;
  href: string;
}

export interface WhatsNewUpdate {
  id: number;
  kind: 'price_change' | 'availability' | 'league' | 'live_match' | 'season_ended';
  title: string;
  message: string;
  createdAt: string;
  href: string;
}

export interface WhatsNewData {
  events: WhatsNewEvent[];
  gameweek: WhatsNewGameweek | null;
  updates: WhatsNewUpdate[];
}

export type FeedFilter = 'all' | 'friends' | 'squad' | 'tournaments';

export type WhatsNewCategory =
  | 'price_change'
  | 'availability'
  | 'live_match'
  | 'league'
  | 'tournament'
  | 'friend'
  | 'season_ended';

export type FeedItemChild =
  | { type: 'friend'; data: FriendActivity }
  | { type: 'update'; data: WhatsNewUpdate }
  | { type: 'tournament'; data: WhatsNewEvent };

export interface FeedGroupItem {
  type: 'group';
  category: WhatsNewCategory;
  count: number;
  label: string;
  title: string;
  preview: string;
  latestDate: string;
  items: FeedItemChild[];
}

export type FeedItem = FeedItemChild | FeedGroupItem;

export function getCategoryTheme(category: WhatsNewCategory) {
  switch (category) {
    case 'price_change':
      return {
        label: 'Price Changes',
        singleLabel: 'Price Change',
        itemNoun: 'price changes',
        icon: TrendingUp,
        border: 'border-l-emerald-500/80',
        bgGradient: 'from-emerald-500/[0.04] to-transparent',
        hoverBg: 'hover:bg-emerald-500/[0.07]',
        badge: 'bg-emerald-500/10 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
        text: 'text-emerald-600 dark:text-emerald-400',
        chevronColor: 'text-emerald-600 dark:text-emerald-400',
      };
    case 'availability':
      return {
        label: 'Squad Alerts',
        singleLabel: 'Squad Alert',
        itemNoun: 'squad alerts',
        icon: AlertTriangle,
        border: 'border-l-rose-500/80',
        bgGradient: 'from-rose-500/[0.04] to-transparent',
        hoverBg: 'hover:bg-rose-500/[0.07]',
        badge: 'bg-rose-500/10 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400',
        text: 'text-rose-600 dark:text-rose-400',
        chevronColor: 'text-rose-600 dark:text-rose-400',
      };
    case 'live_match':
      return {
        label: 'Live Matches',
        singleLabel: 'Live Match',
        itemNoun: 'live matches',
        icon: Radio,
        border: 'border-l-cyan-500/80',
        bgGradient: 'from-cyan-500/[0.04] to-transparent',
        hoverBg: 'hover:bg-cyan-500/[0.07]',
        badge: 'bg-cyan-500/10 dark:bg-cyan-500/15 text-cyan-600 dark:text-cyan-400',
        text: 'text-cyan-600 dark:text-cyan-400',
        chevronColor: 'text-cyan-600 dark:text-cyan-400',
      };
    case 'league':
      return {
        label: 'League Updates',
        singleLabel: 'League Update',
        itemNoun: 'league updates',
        icon: Trophy,
        border: 'border-l-violet-500/80',
        bgGradient: 'from-violet-500/[0.04] to-transparent',
        hoverBg: 'hover:bg-violet-500/[0.07]',
        badge: 'bg-violet-500/10 dark:bg-violet-500/15 text-violet-600 dark:text-violet-400',
        text: 'text-violet-600 dark:text-violet-400',
        chevronColor: 'text-violet-600 dark:text-violet-400',
      };
    case 'season_ended':
      return {
        label: 'Season Updates',
        singleLabel: 'Season Ended',
        itemNoun: 'season updates',
        icon: Trophy,
        border: 'border-l-amber-500/80',
        bgGradient: 'from-amber-500/[0.06] to-transparent',
        hoverBg: 'hover:bg-amber-500/[0.1]',
        badge: 'bg-amber-500/15 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300',
        text: 'text-amber-700 dark:text-amber-300',
        chevronColor: 'text-amber-700 dark:text-amber-300',
      };
    case 'tournament':
      return {
        label: 'Active Tournaments',
        singleLabel: 'Tournament',
        itemNoun: 'tournaments',
        icon: Trophy,
        border: 'border-l-amber-500/80',
        bgGradient: 'from-amber-500/[0.04] to-transparent',
        hoverBg: 'hover:bg-amber-500/[0.07]',
        badge: 'bg-amber-500/10 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400',
        text: 'text-amber-600 dark:text-amber-400',
        chevronColor: 'text-amber-600 dark:text-amber-400',
      };
    case 'friend':
      return {
        label: 'Friend Activity',
        singleLabel: 'Friend Move',
        itemNoun: 'friend moves',
        icon: Users,
        border: 'border-l-teal-500/80',
        bgGradient: 'from-teal-500/[0.04] to-transparent',
        hoverBg: 'hover:bg-teal-500/[0.07]',
        badge: 'bg-teal-500/10 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400',
        text: 'text-teal-600 dark:text-teal-400',
        chevronColor: 'text-teal-600 dark:text-teal-400',
      };
  }
}

export function groupFeedItems(
  rawFeedItems: FeedItemChild[],
  filter: FeedFilter,
  groupSingleLeagueUpdates = false,
): FeedItem[] {
  if (filter === 'tournaments') {
    return rawFeedItems.filter((i) => i.type === 'tournament');
  }

  if (filter === 'friends') {
    return rawFeedItems.filter((i) => i.type === 'friend');
  }

  const friends: FriendActivity[] = [];
  const availabilityUpdates: WhatsNewUpdate[] = [];
  const liveMatchUpdates: WhatsNewUpdate[] = [];
  const priceChanges: WhatsNewUpdate[] = [];
  const leagueUpdates: WhatsNewUpdate[] = [];
  const seasonUpdates: WhatsNewUpdate[] = [];
  const tournamentEvents: WhatsNewEvent[] = [];

  for (const item of rawFeedItems) {
    if (item.type === 'friend') {
      friends.push(item.data);
    } else if (item.type === 'tournament') {
      tournamentEvents.push(item.data);
    } else if (item.type === 'update') {
      if (item.data.kind === 'price_change') {
        priceChanges.push(item.data);
      } else if (item.data.kind === 'live_match') {
        liveMatchUpdates.push(item.data);
      } else if (item.data.kind === 'league') {
        leagueUpdates.push(item.data);
      } else if (item.data.kind === 'season_ended') {
        seasonUpdates.push(item.data);
      } else {
        availabilityUpdates.push(item.data);
      }
    }
  }

  const result: FeedItem[] = [];

  const addCategory = (
    category: WhatsNewCategory,
    items: FeedItemChild[],
    titleGenerator: (count: number, first: FeedItemChild) => { title: string; preview: string; latestDate: string },
    label: string,
    groupSingleItem = false,
  ) => {
    if (items.length === 0) return;
    if (items.length === 1 && !groupSingleItem) {
      result.push(items[0]);
    } else {
      const { title, preview, latestDate } = titleGenerator(items.length, items[0]);
      result.push({
        type: 'group',
        category,
        count: items.length,
        label,
        title,
        preview,
        latestDate,
        items,
      });
    }
  };

  if (filter === 'all') {
    addCategory(
      'friend',
      friends.map((f) => ({ type: 'friend' as const, data: f })),
      (count, first) => {
        const f = first.data as FriendActivity;
        const name = f.display_name?.trim() || f.username;
        return {
          title: `${count} Friend Moves`,
          preview: `Latest: ${name} · ${f.title}`,
          latestDate: f.updated_at,
        };
      },
      'Friend Activity',
    );

    addCategory(
      'season_ended',
      seasonUpdates.map((u) => ({ type: 'update' as const, data: u })),
      (count, first) => ({
        title: count === 1 && first.type === 'update' ? first.data.title : `${count} season updates`,
        preview: first.type === 'update' ? first.data.message : 'Final season results and recap available.',
        latestDate: first.type === 'update' ? first.data.createdAt : new Date(0).toISOString(),
      }),
      'Season Update',
    );
    addCategory(
      'availability',
      availabilityUpdates.map((u) => ({ type: 'update' as const, data: u })),
      (count, first) => {
        const u = first.data as WhatsNewUpdate;
        return {
          title: `${count} Squad Alerts`,
          preview: `Latest: ${u.title}`,
          latestDate: u.createdAt,
        };
      },
      'Squad Alert',
    );

    addCategory(
      'live_match',
      liveMatchUpdates.map((u) => ({ type: 'update' as const, data: u })),
      (count, first) => {
        const u = first.data as WhatsNewUpdate;
        return {
          title: `${count} Live Match Alerts`,
          preview: `Latest: ${u.title}`,
          latestDate: u.createdAt,
        };
      },
      'Live Match',
    );

    addCategory(
      'price_change',
      priceChanges.map((u) => ({ type: 'update' as const, data: u })),
      (count, first) => {
        const u = first.data as WhatsNewUpdate;
        return {
          title: `${count} Price Changes`,
          preview: `Latest: ${u.title}`,
          latestDate: u.createdAt,
        };
      },
      'Price Change',
    );

    addCategory(
      'league',
      leagueUpdates.map((u) => ({ type: 'update' as const, data: u })),
      (count, first) => {
        const u = first.data as WhatsNewUpdate;
        return {
          title: `${count} League Update${count === 1 ? '' : 's'}`,
          preview: `Latest: ${u.title}`,
          latestDate: u.createdAt,
        };
      },
      'League Update',
      groupSingleLeagueUpdates,
    );

    addCategory(
      'tournament',
      tournamentEvents.map((e) => ({ type: 'tournament' as const, data: e })),
      (count, first) => {
        const e = first.data as WhatsNewEvent;
        return {
          title: `${count} Active Tournaments`,
          preview: `Latest: ${e.title}`,
          latestDate: e.startedAt,
        };
      },
      'Tournament',
    );
  } else if (filter === 'squad') {
    addCategory(
      'season_ended',
      seasonUpdates.map((u) => ({ type: 'update' as const, data: u })),
      (count, first) => ({
        title: count === 1 && first.type === 'update' ? first.data.title : `${count} season updates`,
        preview: first.type === 'update' ? first.data.message : 'Final season results and recap available.',
        latestDate: first.type === 'update' ? first.data.createdAt : new Date(0).toISOString(),
      }),
      'Season Update',
    );
    addCategory(
      'availability',
      availabilityUpdates.map((u) => ({ type: 'update' as const, data: u })),
      (count, first) => {
        const u = first.data as WhatsNewUpdate;
        return {
          title: `${count} Squad Alerts`,
          preview: `Latest: ${u.title}`,
          latestDate: u.createdAt,
        };
      },
      'Squad Alert',
    );

    addCategory(
      'live_match',
      liveMatchUpdates.map((u) => ({ type: 'update' as const, data: u })),
      (count, first) => {
        const u = first.data as WhatsNewUpdate;
        return {
          title: `${count} Live Match Alerts`,
          preview: `Latest: ${u.title}`,
          latestDate: u.createdAt,
        };
      },
      'Live Match',
    );

    addCategory(
      'price_change',
      priceChanges.map((u) => ({ type: 'update' as const, data: u })),
      (count, first) => {
        const u = first.data as WhatsNewUpdate;
        return {
          title: `${count} Price Changes`,
          preview: `Latest: ${u.title}`,
          latestDate: u.createdAt,
        };
      },
      'Price Change',
    );

    addCategory(
      'league',
      leagueUpdates.map((u) => ({ type: 'update' as const, data: u })),
      (count, first) => {
        const u = first.data as WhatsNewUpdate;
        return {
          title: `${count} League Update${count === 1 ? '' : 's'}`,
          preview: `Latest: ${u.title}`,
          latestDate: u.createdAt,
        };
      },
      'League Update',
      groupSingleLeagueUpdates,
    );
  }

  return result;
}
