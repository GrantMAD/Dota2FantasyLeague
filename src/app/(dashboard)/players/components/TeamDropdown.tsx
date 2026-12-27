'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { ChevronDown, Shield } from 'lucide-react';

export interface ProfessionalTeam {
  id: number;
  name: string;
  logo_url: string | null;
}

interface TeamDropdownProps {
  teams: ProfessionalTeam[];
  selectedId: number | null;
  onChange: (id: number | null) => void;
  brokenTeamLogos: Set<number>;
  onTeamLogoError: (id: number) => void;
}

export function TeamDropdown({
  teams,
  selectedId,
  onChange,
  brokenTeamLogos,
  onTeamLogoError,
}: TeamDropdownProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const selected = teams.find((t) => t.id === selectedId);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-2.5 w-full px-3.5 py-2.5 rounded-xl border text-sm font-semibold transition-all focus:outline-hidden focus:ring-1 focus:ring-amber-500/50 ${
          selectedId
            ? 'border-amber-500/50 bg-amber-500/10 text-amber-600 dark:text-amber-300'
            : 'border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text-secondary)] hover:border-amber-500/40 hover:text-[var(--text-primary)]'
        }`}
      >
        {selected ? (
          <>
            {selected.logo_url && !brokenTeamLogos.has(selected.id) ? (
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded border border-slate-700/15 bg-slate-900/10 p-0.5 dark:border-white/10 dark:bg-white/5">
                <Image
                  src={selected.logo_url}
                  alt={selected.name}
                  width={16}
                  height={16}
                  className="h-full w-full object-contain drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)] drop-shadow-[0_0_1px_rgba(15,23,42,0.8)] dark:drop-shadow-none"
                  onError={() => onTeamLogoError(selected.id)}
                />
              </span>
            ) : (
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded border border-[var(--border)] bg-[var(--surface-muted)] text-[7px] font-bold text-[var(--text-secondary)]">
                {selected.name.slice(0, 2).toUpperCase()}
              </span>
            )}
            <span className="truncate max-w-32.5">{selected.name}</span>
          </>
        ) : (
          <>
            <Shield className="w-4 h-4 shrink-0 text-[var(--text-muted)]" />
            <span>All Teams</span>
          </>
        )}
        <ChevronDown className={`ml-auto w-3.5 h-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 top-full mt-1.5 z-50 w-64 max-h-72 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl backdrop-blur-md"
        >
          <button
            type="button"
            role="option"
            aria-selected={!selectedId}
            onClick={() => { onChange(null); setOpen(false); }}
            className={`flex items-center gap-2.5 w-full px-3.5 py-2.5 text-sm transition-colors hover:bg-[var(--surface-raised)] ${
              !selectedId ? 'text-amber-600 dark:text-amber-400 font-bold' : 'text-[var(--text-secondary)]'
            }`}
          >
            <Shield className="w-4 h-4 text-[var(--text-muted)]" />
            All Teams
          </button>
          <div className="border-t border-[var(--border)] my-0.5" />
          {teams.map((team) => (
            <button
              key={team.id}
              type="button"
              role="option"
              aria-selected={selectedId === team.id}
              onClick={() => { onChange(team.id); setOpen(false); }}
              className={`flex items-center gap-2.5 w-full px-3.5 py-2.5 text-sm transition-colors hover:bg-[var(--surface-raised)] ${
                selectedId === team.id ? 'text-amber-600 dark:text-amber-400 font-bold' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {team.logo_url && !brokenTeamLogos.has(team.id) ? (
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded border border-slate-700/15 bg-slate-900/10 p-0.5 dark:border-white/10 dark:bg-white/5">
                  <Image
                    src={team.logo_url}
                    alt={team.name}
                    width={16}
                    height={16}
                    className="h-full w-full object-contain drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)] drop-shadow-[0_0_1px_rgba(15,23,42,0.8)] dark:drop-shadow-none"
                    onError={() => onTeamLogoError(team.id)}
                  />
                </span>
              ) : (
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded border border-[var(--border)] bg-[var(--surface-muted)] text-[7px] font-bold text-[var(--text-secondary)]">
                  {team.name.slice(0, 2).toUpperCase()}
                </span>
              )}
              <span className="truncate">{team.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
