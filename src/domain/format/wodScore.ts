// Measured values of a WOD score, with every decimal the API gives.

/**
 * A load in the unit of its part: "52,5 kg", "135 lb". The contract gives one
 * to every load; without it, none is made up.
 */
export function formatLoad(load: number, unit: 'kg' | 'lbs' | null, locale: string): string {
  return new Intl.NumberFormat(locale, {
    ...(unit && { style: 'unit', unit: unit === 'lbs' ? 'pound' : 'kilogram' }),
    maximumFractionDigits: 3,
  }).format(load);
}

/** A height or a distance in meters, to the centimeter: "0,76 m". */
export function formatScoreMeters(meters: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'meter',
    maximumFractionDigits: 2,
  }).format(meters);
}

/** The letter of a WOD's part by its position: 1 is A; a WOD has 10 parts at most. */
export function partLetter(position: number): string {
  return String.fromCharCode('A'.charCodeAt(0) + position - 1);
}
