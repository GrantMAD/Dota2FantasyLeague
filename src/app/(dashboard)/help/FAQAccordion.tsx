'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';

interface FAQItemData {
  question: string;
  answer: string;
}

export function FAQAccordion({ items }: { items: FAQItemData[] }) {
  return (
    <div className="space-y-3">
      {items.map(({ question, answer }) => (
        <FAQItem key={question} question={question} answer={answer} />
      ))}
    </div>
  );
}

function FAQItem({ question, answer }: FAQItemData) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-xs transition-all duration-200 hover:border-amber-500/30">
      <button
        type="button"
        className="w-full flex items-center justify-between p-4.5 text-left focus:outline-hidden transition-colors rounded-xl"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
      >
        <span className="font-semibold text-[var(--text-primary)] text-sm sm:text-base pr-4">{question}</span>
        <ChevronDown
          className={`h-5 w-5 shrink-0 text-amber-500 transition-transform duration-300 ease-in-out ${
            isOpen ? 'rotate-180 text-amber-400' : 'text-[var(--text-muted)]'
          }`}
        />
      </button>
      {isOpen && (
        <div className="px-4.5 pb-4.5 pt-1 border-t border-[var(--border)] bg-[var(--surface-raised)]/40 rounded-b-xl text-[var(--text-secondary)] text-sm leading-relaxed">
          {answer}
        </div>
      )}
    </div>
  );
}
