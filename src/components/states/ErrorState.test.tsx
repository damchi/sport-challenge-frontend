import { fireEvent, render, screen } from '@testing-library/react';
import { ApiError } from '../../api/errors';
import { ErrorState } from './ErrorState';

const retry = () => screen.getByRole('button', { name: 'Réessayer' });

describe('ErrorState', () => {
  it('retries once, the button busy until the next failure', () => {
    const onRetry = vi.fn();
    const { rerender } = render(
      <ErrorState error={new ApiError('rate_limited', 429)} onRetry={onRetry} />,
    );
    const message = screen.getByRole('alert').textContent;
    expect(retry()).toHaveAttribute('aria-busy', 'false');

    retry().focus();
    fireEvent.click(retry());
    fireEvent.click(retry());
    expect(onRetry).toHaveBeenCalledOnce();
    expect(retry()).toHaveAttribute('aria-disabled', 'true');
    expect(retry()).toHaveAttribute('aria-busy', 'true');
    expect(retry()).toHaveFocus();

    rerender(<ErrorState error={new TypeError('Failed to fetch')} onRetry={onRetry} />);
    expect(screen.getByRole('alert').textContent).not.toBe(message);
    expect(retry()).toHaveAttribute('aria-disabled', 'false');
    expect(retry()).toHaveAttribute('aria-busy', 'false');
    fireEvent.click(retry());
    expect(onRetry).toHaveBeenCalledTimes(2);
  });
});
