import {
  canSeeParticipantActivities,
  challengeIdList,
  isChallengeId,
  isWodChangeable,
  isUserId,
  programWeeks,
  readProgramWeek,
  readWodDay,
  weekOfDay,
  wodDays,
  freeWodDays,
  freeWodDaysOfWeek,
  challengeActions,
  shownFactors,
} from './challenge';

describe('isChallengeId', () => {
  it('accepts a UUID', () => {
    expect(isChallengeId('00000000-0000-4000-8000-000000000001')).toBe(true);
    expect(isChallengeId('6F1C2A8E-3B5D-4E7F-9A0B-1C2D3E4F5A6B')).toBe(true);
  });

  it('refuses anything else', () => {
    expect(isChallengeId(undefined)).toBe(false);
    expect(isChallengeId('')).toBe(false);
    expect(isChallengeId('new')).toBe(false);
    expect(isChallengeId('00000000-0000-4000-8000-00000000000')).toBe(false);
    expect(isChallengeId('00000000-0000-4000-8000-000000000001/../x')).toBe(false);
  });
});

describe('challengeIdList', () => {
  const first = '00000000-0000-4000-8000-000000000001';
  const second = '00000000-0000-4000-8000-000000000002';

  it('keeps each valid id once, in order', () => {
    expect(challengeIdList(`${first}, ${second},${first}`)).toEqual([first, second]);
  });

  it('drops what is not an id', () => {
    expect(challengeIdList(`..,${first},,/admin`)).toEqual([first]);
    expect(challengeIdList(undefined)).toEqual([]);
  });
});

describe('isUserId', () => {
  it('accepts a UUID and refuses anything else', () => {
    expect(isUserId('10000000-0000-4000-8000-000000000001')).toBe(true);
    expect(isUserId(undefined)).toBe(false);
    expect(isUserId('me')).toBe(false);
    expect(isUserId('10000000-0000-4000-8000-000000000001/../x')).toBe(false);
  });
});

describe('canSeeParticipantActivities', () => {
  it('lets the creators and the participants in, abandoned ones included', () => {
    expect(canSeeParticipantActivities('creator')).toBe(true);
    expect(canSeeParticipantActivities('participant')).toBe(true);
    expect(canSeeParticipantActivities('abandoned')).toBe(true);
  });

  it('keeps the others out', () => {
    expect(canSeeParticipantActivities('invited')).toBe(false);
    expect(canSeeParticipantActivities('outsider')).toBe(false);
  });
});

describe('programWeeks', () => {
  const weeks = [1, 2, 3].map((number) => ({ number }));

  it.each([
    ['participant', 'ongoing', 2, [1, 2]],
    ['abandoned', 'ongoing', 2, [1, 2]],
    ['creator', 'ongoing', 2, [1, 2, 3]],
    ['participant', 'finished', null, [1, 2, 3]],
    ['participant', 'upcoming', null, []],
    ['creator', 'upcoming', null, [1, 2, 3]],
  ] as const)(
    'gives a %s, %s in week %s, the weeks %o',
    (my_role, status, current_week, expected) => {
      const given = programWeeks({ my_role, status, current_week, weeks });
      expect(given.map(({ number }) => number)).toEqual(expected);
    },
  );
});

describe('readWodDay', () => {
  it('reads the day of the WOD changed or added, a real calendar day only', () => {
    expect(readWodDay({ changedWod: '2026-11-02' }, 'changedWod')).toBe('2026-11-02');
    expect(readWodDay({ changedWod: '2028-02-29', week: 2 }, 'changedWod')).toBe('2028-02-29');
    expect(readWodDay({ addedWod: '2026-11-03' }, 'addedWod')).toBe('2026-11-03');
    // Each reads its own key only.
    expect(readWodDay({ addedWod: '2026-11-03' }, 'changedWod')).toBeUndefined();
    expect(readWodDay({ changedWod: '2026-11-02' }, 'addedWod')).toBeUndefined();
    const states = [null, undefined, '2026-11-02', [], {}, { week: 2 }, { changedWod: 2 }];
    const days = [
      null,
      '',
      '2026-1-2',
      '2026-11-02T00:00',
      ' 2026-11-02',
      '2026-02-30',
      '2027-02-29',
    ];
    for (const state of [...states, ...days.map((changedWod) => ({ changedWod }))]) {
      expect(readWodDay(state, 'changedWod')).toBeUndefined();
    }
    for (const addedWod of days) expect(readWodDay({ addedWod }, 'addedWod')).toBeUndefined();
  });
});

