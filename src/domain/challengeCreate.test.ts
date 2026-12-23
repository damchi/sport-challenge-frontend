import {
  cappedSports,
  changedCreationWods,
  challengeCreateRequest,
  formFieldOf,
  refusedWodFields,
  referenceHasDistance,
  referenceSports,
  sortSportsByName,
  weekRanges,
  weightedSports,
  withoutDistanceChoices,
  wodOutOfChallenge,
} from './challengeCreate';

const SPORTS = [
  { code: 'ride', distance_mode: 'required' as const },
  { code: 'rowing', distance_mode: 'required' as const },
  { code: 'run', distance_mode: 'required' as const },
  { code: 'swim', distance_mode: 'required' as const },
  { code: 'yoga', distance_mode: 'none' as const },
  { code: 'other', distance_mode: 'optional' as const },
];

const VALUES = {
  title: 'Défi de printemps',
  description: '',
  visibility: 'public' as const,
  members_can_invite: true,
  weeks: 6,
  start_date: '2026-10-05',
  timezone: 'America/Toronto',
  reference_sport: 'run',
  cumulative_distance: true,
  elimination: true,
  elimination_step_km: 2.5,
  points: false,
  points_criteria: [],
  points_podium: undefined,
  points_min_session_minutes: 20,
  cumulative_elevation: false,
};

describe('referenceSports', () => {
  it('keeps the sports whose distance is required or none, never "other" nor CrossFit', () => {
    const crossfit = { code: 'crossfit', distance_mode: 'none' as const };
    expect(referenceSports([...SPORTS, crossfit]).map(({ code }) => code)).toEqual([
      'ride',
      'rowing',
      'run',
      'swim',
      'yoga',
    ]);
  });

  it('keeps the reference a challenge already has, CrossFit included', () => {
    const crossfit = { code: 'crossfit', distance_mode: 'none' as const };
    expect(referenceSports([...SPORTS, crossfit], 'crossfit').map(({ code }) => code)).toContain(
      'crossfit',
    );
  });
});

describe('referenceHasDistance', () => {
  it('tells a sport without distance, an unknown code counting as one with', () => {
    expect(referenceHasDistance(SPORTS, 'yoga')).toBe(false);
    expect(referenceHasDistance(SPORTS, 'ride')).toBe(true);
    expect(referenceHasDistance([], 'run')).toBe(true);
  });
});

describe('cappedSports', () => {
  const catalogue = [
    { code: 'walk', max_pace_seconds_per_km: 900 },
    { code: 'run', max_pace_seconds_per_km: null },
    { code: 'hike', max_pace_seconds_per_km: null },
  ];

  it('gives the capped sports in a challenge of another sport', () => {
    expect(cappedSports(catalogue, 'run')).toEqual([
      { code: 'walk', max_pace_seconds_per_km: 900 },
    ]);
    expect(cappedSports(catalogue, 'hike')).toEqual([
      { code: 'walk', max_pace_seconds_per_km: 900 },
    ]);
  });

  it('gives none for an empty catalogue or when no sport is capped', () => {
    expect(cappedSports([], 'run')).toEqual([]);
    expect(cappedSports([{ code: 'run', max_pace_seconds_per_km: null }], 'run')).toEqual([]);
  });

  it('keeps the caps when the reference sport is not in the catalogue', () => {
    expect(cappedSports(catalogue, 'swim')).toEqual([
      { code: 'walk', max_pace_seconds_per_km: 900 },
    ]);
  });

  it('gives none in a challenge whose reference sport is capped', () => {
    expect(cappedSports(catalogue, 'walk')).toEqual([]);
  });
});

describe('weightedSports', () => {
  const catalogue = [
    { code: 'ride', distance_factor: 0.3 },
    { code: 'run', distance_factor: 1 },
    { code: 'yoga', distance_factor: 1 },
  ];

  it('gives the sports whose km count for less, in a challenge of another sport', () => {
    expect(weightedSports(catalogue, 'run')).toEqual([{ code: 'ride', distance_factor: 0.3 }]);
    expect(weightedSports(catalogue, 'yoga')).toEqual([{ code: 'ride', distance_factor: 0.3 }]);
  });

  it('gives none in a challenge whose reference sport is weighted', () => {
    expect(weightedSports(catalogue, 'ride')).toEqual([]);
  });

  it('gives none for an empty catalogue', () => {
    expect(weightedSports([], 'run')).toEqual([]);
  });

  it('keeps the weighted sports when the reference sport is not in the catalogue', () => {
    expect(weightedSports(catalogue, 'crossfit')).toEqual([{ code: 'ride', distance_factor: 0.3 }]);
  });

  it('gives every weighted sport, and none if the reference is one of them', () => {
    const several = [...catalogue, { code: 'swim', distance_factor: 2 }];
    expect(weightedSports(several, 'run').map((sport) => sport.code)).toEqual(['ride', 'swim']);
    expect(weightedSports(several, 'swim')).toEqual([]);
  });
});

