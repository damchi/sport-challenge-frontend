// Distances, in km only, written in the user's language: 12,5 km / 12.5 km.

/**
 * Kilometers with one decimal at most ("7 km", "2,5 km"), none from 100 km.
 * Intl writes the unit, with the language's spacing.
 */
export function formatKm(km: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'kilometer',
    maximumFractionDigits: km >= 100 ? 0 : 1,
  }).format(km);
}

/**
 * Kilometers with their sign, as formatKm: "+43 km", "-10 km", "0 km" (a
 * gain or a loss, never "+0").
 */
export function formatSignedKm(km: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'kilometer',
    signDisplay: 'exceptZero',
    maximumFractionDigits: Math.abs(km) >= 100 ? 0 : 1,
  }).format(km);
}

/**
 * Kilometers as typed, to the meter (3 decimals at most): "10,04 km". For an
 * entry, whose value is sent as is.
 */
export function formatEnteredKm(km: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'kilometer',
    maximumFractionDigits: 3,
  }).format(km);
}

/** A speed the API gives in meters per second, written in km/h with one decimal. */
export function formatSpeed(metersPerSecond: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'kilometer-per-hour',
    maximumFractionDigits: 1,
  }).format(metersPerSecond * 3.6);
}

/** An elevation in whole meters, written in the language: "1 250 m" / "1,250 m". */
export function formatMeters(meters: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'meter',
    maximumFractionDigits: 0,
  }).format(meters);
}
