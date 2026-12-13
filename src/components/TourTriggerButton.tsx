'use client';

import { CircleHelp } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { hasPageGuide } from '@/lib/pageGuideRoutes';
import { useTour } from '@/context/TourContext';
import { useTheme } from '@/components/theme/ThemeProvider';

export function TourTriggerButton() {
  const pathname = usePathname();
  const { isOpen, isGuideOpen, openGuide } = useTour();
  const { theme } = useTheme();
  const pageHasGuide = hasPageGuide(pathname);

  if (!pageHasGuide || isOpen || isGuideOpen) return null;

  return (
    <div className="mx-4 my-4 flex justify-end sm:fixed sm:bottom-6 sm:right-6 sm:z-50 sm:mx-0 sm:my-0">
      <button
        type="button"
        onClick={openGuide}
        className={`flex h-12 w-12 items-center justify-center rounded-full border shadow-[0_12px_30px_rgba(34,211,238,0.18)] backdrop-blur-md transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:ring-offset-2 ${theme === 'dark' ? 'border-cyan-400/50 bg-slate-950/90 text-cyan-300 hover:bg-slate-900' : 'border-cyan-700/40 bg-white/95 text-cyan-800 hover:bg-cyan-50'} `}
        aria-label="Open page guide"
        title="Page guide"
      >
        <CircleHelp className="h-6 w-6" aria-hidden="true" />
      </button>
    </div>
  );
}