describe('readProgramWeek', () => {
  it('reads a week of the history entry, nothing else', () => {
    expect(readProgramWeek({ week: 2 })).toBe(2);
    for (const state of [null, undefined, 'week', {}, { week: '2' }, { week: undefined }]) {
      expect(readProgramWeek(state)).toBeUndefined();
    }
  });
});

describe('weekOfDay', () => {
  it('finds the week by the calendar days of the challenge, clock change included', () => {
    const challenge = {
      timezone: 'America/Montreal',
      weeks: [
        { number: 1, starts_at: '2026-10-26T04:00:00Z', ends_at: '2026-11-02T05:00:00Z' },
        { number: 2, starts_at: '2026-11-02T05:00:00Z', ends_at: '2026-11-09T05:00:00Z' },
      ],
    };
    expect(weekOfDay(challenge, '2026-10-26')).toBe(1);
    expect(weekOfDay(challenge, '2026-11-01')).toBe(1);
    expect(weekOfDay(challenge, '2026-11-02')).toBe(2);
    expect(weekOfDay(challenge, '2026-11-09')).toBeUndefined();
  });
});

describe('isWodChangeable', () => {
  // Week 1 from Monday October 26, week 2 (the last) from November 2, in
  // Montréal; each locks at 7 a.m. on the Monday after it.
  const challenge = {
    timezone: 'America/Montreal',
    weeks: [
      {
        number: 1,
        starts_at: '2026-10-26T04:00:00Z',
        ends_at: '2026-11-02T05:00:00Z',
        locks_at: '2026-11-02T12:00:00Z',
      },
      {
        number: 2,
        starts_at: '2026-11-02T05:00:00Z',
        ends_at: '2026-11-09T05:00:00Z',
        locks_at: '2026-11-09T12:00:00Z',
      },
    ],
  };
  const wod = (day: string, ...editable: boolean[]) => ({
    day,
    parts: editable.map((value) => ({ editable: value })),
  });

  it('follows the server while every part is editable', () => {
    const late = new Date('2026-11-20T12:00:00Z');
    expect(isWodChangeable(wod('2026-10-26', true), challenge, late)).toBe(true);
    expect(isWodChangeable(wod('2026-10-26', true, true), challenge, late)).toBe(true);
  });

  it('keeps a scored WOD changeable until its week locks', () => {
    // Monday 0:30 in Montréal: week 1 is over but not locked yet.
    const afterMidnight = new Date('2026-11-02T05:30:00Z');
    expect(isWodChangeable(wod('2026-11-01', true, false), challenge, afterMidnight)).toBe(true);
    expect(isWodChangeable(wod('2026-11-02', false), challenge, afterMidnight)).toBe(true);
    // Monday 7:01: week 1 locked.
    const afterLock = new Date('2026-11-02T12:01:00Z');
    expect(isWodChangeable(wod('2026-11-01', false), challenge, afterLock)).toBe(false);
    expect(isWodChangeable(wod('2026-11-02', false), challenge, afterLock)).toBe(true);
    // Day outside every week: nothing to compare, so not changeable.
    expect(isWodChangeable(wod('2026-10-25', false), challenge, afterMidnight)).toBe(false);
  });

  it('keeps a scored WOD of the last week changeable until 7 a.m. after the challenge', () => {
    const over = new Date('2026-11-09T11:59:00Z');
    expect(isWodChangeable(wod('2026-11-08', false), challenge, over)).toBe(true);
    const locked = new Date('2026-11-09T12:00:00Z');
    expect(isWodChangeable(wod('2026-11-08', false), challenge, locked)).toBe(false);
  });

  it('locks a scored WOD at the exact locks_at instant, and ignores days after the last week', () => {
    const exactLock = new Date('2026-11-02T12:00:00Z');
    const justBefore = new Date('2026-11-02T11:59:59.999Z');
    // 2026-11-01 is the day the clocks go back in Montréal, still in week 1.
    expect(isWodChangeable(wod('2026-11-01', false), challenge, justBefore)).toBe(true);
    expect(isWodChangeable(wod('2026-11-01', false), challenge, exactLock)).toBe(false);
    expect(isWodChangeable(wod('2026-11-09', false), challenge, justBefore)).toBe(false);
  });
});

