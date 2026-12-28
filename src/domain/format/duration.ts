// Durations of the leaderboard, written h:mm whatever the language.

/** "07": a part of a clock or of a duration. */
export const twoDigits = (value: number) => String(value).padStart(2, '0');

/** Whole minutes of a duration in seconds, as h:mm: "1:05", "0:45", "27:30". */
export function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${Math.floor(minutes / 60)}:${twoDigits(minutes % 60)}`;
}

/** An activity's duration to the second, as h:mm:ss: "1:05:30", "0:45:00". */
export function formatActivityDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${Math.floor(minutes / 60)}:${twoDigits(minutes % 60)}:${twoDigits(seconds % 60)}`;
}

/** Whole seconds as m:ss ("5:07"), h:mm:ss from an hour ("1:02:05"). */
export function formatStopwatch(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return minutes >= 60
    ? `${Math.floor(minutes / 60)}:${twoDigits(minutes % 60)}:${twoDigits(seconds % 60)}`
    : `${minutes}:${twoDigits(seconds % 60)}`;
}

/**
 * A pace the API gives in seconds per kilometer, to the second, as a
 * stopwatch; the unit is the caller's.
 */
export function formatPace(secondsPerKm: number): string {
  return formatStopwatch(Math.round(secondsPerKm));
}

/** Whole hours and minutes of a duration in seconds, the seconds dropped. */
export function hoursAndMinutes(seconds: number): { hours: number; minutes: number } {
  const minutes = Math.floor(seconds / 60);
  return { hours: Math.floor(minutes / 60), minutes: minutes % 60 };
}

/**
 * A time cap or a WOD's duration, in minutes and seconds as its creators type it
 * ("8 min", "8 min 30 s"), a zero left out. Intl writes the units.
 */
export function formatTimeCap(totalSeconds: number, locale: string): string {
  const write = (value: number, unit: 'minute' | 'second') =>
    value > 0 ? [new Intl.NumberFormat(locale, { style: 'unit', unit }).format(value)] : [];
  return [
    ...write(Math.floor(totalSeconds / 60), 'minute'),
    ...write(totalSeconds % 60, 'second'),
  ].join('\u00a0');
}
