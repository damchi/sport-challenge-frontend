import {
  canAddActivity,
  canManageParticipant,
  canSeeParticipantActivities,
  challengeIdList,
  hasProgram,
  isChallengeId,
  isChallengeScope,
  isUserId,
  linksToParticipantActivities,
  programWeeks,
  readProgramWeek,
  readWodName,
  weekOfDay,
  weekToValidate,
  wodDays,
  everyWodDay,
  challengeActions,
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

describe('isChallengeScope', () => {
  it.each([
    ['mine', true],
    ['public', true],
    ['finished', false],
    ['', false],
    [undefined, false],
  ])('says whether %j is one: %s', (value, expected) => {
    expect(isChallengeScope(value)).toBe(expected);
  });
});

describe('hasProgram', () => {
  it.each([
    ['crossfit', 'creator', true],
    ['crossfit', 'participant', true],
    ['crossfit', 'abandoned', true],
    ['crossfit', 'invited', false],
    ['crossfit', 'outsider', false],
    ['run', 'creator', false],
  ] as const)('of a %s challenge, for its %s: %s', (reference_sport, my_role, expected) => {
    expect(hasProgram({ reference_sport, my_role })).toBe(expected);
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

describe('readWodName', () => {
  it('reads the name of the WOD changed or added, a short text only', () => {
    expect(readWodName({ changedWod: 'Fran' }, 'changedWod')).toBe('Fran');
    expect(readWodName({ changedWod: 'Fran', week: 2 }, 'changedWod')).toBe('Fran');
    expect(readWodName({ changedWod: 'x'.repeat(200) }, 'changedWod')).toHaveLength(200);
    expect(readWodName({ addedWod: 'For Time du mardi 3 nov.' }, 'addedWod')).toBe(
      'For Time du mardi 3 nov.',
    );
    // Each reads its own key only.
    expect(readWodName({ addedWod: 'Fran' }, 'changedWod')).toBeUndefined();
    expect(readWodName({ changedWod: 'Fran' }, 'addedWod')).toBeUndefined();
    const states = [null, undefined, 'Fran', [], {}, { week: 2 }, { changedWod: 2 }];
    const names = [null, '', 'x'.repeat(201)];
    for (const state of [...states, ...names.map((changedWod) => ({ changedWod }))]) {
      expect(readWodName(state, 'changedWod')).toBeUndefined();
    }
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

describe('weekToValidate', () => {
  // Tuesday 27 October in Montréal; its week locks on Monday at 7 am.
  const week = {
    starts_at: '2026-10-26T04:00:00Z',
    ends_at: '2026-11-02T05:00:00Z',
    locks_at: '2026-11-02T12:00:00Z',
  };
  const challenge = { my_status: 'active', weeks: [week], timezone: 'America/Montreal' };
  const wod = { day: '2026-10-27', my_result_activity_id: null };

  it.each([
    ['before its week', '2026-10-26T03:59:59Z', undefined],
    ['from the start of its week, before its day', '2026-10-26T04:00:00Z', week],
    ['once its week is over, not locked', '2026-11-02T11:59:59Z', week],
    ['from the lock', '2026-11-02T12:00:00Z', undefined],
  ])('%s', (_when, now, expected) => {
    expect(weekToValidate(challenge, wod, new Date(now))).toBe(expected);
  });

  it('refuses a reader not taking part, a WOD already entered, a day of no week', () => {
    const now = new Date('2026-10-28T12:00:00Z');
    for (const my_status of ['abandoned', null]) {
      expect(weekToValidate({ ...challenge, my_status }, wod, now)).toBeUndefined();
    }
    expect(weekToValidate(challenge, { ...wod, my_result_activity_id: 'a1' }, now)).toBeUndefined();
    expect(weekToValidate(challenge, { ...wod, day: '2026-11-02' }, now)).toBeUndefined();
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
  const daysAt = (now: string) => wodDays(challenge, new Date(now));

  it('gives every day before the start, each once', () => {
    const days = daysAt('2026-10-01T12:00:00Z');
    expect(days).toHaveLength(14);
    expect(new Set(days).size).toBe(14);
  });

  it('keeps today, in the zone of the challenge, and drops the past days', () => {
    // Still Friday November 6 in Montréal.
    expect(daysAt('2026-11-07T04:59:00Z')).toEqual(['2026-11-06', '2026-11-07', '2026-11-08']);
    expect(daysAt('2026-11-07T05:00:00Z')).toEqual(['2026-11-07', '2026-11-08']);
    expect(daysAt('2026-11-09T04:59:00Z')).toEqual(['2026-11-08']); // last minute
  });

  it('gives none once finished', () => {
    expect(daysAt('2026-11-09T05:00:00Z')).toEqual([]);
  });
});

describe('everyWodDay', () => {
  // Montréal, Monday October 26 to Sunday November 8: the clocks change on November 1.
  const challenge = {
    timezone: 'America/Montreal',
    weeks: [
      { starts_at: '2026-10-26T04:00:00Z', ends_at: '2026-11-02T05:00:00Z' },
      { starts_at: '2026-11-02T05:00:00Z', ends_at: '2026-11-09T05:00:00Z' },
    ],
  };

  it('gives the 14 days once each, the day of the clock change included', () => {
    const days = everyWodDay(challenge);
    expect(new Set(days).size).toBe(14);
    expect([days[0], days.at(-1)]).toEqual(['2026-10-26', '2026-11-08']);
    expect(days).toContain('2026-11-01');
  });

  it('gives none without weeks', () => {
    expect(everyWodDay({ ...challenge, weeks: [] })).toEqual([]);
  });
});

describe('canAddActivity', () => {
  it.each([
    ['active', 'ongoing', true],
    ['active', 'upcoming', false],
    ['active', 'finished', false],
    ['abandoned', 'ongoing', false],
    [null, 'ongoing', false],
  ] as const)('%s in a challenge %s: %s', (my_status, status, expected) => {
    expect(canAddActivity({ my_status, status })).toBe(expected);
  });
});

describe('linksToParticipantActivities', () => {
  it.each([
    ['participant', 'ongoing', true],
    ['abandoned', 'finished', true],
    ['creator', 'ongoing', true],
    ['creator', 'upcoming', false],
    ['outsider', 'ongoing', false],
  ] as const)('%s of a challenge %s: %s', (my_role, status, expected) => {
    expect(linksToParticipantActivities({ my_role, status })).toBe(expected);
  });
});

describe('canManageParticipant', () => {
  const participant = { status: 'active', is_creator: false } as const;
  it.each([
    ['creator', 'ongoing', participant, true],
    ['creator', 'upcoming', participant, true],
    ['creator', 'finished', participant, false],
    ['participant', 'ongoing', participant, false],
    ['creator', 'ongoing', { ...participant, status: 'abandoned' }, false],
    ['creator', 'ongoing', { ...participant, is_creator: true }, false],
  ] as const)('%s of a challenge %s, for %o: %s', (my_role, status, other, expected) => {
    expect(canManageParticipant({ my_role, status }, other)).toBe(expected);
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