describe('wodDays', () => {
  // Montréal, Monday October 26 to Sunday November 8: the clocks change on November 1.
  const challenge = {
    timezone: 'America/Montreal',
    weeks: [
      { starts_at: '2026-10-26T04:00:00Z', ends_at: '2026-11-02T05:00:00Z' },
      { starts_at: '2026-11-02T05:00:00Z', ends_at: '2026-11-09T05:00:00Z' },
    ],
  };
  const daysAt = (now: string, ...taken: string[]) =>
    wodDays(
      challenge,
      taken.map((day) => ({ day })),
      new Date(now),
    );

  it('gives every day before the start, each once', () => {
    const days = daysAt('2026-10-01T12:00:00Z');
    expect(days).toHaveLength(14);
    expect(new Set(days).size).toBe(14);
  });

  it('keeps today, in the zone of the challenge, and drops the past and taken days', () => {
    // Still Friday November 6 in Montréal.
    expect(daysAt('2026-11-07T04:59:00Z', '2026-11-07')).toEqual(['2026-11-06', '2026-11-08']);
    expect(daysAt('2026-11-07T05:00:00Z')).toEqual(['2026-11-07', '2026-11-08']);
    expect(daysAt('2026-11-09T04:59:00Z')).toEqual(['2026-11-08']); // last minute
  });

  it('gives none once finished', () => {
    expect(daysAt('2026-11-09T05:00:00Z')).toEqual([]);
  });
});

describe('freeWodDays', () => {
  // Montréal, Monday October 26 to Sunday November 8: the clocks change on November 1.
  const challenge = {
    timezone: 'America/Montreal',
    weeks: [
      { starts_at: '2026-10-26T04:00:00Z', ends_at: '2026-11-02T05:00:00Z' },
      { starts_at: '2026-11-02T05:00:00Z', ends_at: '2026-11-09T05:00:00Z' },
    ],
  };

  it('gives an admin every day without a WOD, past ones included', () => {
    const days = freeWodDays(challenge, [{ day: '2026-10-26' }, { day: '2026-11-08' }]);
    expect(days).toHaveLength(12);
    expect([days[0], days.at(-1)]).toEqual(['2026-10-27', '2026-11-07']);
  });

  it('gives the 14 days once each, the day of the clock change included', () => {
    const days = freeWodDays(challenge, []);
    expect(new Set(days).size).toBe(14);
    expect(days).toContain('2026-11-01');
  });

  it('ignores a WOD on a day outside the weeks', () => {
    expect(freeWodDays(challenge, [{ day: '2026-10-25' }, { day: '2026-11-09' }])).toHaveLength(14);
  });

  it('gives none when every day has a WOD, or without weeks', () => {
    const everyDay = freeWodDays(challenge, []).map((day) => ({ day }));
    expect(freeWodDays(challenge, everyDay)).toEqual([]);
    expect(freeWodDays({ ...challenge, weeks: [] }, [])).toEqual([]);
  });
});

