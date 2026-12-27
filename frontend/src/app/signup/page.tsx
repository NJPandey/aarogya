'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  HeartPulse,
  Leaf,
  LoaderCircle,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { homeForUser } from '@/lib/access';
import type { AuthConfig } from '@/lib/types';
import { BrandLockup } from '@/components/art';
import { Banner, Spinner } from '@/components/ui';

interface SignupResult {
  status: 'pending';
  email: string;
  message: string;
}

export default function SignupPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SignupResult | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  const configQuery = useQuery({
    queryKey: ['auth-config'],
    queryFn: () => api<AuthConfig>('/auth/config'),
    staleTime: 60_000,
  });
  const clinicName = configQuery.data?.clinicName ?? 'Your clinic';

  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  }, []);

  useEffect(() => {
    if (!authLoading && user) router.replace(homeForUser(user));
  }, [authLoading, user, router]);

  const toggleTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    try {
      window.localStorage.setItem('aarogya-theme', next);
    } catch {
      // Theme still applies for this session.
    }
    setTheme(next);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    if (fullName.trim().length < 2) {
      setError('Enter your full name.');
      return;
    }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    const digits = phone.replace(/[^\d]/g, '');
    if (!/^[6-9]\d{9}$/.test(digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits)) {
      setError('Enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (password.length < 8) {
      setError('Use at least 8 characters for your password.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const response = await api<SignupResult>('/auth/signup', {
        method: 'POST',
        body: { fullName: fullName.trim(), email: email.trim(), phone, password },
      });
      setResult(response);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-shell">
      <section className="login-hero" aria-label="About AarogyaOS">
        <div className="login-hero-glow login-hero-glow-a" aria-hidden="true" />
        <div className="login-hero-glow login-hero-glow-b" aria-hidden="true" />
        <div className="login-hero-inner">
          <BrandLockup light />
          <div className="login-hero-copy">
            <div className="eyebrow eyebrow-light">Join your clinic’s workspace</div>
            <h1>
              One account.
              <br />
              <em>Your work, clearly scoped.</em>
            </h1>
            <p>
              Create a signup request for {clinicName}. A clinic manager assigns the role that
              fits your work — doctor, assistant, front desk, pharmacy, lab or patient portal.
            </p>
          </div>
          <div className="hero-points">
            <span><Leaf size={15} /> Real account request</span>
            <span><ShieldCheck size={15} /> Manager-approved access</span>
            <span><HeartPulse size={15} /> Capability-scoped from day one</span>
          </div>
        </div>
      </section>

      <section className="login-panel" aria-label="Create an account">
        <div className="login-panel-top">
          <span className="login-top-note">Secure clinic workspace</span>
          <button
            type="button"
            className="btn btn-icon btn-ghost"
            onClick={toggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
          >
            {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
          </button>
        </div>
        <div className="login-card">
          {!result ? (
            <>
              <div className="eyebrow">New account</div>
              <h2 className="login-title">Create your account</h2>
              <p className="login-sub">
                Your signup request is reviewed by a clinic manager. You will be able to sign in
                after your role is assigned.
              </p>
              {error && (
                <div className="login-error">
                  <Banner tone="danger">{error}</Banner>
                </div>
              )}
              <form className="login-form signup-form" onSubmit={(event) => void submit(event)} noValidate>
                <label className="field" htmlFor="signup-name">
                  <span className="field-label">Full name</span>
                  <input
                    id="signup-name"
                    className="input"
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    placeholder="e.g. Ananya Rao"
                    autoComplete="name"
                    required
                  />
                </label>
                <label className="field" htmlFor="signup-email">
                  <span className="field-label">Work email</span>
                  <input
                    id="signup-email"
                    className="input"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@clinic.health"
                    autoComplete="email"
                    autoCapitalize="none"
                    required
                  />
                </label>
                <label className="field" htmlFor="signup-phone">
                  <span className="field-label">Mobile number</span>
                  <input
                    id="signup-phone"
                    className="input"
                    type="tel"
                    inputMode="numeric"
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    placeholder="10-digit mobile number"
                    autoComplete="tel"
                    required
                  />
                </label>
                <div className="form-grid cols-2">
                  <label className="field" htmlFor="signup-password">
                    <span className="field-label">Password</span>
                    <span className="password-wrap">
                      <input
                        id="signup-password"
                        className="input"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        placeholder="At least 8 characters"
                        autoComplete="new-password"
                        required
                      />
                      <button
                        type="button"
                        className="password-eye"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowPassword((value) => !value)}
                      >
                        {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </span>
                  </label>
                  <label className="field" htmlFor="signup-confirm">
                    <span className="field-label">Confirm password</span>
                    <input
                      id="signup-confirm"
                      className="input"
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                      placeholder="Repeat password"
                      autoComplete="new-password"
                      required
                    />
                  </label>
                </div>
                <button type="submit" className="btn btn-primary btn-lg login-submit" disabled={submitting}>
                  {submitting ? (
                    <>
                      <LoaderCircle size={18} className="spin" /> Submitting request…
                    </>
                  ) : (
                    <>
                      Create account request <ArrowRight size={17} />
                    </>
                  )}
                </button>
              </form>
              <div className="divider-label">
                <span>already have an account?</span>
              </div>
              <Link href="/login" className="btn btn-secondary btn-lg login-submit">
                Back to sign in
              </Link>
              {configQuery.isLoading && (
                <p className="login-config-error"><Spinner size={14} /> Loading clinic details…</p>
              )}
            </>
          ) : (
            <div className="signup-success" role="status">
              <span className="signup-success-icon"><CheckCircle2 size={30} /></span>
              <div className="eyebrow">Request received</div>
              <h2 className="login-title">Your signup is pending.</h2>
              <p className="login-sub">
                {result.message}
              </p>
              <p className="signup-success-email"><strong>{result.email}</strong></p>
              <ul className="check-list">
                <li>The clinic manager sees your request in Team &amp; roles.</li>
                <li>Once a role is assigned, sign in with the email and password you chose.</li>
                <li>Until then, this account cannot open any clinic data.</li>
              </ul>
              <Link href="/login" className="btn btn-primary btn-lg login-submit">
                Back to sign in <ArrowRight size={17} />
              </Link>
            </div>
          )}
        </div>
        <footer className="login-footer">
          <span>© 2026 AarogyaOS</span>
          <span>No access is granted until a manager assigns your role.</span>
        </footer>
      </section>
    </div>
  );
}
