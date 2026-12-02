import { useTranslation } from 'react-i18next';

const CHIP =
  'flex h-11 min-w-12 shrink-0 items-center justify-center rounded-tab px-2 text-sm font-semibold';
const CHIP_ON = 'border-2 border-accent bg-accent-soft text-accent';
const CHIP_OPEN = 'border border-border bg-surface hover-border';
const CHIP_COMING = 'border border-dashed border-border-dashed bg-surface text-muted hover-border';

/** The weeks of the program, one of them chosen; those after the current one are dashed. */
export function WeekPicker({
  weeks,
  currentWeek,
  selected,
  onSelect,
}: {
  weeks: readonly { number: number }[];
  currentWeek: number | null;
  selected: number;
  onSelect: (week: number) => void;
}) {
  const { t } = useTranslation();
  return (
    // One scrolling row on a phone, whose padding keeps the focus ring whole;
    // relative places the chips in it (showInRow).
    <div
      role="group"
      aria-label={t('challengeDetail.upcoming.weeks')}
      className="relative -mx-3 flex gap-2 overflow-x-auto px-3 py-1 max-md:order-first max-md:mb-3 md:mx-0 md:mt-3 md:flex-wrap md:overflow-visible md:px-0"
    >
      {weeks.map(({ number }) => {
        const on = number === selected;
        const label = t('challengeDetail.upcoming.week', { week: number });
        const coming = currentWeek !== null && number > currentWeek;
        return (
          <button
            key={number}
            ref={on ? showInRow : undefined}
            type="button"
            aria-label={coming ? t('challengeProgram.coming', { label }) : undefined}
            aria-pressed={on}
            onClick={() => onSelect(number)}
            className={`${CHIP} ${on ? CHIP_ON : coming ? CHIP_COMING : CHIP_OPEN}`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

/** Scrolls the row, never the page, to the chosen week of a long challenge. */
function showInRow(chip: HTMLElement | null) {
  const row = chip?.parentElement;
  if (row) row.scrollLeft = chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2;
}
