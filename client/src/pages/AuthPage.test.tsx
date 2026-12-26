import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthPage } from './AuthPage.tsx';
import { ThemeProvider } from '../theme/ThemeProvider.tsx';

const register = vi.fn();

vi.mock('../auth/AuthContext.tsx', () => ({
  useAuth: () => ({ login: vi.fn(), register }),
}));

function renderAuth(mode: 'login' | 'register', query = '') {
  return render(
    <MemoryRouter initialEntries={[`/${mode}${query}`]}>
      <ThemeProvider>
        <AuthPage mode={mode} />
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe('Google sign-in', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(['login', 'register'] as const)('starts the same server OAuth flow from %s', (mode) => {
    renderAuth(mode);
    expect(screen.getByRole('link', { name: 'Continue with Google' })).toHaveAttribute(
      'href',
      '/api/auth/google',
    );
  });

  it('explains an account conflict and leaves password sign-in available', () => {
    renderAuth('login', '?google=conflict');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'This email is already linked to a different Google account.',
    );
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  });
});

it('lets people reveal and hide their password', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const user = userEvent.setup();
  renderAuth('login');
  const password = screen.getByLabelText('Password');
  expect(password).toHaveAttribute('type', 'password');

  await user.click(screen.getByRole('button', { name: 'Show password' }));
  expect(password).toHaveAttribute('type', 'text');

  await user.click(screen.getByRole('button', { name: 'Hide password' }));
  expect(password).toHaveAttribute('type', 'password');
  vi.unstubAllGlobals();
});

describe('Caps Lock warning', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows and hides the warning when Caps Lock turns on and off', () => {
    renderAuth('register');
    const password = screen.getByLabelText('Password');

    expect(screen.queryByText('Caps Lock is on')).not.toBeInTheDocument();

    fireEvent.keyDown(password, { key: 'A', modifierCapsLock: true });
    const warning = screen.getByText('Caps Lock is on');
    expect(warning).toHaveAttribute('aria-live', 'polite');

    expect(password).toHaveAccessibleDescription(/At least 8 characters.*Caps Lock is on/);

    fireEvent.keyUp(password, { key: 'a', modifierCapsLock: false });
    expect(screen.queryByText('Caps Lock is on')).not.toBeInTheDocument();
  });

  it('hides the warning when the password field loses focus', () => {
    renderAuth('login');
    const password = screen.getByLabelText('Password');

    fireEvent.keyDown(password, { key: 'A', modifierCapsLock: true });
    expect(screen.getByText('Caps Lock is on')).toBeInTheDocument();

    fireEvent.blur(password);
    expect(screen.queryByText('Caps Lock is on')).not.toBeInTheDocument();
  });
});

describe('Registration password hints', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    register.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function change(label: string, value: string) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }

  it('updates each hint as the password, name and email change', () => {
    renderAuth('register');
    const hints = screen.getByRole('list', { name: 'Password hints' });
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveAttribute('aria-atomic', 'true');
    expect(status).toBeEmptyDOMElement();

    change('Password', 'orchard');
    expect(hints).toHaveTextContent('Not met: At least 8 characters');
    expect(status).toHaveTextContent('Weak');
    change('Password', 'orchards');
    expect(hints).toHaveTextContent('Met: At least 8 characters');
    expect(hints).toHaveTextContent('Not met: 12 or more characters (recommended)');
    expect(status).toHaveTextContent('Okay');
    change('Password', 'orchardlanes');
    expect(hints).toHaveTextContent('Met: 12 or more characters (recommended)');
    expect(status).toHaveTextContent('Strong');

    change('Name', 'Lane');
    expect(hints).toHaveTextContent('Not met: Avoid your name');
    expect(status).toHaveTextContent('Weak');
    change('Name', 'Maya');
    expect(hints).toHaveTextContent('Met: Avoid your name');
    change('Email', 'Orchard@example.com');
    expect(hints).toHaveTextContent('Not met: Avoid the part of your email before @');
    expect(status).toHaveTextContent('Weak');
    change('Email', 'maya@example.com');
    expect(hints).toHaveTextContent('Met: Avoid the part of your email before @');
    expect(status).toHaveTextContent('Strong');
    change('Password', '');
    expect(status).toBeEmptyDOMElement();
  });

  it('does not rewrite the live announcement for each character in the same range', () => {
    renderAuth('register');
    change('Password', 'orchards');
    const observer = new MutationObserver(() => {});
    observer.observe(screen.getByRole('status'), { childList: true, characterData: true, subtree: true });
    change('Password', 'orchards1');
    change('Password', 'orchards12');
    expect(observer.takeRecords()).toHaveLength(0);
    observer.disconnect();
  });

  it('allows a common eight-character password and explains the Weak rating', async () => {
    renderAuth('register');
    change('Name', 'Maya');
    change('Email', 'maya@example.com');
    change('Password', 'password');
    expect(screen.getByRole('status')).toHaveTextContent(/Weak.*less common/);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Create account' }));
    expect(register).toHaveBeenCalledWith('Maya', 'maya@example.com', 'password');
  });

  it.each([7, 73])('still rejects %i characters without hiding the hints', (length) => {
    renderAuth('register');
    change('Name', 'Maya');
    change('Email', 'maya@example.com');
    change('Password', 'x'.repeat(length));
    const input = screen.getByLabelText('Password');
    fireEvent.submit(input.closest('form')!);
    expect(register).not.toHaveBeenCalled();
    expect(input).toHaveAccessibleDescription(/Password must be 8–72 characters.*At least 8 characters/);
  });

  it('keeps login free of registration hints and strength announcements', () => {
    renderAuth('login');
    change('Password', 'password');
    expect(screen.queryByRole('list', { name: 'Password hints' })).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toHaveAttribute('minlength', '1');
  });
});
