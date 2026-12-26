const commonPasswords = new Set([
  '12345678',
  '123456789',
  '1234567890',
  '123456789012',
  '123456789123',
  '11111111',
  '00000000',
  '87654321',
  'password',
  'password1',
  'password123',
  'password1234',
  'qwertyuiop',
  'qwerty123',
  'qwerty123456',
  '1q2w3e4r',
  'iloveyou',
  'letmein123',
  'admin123',
  'welcome1',
]);

export function passwordStrength(password: string, name: string, email: string) {
  const lower = password.toLowerCase();
  const fullName = name.trim().toLowerCase();
  const username = email.trim().toLowerCase().split('@')[0];

  const minimum = password.length >= 8;
  const recommended = password.length >= 12;
  const avoidsName = fullName.length >= 3 ? !lower.includes(fullName) : null;
  const avoidsEmail = username ? !lower.includes(username) : null;
  const common = commonPasswords.has(lower.trim());

  // These are suggestions only. Registration still checks the original password length.
  let label: 'Weak' | 'Okay' | 'Strong' = 'Weak';
  if (minimum && !common && avoidsName !== false && avoidsEmail !== false) {
    label = recommended ? 'Strong' : 'Okay';
  }

  return { minimum, recommended, avoidsName, avoidsEmail, common, label };
}
