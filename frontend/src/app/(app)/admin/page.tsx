'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  CalendarDays,
  FlaskConical,
  Gauge,
  ShieldCheck,
  UserRoundCog,
  Users,
} from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { auditActionLabel, auditMetadataEntries, auditTone } from '@/lib/audit';
import {
  firstName,
  formatDate,
  formatRelative,
  greeting,
  inr,
} from '@/lib/format';
import { useDocumentTitle } from '@/lib/hooks';
import type { AdminOverview } from '@/lib/types';
import { seatOverage, seatOverageMessage, seatProgressValue } from '@/lib/seat-usage';
import {
  Badge,
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  Skeleton,
  StatCard,
} from '@/components/ui';

const ROLE_CHIPS: Array<{ key: keyof AdminOverview['staff']; label: string }> = [
  { key: 'doctors', label: 'Doctors' },
  { key: 'assistants', label: 'Assistants' },
  { key: 'receptionists', label: 'Front desk' },
  { key: 'nurses', label: 'Nurses' },
  { key: 'pharmacists', label: 'Pharmacy' },
  { key: 'lab', label: 'Lab' },
  { key: 'other', label: 'Other roles' },
];

function weekdayShort(date: string): string {
  return new Intl.DateTimeFormat('en-IN', { weekday: 'short' }).format(new Date(`${date}T00:00:00`));
}

