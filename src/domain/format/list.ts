/** "A, B, C": values listed as the locale separates them, without a last « et ». */
export function formatList(values: readonly string[], locale: string): string {
  return new Intl.ListFormat(locale, { type: 'conjunction', style: 'narrow' }).format(values);
}
