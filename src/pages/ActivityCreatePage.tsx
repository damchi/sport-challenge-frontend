import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { Page } from '../components/Page';
import { ActivityForm } from '../features/activities/ActivityForm';
import { ActivityPageHeader } from '../features/activities/ActivityPageHeader';
import { useEntryOrigin } from '../features/activities/useEntryOrigin';
import { WodValidation } from '../features/activities/WodValidation';

export function ActivityCreatePage() {
  const { t } = useTranslation();
  const back = useEntryOrigin();
  const [searchParams] = useSearchParams();
  return (
    <Page>
      {searchParams.has('wod') ? (
        <WodValidation />
      ) : (
        <>
          <ActivityPageHeader title={t('activityForm.title')} back={back} />
          <ActivityForm back={back} />
        </>
      )}
    </Page>
  );
}
