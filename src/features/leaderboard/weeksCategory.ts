/** The categories whose weeks a participant's sheet details. */
const WEEKS_CATEGORIES = [
  'cumulative_time',
  'cumulative_distance',
  'cumulative_elevation',
  'elimination',
] as const;
export type WeeksCategory = (typeof WEEKS_CATEGORIES)[number];

/** Whether a participant of this category opens their weeks. */
export function hasWeeks(type: string): type is WeeksCategory {
  return (WEEKS_CATEGORIES as readonly string[]).includes(type);
}
