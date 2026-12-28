import {
  defaultTimeZone,
  deviceTimeZone,
  groupTimeZones,
  searchTimeZones,
  supportedTimeZones,
  timeZoneCity,
} from './timeZones';

describe('deviceTimeZone', () => {
  afterEach(() => vi.restoreAllMocks());

  it("reads the device's zone from Intl on each call", () => {
    const resolved = Intl.DateTimeFormat().resolvedOptions();
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
      ...resolved,
      timeZone: 'America/Toronto',
    });
    expect(deviceTimeZone()).toBe('America/Toronto');
  });
});

describe('defaultTimeZone', () => {
  it("takes the device's time zone", () => {
    expect(defaultTimeZone('Europe/Paris')).toBe('Europe/Paris');
  });

  it.each(['', 'Mars/Olympus'])("falls back on Montréal's for %j", (device) => {
    expect(defaultTimeZone(device)).toBe('America/Toronto');
  });
});

describe('groupTimeZones', () => {
  it('groups by region, then sorts by city', () => {
    expect(
      groupTimeZones([
        'Europe/Paris',
        'America/Toronto',
        'America/Argentina/Buenos_Aires',
        'UTC',
        'America/Los_Angeles',
      ]),
    ).toEqual([
      {
        region: 'America',
        zones: [
          { id: 'America/Argentina/Buenos_Aires', city: 'Buenos Aires' },
          { id: 'America/Los_Angeles', city: 'Los Angeles' },
          { id: 'America/Toronto', city: 'Toronto' },
        ],
      },
      { region: 'Europe', zones: [{ id: 'Europe/Paris', city: 'Paris' }] },
      { region: 'Other', zones: [{ id: 'UTC', city: 'UTC' }] },
    ]);
  });

  it('puts the regions it does not name under Other', () => {
    expect(
      groupTimeZones(['US/Eastern', 'Etc/GMT+5', 'Europe/Paris', 'UTC']).map(
        ({ region }) => region,
      ),
    ).toEqual(['Europe', 'Other']);
  });
});

describe('searchTimeZones', () => {
  const zone = (id: string, label: string, ...countries: string[]) => ({ id, label, countries });
  const groups = [
    {
      region: 'America',
      zones: [
        zone('America/Buenos_Aires', 'Buenos Aires — heure de l’Argentine', 'Argentine'),
        zone('America/Toronto', 'Toronto — heure de l’Est', 'Canada'),
      ],
    },
    {
      region: 'Europe',
      zones: [zone('Europe/Zurich', 'Zürich — Europe centrale', 'Suisse', 'Liechtenstein')],
    },
  ];

  it.each([
    ['buenos aires', ['America/Buenos_Aires']],
    ["Heure de l'est", ['America/Toronto']],
    ['america/tor', ['America/Toronto']],
    ['zurich', ['Europe/Zurich']],
    ['ZÜRICH ', ['Europe/Zurich']],
    ['', ['America/Buenos_Aires', 'America/Toronto', 'Europe/Zurich']],
    ['canada', ['America/Toronto']],
    ['SUISSE', ['Europe/Zurich']],
    ['xyz', []],
    ['-', []],
  ])('finds %j by city, name, identifier or country', (query, ids) => {
    const found = searchTimeZones(groups, query);
    expect(found.flatMap(({ zones }) => zones.map(({ id }) => id))).toEqual(ids);
    expect(found.every(({ zones }) => zones.length > 0)).toBe(true);
  });

  it.each([
    ['suede', ['Europe/Stockholm', 'Europe/Berlin']],
    ['australie', ['Australia/Sydney', 'Asia/Tokyo']],
  ])("lists first the country's own zones for %j, and their region", (query, ids) => {
    const shared = [
      { region: 'Asia', zones: [zone('Asia/Tokyo', 'Tokyo', 'Japon', 'Australie')] },
      { region: 'Australia', zones: [zone('Australia/Sydney', 'Sydney', 'Australie')] },
      {
        region: 'Europe',
        zones: [
          zone('Europe/Berlin', 'Berlin', 'Allemagne', 'Suède'),
          zone('Europe/Stockholm', 'Stockholm', 'Suède'),
        ],
      },
    ];
    const found = searchTimeZones(shared, query);
    expect(found.flatMap(({ zones }) => zones.map(({ id }) => id))).toEqual(ids);
  });
});

describe('timeZoneCity', () => {
  it('takes the last part of the name, with spaces', () => {
    expect(timeZoneCity('America/Toronto')).toBe('Toronto');
    expect(timeZoneCity('America/Argentina/Buenos_Aires')).toBe('Buenos Aires');
    expect(timeZoneCity('UTC')).toBe('UTC');
  });
});

describe('supportedTimeZones', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('lists the zones the runtime knows, with the given ones', () => {
    vi.spyOn(Intl, 'supportedValuesOf').mockReturnValue(['America/Toronto', 'Europe/Paris', 'UTC']);

    expect(supportedTimeZones(['Europe/Paris', 'Asia/Tokyo'])).toEqual([
      'America/Toronto',
      'Europe/Paris',
      'Asia/Tokyo',
    ]);
    // Only for who has it already.
    expect(supportedTimeZones(['UTC'])).toContain('UTC');
  });

  it('falls back to the device zone, the given ones and UTC without Intl.supportedValuesOf', () => {
    const supportedValuesOf = Object.getOwnPropertyDescriptor(Intl, 'supportedValuesOf');
    Reflect.deleteProperty(Intl, 'supportedValuesOf');
    const device = Intl.DateTimeFormat().resolvedOptions().timeZone;
    try {
      expect(supportedTimeZones(['America/Toronto'])).toEqual([
        ...new Set([device, 'UTC', 'America/Toronto']),
      ]);
    } finally {
      if (supportedValuesOf) Object.defineProperty(Intl, 'supportedValuesOf', supportedValuesOf);
    }
  });
});
