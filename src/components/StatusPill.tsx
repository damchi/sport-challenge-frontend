import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

// Tones of the statuses shown so far; each new status adds its own.
const TONES = {
  neutral: 'bg-segment text-muted',
  ok: 'bg-ok-bg text-ok-fg',
  out: 'bg-out-bg text-out-fg',
  risk: 'bg-risk-bg text-risk-fg',
  raised: 'border border-raised-border bg-surface-raised text-on-raised',
} as const;

interface StatusPillProps {
  label: ReactNode;
  Icon: LucideIcon;
  tone: keyof typeof TONES;
  /**
   * On a phone, the label alone, without the icon: in a narrow card (a
   * podium's), the label still says the status (design.md).
   */
  narrow?: boolean;
}

/** Status pill: an icon and a label, never the colour alone (design.md). */
export function StatusPill({ label, Icon, tone, narrow = false }: StatusPillProps) {
  return (
    <span
      className={`inline-flex max-w-full shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${TONES[tone]}`}
    >
      <Icon
        aria-hidden="true"
        size={14}
        strokeWidth={2}
        className={`shrink-0 ${narrow ? 'max-md:hidden' : ''}`}
      />
      {label}
    </span>
  );
}
