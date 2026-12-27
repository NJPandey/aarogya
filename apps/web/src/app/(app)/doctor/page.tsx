'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  CalendarDays,
  CircleCheck,
  Clock,
  FlaskConical,
  Stethoscope,
  TriangleAlert,
  Users,
} from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import {
  firstName,
  followUpLabel,
  formatDate,
  formatRelative,
  formatTime,
  greeting,
  patientMeta,
  todayISO,
} from '@/lib/format';
import { useDocumentTitle } from '@/lib/hooks';
import type { Appointment, DoctorOverview, VisitFull } from '@/lib/types';
import {
  Avatar,
  Badge,
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  Skeleton,
  StatCard,
  StatusBadge,
  Toggle,
  cx,
} from '@/components/ui';
import { useToast } from '@/components/toast';

function weekdayLabel(date: string): string {
  return new Intl.DateTimeFormat('en-IN', { weekday: 'long' }).format(new Date(`${date}T00:00:00`));
}

function typeLabel(type: Appointment['type']): string {
  if (type === 'daycare') return 'Day care';
  if (type === 'followup') return 'Follow-up';
  return 'OPD';
}

function QueueRow({
  appointment,
  onStart,
  starting,
}: {
  appointment: Appointment;
  onStart: (id: string) => void;
  starting: boolean;
}) {
  const a = appointment;
  const condition = a.patient.conditions?.[0]?.name;
  const allergy = a.patient.allergies?.[0];
  const active = a.status === 'in_consult';
  return (
    <article className={cx('queue-row', active && 'is-active', a.status === 'completed' && 'is-done')}>
      <div className="token-box">
        <span>Token</span>
        <strong>{String(a.tokenNo).padStart(2, '0')}</strong>
      </div>
      <div className="queue-main">
        <div className="queue-title-line">
          <Link href={`/patients/${a.patient.id}`} className="queue-name">
            {a.patient.fullName}
          </Link>
          <span className="queue-sub">{patientMeta(a.patient.age, a.patient.gender)}</span>
        </div>
        <div className="queue-flags">
          {condition && <span className="chip chip-condition">{condition}</span>}
          {allergy && (
            <span className="chip chip-allergy">
              <TriangleAlert size={12} /> {allergy.allergen} allergy
            </span>
          )}
          {a.type === 'daycare' && <span className="chip chip-sky">Day care</span>}
        </div>
        <p className="queue-reason">{a.reason || 'General consultation'}</p>
        <div className="queue-meta">
          <Clock size={13} /> {formatTime(a.slot)} <span>·</span> {typeLabel(a.type)}
        </div>
      </div>
      <div className="queue-side">
        <StatusBadge status={a.status} />
        <div className="queue-action">
          {a.status === 'checked_in' && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onStart(a.id)}
              disabled={starting}
              aria-label={`Start consultation for ${a.patient.fullName}`}
            >
              {starting ? 'Starting…' : 'Start consult'}
              {!starting && <ArrowRight size={15} />}
            </button>
          )}
          {a.status === 'in_consult' && (
            <Link href={`/doctor/consult/${a.id}`} className="btn btn-primary btn-sm">
              Continue consult <ArrowRight size={15} />
            </Link>
          )}
          {a.status === 'completed' && (
            <Link
              href={a.visitId ? `/prescriptions/${a.visitId}` : `/patients/${a.patient.id}`}
              className="btn btn-secondary btn-sm"
            >
              {a.visitId ? 'View Rx' : 'View patient'} <ArrowUpRight size={14} />
            </Link>
          )}
          {a.status === 'booked' && <span className="queue-awaiting">Awaiting check-in</span>}
        </div>
      </div>
    </article>
  );
}

