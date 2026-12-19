/**
 * The id of a field of a part's sets (WodSeriesSettings) by its path, for the
 * focus of a refusal (WodExercisesField).
 */
export const setsFieldId = (path: string) => `wod-${path.replaceAll('.', '-')}`;
