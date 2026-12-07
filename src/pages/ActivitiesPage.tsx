import { useTranslation } from 'react-i18next';
import { Page, PageTitle } from '../components/Page';
import { ActivityList } from '../features/activities/ActivityList';
import { AddActivityLink } from '../features/activities/AddActivityLink';

export function ActivitiesPage() {
  const { t } = useTranslation();
  return (
    <Page>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageTitle>{t('activities.title')}</PageTitle>
        <AddActivityLink />
      </div>
      <div className="mt-6">
        <ActivityList />
      </div>
    </Page>
  );
}