describe('withoutDistanceChoices', () => {
  it.each([
    [['longest_duration', 'longest_distance', 'session_count', 'fastest_run'], true],
    [['longest_distance', 'weekly_elevation'], false],
  ])('unchecks the choices that need a distance, the points once left empty', (criteria, on) => {
    expect(withoutDistanceChoices({ points: true, points_criteria: criteria })).toEqual({
      cumulative_distance: false,
      elimination: false,
      cumulative_elevation: false,
      points: on,
      points_criteria: on ? ['longest_duration', 'session_count'] : [],
    });
  });
});

describe('sortSportsByName', () => {
  it('sorts by name in the language, the other sport last', () => {
    const names: Record<string, string> = {
      ride: 'Vélo',
      swim: 'Natation',
      other: 'Autre',
      xc_ski: 'Ski de fond',
      hike: 'Écrins',
    };
    const sorted = sortSportsByName(
      ['ride', 'other', 'swim', 'xc_ski', 'hike'].map((code) => ({ code })),
      (code) => names[code] ?? code,
      'fr',
    );
    // "É" sorts with "E", before "N", in French.
    expect(sorted.map(({ code }) => code)).toEqual(['hike', 'swim', 'xc_ski', 'ride', 'other']);
  });
});

describe('weekRanges', () => {
  it('joins the weeks in a row, apart or not', () => {
    expect(weekRanges([])).toEqual([]);
    expect(weekRanges([3])).toEqual([[3, 3]]);
    expect(weekRanges([1, 3, 4, 5, 7])).toEqual([
      [1, 1],
      [3, 5],
      [7, 7],
    ]);
  });
});

describe('refusedWodFields', () => {
  it('gives the fields of each WOD refused, by its place, the others left out', () => {
    expect(
      refusedWodFields(['title', 'wods.1.duration_seconds', 'wods.0.day', 'wods.1.title', 'wods']),
    ).toEqual(
      new Map([
        [1, ['duration_seconds', 'title']],
        [0, ['day']],
      ]),
    );
    expect(refusedWodFields([''])).toEqual(new Map());
  });

  it('keeps the whole field after the place, dots included', () => {
    expect(refusedWodFields(['wods.2.parts.0.title'])).toEqual(new Map([[2, ['parts.0.title']]]));
  });

  it('reads a place of several digits as one number (the 50th WOD is place 49)', () => {
    expect(refusedWodFields(['wods.49.title', 'wods.10.day'])).toEqual(
      new Map([
        [49, ['title']],
        [10, ['day']],
      ]),
    );
  });

  it('leaves out malformed names: no field, non-numeric place, prefix only', () => {
    expect(
      refusedWodFields(['wods.1', 'wods.1.', 'wods.x.title', 'wods..title', 'xwods.1.title']),
    ).toEqual(new Map());
  });
});

describe('wodOutOfChallenge', () => {
  const wod = (rank: number) => ({
    rank,
    wod: { format: 'for_time' as const, title: 'Fran', parts: [] },
  });

  it('keeps a WOD within the weeks, from today on', () => {
    expect(wodOutOfChallenge(wod(0), '2026-11-23', 2, '2026-11-23')).toBe(false);
    expect(wodOutOfChallenge(wod(13), '2026-11-23', 2, '2026-11-23')).toBe(false);
  });

  it('leaves out a WOD past the last week, back in once the weeks are back', () => {
    expect(wodOutOfChallenge(wod(14), '2026-11-23', 2, '2026-11-23')).toBe(true);
    expect(wodOutOfChallenge(wod(14), '2026-11-23', 3, '2026-11-23')).toBe(false);
  });

  it('leaves out a WOD whose day passed', () => {
    expect(wodOutOfChallenge(wod(0), '2026-11-23', 2, '2026-11-24')).toBe(true);
    expect(wodOutOfChallenge(wod(1), '2026-11-23', 2, '2026-11-24')).toBe(false);
  });

  it('moves a WOD with the first day, by calendar days across a time change', () => {
    // 2026-11-01: end of summer time in America/Toronto, within the week moved to.
    expect(wodOutOfChallenge(wod(6), '2026-10-26', 1, '2026-11-01')).toBe(false);
    expect(wodOutOfChallenge(wod(6), '2026-10-19', 1, '2026-11-01')).toBe(true);
  });

  it('keeps the last day of a 1-week challenge and leaves out the day after', () => {
    expect(wodOutOfChallenge(wod(6), '2026-11-23', 1, '2026-11-23')).toBe(false);
    expect(wodOutOfChallenge(wod(7), '2026-11-23', 1, '2026-11-23')).toBe(true);
  });

  it('leaves out a WOD on its last day once that day passed', () => {
    expect(wodOutOfChallenge(wod(6), '2026-11-23', 1, '2026-11-29')).toBe(false);
    expect(wodOutOfChallenge(wod(6), '2026-11-23', 1, '2026-11-30')).toBe(true);
  });

  it('counts calendar days across the spring time change', () => {
    // 2027-03-14: start of summer time in America/Toronto (a 23-hour day).
    expect(wodOutOfChallenge(wod(1), '2027-03-13', 1, '2027-03-14')).toBe(false);
    expect(wodOutOfChallenge(wod(1), '2027-03-13', 1, '2027-03-15')).toBe(true);
    expect(wodOutOfChallenge(wod(2), '2027-03-13', 1, '2027-03-15')).toBe(false);
  });
});

