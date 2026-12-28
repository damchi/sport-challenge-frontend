import { act, fireEvent, screen } from '@testing-library/react';
import { FormProvider, useForm } from 'react-hook-form';
import { renderWithProviders } from '../../../test/render';
import { TimeZoneField } from './TimeZoneField';

function Field() {
  return (
    <FormProvider {...useForm({ defaultValues: { timezone: 'America/Toronto' } })}>
      <TimeZoneField timeZones={['America/Toronto', 'Europe/Paris']} />
    </FormProvider>
  );
}

/** The part of the screen a phone's keyboard leaves, `share` of the window's height. */
function stubViewport(share: number) {
  const viewport = Object.assign(new EventTarget(), { height: window.innerHeight * share });
  vi.stubGlobal('visualViewport', viewport);
  return viewport;
}

const field = () => screen.getByRole('combobox', { name: 'Fuseau horaire' });

describe('TimeZoneField above a phone keyboard', () => {
  // jsdom has no scrollIntoView: only the calls on the field are kept.
  const raised = vi.fn();
  beforeEach(() => {
    raised.mockClear();
    HTMLElement.prototype.scrollIntoView = function scrollIntoView(this: HTMLElement, options) {
      if (this === field()) raised(options);
    };
  });
  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
    vi.unstubAllGlobals();
  });

  it('goes to the top at once when the keyboard is already open', () => {
    stubViewport(0.5);
    renderWithProviders(<Field />);
    expect(raised).not.toHaveBeenCalled();

    fireEvent.click(field());

    expect(raised).toHaveBeenCalledExactlyOnceWith({ block: 'start' });
  });

  it('goes to the top as the keyboard opens, until the list closes', () => {
    const viewport = stubViewport(1);
    renderWithProviders(<Field />);
    fireEvent.click(field());
    expect(raised).not.toHaveBeenCalled();

    act(() => void viewport.dispatchEvent(new Event('resize')));
    expect(raised).toHaveBeenCalledExactlyOnceWith({ block: 'start' });

    fireEvent.keyDown(field(), { key: 'Escape' });
    act(() => void viewport.dispatchEvent(new Event('resize')));
    expect(raised).toHaveBeenCalledTimes(1);
  });
});
