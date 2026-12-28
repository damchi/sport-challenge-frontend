/** The steps of the creation, in order; the WODs' only in a CrossFit challenge (Q-AA). */
export const CREATION_STEPS = ['info', 'duration', 'categories', 'wods', 'recap'] as const;
export type CreationStep = (typeof CREATION_STEPS)[number];
