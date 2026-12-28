import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SessionEnd as SessionEndState } from '../../lib/auth/useHandleLostSession';
import { usePageRestored } from '../../lib/usePageRestored';
import { DocumentTitle } from '../../components/DocumentTitle';
import { PageTitle } from '../../components/Page';

interface SessionEndProps {
  reason: SessionEndState['reason'];
  /** Account deleted or blocked: ends the Auth0 session too. Unavailable: tries again. */
  onAction: () => Promise<void>;
}

/** What a session ended for good says, and its one way on. */
export function SessionEnd({ reason, onAction }: SessionEndProps) {
  const { t } = useTranslation();
  // The action could not start (network...): the button stays to try again.
  const [failed, setFailed] = useState(false);
  // One action at a time: a double click must not sign out or redirect twice.
  const [pending, setPending] = useState(false);
  usePageRestored(() => setPending(false));
  const act = () => {
    setFailed(false);
    setPending(true);
    onAction().catch(() => {
      setFailed(true);
      setPending(false);
    });
  };
  const texts =
    reason === 'unavailable'
      ? {
          title: t('auth.sessionUnavailable.title'),
          message: t('auth.sessionUnavailable.message'),
          action: t('errorPage.retry'),
        }
      : reason === 'account_blocked'
        ? {
            title: t('auth.accountBlocked.title'),
            message: t('auth.accountBlocked.message'),
            action: t('auth.accountBlocked.signOut'),
          }
        : {
            title: t('auth.accountDeleted.title'),
            message:
              reason === 'account_deleted_by_user'
                ? t('auth.accountDeleted.byUser')
                : t('auth.accountDeleted.message'),
            action: t('auth.accountDeleted.finish'),
          };

  return (
    <>
      <DocumentTitle title={`${texts.title} · ${t('home.title')}`} />
      <PageTitle>{texts.title}</PageTitle>
      <p role="alert" className="mt-2 text-muted">
        {texts.message}
      </p>
      {failed && (
        <p role="alert" className="mt-4 text-risk-fg">
          {t(reason === 'unavailable' ? 'auth.callback.error' : 'auth.signOutError')}
        </p>
      )}
      <button
        type="button"
        onClick={act}
        disabled={pending}
        className="mt-6 h-13 rounded-full bg-accent hover-accent px-6 text-button font-bold text-on-accent disabled:opacity-60"
      >
        {texts.action}
      </button>
    </>
  );
}
