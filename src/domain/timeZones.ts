import { isTimeZone } from './challengeWindow';
import { fold } from './text';

// IANA time zones grouped for a picker: by region (the first part of the
// name), each with its city. The caller gives the zones the runtime knows.

// Regions the picker names; any other one (a bare "UTC", or "Etc" or "US" in
// some engines) goes under "Other".
const REGIONS = new Set([
  'Africa',
  'America',
  'Antarctica',
  'Arctic',
  'Asia',
  'Atlantic',
  'Australia',
  'Europe',
  'Indian',
  'Pacific',
]);

export interface TimeZoneGroup {
  /** First part of the IANA name ("America") when named, else "Other". */
  region: string;
  zones: { id: string; city: string }[];
}

/** A group as the picker shows it: each zone with its city, its name and its countries. */
export interface LabelledTimeZoneGroup {
  region: string;
  zones: { id: string; label: string; countries: string[] }[];
}

/** The device's IANA time zone, read from Intl on each call. */
export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

// Montréal's time zone (IANA names it after Toronto): the product's fallback.
const FALLBACK_TIME_ZONE = 'America/Toronto';

/** A new challenge's time zone: the device's when valid, else Montréal's. */
export function defaultTimeZone(device: string = deviceTimeZone()): string {
  return isTimeZone(device) ? device : FALLBACK_TIME_ZONE;
}

/** City of a zone: "America/Argentina/Buenos_Aires" → "Buenos Aires"; "UTC" → "UTC". */
export function timeZoneCity(timeZone: string): string {
  return (timeZone.split('/').at(-1) ?? timeZone).replaceAll('_', ' ');
}

/** Zones grouped by region in name order, "Other" last, each sorted by city. */
export function groupTimeZones(timeZones: readonly string[]): TimeZoneGroup[] {
  const groups = new Map<string, TimeZoneGroup['zones']>();
  for (const id of [...timeZones].sort()) {
    const first = id.split('/')[0] ?? '';
    const region = id.includes('/') && REGIONS.has(first) ? first : 'Other';
    groups.set(region, [...(groups.get(region) ?? []), { id, city: timeZoneCity(id) }]);
  }
  const other = groups.get('Other');
  groups.delete('Other');
  if (other) groups.set('Other', other);
  return [...groups.entries()].map(([region, zones]) => ({
    region,
    zones: zones.sort((a, b) => a.city.localeCompare(b.city)),
  }));
}

/**
 * The zones whose label, IANA name or a country holds `query`, without the
 * emptied regions. First the zones found by their own country, city or name,
 * and the regions that have some; then those only shared with the country.
 */
export function searchTimeZones(
  groups: readonly LabelledTimeZoneGroup[],
  query: string,
): LabelledTimeZoneGroup[] {
  const searched = fold(query);
  // Punctuation alone is no search of everything.
  if (!searched && query.trim()) return [];
  const matches = (texts: string[]) => texts.some((text) => fold(text).includes(searched));
  const found = groups.map(({ region, zones }) => {
    const own = zones.filter(({ id, label, countries }) =>
      matches([label, id, ...countries.slice(0, 1)]),
    );
    const shared = zones.filter((zone) => !own.includes(zone) && matches(zone.countries));
    return { region, own, shared };
  });
  return [
    ...found.filter(({ own }) => own.length > 0),
    ...found.filter(({ own, shared }) => own.length === 0 && shared.length > 0),
  ].map(({ region, own, shared }) => ({ region, zones: [...own, ...shared] }));
}

/**
 * The zones the runtime knows, with the given ones always in. UTC is not
 * offered, a challenge being somewhere (decision of 2026-12-28). Below the
 * supported browsers (README §3) the runtime cannot list them: the device's
 * zone, the given ones and UTC.
 */
export function supportedTimeZones(always: readonly string[] = []): string[] {
  const known =
    typeof Intl.supportedValuesOf === 'function'
      ? Intl.supportedValuesOf('timeZone').filter((id) => id !== 'UTC')
      : [deviceTimeZone(), 'UTC'];
  return [...new Set([...known, ...always])];
}

/**
 * The runtime's own name of a zone, to compare two of them: one zone may have
 * several (Asia/Kolkata and Asia/Calcutta). One it does not know keeps its name.
 */
export function canonicalTimeZone(timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en', { timeZone }).resolvedOptions().timeZone;
  } catch {
    return timeZone;
  }
}
