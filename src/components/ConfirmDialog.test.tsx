import { fireEvent, render, screen } from '@testing-library/react';
import { ConfirmDialog } from './ConfirmDialog';

function renderDialog(open: boolean, cancelDisabled = false) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  const ui = (isOpen: boolean) => (
    <ConfirmDialog
      open={isOpen}
      title="Leave?"
      message="Your input will be lost."
      confirmLabel="Leave"
      cancelLabel="Stay"
      onConfirm={onConfirm}
      onCancel={onCancel}
      cancelDisabled={cancelDisabled}
    />
  );
  const { rerender } = render(ui(open));
  return { onConfirm, onCancel, setOpen: (isOpen: boolean) => rerender(ui(isOpen)) };
}

describe('ConfirmDialog', () => {
  it('stays hidden while closed', () => {
    renderDialog(false);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens with its title and message, the focus on the safe choice', () => {
    renderDialog(true);

    const dialog = screen.getByRole('dialog', { name: 'Leave?' });
    expect(dialog).toHaveAccessibleDescription('Your input will be lost.');
    expect(screen.getByRole('button', { name: 'Stay' })).toHaveFocus();
  });

  it('answers each button', () => {
    const { onConfirm, onCancel } = renderDialog(true);

    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stay' }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('cancels on Escape and leaves the closing to its parent', () => {
    const { onCancel } = renderDialog(true);

    const escape = new Event('cancel', { cancelable: true });
    screen.getByRole('dialog').dispatchEvent(escape);

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(escape.defaultPrevented).toBe(true);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  // Chrome, on a second Escape: a `cancel` that nothing prevents, then `close`.
  function closeNatively(dialog: HTMLDialogElement) {
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    dialog.close();
    fireEvent(dialog, new Event('close'));
  }

  it('stays open while it cannot be cancelled, even closed by the browser', () => {
    const { onCancel, setOpen } = renderDialog(true, true);
    const dialog = screen.getByRole<HTMLDialogElement>('dialog');

    closeNatively(dialog);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Stay' })).toHaveFocus();
    expect(onCancel).not.toHaveBeenCalled();

    setOpen(false);
    fireEvent(dialog, new Event('close'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('cancels when the browser closes it without asking', () => {
    const { onCancel } = renderDialog(true);
    const dialog = screen.getByRole<HTMLDialogElement>('dialog');

    dialog.close();
    fireEvent(dialog, new Event('close'));

    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('closes once its parent says so', () => {
    const { setOpen } = renderDialog(true);

    setOpen(false);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('gives the confirmation the main style by default', () => {
    renderDialog(true);

    const confirm = screen.getByRole('button', { name: 'Leave' });
    expect(confirm).toHaveClass('bg-accent', 'text-on-accent');
    expect(confirm).not.toHaveClass('bg-danger');
  });

  it('marks a final action as danger, the focus still on the safe choice', () => {
    render(
      <ConfirmDialog
        open
        title="Delete?"
        message="This is final."
        variant="danger"
        confirmLabel="Delete"
        cancelLabel="Keep"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    const confirm = screen.getByRole('button', { name: 'Delete' });
    expect(confirm).toHaveClass('bg-danger', 'text-on-danger');
    expect(confirm).not.toHaveClass('bg-accent');
    expect(screen.getByRole('button', { name: 'Keep' })).toHaveFocus();
  });

  it('reads the details with the message and confirms only once allowed', () => {
    const onConfirm = vi.fn();
    const ui = (confirmDisabled: boolean) => (
      <ConfirmDialog
        open
        title="Delete?"
        message="This is final."
        details={<p>Everything goes.</p>}
        confirmDisabled={confirmDisabled}
        confirmLabel="Delete"
        cancelLabel="Keep"
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      >
        <label>
          <input type="checkbox" /> I understand
        </label>
      </ConfirmDialog>
    );
    const { rerender } = render(ui(true));

    expect(screen.getByRole('dialog')).toHaveAccessibleDescription(
      'This is final. Everything goes.',
    );
    expect(screen.getByRole('checkbox', { name: 'I understand' })).toBeInTheDocument();
    const confirm = screen.getByRole('button', { name: 'Delete' });
    expect(confirm).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(confirm);
    expect(onConfirm).not.toHaveBeenCalled();

    rerender(ui(false));
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('gives each button the hover of its kind', () => {
    const { rerender } = render(
      <ConfirmDialog
        open
        title="Leave?"
        message="Your input will be lost."
        confirmLabel="Leave"
        cancelLabel="Stay"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: 'Leave' })).toHaveClass('hover-accent');
    expect(screen.getByRole('button', { name: 'Stay' })).toHaveClass('hover-fill');

    rerender(
      <ConfirmDialog
        open
        variant="danger"
        title="Delete?"
        message="This is final."
        confirmLabel="Delete"
        cancelLabel="Stay"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    const confirm = screen.getByRole('button', { name: 'Delete' });
    expect(confirm).toHaveClass('hover-danger');
    expect(confirm).not.toHaveClass('hover-accent');
  });
});
