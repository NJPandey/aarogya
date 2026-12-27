import {
  Activity,
  Bell,
  Brain,
  CalendarDays,
  CalendarPlus,
  ChartNoAxesColumnIncreasing,
  CircleHelp,
  ClipboardList,
  ConciergeBell,
  Dumbbell,
  FileText,
  FlaskConical,
  Gauge,
  HeartPulse,
  LayoutDashboard,
  Package,
  Pill,
  ScrollText,
  ShieldCheck,
  Stethoscope,
  UserRoundCog,
  Users,
  Utensils,
  type LucideIcon,
} from 'lucide-react';

const ICONS: Record<string, LucideIcon> = {
  activity: Activity,
  bell: Bell,
  brain: Brain,
  calendar: CalendarDays,
  'calendar-plus': CalendarPlus,
  chart: ChartNoAxesColumnIncreasing,
  'clipboard-list': ClipboardList,
  'concierge-bell': ConciergeBell,
  dumbbell: Dumbbell,
  file: FileText,
  'flask-conical': FlaskConical,
  gauge: Gauge,
  'heart-pulse': HeartPulse,
  'layout-dashboard': LayoutDashboard,
  package: Package,
  pill: Pill,
  'scroll-text': ScrollText,
  'shield-check': ShieldCheck,
  stethoscope: Stethoscope,
  'user-round-cog': UserRoundCog,
  users: Users,
  utensils: Utensils,
};

export function AppIcon({
  name,
  size = 18,
  strokeWidth = 1.8,
  className,
}: {
  name: string;
  size?: number;
  strokeWidth?: number;
  className?: string;
}) {
  const Icon = ICONS[name] ?? CircleHelp;
  return <Icon size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
}

export function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="brand-mark"
    >
      <defs>
        <linearGradient id="brand-a" x1="5" y1="3" x2="42" y2="45" gradientUnits="userSpaceOnUse">
          <stop stopColor="#276A5C" />
          <stop offset="1" stopColor="#123B34" />
        </linearGradient>
        <radialGradient id="brand-b" cx="0" cy="0" r="1" gradientTransform="translate(35 11) rotate(128) scale(25)">
          <stop stopColor="#F6C780" stopOpacity=".7" />
          <stop offset="1" stopColor="#EBA44D" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="48" height="48" rx="15" fill="url(#brand-a)" />
      <rect width="48" height="48" rx="15" fill="url(#brand-b)" />
      <path
        d="M31.8 35.2c6.2-1.4 9.1-5.7 8.3-11-.7-5-5.8-8.7-10.9-7.3-5 1.4-7.3 6.5-11 8.8-2.9 1.8-5.8 4.1-5.8 7.7 0 4.6 4.6 7.4 9.9 6.7 3.5-.5 6.4-2.8 9.5-4.9Z"
        fill="#EEF4EE"
        fillOpacity=".95"
      />
      <path d="M25.5 19.5v14M18.5 26.5h14" stroke="#174A40" strokeWidth="3.6" strokeLinecap="round" />
      <circle cx="38.2" cy="37.5" r="4.2" fill="#EBA44D" />
    </svg>
  );
}

export function BrandLockup({ light = false }: { light?: boolean }) {
  return (
    <span className={`brand-lockup ${light ? 'brand-lockup-light' : ''}`}>
      <BrandMark size={36} />
      <span className="brand-word">
        Aarogya<span className="brand-os">OS</span>
      </span>
    </span>
  );
}

export type Tone = 'mint' | 'sky' | 'rose' | 'sand' | 'lilac' | 'apricot' | 'sun' | 'neutral';

export function CategoryArt({
  tone = 'mint',
  icon,
  className = '',
}: {
  tone?: Tone;
  icon: LucideIcon;
  className?: string;
}) {
  const Icon = icon;
  return (
    <span className={`category-art tone-${tone} ${className}`} aria-hidden="true">
      <svg viewBox="0 0 96 96" className="category-art-blob">
        <path
          d="M81 26c7 19-1 42-21 51-19 9-45 2-51-15-6-17 11-37 27-48C53 4 74 7 81 26Z"
          fill="currentColor"
          fillOpacity=".2"
        />
        <circle cx="22" cy="20" r="13" fill="currentColor" fillOpacity=".13" />
        <circle cx="79" cy="73" r="17" fill="currentColor" fillOpacity=".12" />
        <path
          d="M12 63c11 8 23 9 34 4"
          stroke="currentColor"
          strokeOpacity=".25"
          strokeWidth="2"
          strokeLinecap="round"
          fill="none"
        />
      </svg>
      <span className="category-art-icon">
        <Icon size={22} strokeWidth={1.8} />
      </span>
    </span>
  );
}
