/** Case, accents and punctuation set aside: "Heure de l’Est" → "heure de l est". */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * The text as it reads on the page, to compare one typed again with the one
 * shown: any run of spaces (non-breaking ones too) is one, composed and
 * decomposed letters are the same, invisible characters do not count.
 */
export function asRead(text: string): string {
  return text
    .normalize('NFC')
    .replace(/\p{Cf}/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
}
