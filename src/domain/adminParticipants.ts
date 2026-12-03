import { CROSSFIT } from './challengeCreate';

/** A change an admin makes to someone who joined a challenge. */
export type ParticipantChange =
  'exclude' | 'reinstate' | 'makeCreator' | 'removeCreator' | 'divisionMen' | 'divisionWomen';

/**
 * The changes offered for a participant (mockup « Fiche d'un défi »): one
 * who takes part may be excluded, one who abandoned or was excluded
 * reinstated; a creator loses the role, anyone else may get it. In a
 * CrossFit challenge, anyone may be put in either division (README backend
 * §2.12): the list of participants does not say the one they have. The
 * server takes each at any time; it still says no (the last creator).
 */
export function participantChanges(
  participant: { status: 'active' | 'abandoned'; is_creator: boolean },
  referenceSport: string,
): [ParticipantChange, ...ParticipantChange[]] {
  return [
    participant.status === 'active' ? 'exclude' : 'reinstate',
    participant.is_creator ? 'removeCreator' : 'makeCreator',
    ...(referenceSport === CROSSFIT ? (['divisionMen', 'divisionWomen'] as const) : []),
  ];
}
