import {
  activityTimeZone,
  carriedWods,
  challengeTimeZone,
  crossfitChallengesAt,
  holdsEntry,
  isActivityId,
  isSportCode,
  keptSport,
  resultsToKeep,
  scoresToKeep,
  sortSportsForEntry,
  weekAt,
  wodOfTheDay,
} from './activity';

describe('activityTimeZone', () => {
  it("takes the device's time zone without an ongoing challenge", () => {
    expect(activityTimeZone([], 'Europe/Paris')).toBe('Europe/Paris');
  });

  it('takes the time zone the challenges where the user takes part share', () => {
    expect(
      activityTimeZone(
        [
          { timezone: 'America/Toronto', my_status: 'active' },
          { timezone: 'America/Vancouver', my_status: 'abandoned' },
          { timezone: 'Asia/Tokyo', my_status: null },
          { timezone: 'America/Toronto', my_status: 'active' },
        ],
        'Europe/Paris',
      ),
    ).toBe('America/Toronto');
  });

  it("takes the device's when those challenges are in several time zones", () => {
    expect(
      activityTimeZone(
        [
          { timezone: 'America/Toronto', my_status: 'active' },
          { timezone: 'Europe/Paris', my_status: 'active' },
        ],
        'Asia/Tokyo',
      ),
    ).toBe('Asia/Tokyo');
  });

  it("takes the device's when the user takes part in none of them", () => {
    expect(
      activityTimeZone([{ timezone: 'America/Toronto', my_status: 'abandoned' }], 'Europe/Paris'),
    ).toBe('Europe/Paris');
  });
});

describe('challengeTimeZone', () => {
  it("takes the time zone the challenges share when it is not the device's", () => {
    expect(
      challengeTimeZone([{ timezone: 'America/Toronto', my_status: 'active' }], 'Europe/Paris'),
    ).toBe('America/Toronto');
  });

  it("takes none in the device's time zone, in several, or without a challenge", () => {
    expect(
      challengeTimeZone([{ timezone: 'Europe/Paris', my_status: 'active' }], 'Europe/Paris'),
    ).toBeUndefined();
    expect(
      challengeTimeZone(
        [
          { timezone: 'America/Toronto', my_status: 'active' },
          { timezone: 'Asia/Tokyo', my_status: 'active' },
        ],
        'Europe/Paris',
      ),
    ).toBeUndefined();
    expect(challengeTimeZone([], 'Europe/Paris')).toBeUndefined();
  });
});

describe('isSportCode', () => {
  it('accepts a code of the catalogue shape and nothing else', () => {
    expect(isSportCode('run')).toBe(true);
    expect(isSportCode('trail_run2')).toBe(true);
    expect(isSportCode('Run')).toBe(false);
    expect(isSportCode('run&x=1')).toBe(false);
    expect(isSportCode('a'.repeat(33))).toBe(false);
    expect(isSportCode(null)).toBe(false);
  });
});

describe('keptSport', () => {
  const sports = [{ sport_code: 'run' }, { sport_code: 'yoga' }];

  it('keeps a sport the user has activities of, or not yet known', () => {
    expect(keptSport('run', sports)).toBe('run');
    expect(keptSport('ride', undefined)).toBe('ride');
  });

  it('lets go of a sport without activity, or not a sport code', () => {
    expect(keptSport('ride', sports)).toBeUndefined();
    expect(keptSport('Run', sports)).toBeUndefined();
    expect(keptSport(null, sports)).toBeUndefined();
  });
});

describe('isActivityId', () => {
  it('accepts a UUID and nothing else', () => {
    expect(isActivityId('00000000-0000-4000-8000-0000000000A1')).toBe(true);
    expect(isActivityId('new')).toBe(false);
    expect(isActivityId('00000000-0000-4000-8000-0000000000a1/x')).toBe(false);
    expect(isActivityId(undefined)).toBe(false);
  });
});

describe('sortSportsForEntry', () => {
  const names: Record<string, string> = { padel: 'Padel', archery: 'Tir à l’arc' };
  const name = (code: string) => names[code] ?? code;
  const codes = (list: string[]) =>
    sortSportsForEntry(
      list.map((code) => ({ code })),
      name,
      'fr',
    ).map(({ code }) => code);

  it("offers the mockups' order, whatever the catalogue's", () => {
    expect(
      codes([
        'yoga',
        'other',
        'climbing',
        'hike',
        'ride',
        'roller',
        'rowing',
        'run',
        'strength',
        'swim',
        'walk',
        'xc_ski',
      ]),
    ).toEqual([
      'run',
      'ride',
      'walk',
      'hike',
      'swim',
      'rowing',
      'roller',
      'xc_ski',
      'yoga',
      'climbing',
      'strength',
      'other',
    ]);
  });

  it('puts the sports it does not know after them, by name, "other" last', () => {
    expect(codes(['other', 'padel', 'run', 'archery'])).toEqual([
      'run',
      'padel',
      'archery',
      'other',
    ]);
  });
});

