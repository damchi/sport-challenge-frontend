/** What a complete profile needs, in the order the server lists it. */
const PROFILE_FIELDS = ['first_name', 'last_name', 'division'] as const;
export type ProfileField = (typeof PROFILE_FIELDS)[number];

/**
 * The fields of a comma-separated list the server gave (`params.fields`),
 * in their order; a name it does not know is left out.
 */
export function profileFields(list: string): ProfileField[] {
  const given = new Set(list.split(',').map((name) => name.trim()));
  return PROFILE_FIELDS.filter((field) => given.has(field));
}
