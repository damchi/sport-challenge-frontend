import { ChevronDown } from 'lucide-react';
import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { useController, useFormContext } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { timeZoneName } from '../../../domain/format/challengeDates';
import type { ChallengeCreateInput } from '../../../domain/schemas/challenge';
import { timeZoneCountryNamer } from '../../../domain/timeZoneCountries';
import { groupTimeZones, searchTimeZones } from '../../../domain/timeZones';
import { ChangedPill } from '../../../components/ChangedPill';
import { FieldError } from '../../../components/FieldError';
import { describedBy, inputClass } from '../../../components/fields';

const optionId = (zone: string) => `timezone-option-${zone}`;

/**
 * The challenge's time zone, searched by typing (ARIA combobox with a list).
 * The form holds a zone of the list or, while a text is typed, nothing: a
 * free text is never sent. Escape gives the former zone back.
 */
export function TimeZoneField({ timeZones }: { timeZones: readonly string[] }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const { control, getValues, setValue, trigger } = useFormContext<ChallengeCreateInput>();
  const {
    field: { ref, value: chosen, onBlur },
    fieldState,
  } = useController({ control, name: 'timezone' });
  const error = fieldState.error?.message;
  const [open, setOpen] = useState(false);
  // The text typed since the last choice, and the zone chosen before it.
  const [typed, setTyped] = useState<{ text: string; former: string }>();
  const [activeZone, setActiveZone] = useState<string>();
  const groups = useMemo(() => {
    const countryNames = timeZoneCountryNamer(locale);
    return groupTimeZones(timeZones).map(({ region, zones }) => ({
      region,
      zones: zones.map(({ id, city }) => {
        const countries = countryNames(id);
        const [country] = countries;
        const name = timeZoneName(id, locale);
        const label = country
          ? t('challengeCreate.fields.timezone.optionWithCountry', { city, name, country })
          : t('challengeCreate.fields.timezone.option', { city, name });
        return { id, label, countries };
      }),
    }));
  }, [timeZones, locale, t]);
  const matches = open ? searchTimeZones(groups, typed?.text ?? '') : [];
  const zones = matches.flatMap((group) => group.zones.map(({ id }) => id));
  const noMatch = open && zones.length === 0;
  // The first match until the arrows move.
  const active = zones.find((id) => id === activeZone) ?? zones[0];
  const chosenLabel = groups.flatMap((group) => group.zones).find(({ id }) => id === chosen)?.label;

  useEffect(() => {
    // jsdom has no scrollIntoView.
    if (active) document.getElementById(optionId(active))?.scrollIntoView?.({ block: 'nearest' });
  }, [active]);

  // A phone's keyboard covers the list, as it opens or already open for another
  // field: the field goes to the top of what is left.
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!open || !viewport) return;
    const raise = () => document.getElementById('timezone')?.scrollIntoView({ block: 'start' });
    if (viewport.height < window.innerHeight * 0.8) raise();
    viewport.addEventListener('resize', raise);
    return () => viewport.removeEventListener('resize', raise);
  }, [open]);

  const show = () => {
    setActiveZone(chosen);
    setOpen(true);
  };
  const choose = (zone: string) => {
    setOpen(false);
    setTyped(undefined);
    // Escape without a former zone only clears the text: no error for it.
    setValue('timezone', zone, { shouldDirty: true, shouldValidate: zone !== '' });
    // "Today" moves with the time zone: a date already entered is checked
    // again against it.
    if (getValues('start_date')) void trigger('start_date');
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) return show();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActiveZone(zones.at((zones.indexOf(active ?? '') + step) % zones.length));
    } else if (event.key === 'Enter' && active) {
      event.preventDefault();
      choose(active);
    } else if (event.key === 'Escape') {
      if (typed) choose(typed.former);
      setOpen(false);
    }
  };

  return (
    <div>
      <label htmlFor="timezone" className="block font-semibold">
        {t('challengeCreate.fields.timezone.label')}
      </label>
      <div className="relative">
        <input
          id="timezone"
          ref={ref}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={zones.length > 0}
          aria-controls={zones.length > 0 ? 'timezone-list' : undefined}
          aria-activedescendant={active && optionId(active)}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy('timezone', error)}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder={t('challengeCreate.fields.timezone.placeholder')}
          value={typed?.text ?? chosenLabel ?? ''}
          onChange={(event) => {
            setTyped({ text: event.target.value, former: typed?.former ?? chosen });
            setActiveZone(undefined);
            setOpen(true);
            setValue('timezone', '', { shouldDirty: true });
          }}
          onClick={(event) => {
            if (open) return;
            show();
            event.currentTarget.select();
          }}
          onKeyDown={onKeyDown}
          onBlur={() => {
            setOpen(false);
            onBlur();
            void trigger('timezone');
          }}
          className={`${inputClass} h-13 w-full scroll-mt-12 pr-12 text-ellipsis`}
        />
        <ChevronDown
          aria-hidden="true"
          size={20}
          className="pointer-events-none absolute right-4 bottom-4 text-muted"
        />
        {zones.length > 0 && (
          <div
            id="timezone-list"
            role="listbox"
            aria-label={t('challengeCreate.fields.timezone.label')}
            // Pressing the list keeps the focus, and the keyboard, on the field.
            onMouseDown={(event) => event.preventDefault()}
            className="absolute inset-x-0 top-full z-10 mt-1 max-h-60 overflow-y-auto overscroll-contain rounded-row border border-border bg-surface"
          >
            {matches.map((group) => {
              const region = t(`challengeCreate.fields.timezone.regions.${group.region}`);
              return (
                <div key={group.region} role="group" aria-label={region}>
                  <p aria-hidden="true" className="px-4 pt-3 pb-1 text-sm font-bold text-muted">
                    {region}
                  </p>
                  {group.zones.map(({ id, label }) => (
                    <div
                      key={id}
                      id={optionId(id)}
                      role="option"
                      aria-selected={id === chosen}
                      onClick={() => choose(id)}
                      className={`flex min-h-11 cursor-pointer items-center px-4 py-2 hover-fill aria-selected:font-bold ${id === active ? 'bg-segment outline-2 -outline-offset-2 outline-accent' : ''}`}
                    >
                      {label}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </div>
      {/* Always there, so that a screen reader announces the message. */}
      <p role="status" className={noMatch ? 'mt-2 text-sm' : 'sr-only'}>
        {noMatch && t('challengeCreate.fields.timezone.noMatch')}
      </p>
      <p id="timezone-hint" className="mt-2 text-sm text-muted">
        {t('challengeCreate.fields.timezone.hint')}
      </p>
      <FieldError id="timezone-error" message={error} />
      <ChangedPill field="timezone" className="mt-2" />
    </div>
  );
}