describe('holdsEntry', () => {
  const entry = { sport_code: 'run', started_at: '2026-11-20T12:30:00.000Z', duration_seconds: 60 };
  const recorded = { ...entry, started_at: '2026-11-20T12:30:00Z', distance_meters: null };

  it.each([
    [{}, true],
    [{ sport_code: 'ride' }, false],
    [{ sport_label: 'Padel' }, false],
    [{ started_at: '2026-11-20T12:31:00Z' }, false],
    [{ duration_seconds: 61 }, false],
    [{ distance_meters: 8200 }, false],
    [{ elevation_gain_meters: 85 }, false],
  ])('compares the activity recorded, changed by %o, with the entry', (change, same) => {
    expect(holdsEntry({ ...recorded, ...change }, entry)).toBe(same);
  });
});

describe('scoresToKeep', () => {
  const noValue = {
    time_seconds: null,
    rounds: null,
    reps: null,
    calories: null,
    load: null,
    height_distance_meters: null,
  };

  it('keeps nothing for an activity without scores', () => {
    expect(scoresToKeep([])).toEqual([]);
  });

  it('keeps every value of a score, and Scaled as Scaled', () => {
    const score = {
      part_id: 'part-1',
      rx: false,
      time_seconds: 540,
      rounds: 3,
      reps: 12,
      calories: 40,
      load: 60.5,
      height_distance_meters: 1.5,
    };
    expect(scoresToKeep([score])).toEqual([score]);
  });

  it('keeps a zero value and leaves out one not entered, so none is written as null', () => {
    const [kept] = scoresToKeep([{ part_id: 'part-1', rx: true, ...noValue, reps: 0 }]);
    expect(JSON.parse(JSON.stringify(kept))).toEqual({ part_id: 'part-1', rx: true, reps: 0 });
  });

  it('keeps one score per part, in the same order', () => {
    const kept = scoresToKeep([
      { part_id: 'part-2', rx: true, ...noValue, time_seconds: 300 },
      { part_id: 'part-1', rx: false, ...noValue, calories: 25 },
    ]);
    expect(kept.map((score) => score.part_id)).toEqual(['part-2', 'part-1']);
  });
});

describe('resultsToKeep', () => {
  it('keeps every value of a result, a zero too, and leaves out one not entered', () => {
    const kept = resultsToKeep([
      { wod_id: 'cindy', rx: false, time_seconds: null, rounds: 12, reps: 0 },
      { wod_id: 'grace', rx: true, time_seconds: 425, rounds: null, reps: null },
    ]);
    expect(JSON.parse(JSON.stringify(kept))).toEqual([
      { wod_id: 'cindy', rx: false, rounds: 12, reps: 0 },
      { wod_id: 'grace', rx: true, time_seconds: 425 },
    ]);
  });
});

describe('resultsToKeep: limits', () => {
  it('returns nothing for no result, and keeps a time of 0', () => {
    expect(resultsToKeep([])).toEqual([]);
    const [kept] = resultsToKeep([
      { wod_id: 'fran', rx: false, time_seconds: 0, rounds: null, reps: null },
    ]);
    expect(kept?.time_seconds).toBe(0);
  });
});

describe('crossfitChallengesAt', () => {
  it.each([
    ['2026-11-30T23:59:59Z', 0],
    ['2026-12-01T00:00:00Z', 1],
    ['2026-12-07T23:59:59Z', 1],
    ['2026-12-08T00:00:00Z', 0],
  ])('holds its first instant, not its end (%s)', (start, count) => {
    const window = { starts_at: '2026-12-01T00:00:00Z', ends_at: '2026-12-08T00:00:00Z' };
    const challenge = {
      my_status: 'active',
      reference_sport: 'crossfit',
    } as const;
    expect(crossfitChallengesAt([{ ...challenge, ...window }], new Date(start))).toHaveLength(
      count,
    );
  });
});

describe('weekAt', () => {
  it.each([
    ['2026-10-26T03:59:59Z', undefined],
    ['2026-10-26T04:00:00Z', 1],
    ['2026-11-02T04:59:59Z', 1],
    ['2026-11-02T05:00:00Z', 2],
    ['2026-11-09T05:00:00Z', undefined],
  ])(
    'finds the week that holds an instant, across a DST change in Toronto (%s)',
    (instant, number) => {
      const weeks = [
        { number: 1, starts_at: '2026-10-26T04:00:00Z', ends_at: '2026-11-02T05:00:00Z' },
        { number: 2, starts_at: '2026-11-02T05:00:00Z', ends_at: '2026-11-09T05:00:00Z' },
      ];
      expect(weekAt(weeks, new Date(instant))?.number).toBe(number);
    },
  );
});

