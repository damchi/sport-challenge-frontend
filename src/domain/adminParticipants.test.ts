import { participantChanges } from './adminParticipants';

describe('participantChanges', () => {
  it.each([
    ['active', false, ['exclude', 'makeCreator']],
    ['active', true, ['exclude', 'removeCreator']],
    ['abandoned', false, ['reinstate', 'makeCreator']],
    ['abandoned', true, ['reinstate', 'removeCreator']],
  ] as const)('a participant %s, creator %s, may be told %j', (status, isCreator, changes) => {
    expect(participantChanges({ status, is_creator: isCreator }, 'run')).toEqual(changes);
  });

  it.each(['active', 'abandoned'] as const)(
    'a participant %s of a CrossFit challenge may also be put in either division',
    (status) => {
      expect(participantChanges({ status, is_creator: false }, 'crossfit').slice(2)).toEqual([
        'divisionMen',
        'divisionWomen',
      ]);
    },
  );

  it('offers the divisions to a creator of a CrossFit challenge, and none outside it', () => {
    const creator = { status: 'active', is_creator: true } as const;
    expect(participantChanges(creator, 'crossfit')).toEqual([
      'exclude',
      'removeCreator',
      'divisionMen',
      'divisionWomen',
    ]);
  });
});
