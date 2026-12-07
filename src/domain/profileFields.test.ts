import { profileFields } from './profileFields';

describe('profileFields', () => {
  it.each([
    ['division', ['division']],
    ['first_name,last_name', ['first_name', 'last_name']],
    ['first_name,last_name,division', ['first_name', 'last_name', 'division']],
    // The contract's order, whatever the list's; unknown names left out.
    ['division, first_name,pseudo', ['first_name', 'division']],
    ['', []],
    ['division,division,last_name', ['last_name', 'division']],
    ['pseudo,,', []],
  ])('reads %j', (list, fields) => {
    expect(profileFields(list)).toEqual(fields);
  });
});
