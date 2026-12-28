import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse, type HttpResponseResolver } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { AdminCorrection } from '../../api/hooks/admin/useAdminCorrection';
import {
  mockAdminChallengeDetail,
  mockAdminChallenges,
  mockAdminUsers,
} from '../../mocks/handlers';
import { server } from '../../mocks/server';
import { AppProviders } from '../../test/AppProviders';
import { createFakeAuth } from '../../test/fakeAuth';
import { AdminChallengeSheet } from './AdminChallengeSheet';

const first = mockAdminChallenges[0];
if (!first) throw new Error('Missing mocks');
const challenge = first;
const DELETED_AT = '2026-11-20T15:00:00Z';

interface Sent {
  method: string;
  path: string;
  body: { reason?: string; dry_run?: boolean; creator_user_id?: string };
}

/**
 * Serves the challenge, deleted or not, and its deletion and restore, which
 * change it once made (not previewed); `refuse` answers instead, if given.
 */
function serveChallenge(deleted: boolean, refuse?: Response) {
  const sent: Sent[] = [];
  let deletedAt: string | null = deleted ? DELETED_AT : null;
  const change =
    (next: string | null): HttpResponseResolver =>
    async ({ request }) => {
      const body = (await request.json()) as Sent['body'];
      sent.push({ method: request.method, path: new URL(request.url).pathname, body });
      if (refuse) return refuse;
      if (!body.dry_run) deletedAt = next;
      const answer: AdminCorrection = { dry_run: body.dry_run === true, challenges: [] };
      return HttpResponse.json(answer);
    };
  const base = '*/api/v1/admin/challenges/:challengeId';
  server.use(
    http.get(base, () =>
      HttpResponse.json({ ...mockAdminChallengeDetail(challenge), deleted_at: deletedAt }),
    ),
    http.delete(base, change(DELETED_AT)),
    http.post(`${base}/restore`, change(null)),
  );
  return sent;
}

function renderSheet() {
  const auth = createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } });
  const router = createMemoryRouter(
    [{ path: '/admin/challenges/:challengeId', element: <AdminChallengeSheet /> }],
    { initialEntries: [`/admin/challenges/${challenge.id}`] },
  );
  render(
    <AppProviders auth={auth}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
}

/** Gives the reason in the dialog, and confirms. */
function giveReason(dialog: HTMLElement, confirmLabel: string) {
  fireEvent.change(within(dialog).getByRole('textbox', { name: 'Motif' }), {
    target: { value: 'Demande du créateur' },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: confirmLabel }));
}

const path = `/api/v1/admin/challenges/${challenge.id}`;

