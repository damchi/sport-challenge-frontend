import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { HOME_PATH } from '../lib/paths';
import { Page, PageTitle } from './Page';

export function ErrorPage({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  return (
    <Page>
      <PageTitle>{t('errorPage.title')}</PageTitle>
      <p role="alert" className="mt-2 text-muted">
        {t('errors.unknown')}
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={onRetry}
          className="h-13 rounded-full bg-accent hover-accent px-6 text-button font-bold text-on-accent"
        >
          {t('errorPage.retry')}
        </button>
        {/* On the home page itself, it would change nothing. */}
        {pathname !== HOME_PATH && (
          <Link
            to={HOME_PATH}
            className="inline-flex h-13 items-center rounded-full border border-border bg-surface hover-fill px-5 font-bold"
          >
            {t('notFound.backHome')}
          </Link>
        )}
      </div>
    </Page>
  );
}
