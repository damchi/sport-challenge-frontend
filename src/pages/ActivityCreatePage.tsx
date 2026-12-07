import { useTranslation } from 'react-i18next';
import { Page } from '../components/Page';
import { ActivityForm } from '../features/activities/ActivityForm';
import { ActivityPageHeader } from '../features/activities/ActivityPageHeader';
import { useEntryOrigin } from '../features/activities/useEntryOrigin';

export function ActivityCreatePage() {
  const { t } = useTranslation();
  const back = useEntryOrigin();
  return (
    <Page>
      <ActivityPageHeader title={t('activityForm.title')} back={back} />
      <ActivityForm back={back} />
    </Page>
  );
}
