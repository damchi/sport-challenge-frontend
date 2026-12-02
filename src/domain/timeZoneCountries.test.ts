import { timeZoneCountryNamer } from './timeZoneCountries';
import { searchTimeZones } from './timeZones';

describe('timeZoneCountryNamer', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['fr', 'America/Toronto', 'Canada', 'CANADA'],
    ['fr', 'America/New_York', 'États-Unis', 'etats-unis'],
    ['en', 'Europe/Zurich', 'Switzerland', 'switzerland'],
    // An old name browsers list: the tz database links it to Panama, the script says Canada.
    ['en', 'America/Coral_Harbour', 'Canada', 'canada'],
  ])('names in %s the own country of %s first, found', (locale, id, country, query) => {
    const countries = timeZoneCountryNamer(locale)(id);
    expect(countries[0]).toBe(country);
    const zones = [{ id, label: '', countries }];
    expect(searchTimeZones([{ region: '', zones }], query)).toHaveLength(1);
  });

  it('names every country sharing a zone, none for UTC', () => {
    const countryNames = timeZoneCountryNamer('fr');
    expect(countryNames('Europe/Zurich')).toEqual(['Suisse', 'Allemagne', 'Liechtenstein']);
    expect(countryNames('UTC')).toEqual([]);
  });

  it('names none without Intl.DisplayNames', () => {
    vi.stubGlobal('Intl', { DisplayNames: undefined });
    expect(timeZoneCountryNamer('fr')('America/Toronto')).toEqual([]);
  });
});
