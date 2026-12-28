import type { ComponentProps } from 'react';
import { Page } from '../components/Page';
import { SessionEnd } from '../features/auth/SessionEnd';

/** Shown in place of the app when the session ended for good. */
export function SessionEndPage(props: ComponentProps<typeof SessionEnd>) {
  return (
    <Page>
      <SessionEnd {...props} />
    </Page>
  );
}
