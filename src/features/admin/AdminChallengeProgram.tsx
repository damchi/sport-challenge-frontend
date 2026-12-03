import { useTranslation } from 'react-i18next';
import { useWods } from '../../api/hooks/useChallenges';
import { EmptyState } from '../../components/states/EmptyState';
import { ErrorState } from '../../components/states/ErrorState';
import { LoadingState } from '../../components/states/LoadingState';
import { challengeStartDay } from '../../domain/format/challengeDates';
import { WodDetails } from '../challenges/program/WodDetails';
import { SheetPart } from './SheetPart';

/**
 * The program of a CrossFit challenge on its admin sheet: every WOD by day,
 * the next weeks included (the server shows them to the admins).
 */
export function AdminChallengeProgram({ challengeId }: { challengeId: string }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const wods = useWods(challengeId);

  let content;
  if (wods.data) {
    content =
      wods.data.length === 0 ? (
        <EmptyState message={t('admin.wods.empty')} />
      ) : (
        <ul className="flex flex-col gap-3">
          {wods.data.map((wod) => (
            <li key={wod.id} className="rounded-card border border-border bg-surface p-4">
              <h4 className="text-xs font-bold tracking-[0.6px] text-muted uppercase">
                {/* A calendar day, read as it is written. */}
                {challengeStartDay(wod.day, 'UTC', locale)}
              </h4>
              <WodDetails wod={wod} />
            </li>
          ))}
        </ul>
      );
  } else if (wods.isError) {
    content = <ErrorState error={wods.error} onRetry={() => void wods.refetch()} />;
  } else {
    content = <LoadingState />;
  }
  return <SheetPart title={t('admin.wods.title')}>{content}</SheetPart>;
}
