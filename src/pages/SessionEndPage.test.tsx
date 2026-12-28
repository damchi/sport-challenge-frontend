import { act, fireEvent, render, screen } from '@testing-library/react';
import { SessionEndPage } from './SessionEndPage';

describe('SessionEndPage', () => {
  it('tells about a deleted account and offers to finish', () => {
    const onAction = vi.fn(() => Promise.resolve());
    render(<SessionEndPage reason="account_deleted" onAction={onAction} />);

    expect(screen.getByRole('heading', { level: 1, name: 'Compte supprimé' })).toBeInTheDocument();
    expect(document.title).toBe('Compte supprimé · Olympish');
    fireEvent.click(screen.getByRole('button', { name: 'Terminer' }));

    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('confirms an account the user just deleted', () => {
    render(<SessionEndPage reason="account_deleted_by_user" onAction={() => Promise.resolve()} />);

    expect(screen.getByRole('heading', { level: 1, name: 'Compte supprimé' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Ton compte a été supprimé. « Terminer » ferme ta session.',
    );
    expect(screen.getByRole('button', { name: 'Terminer' })).toBeInTheDocument();
  });

  it('tells about a blocked account and offers to sign out', () => {
    const onAction = vi.fn(() => Promise.resolve());
    render(<SessionEndPage reason="account_blocked" onAction={onAction} />);

    expect(screen.getByRole('heading', { level: 1, name: 'Compte bloqué' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      "L'administrateur de l'app a bloqué ton compte",
    );
    fireEvent.click(screen.getByRole('button', { name: 'Se déconnecter' }));

    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('runs the action once, even on a double click', () => {
    const onAction = vi.fn(() => new Promise<void>(() => undefined));
    render(<SessionEndPage reason="account_deleted" onAction={onAction} />);

    const button = screen.getByRole('button', { name: 'Terminer' });
    fireEvent.click(button);
    fireEvent.click(button);

    expect(onAction).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();
  });

  it('enables the button again when the page comes back from the browser cache', () => {
    render(
      <SessionEndPage reason="unavailable" onAction={() => new Promise<void>(() => undefined)} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeDisabled();

    act(() => {
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });

    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeEnabled();
  });

  it('keeps the button when the action cannot start', async () => {
    render(
      <SessionEndPage reason="unavailable" onAction={() => Promise.reject(new Error('offline'))} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));

    expect(await screen.findByText("La connexion n'a pas abouti. Réessaie.")).toBeInTheDocument();
    expect(screen.getByText(/La connexion n'a pas pu être rétablie\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
  });

  it.each([
    ['account_deleted', 'Terminer', /Ce compte a été supprimé/],
    ['account_blocked', 'Se déconnecter', /a bloqué ton compte/],
  ] as const)('keeps the explanation when the sign-out fails (%s)', async (reason, name, text) => {
    render(
      <SessionEndPage reason={reason} onAction={() => Promise.reject(new Error('offline'))} />,
    );

    fireEvent.click(screen.getByRole('button', { name }));

    expect(await screen.findByText("La déconnexion n'a pas abouti. Réessaie.")).toBeInTheDocument();
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByRole('button', { name })).toBeEnabled();
  });

  it('offers to retry when the session could not be restored', () => {
    render(<SessionEndPage reason="unavailable" onAction={() => Promise.resolve()} />);

    expect(screen.getByRole('alert')).toHaveTextContent("La connexion n'a pas pu être rétablie.");
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
  });
});