describe('carriedWods', () => {
  const score = (challenge_id: string, wod_id: string) => ({ challenge_id, wod_id });
  it('keeps the WODs of the challenge, each once, with its first session', () => {
    const sessions = [
      { started_at: '2026-11-17T23:00:00Z', scores: [score('box', 'fran'), score('box', 'fran')] },
      {
        started_at: '2026-11-18T23:00:00Z',
        scores: [score('other', 'murph'), score('box', 'fran')],
      },
      { started_at: '2026-11-19T23:00:00Z' },
    ];
    expect([...carriedWods(sessions, 'box')]).toEqual([['fran', '2026-11-17T23:00:00Z']]);
  });

  it("reads a typed WOD's result as part scores, each WOD once", () => {
    const sessions = [
      { started_at: '2026-11-17T23:00:00Z', wod_results: [score('other', 'murph')] },
      {
        started_at: '2026-11-18T23:00:00Z',
        scores: [score('box', 'fran')],
        wod_results: [score('box', 'grace')],
      },
      { started_at: '2026-11-19T23:00:00Z', wod_results: [score('box', 'grace')] },
    ];
    expect([...carriedWods(sessions, 'box')]).toEqual([
      ['fran', '2026-11-18T23:00:00Z'],
      ['grace', '2026-11-18T23:00:00Z'],
    ]);
  });
});

describe('wodOfTheDay', () => {
  const score = (challenge_id: string, day: string) => ({ challenge_id, day });
  // Tuesday 18:05 in Montréal, already Wednesday 8:05 in Tokyo.
  const sessions = [
    { started_at: '2026-11-17T20:00:00Z', scores: [score('other', '2026-11-15')] },
    { started_at: '2026-11-17T23:05:00Z', scores: [score('box', '2026-11-16')] },
  ];
  const ofTheDay = (instant: string, timeZone: string, challengeId = 'box') =>
    wodOfTheDay(sessions, challengeId, new Date(instant), timeZone);

  it('finds the WOD of the challenge a session of that day carries, with its start', () => {
    const found = { day: '2026-11-16', startedAt: '2026-11-17T23:05:00Z' };
    expect(ofTheDay('2026-11-18T01:30:00Z', 'America/Toronto')).toEqual(found);
    expect(ofTheDay('2026-11-17T23:05:00Z', 'America/Toronto', 'other')?.day).toBe('2026-11-15');
  });

  it('reads the day in the time zone of the challenge, up to its midnights', () => {
    // Tuesday 0:00 and 23:59 in Montréal, then Wednesday.
    expect(ofTheDay('2026-11-17T05:00:00Z', 'America/Toronto')).toBeDefined();
    expect(ofTheDay('2026-11-18T04:59:00Z', 'America/Toronto')).toBeDefined();
    expect(ofTheDay('2026-11-18T05:00:00Z', 'America/Toronto')).toBeUndefined();
    // Wednesday 0:00 and 23:59 in Tokyo, after Tuesday 23:59.
    expect(ofTheDay('2026-11-17T14:59:00Z', 'Asia/Tokyo')).toBeUndefined();
    expect(ofTheDay('2026-11-17T15:00:00Z', 'Asia/Tokyo')).toBeDefined();
    expect(ofTheDay('2026-11-18T14:59:00Z', 'Asia/Tokyo')).toBeDefined();
  });

  it('finds none without a WOD of the challenge that day', () => {
    expect(ofTheDay('2026-11-17T23:30:00Z', 'UTC', 'gone')).toBeUndefined();
  });

  it("finds a typed WOD's result of that day as part scores", () => {
    const typed = [
      { started_at: '2026-11-16T23:05:00Z', wod_results: [score('box', '2026-11-15')] },
      { started_at: '2026-11-17T23:05:00Z', wod_results: [score('box', '2026-11-16')] },
    ];
    const at = (instant: string) => wodOfTheDay(typed, 'box', new Date(instant), 'America/Toronto');
    expect(at('2026-11-18T01:30:00Z')).toEqual({
      day: '2026-11-16',
      startedAt: '2026-11-17T23:05:00Z',
    });
    expect(wodOfTheDay(typed, 'other', new Date('2026-11-18T01:30:00Z'), 'UTC')).toBeUndefined();
  });
});
