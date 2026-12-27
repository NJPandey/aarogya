'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  CalendarDays,
  CheckCheck,
  ChevronRight,
  FlaskConical,
  HeartPulse,
  Info,
  LoaderCircle,
  LogOut,
  Menu,
  Moon,
  Pill,
  Search,
  Sun,
  TriangleAlert,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import {
  ROLE_SHORT,
  canAccessPath,
  hasPermission,
  homeForUser,
  isNavActive,
  navForUser,
  roleLabel,
  type NavItem,
} from '@/lib/access';
import {
  formatRelative,
  patientMeta,
  shortName,
} from '@/lib/format';
import { useDebouncedValue } from '@/lib/hooks';
import { commandEmptyHint } from '@/lib/copy';
import type {
  NotificationItem,
  NotificationsResponse,
  PatientListItem,
  User,
} from '@/lib/types';
import { AppIcon, BrandLockup } from './art';
import { Avatar, cx } from './ui';

function breadcrumbsFor(pathname: string): Array<{ label: string; href?: string }> {
  if (pathname === '/doctor') return [{ label: 'Today' }];
  if (pathname.startsWith('/doctor/consult/')) {
    return [{ label: 'Today', href: '/doctor' }, { label: 'Consultation' }];
  }
  if (pathname === '/patients') return [{ label: 'Patients' }];
  if (pathname.startsWith('/patients/')) {
    return [{ label: 'Patients', href: '/patients' }, { label: 'Patient profile' }];
  }
  if (pathname.startsWith('/prescriptions/')) return [{ label: 'Prescription' }];
  if (pathname === '/reception') return [{ label: 'Front desk' }];
  if (pathname === '/nurse') return [{ label: 'Care floor' }];
  if (pathname === '/pharmacy') return [{ label: 'Prescriptions' }];
  if (pathname === '/pharmacy/inventory') {
    return [{ label: 'Pharmacy', href: '/pharmacy' }, { label: 'Inventory' }];
  }
  if (pathname === '/lab') return [{ label: 'Lab worklist' }];
  if (pathname === '/team') return [{ label: 'Team & roles' }];
  if (pathname === '/billing') return [{ label: 'Billing & receipts' }];
  if (pathname === '/patient') return [{ label: 'My health' }];
  if (pathname === '/admin') return [{ label: 'Platform overview' }];
  if (pathname === '/admin/team') {
    return [{ label: 'Platform', href: '/admin' }, { label: 'Team & access' }];
  }
  if (pathname === '/admin/audit') {
    return [{ label: 'Platform', href: '/admin' }, { label: 'Audit trail' }];
  }
  return [{ label: 'AarogyaOS' }];
}

function notificationIcon(kind: NotificationItem['kind']) {
  if (kind === 'lab') return FlaskConical;
  if (kind === 'pharmacy') return Pill;
  if (kind === 'care') return HeartPulse;
  if (kind === 'appointment') return CalendarDays;
  if (kind === 'urgent') return TriangleAlert;
  return Info;
}

