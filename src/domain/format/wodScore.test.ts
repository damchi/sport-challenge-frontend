import { partLetter } from './wodScore';

describe('partLetter', () => {
  it('gives the letters of the 10 parts of a WOD', () => {
    const letters = Array.from({ length: 10 }, (_part, index) => partLetter(index + 1));
    expect(letters.join('')).toBe('ABCDEFGHIJ');
  });
});
