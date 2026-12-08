import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

/**
 * The primary button that opens the activity form: « + Ajouter » on a
 * phone, in full from `lg`; the full words for a screen reader. Opened
 * from a challenge (`challengeId`), the form leads back to it.
 */
export function AddActivityLink({ challengeId }: { challengeId?: string }) {
  const { t } = useTranslation();
  return (
    <Link
      to={challengeId ? `/activities/new?from=${challengeId}` : '/activities/new'}
      aria-label={t('activityForm.title')}
      className="inline-flex min-h-12 items-center gap-2 rounded-full bg-accent hover-accent px-5 py-2 text-button font-bold text-on-accent lg:px-6"
    >
      <Plus aria-hidden="true" size={20} strokeWidth={2.5} className="flex-none" />
      <span className="lg:hidden">{t('activities.add')}</span>
      <span className="hidden lg:inline">{t('activityForm.title')}</span>
    </Link>
  );
}
