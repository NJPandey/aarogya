'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  ClipboardList,
  ConciergeBell,
  Eye,
  EyeOff,
  FlaskConical,
  HeartPulse,
  Leaf,
  LoaderCircle,
  Moon,
  Pill,
  ShieldCheck,
  Stethoscope,
  Sun,
} from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { getLocalApiHandler } from '@/lib/local-api-bridge';
import { useAuth } from '@/lib/auth';
import { homeForUser } from '@/lib/access';
import type { AuthConfig, Role } from '@/lib/types';
import { BrandLockup, CategoryArt, type Tone } from '@/components/art';
import { Avatar, Banner, Spinner } from '@/components/ui';

const ROLE_ART: Record<string, { icon: typeof Stethoscope; tone: Tone }> = {
  stethoscope: { icon: Stethoscope, tone: 'mint' },
  'clipboard-list': { icon: ClipboardList, tone: 'mint' },
  'concierge-bell': { icon: ConciergeBell, tone: 'sun' },
  'heart-pulse': { icon: HeartPulse, tone: 'rose' },
  pill: { icon: Pill, tone: 'sky' },
  'flask-conical': { icon: FlaskConical, tone: 'lilac' },
  'shield-check': { icon: ShieldCheck, tone: 'sand' },
};

export default function LoginPage() {
  const localDemo = Boolean(getLocalApiHandler());
  const router = useRouter();
  const { user, loading: authLoading, login, demoLogin } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [demoBusy, setDemoBusy] = useState<Role | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  const configQuery = useQuery({
    queryKey: ['auth-config'],
    queryFn: () => api<AuthConfig>('/auth/config'),
    staleTime: 60_000,
  });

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

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const signedIn = await login(email.trim(), password);
      router.replace(homeForUser(signedIn));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSubmitting(false);
    }
  };

  const onDemo = async (role: Role) => {
    if (demoBusy) return;
    setError(null);
    setDemoBusy(role);
    try {
      const signedIn = await demoLogin(role);
      router.replace(homeForUser(signedIn));
    } catch (cause) {
      setError(errorMessage(cause));
      setDemoBusy(null);
    }
  };

  const config = configQuery.data;

  return (
    <div className="login-shell">
      <section className="login-hero" aria-label="About AarogyaOS">
        <div className="login-hero-glow login-hero-glow-a" aria-hidden="true" />
        <div className="login-hero-glow login-hero-glow-b" aria-hidden="true" />
        <div className="login-hero-inner">
          <BrandLockup light />
          <div className="login-hero-copy">
            <div className="eyebrow eyebrow-light">The calm OPD workspace</div>
            <h1>
              Every patient’s story,
              <br />
              <em>ready when you are.</em>
            </h1>
            <p>
              One quiet, connected place for the doctor’s morning, the front desk’s queue, the lab’s
              last result and the pharmacy’s next dispense.
            </p>
          </div>

          <div className="hero-preview" aria-hidden="true">
            <div className="hero-preview-head">
              <span>Today’s OPD</span>
              <span className="hero-live-dot">Live</span>
            </div>
            <div className="hero-preview-patient">
              <span className="hero-preview-token">01</span>
              <Avatar name="Sunita Verma" size="md" />
              <div>
                <strong>Sunita Verma</strong>
                <small>54 yrs · Follow-up · Diabetes review</small>
              </div>
              <span className="hero-preview-badge">Waiting</span>
            </div>
            <div className="hero-preview-metrics">
              <div>
                <strong>12</strong>
                <span>patients today</span>
              </div>
              <div>
                <strong>3</strong>
                <span>results ready</span>
              </div>
              <div>
                <strong>02</strong>
                <span>handoffs pending</span>
              </div>
            </div>
          </div>

          <div className="hero-points">
            <span><Leaf size={15} /> Built for busy OPDs</span>
            <span><ShieldCheck size={15} /> Role-based by design</span>
            <span><HeartPulse size={15} /> Synthetic demo data</span>
          </div>
        </div>
      </section>

      <section className="login-panel" aria-label="Sign in">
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
          <div className="eyebrow">Welcome back</div>
          <h2 className="login-title">Sign in to your clinic</h2>
          <p className="login-sub">
            {config?.clinicName ? config.clinicName : 'Your clinic'} · one account, your lane only.
          </p>
          <p className="login-sub">
            <Link href="/signup" className="link-btn">New to AarogyaOS? Create an account</Link>
          </p>

          {error && (
            <div className="login-error">
              <Banner tone="danger">{error}</Banner>
            </div>
          )}

          <form className="login-form" onSubmit={onSubmit} noValidate>
            <label className="field" htmlFor="login-email">
              <span className="field-label">Work email</span>
              <input
                id="login-email"
                className="input"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@clinic.health"
                autoComplete="username"
                autoCapitalize="none"
                required
              />
            </label>
            <label className="field" htmlFor="login-password">
              <span className="field-label">Password</span>
              <span className="password-wrap">
                <input
                  id="login-password"
                  className="input"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Your password"
                  autoComplete="current-password"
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
            <button type="submit" className="btn btn-primary btn-lg login-submit" disabled={submitting}>
              {submitting ? (
                <>
                  <LoaderCircle size={18} className="spin" /> Signing in…
                </>
              ) : (
                <>
                  Sign in <ArrowRight size={17} />
                </>
              )}
            </button>
          </form>

          {config?.demoMode && (
            <div className="demo-section">
              <div className="divider-label">
                <span>or explore a demo role</span>
              </div>
              {configQuery.isLoading ? (
                <div className="loading-block">
                  <LoaderCircle size={18} className="spin" /> Preparing demo roles…
                </div>
              ) : (
                <div className="demo-grid">
                  {config.demoRoles.map((role, index) => {
                    const art = ROLE_ART[role.icon] ?? ROLE_ART.stethoscope;
                    return (
                      <button
                        key={role.role}
                        type="button"
                        className="demo-tile"
                        data-testid={`demo-role-${role.role}`}
                        onClick={() => void onDemo(role.role)}
                        disabled={demoBusy !== null}
                        style={{ animationDelay: `${index * 40}ms` }}
                      >
                        <CategoryArt tone={art.tone} icon={art.icon} className="category-art-sm" />
                        <span className="demo-tile-copy">
                          <strong>{role.label}</strong>
                          <small>{role.description}</small>
                        </span>
                        {demoBusy === role.role ? (
                          <Spinner size={16} />
                        ) : (
                          <ArrowRight size={15} className="demo-tile-arrow" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="demo-hint">
                <span className="demo-hint-dot" aria-hidden="true" />
                <span>
                  Synthetic demo clinic. All seeded accounts share the password{' '}
                  <code>Aarogya@2026</code>.
                </span>
              </div>
            </div>
          )}
          {configQuery.isError && (
            <p className="login-config-error">
              Demo roles are unavailable right now. Use your clinic email and password above.
            </p>
          )}
        </div>
        <footer className="login-footer">
          <span>© 2026 AarogyaOS</span>
          <span>
            {localDemo
              ? 'Local demo data stays in this browser.'
              : 'Patient data stays on your clinic server.'}
          </span>
        </footer>
      </section>
    </div>
  );
}