describe('changedCreationWods', () => {
  const wod = (title: string) => ({ format: 'for_time' as const, title, parts: [] });
  const wods = [
    { rank: 0, wod: wod('Fran') },
    { rank: 0, wod: wod('Cindy') },
    { rank: 1, wod: wod('Grace') },
  ];

  it('keeps a WOD changed on its day in its place', () => {
    expect(changedCreationWods(wods, 0, { rank: 0, wod: wod('Fran 2') })).toEqual([
      { rank: 0, wod: wod('Fran 2') },
      wods[1],
      wods[2],
    ]);
  });

  it('puts a WOD moved to another day last of that day', () => {
    expect(changedCreationWods(wods, 0, { rank: 1, wod: wod('Fran') })).toEqual([
      wods[1],
      wods[2],
      { rank: 1, wod: wod('Fran') },
    ]);
  });

  it('puts a WOD moved to an earlier day last of that day, the original place left', () => {
    expect(changedCreationWods(wods, 2, { rank: 0, wod: wod('Grace') })).toEqual([
      wods[0],
      wods[1],
      { rank: 0, wod: wod('Grace') },
    ]);
  });
});

describe('challengeCreateRequest', () => {
  const BASE = {
    title: 'Défi de printemps',
    description: '',
    visibility: 'public',
    members_can_invite: true,
    timezone: 'America/Toronto',
    start_date: '2026-10-05',
    weeks: 6,
    reference_sport: 'run',
  };

  it('sends the chosen categories, X in meters', () => {
    expect(challengeCreateRequest(VALUES, SPORTS)).toEqual({
      ...BASE,
      categories: { cumulative_distance: {}, elimination: { step_meters: 2500 } },
    });
  });

  it('sends the cumulative time alone', () => {
    expect(
      challengeCreateRequest({ ...VALUES, cumulative_distance: false, elimination: false }, SPORTS),
    ).toEqual(BASE);
  });

  it('sends the elimination alone, in the reference sport', () => {
    expect(
      challengeCreateRequest(
        { ...VALUES, reference_sport: 'ride', cumulative_distance: false },
        SPORTS,
      ),
    ).toEqual({
      ...BASE,
      reference_sport: 'ride',
      categories: { elimination: { step_meters: 2500 } },
    });
  });

  it('sends no elimination under a sport without distance', () => {
    expect(
      challengeCreateRequest(
        { ...VALUES, reference_sport: 'yoga', cumulative_distance: false },
        SPORTS,
      ),
    ).toEqual({ ...BASE, reference_sport: 'yoga' });
  });

  it('sends the points, the minimum session with the number of sessions', () => {
    expect(
      challengeCreateRequest(
        {
          ...VALUES,
          cumulative_distance: false,
          elimination: false,
          points: true,
          points_criteria: ['session_count', 'longest_duration'],
          points_podium: '10',
          points_min_session_minutes: 45,
        },
        SPORTS,
      ),
    ).toEqual({
      ...BASE,
      categories: {
        points: {
          criteria: ['session_count', 'longest_duration'],
          podium: 10,
          min_session_minutes: 45,
        },
      },
    });
  });

  it('sends the default minimum session without the number of sessions', () => {
    expect(
      challengeCreateRequest(
        {
          ...VALUES,
          points: true,
          points_criteria: ['longest_duration'],
          points_podium: '5',
          points_min_session_minutes: Number.NaN,
        },
        SPORTS,
      ).categories?.points,
    ).toEqual({ criteria: ['longest_duration'], podium: 5, min_session_minutes: 20 });
  });

  it('sends the longest session by distance alone, every km counting as one', () => {
    const values = {
      ...VALUES,
      cumulative_distance: false,
      elimination: false,
      points: true,
      points_criteria: ['longest_distance' as const],
      points_podium: '5' as const,
    };
    expect(challengeCreateRequest(values, SPORTS)).toEqual({
      ...BASE,
      categories: {
        points: { criteria: ['longest_distance'], podium: 5, min_session_minutes: 20 },
      },
    });
  });

  it('sends the total elevation gain without settings', () => {
    expect(
      challengeCreateRequest(
        { ...VALUES, cumulative_distance: false, elimination: false, cumulative_elevation: true },
        SPORTS,
      ),
    ).toEqual({ ...BASE, categories: { cumulative_elevation: {} } });
  });

  it('sends the total distance and the elevation gain beside it', () => {
    expect(
      challengeCreateRequest({ ...VALUES, elimination: false, cumulative_elevation: true }, SPORTS),
    ).toEqual({
      ...BASE,
      categories: { cumulative_distance: {}, cumulative_elevation: {} },
    });
  });

  it('sends the elimination of a one-week challenge', () => {
    const { categories } = challengeCreateRequest({ ...VALUES, weeks: 1 }, SPORTS);
    expect(categories?.elimination).toEqual({ step_meters: 2500 });
  });

  it('sends no elimination in a one-week challenge under a sport without distance', () => {
    const { categories } = challengeCreateRequest(
      { ...VALUES, weeks: 1, reference_sport: 'yoga', cumulative_distance: false },
      SPORTS,
    );
    expect(categories?.elimination).toBeUndefined();
  });

  it('sends no elimination in a one-week challenge when unchecked', () => {
    const { categories } = challengeCreateRequest(
      { ...VALUES, weeks: 1, elimination: false },
      SPORTS,
    );
    expect(categories).not.toHaveProperty('elimination');
  });

  it('rounds X to the meter', () => {
    expect(
      challengeCreateRequest({ ...VALUES, elimination_step_km: 0.1 + 0.2 }, SPORTS).categories
        ?.elimination?.step_meters,
    ).toBe(300);
  });

  describe('wods', () => {
    const CROSSFIT_VALUES = { ...VALUES, reference_sport: 'crossfit' };
    const amrap = { format: 'amrap' as const, duration_seconds: 720, title: 'Cindy', parts: [] };
    const forTime = { format: 'for_time' as const, parts: [] };

    it('sends none without a WOD', () => {
      expect(challengeCreateRequest(CROSSFIT_VALUES, SPORTS, [])).not.toHaveProperty('wods');
    });

    it('dates each WOD by the rank of its day, in the order added', () => {
      expect(
        challengeCreateRequest(CROSSFIT_VALUES, SPORTS, [
          { rank: 7, wod: amrap },
          { rank: 0, wod: forTime },
          { rank: 7, wod: forTime },
        ]).wods,
      ).toEqual([
        { ...amrap, day: '2026-10-12' },
        { ...forTime, day: '2026-10-05' },
        { ...forTime, day: '2026-10-12' },
      ]);
    });

    it.each([
      ['crosses the November time change', '2026-10-05', 28, '2026-11-02'],
      ['crosses the March time change', '2026-03-02', 13, '2026-03-15'],
      ['is the last day of a challenge over a new year', '2026-12-28', 13, '2027-01-10'],
    ])('rank %s', (_name, start_date, rank, day) => {
      expect(
        challengeCreateRequest({ ...CROSSFIT_VALUES, start_date }, SPORTS, [{ rank, wod: amrap }])
          .wods,
      ).toEqual([{ ...amrap, day }]);
    });

    it('sends none under another reference sport', () => {
      expect(challengeCreateRequest(VALUES, SPORTS, [{ rank: 0, wod: amrap }])).not.toHaveProperty(
        'wods',
      );
    });
  });
});

describe('formFieldOf', () => {
  it.each([
    ['title', 'title'],
    ['start_date', 'start_date'],
    ['categories.elimination.step_meters', 'elimination_step_km'],
    ['reference_sport', 'reference_sport'],
    ['categories.points.criteria', 'points_criteria'],
    ['categories.points.podium', 'points_podium'],
    ['categories.points.min_session_minutes', 'points_min_session_minutes'],
    ['categories.cumulative_elevation', 'cumulative_elevation'],
    ['categories.cumulative_distance', 'cumulative_distance'],
    ['categories.elimination', 'elimination'],
    ['categories', undefined],
  ])('maps %s to %s', (server, form) => {
    expect(formFieldOf(server)).toBe(form);
  });
});
