import { formatList } from './list';

describe('formatList', () => {
  it.each(['fr', 'en'])('separates the values with a comma alone, in %s', (locale) => {
    expect(formatList(['Course', 'Vélo', 'Yoga'], locale)).toBe('Course, Vélo, Yoga');
    expect(formatList(['Course', 'Vélo'], locale)).toBe('Course, Vélo');
    expect(formatList(['Course'], locale)).toBe('Course');
    expect(formatList([], locale)).toBe('');
  });
});