export default function AdminOverviewPage() {
  useDocumentTitle('Platform overview');
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ['admin', 'overview'],
    queryFn: () => api<AdminOverview>('/admin/overview'),
    refetchInterval: 45_000,
  });
  const data = query.data;
  const maxCount = Math.max(1, ...(data?.appointmentsSeries.map((day) => day.count) ?? [1]));

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow={`Platform · Founder console · ${formatDate(new Date().toISOString().slice(0, 10))}`}
        title={
          <>
            {greeting()}, <em className="title-accent">{firstName(user?.fullName ?? 'Founder')}.</em>
          </>
        }
        subtitle="Run the clinic account with confidence — staff, seats, volume and an audit trail, without opening a single private clinical note."
        actions={
          <>
            <Link href="/admin/audit" className="btn btn-secondary">
              <ShieldCheck size={16} /> Audit trail
            </Link>
            <Link href="/team" className="btn btn-primary">
              <UserRoundCog size={16} /> Team &amp; access
            </Link>
          </>
        }
      />

      {query.isError && <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />}

      {query.isLoading && (
        <>
          <div className="stat-grid">
            {Array.from({ length: 4 }).map((_, index) => (
              <div className="stat-card" key={index}>
                <Skeleton width="50%" height={12} />
                <Skeleton width="28%" height={38} />
                <Skeleton width="68%" height={11} />
              </div>
            ))}
          </div>
          <LoadingBlock label="Preparing your clinic overview…" />
        </>
      )}

      {data && (
        <>
          <div className="stat-grid">
            <StatCard
              label="Active team"
              value={data.staff.active}
              hint={`${data.staff.doctors} doctors · ${data.staff.active - data.staff.doctors} supporting staff`}
              icon={UserRoundCog}
              tone="mint"
            />
            <StatCard
              label="Patients on record"
              value={data.totalPatients}
              hint="Synthetic demo patients, one clinic account"
              icon={Users}
              tone="sun"
            />
            <StatCard
              label="Appointments · 7 days"
              value={data.last7Days.appointments}
              hint={`${data.last7Days.completedVisits} visits finalized`}
              icon={CalendarDays}
              tone="sky"
            />
            <StatCard
              label="Lab orders in flight"
              value={data.pendingLabOrders}
              hint="Ordered, collected or processing"
              icon={FlaskConical}
              tone="lilac"
            />
          </div>

          <div className="admin-grid">
            <div className="admin-main-col">
              <section className="card membership-card">
                <div className="membership-glow" aria-hidden="true" />
                <div className="membership-head">
                  <div>
                    <div className="eyebrow eyebrow-light">Current plan</div>
                    <h2>{data.clinic.planName}</h2>
                    <p>
                      {inr(data.clinic.planPriceInr)} <span>/ month</span> · renews {formatDate(data.planUsage.renewalDate)}
                    </p>
                  </div>
                  <Badge tone="mint" className="membership-active-badge">Active</Badge>
                </div>
                <div className="membership-seat-row">
                  <div className="membership-seat-copy">
                    <span>Team seats</span>
                    <strong>
                      {data.planUsage.seatsUsed} <small>of {data.planUsage.seatsTotal} seats in use</small>
                    </strong>
                  </div>
                  <span className="membership-seat-pct">{data.planUsage.utilizationPct}%</span>
                </div>
                <div
                  className="membership-progress"
                  role="progressbar"
                  aria-label="Team seats in use"
                  aria-valuenow={seatProgressValue(data.planUsage.seatsUsed, data.planUsage.seatsTotal)}
                  aria-valuemin={0}
                  aria-valuemax={data.planUsage.seatsTotal}
                  aria-valuetext={`${data.planUsage.seatsUsed} of ${data.planUsage.seatsTotal} seats in use`}
                >
                  <span style={{ width: `${Math.min(100, data.planUsage.utilizationPct)}%` }} />
                </div>
                {seatOverage(data.planUsage.seatsUsed, data.planUsage.seatsTotal) > 0 && (
                  <p className="membership-overage" role="status">
                    {seatOverageMessage(data.planUsage.seatsUsed, data.planUsage.seatsTotal)}
                  </p>
                )}
                <div className="membership-foot">
                  <span className="membership-note">Demo billing · no payment is processed here</span>
                  <Link href="/team" className="btn btn-sm membership-action">
                    Manage team <ArrowRight size={15} />
                  </Link>
                </div>
              </section>

              <section className="card chart-card">
                <div className="card-head">
                  <div>
                    <div className="eyebrow">Last 7 days</div>
                    <h2 className="card-title">Appointment rhythm</h2>
                    <p className="card-sub">
                      {data.last7Days.appointments} appointments · {data.last7Days.completedVisits} finalized visits
                    </p>
                  </div>
                  <div className="chart-legend" aria-hidden="true">
                    <span><i className="legend-dot legend-total" /> All</span>
                    <span><i className="legend-dot legend-completed" /> Completed</span>
                  </div>
                </div>
                <div className="chart-wrap" role="img" aria-label="Appointments per day over the last seven days">
                  {data.appointmentsSeries.map((day) => (
                    <div className="chart-col" key={day.date}>
                      <div className="chart-value">{day.count || ''}</div>
                      <div className="chart-bars">
                        <span
                          className="chart-bar chart-bar-total"
                          style={{ height: `${Math.max(3, (day.count / maxCount) * 100)}%` }}
                          title={`${formatDate(day.date)}: ${day.count} appointments`}
                        />
                        <span
                          className="chart-bar chart-bar-completed"
                          style={{ height: `${Math.max(3, (day.completed / maxCount) * 100)}%` }}
                          title={`${formatDate(day.date)}: ${day.completed} completed`}
                        />
                      </div>
                      <div className="chart-label">
                        <strong>{weekdayShort(day.date)}</strong>
                        <span>{day.date.slice(8)}</span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="chart-stats">
                  <div><span>Dispensed</span><strong>{data.last7Days.dispenses}</strong></div>
                  <div><span>Lab results released</span><strong>{data.last7Days.labOrdersCompleted}</strong></div>
                  <div><span>Visits finalized</span><strong>{data.last7Days.completedVisits}</strong></div>
                </div>
              </section>
            </div>

            <aside className="rail" aria-label="Clinic context">
              <section className="card rail-card">
                <div className="rail-head">
                  <div className="rail-title">
                    <span className="rail-icon tone-mint"><Users size={16} /></span>
                    <h3>Who is on the team</h3>
                  </div>
                </div>
                <div className="role-chip-list">
                  {ROLE_CHIPS.map((role) => (
                    <div key={role.key} className="role-chip-row">
                      <span>{role.label}</span>
                      <strong>{data.staff[role.key]}</strong>
                    </div>
                  ))}
                </div>
                <div className="rail-footnote">Platform admin seats: {data.staff.admins} · founder only</div>
              </section>

              <section className="card rail-card">
                <div className="rail-head">
                  <div className="rail-title">
                    <span className="rail-icon tone-sand"><ShieldCheck size={16} /></span>
                    <h3>Recent activity</h3>
                  </div>
                  <Link href="/admin/audit" className="link-btn">View all</Link>
                </div>
                {data.recentAudit.length === 0 ? (
                  <EmptyState icon={Gauge} title="No audit activity yet" body="Sensitive actions will be recorded here." />
                ) : (
                  <div className="recent-audit-list">
                    {data.recentAudit.slice(0, 6).map((entry) => (
                      <div key={entry.id} className="recent-audit">
                        <span className={`recent-audit-icon tone-${auditTone(entry.action)}`}>
                          <ShieldCheck size={13} />
                        </span>
                        <div>
                          <strong>{auditActionLabel(entry.action)}</strong>
                          <span>{entry.actorName} · {formatRelative(entry.createdAt)}</span>
                          {auditMetadataEntries(entry.metadata).length > 0 && (
                            <small>
                              {auditMetadataEntries(entry.metadata)
                                .slice(0, 2)
                                .map((item) => `${item.key}: ${item.value}`)
                                .join(' · ')}
                            </small>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