function NotificationBell() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api<NotificationsResponse>('/notifications'),
    refetchInterval: 30_000,
  });

  const markRead = useMutation({
    mutationFn: (id: string) =>
      api<{ ok: boolean; unreadCount: number }>(`/notifications/${id}/read`, {
        method: 'PATCH',
        body: {},
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const readAll = useMutation({
    mutationFn: () =>
      api<{ ok: boolean; unreadCount: number }>('/notifications/read-all', {
        method: 'POST',
        body: {},
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const unread = data?.unreadCount ?? 0;
  const items = data?.items ?? [];
  const openItem = async (item: NotificationItem) => {
    if (!item.isRead) {
      try {
        await markRead.mutateAsync(item.id);
      } catch {
        // Navigation is still useful even if the read receipt failed.
      }
    }
    setOpen(false);
    if (item.link) router.push(item.link);
  };

  return (
    <div className="notif-wrap" ref={wrapperRef}>
      <button
        type="button"
        className={cx('btn btn-icon btn-ghost notif-btn', open && 'is-open')}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Bell size={19} />
        {unread > 0 && <span className="notif-count">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="notif-panel" role="dialog" aria-label="Notifications">
          <div className="notif-head">
            <div>
              <div className="eyebrow">Inbox</div>
              <h2>Notifications</h2>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => readAll.mutate()}
              disabled={unread === 0 || readAll.isPending}
            >
              <CheckCheck size={15} /> Mark all read
            </button>
          </div>
          <div className="notif-list">
            {isLoading && (
              <div className="notif-empty">
                <LoaderCircle size={18} className="spin" /> Loading your inbox…
              </div>
            )}
            {!isLoading && items.length === 0 && (
              <div className="notif-empty">
                <span className="notif-empty-icon">
                  <Bell size={19} />
                </span>
                <strong>You’re all caught up</strong>
                <span>Handoffs and results will appear here.</span>
              </div>
            )}
            {items.map((item) => {
              const Icon = notificationIcon(item.kind);
              return (
                <button
                  type="button"
                  key={item.id}
                  className={cx('notif-item', !item.isRead && 'is-unread', `notif-${item.kind}`)}
                  onClick={() => void openItem(item)}
                >
                  <span className="notif-icon">
                    <Icon size={17} />
                  </span>
                  <span className="notif-copy">
                    <strong>{item.title}</strong>
                    <span>{item.body}</span>
                    <small>{formatRelative(item.createdAt)}</small>
                  </span>
                  {!item.isRead && <span className="unread-dot" aria-label="Unread" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function CommandPalette({
  open,
  onClose,
  user,
}: {
  open: boolean;
  onClose: () => void;
  user: User;
}) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const debounced = useDebouncedValue(q, 220);
  const [selected, setSelected] = useState(0);
  const canSearch = hasPermission(user, 'patients.read');
  const actions = navForUser(user);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    setSelected(0);
  }, [q, open]);

  useEffect(() => {
    // Esc / backdrop close is a cancel: don't resurrect the old query when the
    // palette is reopened. Successful navigation still clears via go().
    if (!open) {
      setQ('');
      setSelected(0);
    }
  }, [open]);

  const search = useQuery({
    queryKey: ['search', debounced, user.id],
    queryFn: () =>
      api<{ patients: PatientListItem[] }>(`/search?q=${encodeURIComponent(debounced.trim())}`),
    enabled: open && canSearch && debounced.trim().length > 0,
    staleTime: 5_000,
  });

  const needle = q.trim().toLowerCase();
  const actionItems = actions
    .filter((action) => !needle || action.label.toLowerCase().includes(needle))
    .map((action) => ({
      id: `action:${action.href}`,
      type: 'action' as const,
      label: action.label,
      sub: 'Go to screen',
      href: action.href,
      icon: action.icon,
    }));
  const patientItems = (search.data?.patients ?? []).map((patient) => ({
    id: `patient:${patient.id}`,
    type: 'patient' as const,
    label: patient.fullName,
    sub: `${patient.code} · ${patientMeta(patient.age, patient.gender)} · ${patient.phone}`,
    href: `/patients/${patient.id}`,
    icon: 'users',
  }));
  const items = [...actionItems, ...patientItems];
  const go = (href: string) => {
    onClose();
    setQ('');
    router.push(href);
  };

  if (!open) return null;
  return (
    <div
      className="command-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="command-box" role="dialog" aria-modal="true" aria-label="Search and jump">
        <div className="command-row">
          <Search size={19} aria-hidden="true" />
          <input
            autoFocus
            className="command-input"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder={
              canSearch
                ? 'Search patients by name, phone or code…'
                : 'Jump to a screen…'
            }
            aria-label={canSearch ? 'Search patients or jump to a screen' : 'Jump to a screen'}
            role="combobox"
            aria-expanded="true"
            aria-controls="command-results"
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setSelected((value) => Math.min(value + 1, Math.max(items.length - 1, 0)));
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setSelected((value) => Math.max(value - 1, 0));
              } else if (event.key === 'Enter' && items[selected]) {
                event.preventDefault();
                go(items[selected].href);
              }
            }}
          />
          <button type="button" className="command-esc" onClick={onClose} aria-label="Close search">
            Esc
          </button>
        </div>
        <div className="command-results" id="command-results" role="listbox">
          {actionItems.length > 0 && (
            <>
              <div className="command-group-label">Jump to</div>
              {actionItems.map((item, index) => (
                <button
                  type="button"
                  key={item.id}
                  role="option"
                  aria-selected={selected === index}
                  className={cx('command-item', selected === index && 'is-selected')}
                  onMouseEnter={() => setSelected(index)}
                  onClick={() => go(item.href)}
                >
                  <span className="command-item-icon">
                    <AppIcon name={item.icon} size={17} />
                  </span>
                  <span className="command-item-copy">
                    <strong>{item.label}</strong>
                    <small>{item.sub}</small>
                  </span>
                  <ChevronRight size={15} className="command-item-chevron" />
                </button>
              ))}
            </>
          )}
          {canSearch && needle.length > 0 && (
            <>
              <div className="command-group-label">
                Patients
                {search.isFetching && <LoaderCircle size={12} className="spin" />}
              </div>
              {patientItems.map((item, idx) => {
                const index = actionItems.length + idx;
                return (
                  <button
                    type="button"
                    key={item.id}
                    role="option"
                    aria-selected={selected === index}
                    className={cx('command-item', selected === index && 'is-selected')}
                    onMouseEnter={() => setSelected(index)}
                    onClick={() => go(item.href)}
                  >
                    <span className="command-item-icon command-patient-avatar">
                      {item.label
                        .split(' ')
                        .slice(0, 2)
                        .map((part) => part[0])
                        .join('')}
                    </span>
                    <span className="command-item-copy">
                      <strong>{item.label}</strong>
                      <small>{item.sub}</small>
                    </span>
                    <ChevronRight size={15} className="command-item-chevron" />
                  </button>
                );
              })}
              {!search.isLoading && patientItems.length === 0 && (
                <div className="command-empty">No patients match “{q.trim()}”. Check the spelling or register at reception.</div>
              )}
            </>
          )}
          {needle.length > 0 && actionItems.length === 0 && patientItems.length === 0 && !search.isFetching && (
            <div className="command-empty">
              Nothing matches “{q.trim()}”. {commandEmptyHint(canSearch)}
            </div>
          )}
        </div>
        <div className="command-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> to move</span>
          <span><kbd>↵</kbd> to open</span>
          <span><kbd>Esc</kbd> to close</span>
        </div>
      </div>
    </div>
  );
}

function Topbar({
  user,
  pathname,
  onMenu,
  onSearch,
  theme,
  onTheme,
}: {
  user: User;
  pathname: string;
  onMenu: () => void;
  onSearch: () => void;
  theme: 'light' | 'dark';
  onTheme: () => void;
}) {
  const crumbs = breadcrumbsFor(pathname);
  return (
    <header className="topbar">
      <button type="button" className="btn btn-icon btn-ghost mobile-menu-btn" onClick={onMenu} aria-label="Open navigation">
        <Menu size={20} />
      </button>
      <nav className="breadcrumbs" aria-label="Breadcrumb">
        {crumbs.map((crumb, index) => (
          <span key={`${crumb.label}-${index}`} className="crumb">
            {index > 0 && <ChevronRight size={13} className="crumb-sep" aria-hidden="true" />}
            {crumb.href ? (
              <Link href={crumb.href}>{crumb.label}</Link>
            ) : (
              <span aria-current={index === crumbs.length - 1 ? 'page' : undefined}>{crumb.label}</span>
            )}
          </span>
        ))}
      </nav>
      <div className="topbar-actions">
        <button type="button" className="search-trigger" onClick={onSearch}>
          <Search size={16} aria-hidden="true" />
          <span>{hasPermission(user, 'patients.read') ? 'Search patients…' : 'Jump to…'}</span>
          <kbd>⌘K</kbd>
        </button>
        <NotificationBell />
        <button
          type="button"
          className="btn btn-icon btn-ghost"
          onClick={onTheme}
          aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
          title={theme === 'light' ? 'Dark theme' : 'Light theme'}
        >
          {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
        </button>
      </div>
    </header>
  );
}

function Sidebar({
  user,
  pathname,
  open,
  onClose,
}: {
  user: User;
  pathname: string;
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { logout } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const nav = navForUser(user);
  const signOut = async () => {
    setSigningOut(true);
    await logout();
    queryClient.clear();
    router.replace('/login');
  };
  return (
    <aside className={cx('sidebar', open && 'is-open')} aria-label="Primary navigation">
      <div className="sidebar-top">
        <div className="sidebar-brand-row">
          <Link href={homeForUser(user)} className="sidebar-brand" aria-label="AarogyaOS home">
            <BrandLockup light />
          </Link>
          <button type="button" className="btn btn-icon sidebar-close" onClick={onClose} aria-label="Close navigation">
            <X size={18} />
          </button>
        </div>
        <div className="clinic-chip">
          <span className="clinic-chip-dot" aria-hidden="true" />
          <span className="clinic-chip-copy">
            <strong>{user.clinic.name}</strong>
            <small>{user.clinic.city} · {user.role === 'admin' ? 'Platform workspace' : 'OPD workspace'}</small>
          </span>
        </div>
        <div className="sidebar-section-label">{ROLE_SHORT[user.role] ?? user.roleName} workspace</div>
        <nav className="nav-list" aria-label={`${roleLabel(user.role, user.roleName)} navigation`}>
          {nav.map((item: NavItem) => {
            const active = isNavActive(item, pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cx('nav-item', active && 'is-active')}
                aria-current={active ? 'page' : undefined}
                onClick={onClose}
              >
                <span className="nav-icon">
                  <AppIcon name={item.icon} size={18} />
                </span>
                <span>{item.label}</span>
                {active && <span className="nav-active-dot" aria-hidden="true" />}
              </Link>
            );
          })}
        </nav>
      </div>
      <div className="sidebar-foot">
        <div className="sidebar-role-line">
          <span className="sidebar-role-dot" aria-hidden="true" />
          {roleLabel(user.role, user.roleName)}
        </div>
        <div className="sidebar-user">
          <Avatar name={user.fullName} size="md" />
          <div className="sidebar-user-copy">
            <strong>{shortName(user.fullName)}</strong>
            <small>{user.title ?? (ROLE_SHORT[user.role] ?? user.roleName)}</small>
          </div>
          <button
            type="button"
            className="btn btn-icon sidebar-signout"
            onClick={() => void signOut()}
            aria-label="Sign out"
            title="Sign out"
            disabled={signingOut}
          >
            {signingOut ? <LoaderCircle size={17} className="spin" /> : <LogOut size={17} />}
          </button>
        </div>
        <p className="sidebar-footnote">Synthetic demo data · Built for calm OPDs</p>
      </div>
    </aside>
  );
}

export function AppShell({ user, children }: { user: User; children: ReactNode }) {
  const pathname = usePathname() ?? '/';
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  useEffect(() => {
    const current = document.documentElement.dataset.theme;
    setTheme(current === 'dark' ? 'dark' : 'light');
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mobileOpen]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((value) => !value);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((current) => {
      const next = current === 'light' ? 'dark' : 'light';
      document.documentElement.dataset.theme = next;
      try {
        window.localStorage.setItem('aarogya-theme', next);
      } catch {
        // Private mode can disallow storage; the theme still applies for this view.
      }
      return next;
    });
  }, []);

  const allowed = canAccessPath(user, pathname);

  return (
    <div className="app-shell">
      <Sidebar user={user} pathname={pathname} open={mobileOpen} onClose={() => setMobileOpen(false)} />
      {mobileOpen && (
        <button
          type="button"
          className="sidebar-scrim is-open"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <div className="main">
        <Topbar
          user={user}
          pathname={pathname}
          onMenu={() => setMobileOpen(true)}
          onSearch={() => setPaletteOpen(true)}
          theme={theme}
          onTheme={toggleTheme}
        />
        <main className="content">{allowed ? children : <ForbiddenPanel user={user} />}</main>
      </div>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} user={user} />
    </div>
  );
}

function ForbiddenPanel({ user }: { user: User }) {
  const home = homeForUser(user);
  return (
    <div className="forbidden-card card">
      <span className="forbidden-icon">
        <BrandMiniLock />
      </span>
      <div className="eyebrow">Restricted area</div>
      <h1>This desk isn’t part of your workspace.</h1>
      <p>
        Your role as <strong>{roleLabel(user.role, user.roleName)}</strong> keeps patient and clinical data in the lanes
        where they belong. Head back to the screen built for you.
      </p>
      <Link href={home} className="btn btn-primary">
        Back to {ROLE_SHORT[user.role] ?? user.roleName}
      </Link>
    </div>
  );
}

function BrandMiniLock() {
  return (
    <svg width="34" height="34" viewBox="0 0 34 34" fill="none" aria-hidden="true">
      <rect width="34" height="34" rx="11" fill="var(--tone-bg)" />
      <rect x="10" y="15" width="14" height="10" rx="3.5" stroke="var(--tone-ink)" strokeWidth="2" />
      <path d="M12.5 15v-2.5a4.5 4.5 0 019 0V15" stroke="var(--tone-ink)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="17" cy="20" r="1.6" fill="var(--tone-ink)" />
    </svg>
  );
}

export function FullPageLoader({ label = 'Opening your workspace…' }: { label?: string }) {
  return (
    <div className="splash-screen" role="status" aria-live="polite">
      <div className="splash-orb" aria-hidden="true" />
      <BrandLockup />
      <LoaderCircle size={21} className="spin" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
