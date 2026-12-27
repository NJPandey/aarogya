'use client';

import Link from 'next/link';
import {
  useEffect,
  useId,
  useRef,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  ArrowLeft,
  CircleAlert,
  Info,
  LoaderCircle,
  RefreshCw,
  TriangleAlert,
  X,
  type LucideIcon,
} from 'lucide-react';
import { initials } from '@/lib/format';

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
  backHref,
  backLabel,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <div className="page-head">
      <div className="page-head-main">
        {backHref && (
          <Link href={backHref} className="back-link">
            <ArrowLeft size={15} /> {backLabel ?? 'Back'}
          </Link>
        )}
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1 className="page-title">{title}</h1>
        {subtitle && <p className="page-sub">{subtitle}</p>}
      </div>
      {actions && <div className="page-head-actions">{actions}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'mint',
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: LucideIcon;
  tone?: string;
  className?: string;
}) {
  return (
    <div className={cx('stat-card', `tone-${tone}`, className)}>
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        {Icon && (
          <span className="stat-icon">
            <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
          </span>
        )}
      </div>
      <div className="stat-value">{value}</div>
      {hint && <div className="stat-hint">{hint}</div>}
    </div>
  );
}

export function Badge({
  tone = 'neutral',
  children,
  dot = false,
  className,
}: {
  tone?: string;
  children: ReactNode;
  dot?: boolean;
  className?: string;
}) {
  return (
    <span className={cx('badge', `badge-${tone}`, className)}>
      {dot && <span className="badge-dot" aria-hidden="true" />}
      {children}
    </span>
  );
}

const STATUS_MAP: Record<string, { label: string; tone: string }> = {
  booked: { label: 'Booked', tone: 'neutral' },
  checked_in: { label: 'Waiting', tone: 'sun' },
  in_consult: { label: 'In consult', tone: 'sky' },
  completed: { label: 'Completed', tone: 'mint' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
  ordered: { label: 'To collect', tone: 'sun' },
  sample_collected: { label: 'Sample collected', tone: 'sky' },
  processing: { label: 'Processing', tone: 'lilac' },
  scheduled: { label: 'Scheduled', tone: 'sun' },
  in_progress: { label: 'In care', tone: 'sky' },
  draft: { label: 'Draft', tone: 'sun' },
  finalized: { label: 'Finalized', tone: 'mint' },
  pending: { label: 'Pending', tone: 'sun' },
  dispensed: { label: 'Dispensed', tone: 'mint' },
  urgent: { label: 'Urgent', tone: 'rose' },
  routine: { label: 'Routine', tone: 'neutral' },
  normal: { label: 'Normal', tone: 'mint' },
  high: { label: 'High', tone: 'rose' },
  low: { label: 'Low', tone: 'sun' },
  critical: { label: 'Critical', tone: 'danger' },
};

export function StatusBadge({ status, dot = true }: { status: string; dot?: boolean }) {
  const meta = STATUS_MAP[status] ?? { label: status.replace(/_/g, ' '), tone: 'neutral' };
  return (
    <Badge tone={meta.tone} dot={dot}>
      {meta.label}
    </Badge>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
}: {
  options: Array<{ value: T; label: string; count?: number }>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
}) {
  return (
    <div className={cx('segmented', className)} role="group" aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={cx('segmented-item', value === option.value && 'is-active')}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
          {option.count !== undefined && <span className="seg-count">{option.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  ariaLabel,
  disabled = false,
  className,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: ReactNode;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel ?? (typeof label === 'string' ? label : undefined)}
      disabled={disabled}
      className={cx('toggle', checked && 'is-on', className)}
      onClick={() => onChange(!checked)}
    >
      <span className="toggle-track" aria-hidden="true">
        <span className="toggle-thumb" />
      </span>
      {label && <span className="toggle-label">{label}</span>}
    </button>
  );
}

function useOverlay(open: boolean, onClose: () => void) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = window.setTimeout(() => panelRef.current?.focus(), 20);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
      previous?.focus?.();
    };
  }, [open, onClose]);
  return panelRef;
}

