import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, errorMessage } from '../../api/errors';

/** A screen could not load: translated message (never the server's) and a retry. */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t, i18n } = useTranslation();
  // A list whose next page failed keeps its error while it is asked again: the
  // retry lasts until another error comes, or the screen replaces this one.
  const [retried, setRetried] = useState<{ error: unknown }>();
  const retrying = retried !== undefined && retried.error === error;
  const { key, values } =
    error instanceof ApiError
      ? errorMessage(error, (candidate) => i18n.exists(candidate))
      : { key: 'errors.unknown', values: {} };
  return (
    <div className="rounded-card border border-border bg-surface p-5">
      <p role="alert" className="text-muted">
        {t(key, values)}
      </p>
      <button
        type="button"
        // Not `disabled`, which would lose the keyboard focus.
        aria-disabled={retrying}
        aria-busy={retrying}
        onClick={() => {
          if (retrying) return;
          setRetried({ error });
          onRetry();
        }}
        className="mt-4 h-11 rounded-full border border-border bg-surface hover-fill px-5 font-bold aria-disabled:opacity-60"
      >
        {t('errorPage.retry')}
      </button>
    </div>
  );
}