export default function DoctorTodayPage() {
  useDocumentTitle('Today');
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { toast } = useToast();
  const [hideCompleted, setHideCompleted] = useState(false);

  const overview = useQuery({
    queryKey: ['doctor', 'overview'],
    queryFn: () => api<DoctorOverview>('/doctor/overview'),
    refetchInterval: 30_000,
  });

  const startConsult = useMutation({
    mutationFn: (appointmentId: string) =>
      api<{ visit: VisitFull }>(`/appointments/${appointmentId}/start-consult`, {
        method: 'POST',
        body: {},
      }),
    onSuccess: (_result, appointmentId) => {
      queryClient.invalidateQueries({ queryKey: ['doctor', 'overview'] });
      router.push(`/doctor/consult/${appointmentId}`);
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const data = overview.data;
  const date = data?.date ?? todayISO();
  const waiting = data ? data.stats.checkedIn + data.stats.inConsult : 0;
  const visibleQueue = (data?.queue ?? []).filter(
    (appointment) => !hideCompleted || appointment.status !== 'completed',
  );

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow={`${weekdayLabel(date)} · ${formatDate(date)} · OPD`}
        title={
          <>
            {greeting()}, <em className="title-accent">Dr. {firstName(user?.fullName ?? 'Doctor')}.</em>
          </>
        }
        subtitle="Here’s your OPD at a glance. Every patient’s story is a click away — no paper files, no guessing."
        actions={
          <Link href="/patients" className="btn btn-secondary">
            <Users size={16} /> All patients
          </Link>
        }
      />

      {overview.isError && (
        <ErrorState message={errorMessage(overview.error)} onRetry={() => void overview.refetch()} />
      )}

      {overview.isLoading && (
        <>
          <div className="stat-grid">
            {Array.from({ length: 4 }).map((_, i) => (
              <div className="stat-card" key={i}>
                <Skeleton width="48%" height={12} />
                <Skeleton width="36%" height={38} />
                <Skeleton width="68%" height={11} />
              </div>
            ))}
          </div>
          <LoadingBlock label="Loading today’s OPD…" />
        </>
      )}

      {data && (
        <>
          <div className="stat-grid">
            <StatCard
              label="Patients today"
              value={data.stats.total}
              hint={`${data.stats.completed} completed · ${data.stats.booked} booked ahead`}
              icon={Stethoscope}
              tone="mint"
            />
            <StatCard
              label="Waiting now"
              value={waiting}
              hint={`${data.stats.checkedIn} checked in · ${data.stats.inConsult} in consult`}
              icon={Clock}
              tone="sun"
            />
            <StatCard
              label="Completed"
              value={data.stats.completed}
              hint="Records finalized & handed off"
              icon={CircleCheck}
              tone="sky"
            />
            <StatCard
              label="Results ready"
              value={data.stats.resultsReady}
              hint="Lab reports to review when you’re ready"
              icon={FlaskConical}
              tone="lilac"
            />
          </div>

          <div className="dash-grid">
            <section className="card queue-card" aria-label="Today’s OPD queue">
              <div className="card-head">
                <div>
                  <div className="eyebrow">Live queue</div>
                  <h2 className="card-title">Today’s OPD</h2>
                  <p className="card-sub">
                    {data.queue.length === 0
                      ? 'No patients booked for today.'
                      : `${data.queue.length} patients · sorted by token`}
                  </p>
                </div>
                <Toggle
                  checked={hideCompleted}
                  onChange={setHideCompleted}
                  label="Hide completed"
                  ariaLabel="Hide completed visits"
                />
              </div>

              {visibleQueue.length === 0 ? (
                <EmptyState
                  icon={CalendarDays}
                  title={data.queue.length === 0 ? 'A clear day ahead' : 'All done for now'}
                  body={
                    data.queue.length === 0
                      ? 'New bookings and walk-ins from reception will appear here automatically.'
                      : 'Completed visits are hidden by your filter. Switch it off to see the full day.'
                  }
                  action={
                    hideCompleted ? (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setHideCompleted(false)}>
                        Show completed visits
                      </button>
                    ) : undefined
                  }
                />
              ) : (
                <div className="queue-list">
                  {visibleQueue.map((appointment) => (
                    <QueueRow
                      key={appointment.id}
                      appointment={appointment}
                      onStart={(id) => startConsult.mutate(id)}
                      starting={startConsult.isPending && startConsult.variables === appointment.id}
                    />
                  ))}
                </div>
              )}
              <div className="queue-footnote">
                <span className="live-dot" aria-hidden="true" /> Queue refreshes every 30 seconds
              </div>
            </section>

            <aside className="rail" aria-label="Clinical context">
              <section className="card rail-card">
                <div className="rail-head">
                  <div className="rail-title">
                    <span className="rail-icon tone-sky"><FlaskConical size={16} /></span>
                    <h3>Results ready</h3>
                  </div>
                  <Badge tone={data.resultsReady.length > 0 ? 'sky' : 'neutral'}>{data.resultsReady.length}</Badge>
                </div>
                {data.resultsReady.length === 0 ? (
                  <p className="rail-empty">No lab reports are waiting for review.</p>
                ) : (
                  <div className="rail-list">
                    {data.resultsReady.slice(0, 3).map((result) => (
                      <Link
                        key={result.orderId}
                        href={`/patients/${result.patientId}?tab=labs`}
                        className="rail-item"
                      >
                        <Avatar name={result.patientName} size="sm" />
                        <span className="rail-item-copy">
                          <strong>{result.patientName}</strong>
                          <small>{result.testName} · {formatRelative(result.completedAt)}</small>
                        </span>
                        <StatusBadge status={result.flag ?? 'normal'} dot={false} />
                      </Link>
                    ))}
                  </div>
                )}
              </section>

              <section className="card rail-card">
                <div className="rail-head">
                  <div className="rail-title">
                    <span className="rail-icon tone-sun"><CalendarClock size={16} /></span>
                    <h3>Follow-ups</h3>
                  </div>
                  <Badge tone={data.followUps.length > 0 ? 'sun' : 'neutral'}>{data.followUps.length}</Badge>
                </div>
                {data.followUps.length === 0 ? (
                  <p className="rail-empty">Nothing due in the next seven days.</p>
                ) : (
                  <div className="rail-list">
                    {data.followUps.slice(0, 3).map((follow) => (
                      <Link key={`${follow.patientId}-${follow.visitId}`} href={`/patients/${follow.patientId}`} className="rail-item">
                        <span className="follow-date">
                          <strong>{followUpLabel(follow.followUpDate, date)}</strong>
                          <small>{formatDate(follow.followUpDate)}</small>
                        </span>
                        <span className="rail-item-copy">
                          <strong>{follow.patientName}</strong>
                          <small>{patientMeta(follow.age, follow.gender)} · {follow.chiefComplaint}</small>
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </section>

              <section className="card rail-card">
                <div className="rail-head">
                  <div className="rail-title">
                    <span className="rail-icon tone-mint"><Activity size={16} /></span>
                    <h3>Recently seen</h3>
                  </div>
                </div>
                {data.recentPatients.length === 0 ? (
                  <p className="rail-empty">Finalized visits will show up here.</p>
                ) : (
                  <div className="rail-list">
                    {data.recentPatients.slice(0, 3).map((patient) => (
                      <Link key={patient.id} href={`/patients/${patient.id}`} className="rail-item">
                        <Avatar name={patient.fullName} size="sm" />
                        <span className="rail-item-copy">
                          <strong>{patient.fullName}</strong>
                          <small>{patient.diagnosis} · {formatDate(patient.lastVisitDate)}</small>
                        </span>
                      </Link>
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
