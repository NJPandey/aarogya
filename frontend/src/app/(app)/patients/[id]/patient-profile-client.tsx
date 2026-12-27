'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  CalendarDays,
  CircleCheck,
  Clock,
  FileText,
  FlaskConical,
  HeartPulse,
  MapPin,
  Phone,
  Pill,
  Printer,
  ShieldCheck,
  Stethoscope,
  TriangleAlert,
  UserPlus,
} from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { hasPermission } from '@/lib/access';
import {
  followUpLabel,
  formatDate,
  formatLabResult,
  formatTime,
  genderLabel,
  patientMeta,
  todayISO,
} from '@/lib/format';
import { useDocumentTitle } from '@/lib/hooks';
import type {
  Appointment,
  DaycareSession,
  LabOrder,
  PatientDetail,
  VisitFull,
  VisitSummary,
  VitalsWithBmi,
} from '@/lib/types';
import {
  Avatar,
  Badge,
  EmptyState,
  ErrorState,
  LoadingBlock,
  StatCard,
  StatusBadge,
  cx,
} from '@/components/ui';
import { useToast } from '@/components/toast';

type Tab = 'overview' | 'timeline' | 'visits' | 'prescriptions' | 'labs';
const CLINICAL_TABS: Tab[] = ['overview', 'timeline', 'visits', 'prescriptions', 'labs'];

function isTab(value: string | undefined): value is Tab {
  return !!value && (CLINICAL_TABS as string[]).includes(value);
}

function appointmentTypeLabel(type: string): string {
  if (type === 'daycare') return 'Day care';
  if (type === 'followup') return 'Follow-up';
  return 'OPD';
}

function labStatusLabel(status: string): string {
  if (status === 'ordered') return 'Awaiting sample';
  if (status === 'sample_collected') return 'Sample collected';
  if (status === 'processing') return 'Processing';
  return 'Result ready';
}

function vitalTileList(vitals: VitalsWithBmi): Array<{ label: string; value: string }> {
  const list: Array<{ label: string; value: string }> = [];
  if (vitals.bpSystolic && vitals.bpDiastolic) list.push({ label: 'BP', value: `${vitals.bpSystolic}/${vitals.bpDiastolic}` });
  if (vitals.pulse) list.push({ label: 'Pulse', value: `${vitals.pulse}/min` });
  if (vitals.temperatureC) list.push({ label: 'Temp', value: `${vitals.temperatureC}°C` });
  if (vitals.spo2) list.push({ label: 'SpO₂', value: `${vitals.spo2}%` });
  if (vitals.respRate) list.push({ label: 'Resp.', value: `${vitals.respRate}/min` });
  if (vitals.weightKg) list.push({ label: 'Weight', value: `${vitals.weightKg} kg` });
  if (vitals.heightCm) list.push({ label: 'Height', value: `${vitals.heightCm} cm` });
  if (vitals.bmi) list.push({ label: 'BMI', value: String(vitals.bmi) });
  return list;
}

function VitalsTiles({ vitals }: { vitals: VitalsWithBmi }) {
  const tiles = vitalTileList(vitals);
  if (tiles.length === 0) return <p className="muted-text">No vitals recorded for this visit.</p>;
  return (
    <div className="vital-tiles">
      {tiles.map((tile) => (
        <div key={tile.label} className="vital-tile">
          <span>{tile.label}</span>
          <strong>{tile.value}</strong>
        </div>
      ))}
    </div>
  );
}

function visitLink(visit: VisitSummary, canViewPrescription: boolean): { href: string; label: string } | null {
  if (visit.status === 'draft') return { href: `/doctor/consult/${visit.appointmentId}`, label: 'Continue draft' };
  if (canViewPrescription) return { href: `/prescriptions/${visit.id}`, label: 'View prescription' };
  return null;
}