export function Modal({
  open,
  onClose,
  title,
  eyebrow,
  children,
  footer,
  size = 'md',
  hideClose = false,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  eyebrow?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  hideClose?: boolean;
}) {
  const titleId = useId();
  const panelRef = useOverlay(open, onClose);
  if (!open) return null;
  return (
    <div
      className="modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className={cx('modal', `modal-${size}`)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="modal-head">
          <div>
            {eyebrow && <div className="eyebrow">{eyebrow}</div>}
            <h2 id={titleId} className="modal-title">
              {title}
            </h2>
          </div>
          {!hideClose && (
            <button type="button" className="btn btn-icon btn-ghost" onClick={onClose} aria-label="Close dialog">
              <X size={19} />
            </button>
          )}
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Drawer({
  open,
  onClose,
  title,
  eyebrow,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  eyebrow?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const titleId = useId();
  const panelRef = useOverlay(open, onClose);
  if (!open) return null;
  return (
    <div
      className="drawer-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside ref={panelRef} className="drawer" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <div className="drawer-head">
          <div>
            {eyebrow && <div className="eyebrow">{eyebrow}</div>}
            <h2 id={titleId} className="modal-title">
              {title}
            </h2>
          </div>
          <button type="button" className="btn btn-icon btn-ghost" onClick={onClose} aria-label="Close panel">
            <X size={19} />
          </button>
        </div>
        <div className="drawer-body">{children}</div>
        {footer && <div className="drawer-foot">{footer}</div>}
      </aside>
    </div>
  );
}

export function Avatar({
  name,
  size = 'md',
  className,
}: {
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}) {
  let sum = 0;
  for (const ch of name) sum += ch.charCodeAt(0);
  return (
    <span className={cx('avatar', `avatar-${size}`, `avatar-t${sum % 5}`, className)} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  body?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx('empty-state', className)}>
      <span className="empty-icon">
        <Icon size={24} strokeWidth={1.7} aria-hidden="true" />
      </span>
      <h3>{title}</h3>
      {body && <p>{body}</p>}
      {action}
    </div>
  );
}

export function Skeleton({
  width = '100%',
  height = 16,
  radius = 10,
  className,
  style,
}: {
  width?: number | string;
  height?: number | string;
  radius?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span
      className={cx('skeleton', className)}
      style={{ width, height, borderRadius: radius, display: 'block', ...style }}
      aria-hidden="true"
    />
  );
}

export function LoadingBlock({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="loading-block" role="status">
      <LoaderCircle size={20} className="spin" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function Spinner({ size = 18, className }: { size?: number; className?: string }) {
  return <LoaderCircle size={size} className={cx('spin', className)} aria-hidden="true" />;
}

export function ErrorState({
  message,
  onRetry,
  title = 'We couldn’t load this',
}: {
  message: string;
  onRetry?: () => void;
  title?: string;
}) {
  return (
    <div className="error-state" role="alert">
      <span className="error-state-icon">
        <CircleAlert size={22} aria-hidden="true" />
      </span>
      <div>
        <h3>{title}</h3>
        <p>{message}</p>
      </div>
      {onRetry && (
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
          <RefreshCw size={14} /> Try again
        </button>
      )}
    </div>
  );
}

export function Banner({
  tone = 'info',
  title,
  children,
  action,
}: {
  tone?: 'info' | 'warning' | 'danger' | 'success';
  title?: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  const Icon = tone === 'warning' || tone === 'danger' ? TriangleAlert : tone === 'info' ? Info : CircleAlert;
  return (
    <div className={cx('banner', `banner-${tone}`)} role={tone === 'danger' ? 'alert' : 'note'}>
      <Icon size={18} className="banner-icon" aria-hidden="true" />
      <div className="banner-content">
        {title && <strong>{title}</strong>}
        {children && <div>{children}</div>}
      </div>
      {action && <div className="banner-action">{action}</div>}
    </div>
  );
}

export function LoadingRows({ rows = 3 }: { rows?: number }) {
  return (
    <div className="skeleton-stack" aria-hidden="true">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="skeleton-row">
          <Skeleton width={46} height={46} radius={14} />
          <div className="skeleton-row-text">
            <Skeleton width="44%" height={14} />
            <Skeleton width="68%" height={11} />
          </div>
          <Skeleton width={78} height={28} radius={99} />
        </div>
      ))}
    </div>
  );
}
