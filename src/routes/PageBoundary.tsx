import { Outlet, useLocation } from 'react-router';
import { ErrorBoundary } from '../components/ErrorBoundary';

/** The pages of the shell: one that fails to render tries again in place, below the navigation. */
export function PageBoundary() {
  return (
    <ErrorBoundary resetKey={useLocation().pathname}>
      <Outlet />
    </ErrorBoundary>
  );
}
