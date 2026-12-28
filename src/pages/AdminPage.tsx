import { Outlet, useLocation } from 'react-router';
import { AdminNav } from '../features/admin/AdminNav';
import { addAdminTranslations } from '../i18n/admin';

// The section's texts come with its code: every part opens under this page.
addAdminTranslations();

/**
 * The admin section, under its title (RequireAdmin): the way between its
 * parts, then the part open, which starts afresh at each address (another user
 * too); the navigation stays.
 */
export function AdminPage() {
  const { pathname } = useLocation();
  return (
    <>
      <AdminNav />
      <Outlet key={pathname} />
    </>
  );
}
