import { TIME_ZONE_COUNTRIES } from './generated/timeZoneCountries';

// Apart from timeZones.ts, loaded at startup: the table loads with the form.

/**
 * Names the countries of a zone in `locale`, its own first; none for "UTC".
 * Below the supported browsers (README §3), without `Intl.DisplayNames`, no
 * zone has any.
 */
export function timeZoneCountryNamer(locale: string): (timeZone: string) => string[] {
  if (typeof Intl.DisplayNames !== 'function') return () => [];
  const names = new Intl.DisplayNames(locale, { type: 'region' });
  return (timeZone) =>
    (TIME_ZONE_COUNTRIES[timeZone]?.split(' ') ?? []).map((code) => names.of(code) ?? code);
}