export function PatientProfileClient({
  patientId,
  initialTab,
}: {
  patientId: string;
  initialTab?: string;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { toast } = useToast();
  const [tab, setTab] = useState<Tab>(isTab(initialTab) ? initialTab : 'overview');

  useEffect(() => {
    if (isTab(initialTab)) setTab(initialTab);
  }, [initialTab]);

  const query = useQuery({
    queryKey: ['patient', patientId],
    queryFn: () => api<PatientDetail>(`/patients/${patientId}`),
    retry: false,
  });
  const data = query.data;
  const patient = data?.patient;
  useDocumentTitle(patient ? `${patient.fullName} · Patient` : 'Patient');

  const startConsult = useMutation({
    mutationFn: (appointmentId: string) =>
      api<{ visit: VisitFull }>(`/appointments/${appointmentId}/start-consult`, {
        method: 'POST',
        body: {},
      }),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['doctor', 'overview'] });
      router.push(`/doctor/consult/${result.visit.appointmentId}`);
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  if (query.isError) {
    return (
      <div className="page-stack">
        <Link href="/patients" className="back-link">
          <ArrowLeft size={15} /> Patients
        </Link>
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      </div>
    );
  }

  if (!data || !patient) {
    return (
      <div className="page-stack">
        <div className="card">
          <LoadingBlock label="Opening the patient’s story…" />
        </div>
      </div>
    );
  }

  const clinical = patient.clinicalAccess;
  const appointments = data.appointments ?? [];
  const visits = data.visits ?? [];
  const finalizedVisits = visits.filter((visit) => visit.status === 'finalized');
  const labs = data.labs ?? [];
  const daycareSessions = data.daycareSessions ?? [];
  const latestVisit = visits[0] ?? null;
  const latestFinalized = finalizedVisits[0] ?? null;
  const canPrescribeView = hasPermission(user, 'visits.read');

  const today = todayISO();
  const activeAppointment =
    hasPermission(user, 'appointments.consult')
      ? appointments.find(
          (appointment) =>
            appointment.doctorId === user?.id &&
            appointment.date === today &&
            (appointment.status === 'checked_in' || appointment.status === 'in_consult'),
        )
      : undefined;

  const selectTab = (next: Tab) => {
    setTab(next);
    router.replace(`/patients/${patientId}?tab=${next}`, { scroll: false });
  };

  const tabs: Array<{ value: Tab; label: string; count?: number }> = [
    { value: 'overview', label: 'Overview' },
    { value: 'timeline', label: 'Timeline' },
    { value: 'visits', label: 'Visits', count: visits.length },
    {
      value: 'prescriptions',
      label: 'Prescriptions',
      count: finalizedVisits.filter((visit) => visit.medicines.length > 0).length,
    },
    { value: 'labs', label: 'Labs', count: labs.length },
  ];

  return (
    <div className="page-stack profile-page">
      <div className="profile-topline no-print">
        <Link href="/patients" className="back-link">
          <ArrowLeft size={15} /> Patients
        </Link>
      </div>

      <section className="card profile-hero">
        <div className="profile-hero-main">
          <Avatar name={patient.fullName} size="xl" />
          <div className="profile-hero-copy">
            <div className="eyebrow">
              Patient record · {patient.code}
            </div>
            <h1 className="profile-name">{patient.fullName}</h1>
            <div className="profile-meta">
              <span>{patientMeta(patient.age, patient.gender)}</span>
              {patient.bloodGroup && <span className="blood-pill">{patient.bloodGroup}</span>}
              <a href={`tel:${patient.phone}`} className="profile-phone">
                <Phone size={13} /> {patient.phone}
              </a>
              {patient.city && (
                <span className="profile-location">
                  <MapPin size={13} /> {patient.city}
                </span>
              )}
            </div>
            {clinical && (patient.allergies?.length || patient.conditions?.length) ? (
              <div className="profile-hero-flags">
                {patient.allergies?.map((allergy) => (
                  <span
                    key={allergy.allergen}
                    className={cx('chip', 'chip-allergy', allergy.severity === 'severe' && 'is-severe')}
                  >
                    <TriangleAlert size={12} /> {allergy.allergen}
                    {allergy.reaction ? ` · ${allergy.reaction}` : ''}
                  </span>
                ))}
                {patient.conditions?.map((condition) => (
                  <span key={condition.name} className="chip chip-condition">{condition.name}</span>
                ))}
              </div>
            ) : null}
          </div>
        </div>
        <div className="profile-hero-actions">
          {activeAppointment && (
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={() => startConsult.mutate(activeAppointment.id)}
              disabled={startConsult.isPending}
            >
              {startConsult.isPending
                ? 'Starting…'
                : activeAppointment.status === 'in_consult'
                  ? 'Continue consultation'
                  : 'Start consultation'}
              {!startConsult.isPending && <ArrowRight size={16} />}
            </button>
          )}
          {hasPermission(user, 'appointments.consult') && !activeAppointment && (
            <span className="profile-action-note">No active visit today · reception can add them to the queue.</span>
          )}
          {user?.homePath === '/reception' && (
            <Link href="/reception" className="btn btn-secondary btn-lg">
              <UserPlus size={16} /> Go to front desk
            </Link>
          )}
          {user?.homePath === '/nurse' && (
            <Link href="/nurse" className="btn btn-secondary btn-lg">
              <HeartPulse size={16} /> Go to care floor
            </Link>
          )}
        </div>
      </section>

      {clinical ? (
        <>
          <div className="stat-grid stat-grid-3">
            <StatCard
              label="Visits recorded"
              value={patient.stats.totalVisits}
              hint={patient.stats.lastVisitDate ? `Last seen ${formatDate(patient.stats.lastVisitDate)}` : 'No finalized visits yet'}
              icon={Stethoscope}
              tone="mint"
            />
            <StatCard
              label="Next appointment"
              value={patient.stats.nextAppointmentDate ? formatDate(patient.stats.nextAppointmentDate) : 'Not booked'}
              hint={patient.stats.nextAppointmentDate ? 'Reception has them on the board' : 'Reception can book a slot'}
              icon={CalendarDays}
              tone="sun"
            />
            <StatCard
              label="Follow-up"
              value={patient.stats.followUpDate ? formatDate(patient.stats.followUpDate) : 'Not set'}
              hint={patient.stats.followUpDate ? followUpLabel(patient.stats.followUpDate) : 'Set during a consultation'}
              icon={CalendarClock}
              tone="sky"
            />
          </div>

          <div className="tabs" role="tablist" aria-label="Patient record sections">
            {tabs.map((item) => (
              <button
                key={item.value}
                type="button"
                role="tab"
                aria-selected={tab === item.value}
                className={cx('tab', tab === item.value && 'is-active')}
                onClick={() => selectTab(item.value)}
              >
                {item.label}
                {item.count !== undefined && <span className="tab-count">{item.count}</span>}
              </button>
            ))}
          </div>

          {tab === 'overview' && (
            <div className="profile-grid">
              <div className="profile-main-col">
                <section className="card">
                  <div className="card-head">
                    <div>
                      <div className="eyebrow">Latest consultation</div>
                      <h2 className="card-title">
                        {latestFinalized ? formatDate(latestFinalized.visitDate) : 'No finalized visit yet'}
                      </h2>
                    </div>
                    {latestFinalized && canPrescribeView && (
                      <Link href={`/prescriptions/${latestFinalized.id}`} className="btn btn-secondary btn-sm">
                        <FileText size={15} /> Open prescription
                      </Link>
                    )}
                  </div>
                  {latestFinalized ? (
                    <>
                      <p className="latest-complaint">{latestFinalized.chiefComplaint || 'No chief complaint recorded.'}</p>
                      <p className="latest-sub">
                        {latestFinalized.doctorName} · {latestFinalized.duration || 'duration not recorded'}
                        {latestFinalized.severity !== null ? ` · severity ${latestFinalized.severity}/10` : ''}
                      </p>
                      <div className="diagnosis-chips">
                        {latestFinalized.diagnoses.map((diagnosis) => (
                          <span key={diagnosis.id} className="dx-chip">
                            <code>{diagnosis.code}</code> {diagnosis.name}
                          </span>
                        ))}
                      </div>
                      {latestFinalized.clinicalNotes && (
                        <p className="latest-notes">{latestFinalized.clinicalNotes}</p>
                      )}
                      {latestFinalized.planItems.length > 0 && (
                        <div className="latest-plan">
                          <h3>Lifestyle plan</h3>
                          <ul>
                            {latestFinalized.planItems.map((item) => (
                              <li key={item.id}>{item.text}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      <div className="latest-foot">
                        <span><Pill size={14} /> {latestFinalized.medicines.length} medicine{latestFinalized.medicines.length === 1 ? '' : 's'}</span>
                        {latestFinalized.followUpDate && (
                          <span><CalendarClock size={14} /> Follow-up {formatDate(latestFinalized.followUpDate)}</span>
                        )}
                      </div>
                    </>
                  ) : (
                    <EmptyState
                      icon={Stethoscope}
                      title="The story starts here"
                      body={
                        latestVisit?.status === 'draft'
                          ? 'A consultation draft is in progress. Finalize it to add the first visit to the timeline.'
                          : 'No finalized consultation has been recorded for this patient yet.'
                      }
                    />
                  )}
                </section>

                {latestFinalized && (
                  <section className="card">
                    <div className="card-head">
                      <div>
                        <div className="eyebrow">Last recorded</div>
                        <h2 className="card-title">Vitals snapshot</h2>
                      </div>
                    </div>
                    <VitalsTiles vitals={latestFinalized.vitals} />
                  </section>
                )}
              </div>
              <aside className="profile-side-col">
                <section className="card rail-card">
                  <div className="rail-head">
                    <div className="rail-title">
                      <span className="rail-icon tone-rose"><TriangleAlert size={16} /></span>
                      <h3>Allergies</h3>
                    </div>
                  </div>
                  {patient.allergies && patient.allergies.length > 0 ? (
                    <ul className="allergy-list">
                      {patient.allergies.map((allergy) => (
                        <li key={allergy.allergen}>
                          <div>
                            <strong>{allergy.allergen}</strong>
                            {allergy.reaction && <span>{allergy.reaction}</span>}
                          </div>
                          <Badge tone={allergy.severity === 'severe' ? 'danger' : allergy.severity === 'moderate' ? 'sun' : 'neutral'}>
                            {allergy.severity}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="rail-empty">No known allergies recorded.</p>
                  )}
                </section>
                <section className="card rail-card">
                  <div className="rail-head">
                    <div className="rail-title">
                      <span className="rail-icon tone-mint"><Activity size={16} /></span>
                      <h3>Long-standing conditions</h3>
                    </div>
                  </div>
                  {patient.conditions && patient.conditions.length > 0 ? (
                    <ul className="condition-list">
                      {patient.conditions.map((condition) => (
                        <li key={condition.name}>
                          <strong>{condition.name}</strong>
                          <span>{condition.sinceYear ? `Since ${condition.sinceYear}` : 'Ongoing'}{condition.notes ? ` · ${condition.notes}` : ''}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="rail-empty">No long-standing conditions recorded.</p>
                  )}
                </section>
                <section className="card rail-card">
                  <div className="rail-head">
                    <div className="rail-title">
                      <span className="rail-icon tone-sky"><CalendarDays size={16} /></span>
                      <h3>Upcoming appointment</h3>
                    </div>
                  </div>
                  {appointments.find((appointment) => appointment.date >= today && appointment.status !== 'cancelled') ? (
                    (() => {
                      const next = appointments
                        .filter((appointment) => appointment.date >= today && appointment.status !== 'cancelled')
                        .sort((a, b) => `${a.date} ${a.slot}`.localeCompare(`${b.date} ${b.slot}`))[0];
                      return (
                        <div className="next-appointment">
                          <strong>{formatDate(next.date)} · {formatTime(next.slot)}</strong>
                          <span>{next.doctor.fullName} · {appointmentTypeLabel(next.type)}</span>
                          <StatusBadge status={next.status} />
                        </div>
                      );
                    })()
                  ) : (
                    <p className="rail-empty">No upcoming appointment booked.</p>
                  )}
                </section>
              </aside>
            </div>
          )}

          {tab === 'timeline' && (
            <TimelineTab
              patientId={patientId}
              visits={visits}
              labs={labs}
              daycareSessions={daycareSessions}
            />
          )}

          {tab === 'visits' && (
            <VisitsTab visits={visits} canViewPrescription={canPrescribeView} />
          )}

          {tab === 'prescriptions' && (
            <PrescriptionsTab visits={finalizedVisits} />
          )}

          {tab === 'labs' && <LabsTab labs={labs} />}
        </>
      ) : (
        <ReceptionPatientView data={data} />
      )}
    </div>
  );
}

function TimelineTab({
  patientId,
  visits,
  labs,
  daycareSessions,
}: {
  patientId: string;
  visits: VisitSummary[];
  labs: LabOrder[];
  daycareSessions: DaycareSession[];
}) {
  const events: Array<{
    key: string;
    at: string;
    date: string;
    icon: typeof Stethoscope;
    tone: string;
    title: string;
    body: string;
    href?: string;
    linkLabel?: string;
  }> = [
    ...visits.map((visit) => ({
      key: `visit-${visit.id}`,
      at: visit.finalizedAt ?? `${visit.visitDate}T00:00:00.000Z`,
      date: visit.visitDate,
      icon: Stethoscope,
      tone: visit.status === 'draft' ? 'sun' : 'mint',
      title:
        visit.status === 'draft'
          ? 'Consultation in progress'
          : visit.diagnoses[0]?.name ?? visit.chiefComplaint ?? 'Consultation',
      body:
        visit.status === 'draft'
          ? 'Draft visit with the doctor — not yet part of the finalized record.'
          : `${visit.chiefComplaint || 'Consultation'} · ${visit.doctorName}`,
      href: visit.status === 'draft' ? `/doctor/consult/${visit.appointmentId}` : `/prescriptions/${visit.id}`,
      linkLabel: visit.status === 'draft' ? 'Continue draft' : 'View prescription',
    })),
    ...labs.map((lab) => ({
      key: `lab-${lab.id}`,
      at: lab.completedAt ?? lab.sampleCollectedAt ?? lab.orderedAt,
      date: (lab.completedAt ?? lab.orderedAt).slice(0, 10),
      icon: FlaskConical,
      tone: lab.status === 'completed' ? (lab.resultFlag === 'critical' ? 'rose' : 'sky') : 'sand',
      title: `${lab.testName} · ${labStatusLabel(lab.status)}`,
      body:
        lab.status === 'completed'
          ? `${formatLabResult(lab.resultValue, lab.resultUnit)}${lab.resultFlag ? ` · ${lab.resultFlag}` : ''}`
          : `${lab.priority === 'urgent' ? 'Urgent order' : 'Ordered'} by ${lab.doctorName}`,
      href: `/patients/${patientId}?tab=labs`,
      linkLabel: 'Open labs',
    })),
    ...daycareSessions.map((session) => ({
      key: `care-${session.id}`,
      at: `${session.sessionDate}T${session.scheduledTime || '00:00'}:00.000Z`,
      date: session.sessionDate,
      icon: HeartPulse,
      tone: session.status === 'completed' ? 'mint' : 'rose',
      title: session.plannedProcedure,
      body: `${session.doctor.fullName} · ${session.status === 'completed' ? 'Day care completed' : session.status === 'in_progress' ? 'In care' : 'Day care scheduled'}`,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  if (events.length === 0) {
    return (
      <div className="card">
        <EmptyState icon={Clock} title="No history yet" body="Visits, lab results and day-care sessions will appear here as they happen." />
      </div>
    );
  }
  return (
    <section className="card timeline-card" aria-label="Patient timeline">
      <div className="timeline">
        {events.map((event) => (
          <div key={event.key} className="timeline-item">
            <div className="timeline-date">{formatDate(event.date)}</div>
            <div className={cx('timeline-node', `tone-${event.tone}`)}>
              <event.icon size={16} />
            </div>
            <div className="timeline-body">
              <div className="timeline-title-line">
                <h3>{event.title}</h3>
                {event.href && event.linkLabel && (
                  <Link href={event.href} className="timeline-link">
                    {event.linkLabel} <ArrowUpRight size={14} />
                  </Link>
                )}
              </div>
              <p>{event.body}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function VisitsTab({ visits, canViewPrescription }: { visits: VisitSummary[]; canViewPrescription: boolean }) {
  if (visits.length === 0) {
    return (
      <div className="card">
        <EmptyState icon={Stethoscope} title="No consultations yet" body="Finalized visits will appear here with their diagnosis and plan." />
      </div>
    );
  }
  return (
    <div className="record-list">
      {visits.map((visit) => {
        const link = visitLink(visit, canViewPrescription);
        return (
          <article className="card record-card" key={visit.id}>
            <div className="record-card-head">
              <div>
                <div className="eyebrow">{formatDate(visit.visitDate)} · {visit.doctorName}</div>
                <h2 className="card-title">{visit.chiefComplaint || 'Consultation'}</h2>
              </div>
              <div className="record-card-actions">
                <StatusBadge status={visit.status} />
                {link && (
                  <Link href={link.href} className="btn btn-secondary btn-sm">
                    {link.label} <ArrowUpRight size={14} />
                  </Link>
                )}
              </div>
            </div>
            <div className="record-card-meta">
              {visit.duration && <span><Clock size={13} /> {visit.duration}</span>}
              {visit.severity !== null && <span>Severity {visit.severity}/10</span>}
              {visit.followUpDate && <span><CalendarClock size={13} /> Follow-up {formatDate(visit.followUpDate)}</span>}
            </div>
            <div className="diagnosis-chips">
              {visit.diagnoses.map((diagnosis) => (
                <span key={diagnosis.id} className="dx-chip">
                  <code>{diagnosis.code}</code> {diagnosis.name}
                </span>
              ))}
            </div>
            <div className="record-card-foot">
              <span><Pill size={14} /> {visit.medicines.length} medicine{visit.medicines.length === 1 ? '' : 's'}</span>
              <span><FileText size={14} /> {visit.planItems.length} lifestyle item{visit.planItems.length === 1 ? '' : 's'}</span>
            </div>
          </article>
        );
      })}
    </div>
  );
}

function PrescriptionsTab({ visits }: { visits: VisitSummary[] }) {
  const withMeds = visits.filter((visit) => visit.medicines.length > 0);
  if (withMeds.length === 0) {
    return (
      <div className="card">
        <EmptyState icon={Pill} title="No prescriptions yet" body="Medicines prescribed during a finalized consultation will be listed here." />
      </div>
    );
  }
  return (
    <div className="record-list">
      {withMeds.map((visit) => (
        <article className="card record-card" key={visit.id}>
          <div className="record-card-head">
            <div>
              <div className="eyebrow">{formatDate(visit.visitDate)} · {visit.doctorName}</div>
              <h2 className="card-title">Prescription · {visit.diagnoses[0]?.name ?? visit.chiefComplaint}</h2>
            </div>
            <Link href={`/prescriptions/${visit.id}`} className="btn btn-secondary btn-sm">
              <Printer size={15} /> View &amp; print
            </Link>
          </div>
          <ul className="mini-prescription-list">
            {visit.medicines.map((medicine) => (
              <li key={medicine.id}>
                <div>
                  <strong>{medicine.drugName} {medicine.strength}</strong>
                  <span>{medicine.dose} · {medicine.frequency}{medicine.timing ? ` · ${medicine.timing}` : ''}</span>
                </div>
                <span>{medicine.durationDays} days · qty {medicine.quantity}</span>
              </li>
            ))}
          </ul>
        </article>
      ))}
    </div>
  );
}

function LabsTab({ labs }: { labs: LabOrder[] }) {
  if (labs.length === 0) {
    return (
      <div className="card">
        <EmptyState icon={FlaskConical} title="No investigations yet" body="Tests ordered during a consultation appear here with their status and results." />
      </div>
    );
  }
  return (
    <div className="record-list">
      {labs.map((lab) => (
        <article key={lab.id} className={cx('card lab-record', lab.resultFlag === 'critical' && 'is-critical')}>
          <div className="lab-record-head">
            <div className="lab-record-title">
              <span className={cx('lab-tone', lab.status === 'completed' ? 'tone-sky' : 'tone-sand')}>
                <FlaskConical size={18} />
              </span>
              <div>
                <h2>{lab.testName}</h2>
                <p>
                  {lab.status === 'completed'
                    ? `Released ${formatDate(lab.completedAt)} · ${lab.doctorName}`
                    : `${lab.priority === 'urgent' ? 'Urgent · ' : ''}${labStatusLabel(lab.status)} · ordered ${formatDate(lab.orderedAt)}`}
                </p>
              </div>
            </div>
            <div className="lab-record-badges">
              {lab.priority === 'urgent' && <StatusBadge status="urgent" />}
              <StatusBadge status={lab.status} />
            </div>
          </div>
          {lab.status === 'completed' ? (
            <>
              <div className="lab-result-row">
                <div className="lab-result-value">
                  <span className="eyebrow">Result</span>
                  <strong>{formatLabResult(lab.resultValue, lab.resultUnit)}</strong>
                </div>
                {lab.referenceRange && (
                  <div className="lab-result-ref">
                    <span className="eyebrow">Reference</span>
                    <span>{lab.referenceRange}</span>
                  </div>
                )}
                {lab.resultFlag && (
                  <div className="lab-result-flag">
                    <StatusBadge status={lab.resultFlag} />
                  </div>
                )}
              </div>
              {lab.resultNotes && <p className="lab-result-notes">{lab.resultNotes}</p>}
            </>
          ) : (
            <div className="lab-progress">
              {['ordered', 'sample_collected', 'processing', 'completed'].map((step, index) => {
                const order = ['ordered', 'sample_collected', 'processing', 'completed'];
                const current = order.indexOf(lab.status);
                return (
                  <div key={step} className={cx('lab-progress-step', index <= current && 'is-done')}>
                    <span className="lab-progress-dot">{index < current ? <CircleCheck size={12} /> : index + 1}</span>
                    <span>{step === 'ordered' ? 'Ordered' : step === 'sample_collected' ? 'Sample' : step === 'processing' ? 'Processing' : 'Result'}</span>
                  </div>
                );
              })}
            </div>
          )}
          {lab.clinicalNote && <p className="lab-clinical-note"><FileText size={14} /> {lab.clinicalNote}</p>}
        </article>
      ))}
    </div>
  );
}

function ReceptionPatientView({ data }: { data: PatientDetail }) {
  const { user } = useAuth();
  const p = data.patient;
  const appointments = data.appointments ?? [];
  const canViewAppointments = hasPermission(user, 'appointments.read');
  return (
    <>
      <div className="privacy-note">
        <ShieldCheck size={16} />
        <span>
          {canViewAppointments
            ? 'Front desk view — contact details and appointment history only. Clinical notes are restricted to the treating team.'
            : 'Contact details only. Clinical notes and appointment history are restricted to the treating team.'}
        </span>
      </div>
      <div className="profile-grid">
        <div className="profile-main-col">
          <section className="card">
            <div className="card-head">
              <div>
                <div className="eyebrow">Contact details</div>
                <h2 className="card-title">How to reach them</h2>
              </div>
            </div>
            <dl className="info-grid">
              <div>
                <dt><Phone size={14} /> Mobile</dt>
                <dd><a href={`tel:${p.phone}`}>{p.phone}</a></dd>
              </div>
              <div>
                <dt>Date of birth</dt>
                <dd>{formatDate(p.dateOfBirth)}</dd>
              </div>
              <div>
                <dt>Sex</dt>
                <dd>{genderLabel(p.gender)}</dd>
              </div>
              <div>
                <dt>Blood group</dt>
                <dd>{p.bloodGroup ?? 'Not known'}</dd>
              </div>
              <div className="span-2">
                <dt><MapPin size={14} /> Address</dt>
                <dd>{[p.address, p.city].filter(Boolean).join(', ') || 'Not recorded'}</dd>
              </div>
              <div>
                <dt>Emergency contact</dt>
                <dd>{p.emergencyContactName || 'Not recorded'}</dd>
              </div>
              <div>
                <dt>Emergency phone</dt>
                <dd>{p.emergencyContactPhone || 'Not recorded'}</dd>
              </div>
            </dl>
          </section>
        </div>
        <aside className="profile-side-col">
          <section className="rail-card card">
            <div className="rail-head">
              <div className="rail-title">
                <span className="rail-icon tone-sun"><CalendarDays size={16} /></span>
                <h3>At a glance</h3>
              </div>
            </div>
            <div className="reception-facts">
              <div>
                <span>Patient ID</span>
                <strong className="mono">{p.code}</strong>
              </div>
              {canViewAppointments && (
                <div>
                  <span>Next appointment</span>
                  <strong>{p.stats.nextAppointmentDate ? formatDate(p.stats.nextAppointmentDate) : 'Not booked'}</strong>
                </div>
              )}
              <div>
                <span>Patient since</span>
                <strong>{formatDate(p.createdAt)}</strong>
              </div>
            </div>
          </section>
        </aside>
      </div>
      {canViewAppointments && (
        <section className="card">
          <div className="card-head">
            <div>
              <div className="eyebrow">Appointment history</div>
              <h2 className="card-title">{appointments.length} appointment{appointments.length === 1 ? '' : 's'}</h2>
            </div>
          </div>
          {appointments.length === 0 ? (
            <EmptyState icon={CalendarDays} title="No appointments yet" body="Book a slot from the front desk to get them on a doctor’s queue." />
          ) : (
            <div className="appointment-history">
              {appointments.map((appointment: Appointment) => (
                <div key={appointment.id} className="appointment-history-row">
                  <div className="appointment-history-date">
                    <strong>{formatDate(appointment.date)}</strong>
                    <span>{formatTime(appointment.slot)}</span>
                  </div>
                  <div className="appointment-history-main">
                    <strong>{appointment.doctor.fullName}</strong>
                    <span>{appointmentTypeLabel(appointment.type)} · Token {String(appointment.tokenNo).padStart(2, '0')}</span>
                    {appointment.reason && <small>{appointment.reason}</small>}
                  </div>
                  <StatusBadge status={appointment.status} />
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </>
  );
}
