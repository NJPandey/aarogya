import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LoginPage from '@/app/login/page';
import type { AuthConfig, DemoRole } from '@/lib/types';

const state = vi.hoisted(() => ({
  replace: vi.fn(),
  login: vi.fn(),
  demoLogin: vi.fn(),
  useAuth: vi.fn(),
  api: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: state.replace }) }));
vi.mock('@/lib/auth', () => ({ useAuth: () => state.useAuth() }));
vi.mock('@/lib/api', () => ({
  api: state.api,
  errorMessage: (error: unknown) =>
    error instanceof Error ? error.message : 'Something went wrong. Please try again.',
}));

const roles: DemoRole[] = [
  { role: 'doctor', label: 'Doctor', description: 'Today’s OPD', icon: 'stethoscope' },
  { role: 'receptionist', label: 'Reception', description: 'Front desk', icon: 'concierge-bell' },
  { role: 'nurse', label: 'Nurse', description: 'Care floor', icon: 'heart-pulse' },
  { role: 'pharmacist', label: 'Pharmacist', description: 'Dispense', icon: 'pill' },
  { role: 'lab', label: 'Lab reporter', description: 'Results', icon: 'flask-conical' },
  { role: 'admin', label: 'Platform admin', description: 'Founder console', icon: 'shield-check' },
];

const config: AuthConfig = {
  demoMode: true,
  clinicName: 'Aarogya OPD & Day Care',
  tagline: 'The calm OPD workspace',
  demoRoles: roles,
};

function signedOut() {
  return { user: null, loading: false, login: state.login, demoLogin: state.demoLogin };
}

function renderLogin() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <LoginPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  state.api.mockResolvedValue(config);
  state.useAuth.mockReturnValue(signedOut());
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe('Login page', () => {
  it('renders the brand, sign-in form and demo role tiles from config', async () => {
    renderLogin();
    expect(screen.getByRole('heading', { name: /Sign in to your clinic/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Every patient’s story/ })).toBeInTheDocument();
    expect(await screen.findByTestId('demo-role-doctor')).toHaveTextContent('Doctor');
    expect(screen.getByTestId('demo-role-receptionist')).toHaveTextContent('Reception');
    expect(screen.getByText('Aarogya OPD & Day Care', { exact: false })).toBeInTheDocument();
  });

  it('selects a demo lane and routes to that role home', async () => {
    state.demoLogin.mockResolvedValue({ role: 'doctor' });
    renderLogin();
    const tile = await screen.findByTestId('demo-role-doctor');
    fireEvent.click(tile);
    expect(state.demoLogin).toHaveBeenCalledWith('doctor');
    await vi.waitFor(() => expect(state.replace).toHaveBeenCalledWith('/doctor'));
  });

  it('submits email + password and renders a friendly error when login fails', async () => {
    state.login.mockRejectedValueOnce(new Error('Email or password is incorrect.'));
    renderLogin();
    await screen.findByTestId('demo-role-doctor');
    fireEvent.change(screen.getByPlaceholderText('you@clinic.health'), {
      target: { value: 'ananya@aarogya.health' },
    });
    fireEvent.change(screen.getByPlaceholderText('Your password'), {
      target: { value: 'WrongPass!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(state.login).toHaveBeenCalledWith('ananya@aarogya.health', 'WrongPass!');
    expect(await screen.findByText('Email or password is incorrect.')).toBeInTheDocument();
  });

  it('reveals the password and persists the theme choice', async () => {
    renderLogin();
    await screen.findByTestId('demo-role-doctor');
    const password = screen.getByPlaceholderText('Your password');
    expect(password).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(password).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Hide password' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Switch to dark theme' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('aarogya-theme')).toBe('dark');
    expect(screen.getByRole('button', { name: 'Switch to light theme' })).toBeInTheDocument();
  });

  it('sends an already signed-in user straight to their role home', async () => {
    state.useAuth.mockReturnValue({
      ...signedOut(),
      user: { id: 'usr-lata', role: 'nurse', fullName: 'Sister Lata Yadav' },
    });
    renderLogin();
    await vi.waitFor(() => expect(state.replace).toHaveBeenCalledWith('/nurse'));
  });

  it('hides demo tiles when the server disables demo mode', async () => {
    state.api.mockResolvedValue({ ...config, demoMode: false });
    renderLogin();
    await vi.waitFor(() => expect(state.api).toHaveBeenCalledWith('/auth/config'));
    expect(screen.queryByTestId('demo-role-doctor')).not.toBeInTheDocument();
  });
});