describe('freeWodDaysOfWeek', () => {
  // Montréal, Monday October 26 to Sunday November 8: the clocks change on November 1.
  const challenge = {
    timezone: 'America/Montreal',
    weeks: [
      { starts_at: '2026-10-26T04:00:00Z', ends_at: '2026-11-02T05:00:00Z' },
      { starts_at: '2026-11-02T05:00:00Z', ends_at: '2026-11-09T05:00:00Z' },
    ],
  };

  it('gives the free days of the week of the day, past ones included', () => {
    // November 1, the day of the clock change, ends the first week.
    expect(freeWodDaysOfWeek(challenge, [{ day: '2026-10-28' }], '2026-11-01')).toEqual([
      '2026-10-26',
      '2026-10-27',
      '2026-10-29',
      '2026-10-30',
      '2026-10-31',
      '2026-11-01',
    ]);
    expect(freeWodDaysOfWeek(challenge, [], '2026-11-02')).toHaveLength(7);
    expect(freeWodDaysOfWeek(challenge, [], '2026-11-02')[6]).toBe('2026-11-08');
  });

  it('ignores the WODs of the other weeks, and the first day of a week belongs to that week', () => {
    const oneWodPerWeek = [{ day: '2026-10-27' }, { day: '2026-11-03' }];
    // Monday November 2 is the first day of week 2, not the last of week 1.
    const days = freeWodDaysOfWeek(challenge, [{ day: '2026-10-27' }], '2026-11-02');
    expect(days).toEqual(
      ['02', '03', '04', '05', '06', '07', '08'].map((date) => `2026-11-${date}`),
    );
    expect(freeWodDaysOfWeek(challenge, oneWodPerWeek, '2026-10-26')).toHaveLength(6);
  });

  it('gives the 7 days of a week with the spring clock change, in the zone of the challenge', () => {
    // Montréal: the clocks change on Sunday March 8, 2026.
    const spring = {
      timezone: 'America/Montreal',
      weeks: [{ starts_at: '2026-03-02T05:00:00Z', ends_at: '2026-03-09T04:00:00Z' }],
    };
    const days = freeWodDaysOfWeek(spring, [], '2026-03-08');
    expect([days.length, days[0], days[6]]).toEqual([7, '2026-03-02', '2026-03-08']);
  });

  it('gives none for a day out of the challenge', () => {
    expect(freeWodDaysOfWeek(challenge, [], '2026-11-09')).toEqual([]);
  });
});

describe('challengeActions', () => {
  it.each([
    [{ my_role: 'creator', my_status: 'active', status: 'ongoing' }, ['edit', 'delete', 'abandon']],
    [{ my_role: 'creator', my_status: 'abandoned', status: 'ongoing' }, ['edit', 'delete']],
    [{ my_role: 'creator', my_status: null, status: 'upcoming' }, ['edit', 'delete']],
    [{ my_role: 'creator', my_status: 'active', status: 'finished' }, ['edit', 'delete']],
    [{ my_role: 'participant', my_status: 'active', status: 'upcoming' }, ['abandon']],
    [{ my_role: 'participant', my_status: 'active', status: 'finished' }, []],
    [{ my_role: 'abandoned', my_status: 'abandoned', status: 'ongoing' }, []],
    [{ my_role: 'outsider', my_status: null, status: 'ongoing' }, []],
  ] as const)('gives %o the actions %o', (challenge, actions) => {
    expect(challengeActions(challenge)).toEqual(actions);
  });
});

describe('shownFactors', () => {
  const distance = { type: 'cumulative_distance', params: { factors: { run: 1, ride: 0.3 } } };
  const points = (criteria: string[]) => ({
    type: 'points',
    params: { criteria, factors: { run: 1, walk: 0.5 } },
  });

  it('gives the factors of the total distance first', () => {
    expect(shownFactors([points(['longest_distance']), distance])).toEqual({ run: 1, ride: 0.3 });
  });

  it('gives those of the points when a criterion uses the distance', () => {
    expect(shownFactors([points(['longest_distance'])])).toEqual({ run: 1, walk: 0.5 });
  });

  it('gives none otherwise', () => {
    expect(shownFactors([points(['session_count'])])).toBeUndefined();
    expect(shownFactors([{ type: 'cumulative_time', params: {} }])).toBeUndefined();
  });
});
