/** The letter of a WOD's part by its position: 1 is A; a WOD has 10 parts at most. */
export function partLetter(position: number): string {
  return String.fromCharCode('A'.charCodeAt(0) + position - 1);
}
