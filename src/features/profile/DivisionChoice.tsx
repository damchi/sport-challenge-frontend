import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Segmented } from '../../components/Segmented';
import { DIVISIONS, type Division } from '../../domain/schemas/profile';

/**
 * The division of the profile, men or women, with its error (a translation
 * key) and its hint (a text), the one of one's own profile unless given.
 */
export function DivisionChoice({
  selected,
  onSelect,
  message,
  hint,
}: {
  selected: Division | null | undefined;
  onSelect: (division: Division) => void;
  message: string | undefined;
  hint?: string;
}) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div>
      <Segmented
        legend={t('profile.division.label')}
        options={DIVISIONS}
        selected={selected ?? undefined}
        onSelect={onSelect}
        label={(division) => t(`profile.division.${division}`)}
        describedBy={message ? `${id}-hint ${id}-error` : `${id}-hint`}
      />
      <p id={`${id}-hint`} className="mt-1 text-sm text-muted">
        {hint ?? t('profile.division.hint')}
      </p>
      {message && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-sm text-risk-fg">
          {t(message)}
        </p>
      )}
    </div>
  );
}
