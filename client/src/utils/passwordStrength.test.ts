import { describe, expect, it } from 'vitest';
import { passwordStrength } from './passwordStrength.ts';

describe('passwordStrength', () => {
  it.each([
    ['', false, false, 'Weak'],
    ['orchard', false, false, 'Weak'],
    ['orchards', true, false, 'Okay'],
    ['orchardlane', true, false, 'Okay'],
    ['orchardlanes', true, true, 'Strong'],
  ])(
    'checks length boundaries for "%s" without requiring symbols',
    (password, minimum, recommended, label) => {
      expect(passwordStrength(password, '', '')).toMatchObject({ minimum, recommended, label });
    },
  );

  it.each(['password', '12345678', 'PASSWORD1234', '123456789012', 'Qwerty123456'])(
    'keeps common passwords Weak even when they meet the length hints (%s)',
    (password) => {
      expect(passwordStrength(password, '', '')).toMatchObject({ common: true, label: 'Weak' });
    },
  );

  it('matches a name anywhere, ignoring case and surrounding name whitespace', () => {
    expect(passwordStrength('orchardMAYlanes', ' May ', '')).toMatchObject({
      avoidsName: false,
      label: 'Weak',
    });
  });

  it('skips short names and empty email usernames', () => {
    expect(passwordStrength('orchardlanes', ' La ', '@example.com')).toMatchObject({
      avoidsName: null,
      avoidsEmail: null,
      label: 'Strong',
    });
  });

  it('compares even a short email username, ignoring case and the domain', () => {
    expect(passwordStrength('orchardlanes', '', 'LA@example.com')).toMatchObject({
      avoidsEmail: false,
      label: 'Weak',
    });
    expect(passwordStrength('orchardlanes', '', 'may@orchard.com')).toMatchObject({
      avoidsEmail: true,
      label: 'Strong',
    });
  });
});
