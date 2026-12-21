import type { ReactNode } from 'react';
import { CATEGORY_ICONS } from '../challenges/detail/categoryIcons';

type Props = {
  type: keyof typeof CATEGORY_ICONS;
  name: string;
  /** « Toujours inclus » or « Au choix ». */
  badge: string;
  always: boolean;
  text: string;
  win: string;
  /** Inside the block of the CrossFit challenge: a heading lower, on the page's background. */
  nested?: boolean;
  children?: ReactNode;
};

/** A category of « Comment on gagne »: what counts in it, and who wins. */
export function LandingCategoryCard({
  type,
  name,
  badge,
  always,
  text,
  win,
  nested = false,
  children,
}: Props) {
  const Icon = CATEGORY_ICONS[type];
  const Heading = nested ? 'h4' : 'h3';
  return (
    <li
      className={`flex min-w-0 flex-col rounded-card ${nested ? 'bg-bg p-4 lg:p-5' : 'border border-border bg-surface p-5'}`}
    >
      <span className="flex items-start justify-between gap-2">
        <span className="flex size-9 items-center justify-center rounded-row bg-accent-soft text-accent">
          <Icon aria-hidden="true" size={18} strokeWidth={2} />
        </span>
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-bold ${always ? 'bg-surface-raised text-on-raised' : 'border border-border text-muted'}`}
        >
          {badge}
        </span>
      </span>
      <Heading className="mt-4 text-sm font-bold tracking-[0.6px] uppercase [overflow-wrap:anywhere]">
        {name}
      </Heading>
      <p className="mt-2 mb-4 text-sm text-muted">{text}</p>
      <p className="mt-auto text-sm font-bold">{win}</p>
      {children}
    </li>
  );
}