describe('AdminChallengeLifecycle', () => {
  it('offers the deletion of a challenge, not its restore', async () => {
    serveChallenge(false);
    renderSheet();

    expect(
      await screen.findByRole('heading', { level: 3, name: 'Supprimer le défi' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Supprimer le défi' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Restaurer le défi' })).toBeNull();
  });

  it('deletes a challenge with a reason, in a danger dialog, then shows it deleted', async () => {
    const sent = serveChallenge(false);
    renderSheet();

    fireEvent.click(await screen.findByRole('button', { name: 'Supprimer le défi' }));
    const dialog = screen.getByRole('dialog', { name: 'Supprimer le défi\u00a0?' });
    const confirm = within(dialog).getByRole('button', { name: 'Supprimer le défi' });
    expect(confirm).toHaveClass('bg-danger');
    expect(confirm).toHaveAttribute('aria-disabled', 'true');
    giveReason(dialog, 'Supprimer le défi');

    const status = await screen.findByText('« Défi 1 » est supprimé.');
    expect(status).toHaveAttribute('role', 'status');
    await waitFor(() => expect(status).toHaveFocus());
    expect(await screen.findByText('Supprimé le 20 nov. 2026, 10:00')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Restaurer le défi' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    // No preview: the deletion is made at once.
    expect(sent).toEqual([
      { method: 'DELETE', path, body: { reason: 'Demande du créateur', dry_run: false } },
    ]);
  });

  it('says in the dialog why a deletion was refused', async () => {
    serveChallenge(
      false,
      HttpResponse.json(
        { error: { code: 'challenge_not_found', message: 'gone' } },
        { status: 404 },
      ),
    );
    renderSheet();

    fireEvent.click(await screen.findByRole('button', { name: 'Supprimer le défi' }));
    const dialog = screen.getByRole('dialog', { name: 'Supprimer le défi\u00a0?' });
    giveReason(dialog, 'Supprimer le défi');

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      "Ce défi n'existe pas ou tu n'y as pas accès.",
    );
    expect(within(dialog).queryByText('gone')).toBeNull();
  });

  it('cancels a deletion: nothing is sent', async () => {
    const sent = serveChallenge(false);
    renderSheet();

    fireEvent.click(await screen.findByRole('button', { name: 'Supprimer le défi' }));
    const dialog = screen.getByRole('dialog', { name: 'Supprimer le défi\u00a0?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Supprimer le défi' })).toBeInTheDocument();
    expect(sent).toEqual([]);
  });

  it('says by its button why the preview of a restore was refused', async () => {
    serveChallenge(
      true,
      HttpResponse.json(
        { error: { code: 'challenge_not_found', message: 'gone' } },
        { status: 404 },
      ),
    );
    renderSheet();

    fireEvent.click(await screen.findByRole('button', { name: 'Restaurer le défi' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Ce défi n'existe pas ou tu n'y as pas accès.",
    );
    expect(screen.queryByText('gone')).toBeNull();
    expect(screen.queryByRole('heading', { level: 2, name: 'Aperçu des changements' })).toBeNull();
  });

  it.each([
    [422, 'no_creator', /sans aucun créateur qui ait encore un compte/],
    [422, 'profile_incomplete', /n'a pas complété son profil/],
    [404, 'user_not_found', /Le compte choisi comme créateur n'existe plus/],
  ])('says a %i %s refusal of a restore in its own words', async (status, code, expectedText) => {
    serveChallenge(
      true,
      HttpResponse.json({ error: { code, message: 'raw server text' } }, { status }),
    );
    renderSheet();

    fireEvent.click(await screen.findByRole('button', { name: 'Restaurer le défi' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(expectedText);
    expect(screen.queryByText('raw server text')).toBeNull();
  });

  it('shows a deleted challenge with what its restore does, and no deletion', async () => {
    serveChallenge(true);
    renderSheet();

    expect(await screen.findByText('Supprimé le 20 nov. 2026, 10:00')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: 'À la restauration' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Supprimer le défi' })).toBeNull();
  });

  it('restores a deleted challenge: preview, reason, then the sheet again', async () => {
    const sent = serveChallenge(true);
    renderSheet();

    fireEvent.click(await screen.findByRole('button', { name: 'Restaurer le défi' }));
    await screen.findByRole('heading', { level: 2, name: 'Aperçu des changements' });
    expect(screen.getAllByText('Restaurer « Défi 1 »')[0]).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    giveReason(
      screen.getByRole('dialog', { name: 'Confirmer la restauration' }),
      'Restaurer le défi',
    );

    const status = await screen.findByText(
      '« Défi 1 » est restauré et ses classements sont recalculés.',
    );
    expect(status).toHaveAttribute('role', 'status');
    await waitFor(() => expect(status).toHaveFocus());
    expect(await screen.findByRole('button', { name: 'Supprimer le défi' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voir la page du défi' })).toBeInTheDocument();
    expect(sent).toEqual([
      { method: 'POST', path: `${path}/restore`, body: { dry_run: true } },
      {
        method: 'POST',
        path: `${path}/restore`,
        body: { reason: 'Demande du créateur', dry_run: false },
      },
    ]);
  });

  it('names a creator when the restore has none, an incomplete account refused by its row', async () => {
    const [, , , , named, incomplete] = mockAdminUsers;
    if (!named || !incomplete) throw new Error('Missing mocks');
    const sent: Sent['body'][] = [];
    const searched: unknown[] = [];
    let deletedAt: string | null = DELETED_AT;
    const refusal = (code: string) =>
      HttpResponse.json({ error: { code, message: 'raw server text' } }, { status: 422 });
    const base = '*/api/v1/admin/challenges/:challengeId';
    server.use(
      http.get(base, () =>
        HttpResponse.json({ ...mockAdminChallengeDetail(challenge), deleted_at: deletedAt }),
      ),
      http.post('*/api/v1/admin/users/search', async ({ request }) => {
        // Read only: the default handler answers.
        searched.push(await request.clone().json());
      }),
      http.post(`${base}/restore`, async ({ request }) => {
        const body = (await request.json()) as Sent['body'];
        sent.push(body);
        if (!body.creator_user_id) return refusal('no_creator');
        if (body.creator_user_id === incomplete.id) return refusal('profile_incomplete');
        if (!body.dry_run) deletedAt = null;
        return HttpResponse.json<AdminCorrection>({
          dry_run: body.dry_run === true,
          challenges: [],
        });
      }),
    );
    renderSheet();

    fireEvent.click(await screen.findByRole('button', { name: 'Restaurer le défi' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/nomme-lui un créateur ci-dessous/);
    fireEvent.change(
      screen.getByRole('searchbox', { name: 'Rechercher le créateur par pseudo, nom ou courriel' }),
      { target: { value: 'ami' } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Rechercher' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Nommer ami_5 créateur' }));
    const found = screen.getByRole('list', { name: 'Comptes trouvés' });
    expect(await within(found).findByRole('alert')).toHaveTextContent(
      /n'a pas complété son profil/,
    );
    expect(screen.getAllByRole('alert')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Nommer ami_4 créateur' }));
    await screen.findByRole('heading', { level: 2, name: 'Aperçu des changements' });
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    giveReason(
      screen.getByRole('dialog', { name: 'Confirmer la restauration' }),
      'Restaurer le défi',
    );

    expect(
      await screen.findByText('« Défi 1 » est restauré et ses classements sont recalculés.'),
    ).toBeInTheDocument();
    expect(sent).toEqual([
      { dry_run: true },
      { dry_run: true, creator_user_id: incomplete.id },
      { dry_run: true, creator_user_id: named.id },
      { reason: 'Demande du créateur', dry_run: false, creator_user_id: named.id },
    ]);
    // Any account may be named, members of the challenge included.
    expect(searched).toEqual([{ q: 'ami', limit: 10 }]);
  });
});
