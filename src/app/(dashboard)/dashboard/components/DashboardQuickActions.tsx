import Link from 'next/link';
import { ArrowRight, CalendarClock, Trophy } from 'lucide-react';

interface DashboardQuickActionsProps {
  hasLeagues: boolean;
}

export function DashboardQuickActions({
  hasLeagues,
}: DashboardQuickActionsProps) {
  const actions = [
    {
      title: hasLeagues ? 'Check your league standings' : 'Join a league',
      description: hasLeagues
        ? 'See how you compare with your rivals.'
        : 'Compete with friends or find a public league.',
      href: '/leagues',
      icon: Trophy,
    },
    {
      title: 'Browse gameweek fixtures',
      description: 'Review upcoming fixtures and recent results.',
      href: '/gameweeks',
      icon: CalendarClock,
    },
  ];

  return (
    <section className="mb-8">
      <h2 className="mb-4 text-xl font-bold" style={{ color: 'var(--text-primary)' }}>Explore your season</h2>
      <div data-guide="dashboard-actions" data-tour="dashboard-actions" className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {actions.map((action) => {
          const Icon = action.icon;
          return (
            <Link
              key={action.title}
              href={action.href}
              className="group rounded-2xl p-5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              style={{
                background: 'var(--surface-raised)',
                border: '1px solid var(--border)',
              }}
            >
              <div className="mb-3 flex items-start justify-between">
                <div
                  className="flex items-center justify-center rounded-xl p-2.5 transition-transform group-hover:scale-105"
                  style={{
                    background: 'color-mix(in srgb, var(--accent-primary) 12%, transparent)',
                    border: '1px solid color-mix(in srgb, var(--accent-primary) 25%, transparent)',
                  }}
                >
                  <Icon aria-hidden="true" className="h-5 w-5" style={{ color: 'var(--accent-primary)' }} />
                </div>
                <ArrowRight aria-hidden="true" className="h-4 w-4 transition-all group-hover:translate-x-1" style={{ color: 'var(--text-muted)' }} />
              </div>
              <h3 className="mb-1 text-base font-bold transition-colors" style={{ color: 'var(--text-primary)' }}>
                {action.title}
              </h3>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                {action.description}
              </p>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
