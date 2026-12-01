import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Segmented } from '../../components/Segmented';
import { DIVISIONS, type Division } from '../../domain/schemas/profile';

/** The division of the profile, men or women, with its hint and its error (a translation key). */
export function DivisionChoice({
  selected,
  onSelect,
  message,
}: {
  selected: Division | null | undefined;
  onSelect: (division: Division) => void;
  message: string | undefined;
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
        {t('profile.division.hint')}
      </p>
      {message && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-sm text-risk-fg">
          {t(message)}
        </p>
      )}
    </div>
  );
}
