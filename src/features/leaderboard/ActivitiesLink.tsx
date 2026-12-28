import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

/** Under a participant's breakdown, the way to their activities; none without `href`. */
export function ActivitiesLink({ href }: { href: string | undefined }) {
  const { t } = useTranslation();
  if (!href) return null;
  return (
    <Link
      to={href}
      className="flex h-11 items-center justify-center rounded-full border border-border bg-surface px-5 font-bold hover-fill"
    >
      {t('pointsBreakdown.activities')}
    </Link>
  );
}
