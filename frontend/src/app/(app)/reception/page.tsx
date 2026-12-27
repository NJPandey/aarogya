'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  CalendarDays,
  CalendarPlus,
  Check,
  Clock,
  HeartPulse,
  ConciergeBell,
  LoaderCircle,
  Phone,
  Stethoscope,
  UserPlus,
  Users,
} from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { hasPermission } from '@/lib/access';
import {
  formatDate,
  formatTime,
  patientMeta,
  todayISO,
} from '@/lib/format';
import { useDebouncedValue, useDocumentTitle } from '@/lib/hooks';
import type {
  Appointment,
  DoctorSummary,
  IntakeVitalsRecord,
  PatientListItem,
  ReceptionOverview,
} from '@/lib/types';
import {
  Avatar,
  Banner,
  EmptyState,
  ErrorState,
  LoadingBlock,
  Modal,
  PageHeader,
  Skeleton,
  StatCard,
  StatusBadge,
  Toggle,
  cx,
} from '@/components/ui';
import { CategoryArt } from '@/components/art';
import { RegisterPatientModal } from '@/components/register-patient-modal';
import { IntakeVitalsModal } from '@/components/intake-vitals-modal';
import { useToast } from '@/components/toast';

interface PatientPick {
  id: string;
  code: string;
  fullName: string;
  age: number;
  gender: string;
  phone: string;
}

type BookingType = 'opd' | 'followup' | 'daycare';

interface BookingSeed {
  patient: PatientPick | null;
  type: BookingType;
  doctorId?: string;
}

function toPick(p: {
  id: string;
  code: string;
  fullName: string;
  age: number;
  gender: string;
  phone: string;
}): PatientPick {
  return { id: p.id, code: p.code, fullName: p.fullName, age: p.age, gender: p.gender, phone: p.phone };
}

function makeSlots(startHour: number, endHour: number, startMinute = 0): string[] {
  const slots: string[] = [];
  for (let hour = startHour; hour < endHour; hour += 1) {
    for (let minute = startMinute; minute < 60; minute += 15) {
      slots.push(`${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`);
    }
  }
  return slots;
}

const MORNING_SLOTS = makeSlots(9, 13);
const AFTERNOON_SLOTS = makeSlots(14, 18);
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function weekdayFor(date: string): string {
  return WEEKDAYS[new Date(`${date}T00:00:00`).getDay()] ?? '';
}

function BookingModal({
  open,
  onClose,
  initialDate,
  seed,
  doctors,
  onCreated,
  onRegisterNew,
}: {
  open: boolean;
  onClose: () => void;
  initialDate: string;
  seed: BookingSeed;
  doctors: DoctorSummary[];
  onCreated: (date: string) => void;
  onRegisterNew: () => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const today = todayISO();
  const [patient, setPatient] = useState<PatientPick | null>(null);
  const [searchQ, setSearchQ] = useState('');
  const debounced = useDebouncedValue(searchQ, 220);
  const [date, setDate] = useState(initialDate);
  const [doctorId, setDoctorId] = useState(seed.doctorId ?? '');
  const [type, setType] = useState<BookingType>(seed.type);
  const [slot, setSlot] = useState('');
  const [reason, setReason] = useState('');
  const [checkIn, setCheckIn] = useState(initialDate === today);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPatient(seed.patient);
    setSearchQ('');
    setDate(initialDate);
    setDoctorId(seed.doctorId ?? '');
    setType(seed.type);
    setSlot('');
    setReason('');
    setCheckIn(initialDate === todayISO());
    setError(null);
    // Initialize once each time the dialog opens.
  }, [open]);

  const patientSearch = useQuery({
    queryKey: ['reception', 'patient-search', debounced],
    queryFn: () => api<{ items: PatientListItem[] }>(`/patients?q=${encodeURIComponent(debounced.trim())}`),
    enabled: open && !patient && debounced.trim().length >= 2,
  });

  const dateOverview = useQuery({
    queryKey: ['reception', 'overview', date],
    queryFn: () => api<ReceptionOverview>(`/reception/overview?date=${date}`),
    enabled: open && Boolean(date),
  });

  const bookedSlots = new Set(
    (dateOverview.data?.appointments ?? [])
      .filter((appointment) => appointment.doctorId === doctorId && appointment.status !== 'cancelled')
      .map((appointment) => appointment.slot),
  );

  const bookMutation = useMutation({
    mutationFn: () =>
      api<{ appointment: Appointment }>('/appointments', {
        method: 'POST',
        body: {
          patientId: patient?.id,
          doctorId,
          date,
          slot,
          type,
          reason: reason.trim(),
          checkIn,
        },
      }),
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!patient) {
      setError('Choose the patient you’re booking for.');
      return;
    }
    if (!doctorId) {
      setError('Choose the doctor.');
      return;
    }
    if (!date) {
      setError('Choose an appointment date.');
      return;
    }
    if (!slot) {
      setError('Choose an open time slot.');
      return;
    }
    try {
      const result = await bookMutation.mutateAsync();
      await queryClient.invalidateQueries({ queryKey: ['reception', 'overview'] });
      toast(
        `Appointment booked · Token ${String(result.appointment.tokenNo).padStart(2, '0')} · ${formatTime(result.appointment.slot)}`,
        'success',
      );
      onCreated(result.appointment.date);
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
      void queryClient.invalidateQueries({ queryKey: ['reception', 'overview', date] });
    }
  };

  const slotGroup = (
    heading: string,
    slots: string[],
  ) => (
    <div className="slot-group">
      <div className="slot-group-label">{heading}</div>
      <div className="slot-grid" role="group" aria-label={`${heading} slots`}>
        {slots.map((value) => {
          const taken = bookedSlots.has(value);
          return (
            <button
              key={value}
              type="button"
              className={cx('slot-btn', slot === value && 'is-selected', taken && 'is-taken')}
              disabled={!doctorId || taken}
              aria-pressed={slot === value}
              aria-label={`${formatTime(value)}${taken ? ' — already booked' : ''}`}
              onClick={() => setSlot(value)}
            >
              {formatTime(value)}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      eyebrow="Front desk"
      title={type === 'daycare' ? 'Book a day-care slot' : 'Book an appointment'}
      size="lg"
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={bookMutation.isPending}>
            Cancel
          </button>
          <button
            type="submit"
            form="booking-form"
            className="btn btn-primary"
            disabled={bookMutation.isPending}
          >
            {bookMutation.isPending ? (
              <>
                <LoaderCircle size={16} className="spin" /> Booking…
              </>
            ) : (
              <>
                <Check size={16} /> Confirm booking
              </>
            )}
          </button>
        </>
      }
    >
      <form id="booking-form" className="form-stack" onSubmit={(event) => void submit(event)} noValidate>
        {error && (
          <Banner tone="danger" title="This appointment wasn’t booked">
            {error}
          </Banner>
        )}

        <div className="field">
          <span className="field-label">Patient</span>
          {patient ? (
            <div className="picked-patient">
              <Avatar name={patient.fullName} size="md" />
              <div className="picked-patient-copy">
                <strong>{patient.fullName}</strong>
                <span>{patientMeta(patient.age, patient.gender)} · {patient.code} · {patient.phone}</span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setPatient(null);
                  setSearchQ('');
                }}
              >
                Change
              </button>
            </div>
          ) : (
            <div className="patient-picker">
              <div className="patient-search">
                <Users size={17} className="patient-search-icon" aria-hidden="true" />
                <input
                  className="patient-search-input"
                  value={searchQ}
                  onChange={(event) => setSearchQ(event.target.value)}
                  placeholder="Search by name, phone or patient code…"
                  aria-label="Search patient"
                  autoComplete="off"
                  autoFocus
                />
              </div>
              {debounced.trim().length >= 2 && (
                <div className="patient-picker-results">
                  {patientSearch.isFetching && (
                    <div className="picker-note">
                      <LoaderCircle size={15} className="spin" /> Searching patients…
                    </div>
                  )}
                  {!patientSearch.isFetching && (patientSearch.data?.items ?? []).length === 0 && (
                    <div className="picker-note">
                      No patient matches that search.{' '}
                      <button type="button" className="link-btn" onClick={onRegisterNew}>
                        Register a new patient
                      </button>
                    </div>
                  )}
                  {(patientSearch.data?.items ?? []).slice(0, 5).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="patient-picker-row"
                      onClick={() => {
                        setPatient(toPick(item));
                        setSearchQ('');
                      }}
                    >
                      <Avatar name={item.fullName} size="sm" />
                      <span>
                        <strong>{item.fullName}</strong>
                        <small>{patientMeta(item.age, item.gender)} · {item.code} · {item.phone}</small>
                      </span>
                      <ArrowRight size={15} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="form-grid cols-2">
          <label className="field">
            <span className="field-label">Doctor</span>
            <select
              className="select"
              value={doctorId}
              onChange={(event) => {
                setDoctorId(event.target.value);
                setSlot('');
              }}
            >
              <option value="">Select a doctor</option>
              {doctors.map((doctor) => (
                <option key={doctor.id} value={doctor.id}>
                  {doctor.fullName}{doctor.specialization ? ` · ${doctor.specialization}` : ''}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Visit type</span>
            <select
              className="select"
              value={type}
              onChange={(event) => setType(event.target.value as BookingType)}
            >
              <option value="opd">OPD visit</option>
              <option value="followup">Follow-up</option>
              <option value="daycare">Day care</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">Appointment date</span>
            <input
              className="input"
              type="date"
              min={today}
              value={date}
              onChange={(event) => {
                const next = event.target.value;
                setDate(next);
                setSlot('');
                setCheckIn(next === today);
              }}
            />
          </label>
          <label className="field">
            <span className="field-label">Reason for visit <span className="optional">optional</span></span>
            <input
              className="input"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder={type === 'daycare' ? 'e.g. Dressing & observation' : 'e.g. Diabetes follow-up'}
            />
          </label>
        </div>

        <div className="field">
          <div className="field-label-row">
            <span className="field-label">Available slots</span>
            {dateOverview.isFetching && <span className="field-hint">Checking openings…</span>}
          </div>
          {!doctorId ? (
            <div className="slot-placeholder">
              <Clock size={17} /> Choose a doctor to see open 15-minute slots.
            </div>
          ) : (
            <div className="slot-groups">
              {slotGroup('Morning', MORNING_SLOTS)}
              {slotGroup('Afternoon', AFTERNOON_SLOTS)}
            </div>
          )}
        </div>

        <div className="booking-checkin-row">
          <div>
            <strong>Patient is here now</strong>
            <span>
              {date === today
                ? 'Check them in immediately so they appear on the doctor’s waiting list.'
                : 'Check-in is available only for today’s appointments.'}
            </span>
          </div>
          <Toggle
            checked={checkIn}
            onChange={setCheckIn}
            disabled={date !== today}
            ariaLabel="Check patient in immediately"
            label={checkIn ? 'Check in now' : 'Check in later'}
          />
        </div>
      </form>
    </Modal>
  );
}

export default function ReceptionPage() {
  useDocumentTitle('Front desk');
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const today = todayISO();
  const [date, setDate] = useState(today);
  const [hideFinished, setHideFinished] = useState(false);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingSeed, setBookingSeed] = useState<BookingSeed>({ patient: null, type: 'opd' });
  const [cancelTarget, setCancelTarget] = useState<Appointment | null>(null);
  const [intakeTarget, setIntakeTarget] = useState<Appointment | null>(null);

  const overview = useQuery({
    queryKey: ['reception', 'overview', date],
    queryFn: () => api<ReceptionOverview>(`/reception/overview?date=${date}`),
    refetchInterval: 30_000,
  });
  const data = overview.data;
  const intakeQuery = useQuery({
    queryKey: ['intake', date],
    queryFn: () => api<{ date: string; items: IntakeVitalsRecord[] }>(`/intake?date=${date}`),
    enabled: hasPermission(user, 'intake.read'),
    refetchInterval: 30_000,
  });
  const intakeByAppointment = new Map(
    (intakeQuery.data?.items ?? []).map((record) => [record.appointmentId, record]),
  );
  const canRecordIntake = hasPermission(user, 'intake.record');

  const checkIn = useMutation({
    mutationFn: (id: string) =>
      api<{ appointment: Appointment }>(`/appointments/${id}/check-in`, {
        method: 'POST',
        body: {},
      }),
    onSuccess: (result) => {
      toast(`${result.appointment.patient.fullName} checked in · Token ${String(result.appointment.tokenNo).padStart(2, '0')}`, 'success');
      void queryClient.invalidateQueries({ queryKey: ['reception', 'overview'] });
      void queryClient.invalidateQueries({ queryKey: ['doctor', 'overview'] });
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const cancel = useMutation({
    mutationFn: (id: string) =>
      api<{ appointment: Appointment }>(`/appointments/${id}/cancel`, {
        method: 'POST',
        body: { reason: 'Cancelled at front desk' },
      }),
    onSuccess: (result) => {
      toast(`Appointment for ${result.appointment.patient.fullName} cancelled`, 'success');
      setCancelTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['reception', 'overview'] });
      void queryClient.invalidateQueries({ queryKey: ['doctor', 'overview'] });
    },
    onError: (error) => {
      toast(errorMessage(error), 'error');
      setCancelTarget(null);
    },
  });

  const openBooking = (seed: BookingSeed) => {
    setBookingSeed(seed);
    setBookingOpen(true);
  };

  const openRegisterFromBooking = () => {
    setBookingOpen(false);
    setRegisterOpen(true);
  };

  const boardAppointments = (data?.appointments ?? []).filter(
    (appointment) => !hideFinished || !['completed', 'cancelled'].includes(appointment.status),
  );
  const dateLabel = date === today ? 'Today' : weekdayFor(date);
  const stats = data?.stats;

  const pathwayCards: Array<{
    type: BookingType;
    title: string;
    body: string;
    tone: 'mint' | 'sun' | 'sky';
    icon: typeof Stethoscope;
  }> = [
    { type: 'opd', title: 'New OPD', body: 'A fresh consultation', tone: 'mint', icon: Stethoscope },
    { type: 'followup', title: 'Follow-up', body: 'Continue a care plan', tone: 'sun', icon: Clock },
    { type: 'daycare', title: 'Day care', body: 'Observation or procedure', tone: 'sky', icon: ConciergeBell },
  ];

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow={`Front desk · ${weekdayFor(date)} · ${formatDate(date)}`}
        title={
          <>
            Front desk, <em className="title-accent">in flow.</em>
          </>
        }
        subtitle="Register, book and move the queue — the doctor’s next patient is never more than a check-in away."
        actions={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setRegisterOpen(true)}>
              <UserPlus size={16} /> Register patient
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => openBooking({ patient: null, type: 'opd' })}
              disabled={!data}
            >
              <CalendarPlus size={16} /> New appointment
            </button>
          </>
        }
      />

      {overview.isError && (
        <ErrorState message={errorMessage(overview.error)} onRetry={() => void overview.refetch()} />
      )}

      {overview.isLoading && (
        <>
          <div className="stat-grid">
            {Array.from({ length: 4 }).map((_, index) => (
              <div className="stat-card" key={index}>
                <Skeleton width="50%" height={12} />
                <Skeleton width="32%" height={36} />
                <Skeleton width="70%" height={11} />
              </div>
            ))}
          </div>
          <LoadingBlock label="Loading the appointment board…" />
        </>
      )}

      {data && stats && (
        <>
          <div className="stat-grid">
            <StatCard
              label="Appointments"
              value={stats.total}
              hint={`${stats.booked} booked ahead · ${stats.cancelled} cancelled`}
              icon={CalendarDays}
              tone="mint"
            />
            <StatCard
              label="Waiting"
              value={stats.checkedIn}
              hint="Checked in and ready for the doctor"
              icon={Clock}
              tone="sun"
            />
            <StatCard
              label="In consult"
              value={stats.inConsult}
              hint="With a doctor right now"
              icon={Stethoscope}
              tone="sky"
            />
            <StatCard
              label="Completed"
              value={stats.completed}
              hint="Visit finalized and handed off"
              icon={Check}
              tone="lilac"
            />
          </div>

          <div className="dash-grid">
            <section className="card queue-card" aria-label="Appointment board">
              <div className="card-head">
                <div>
                  <div className="eyebrow">{dateLabel} · {formatDate(date)}</div>
                  <h2 className="card-title">Appointment board</h2>
                  <p className="card-sub">
                    {boardAppointments.length} of {data.appointments.length} appointments shown
                  </p>
                </div>
                <div className="board-controls">
                  <label className="date-control">
                    <CalendarDays size={15} />
                    <span className="sr-only">Board date</span>
                    <input
                      type="date"
                      value={date}
                      onChange={(event) => setDate(event.target.value || today)}
                      aria-label="Board date"
                    />
                  </label>
                  <Toggle
                    checked={hideFinished}
                    onChange={setHideFinished}
                    label="Hide finished"
                    ariaLabel="Hide finished appointments"
                  />
                </div>
              </div>
              {date !== today && (
                <div className="board-date-note">
                  <span>You’re viewing {formatDate(date)}.</span>
                  <button type="button" className="link-btn" onClick={() => setDate(today)}>
                    Jump back to today
                  </button>
                </div>
              )}
              {boardAppointments.length === 0 ? (
                <EmptyState
                  icon={CalendarDays}
                  title={hideFinished ? 'No open appointments in this view' : 'No appointments for this date'}
                  body={
                    hideFinished
                      ? 'Finished visits are hidden. Switch the filter off to see the full board.'
                      : 'Book a slot for a patient and the token will appear here instantly.'
                  }
                  action={
                    hideFinished ? (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setHideFinished(false)}>
                        Show all appointments
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => openBooking({ patient: null, type: 'opd' })}
                      >
                        <CalendarPlus size={15} /> New appointment
                      </button>
                    )
                  }
                />
              ) : (
                <div className="board-list">
                  {boardAppointments.map((appointment) => {
                    const canCheckIn = appointment.status === 'booked';
                    const canCancel = appointment.status === 'booked' || appointment.status === 'checked_in';
                    const isChecking = checkIn.isPending && checkIn.variables === appointment.id;
                    const intakeRecord = intakeByAppointment.get(appointment.id);
                    const canRecordIntakeNow =
                      canRecordIntake && !['completed', 'cancelled'].includes(appointment.status);
                    return (
                      <article key={appointment.id} className={cx('board-row', appointment.status === 'cancelled' && 'is-cancelled')}>
                        <div className="board-time">
                          <strong>{formatTime(appointment.slot)}</strong>
                          <span>Token {String(appointment.tokenNo).padStart(2, '0')}</span>
                        </div>
                        <div className="board-main">
                          <div className="board-title-line">
                            <Link href={`/patients/${appointment.patientId}`} className="board-name">
                              {appointment.patient.fullName}
                            </Link>
                            <span className="board-sub">
                              {patientMeta(appointment.patient.age, appointment.patient.gender)}
                            </span>
                            <a href={`tel:${appointment.patient.phone}`} className="board-phone">
                              <Phone size={12} /> {appointment.patient.phone}
                            </a>
                          </div>
                          <p className="board-reason">{appointment.reason || 'General consultation'}</p>
                          {intakeRecord && (
                            <div className="board-doc-line" aria-label="Pre-consult vitals recorded">
                              <HeartPulse size={14} />
                              <span>
                                {[
                                  intakeRecord.bpSystolic !== null && intakeRecord.bpDiastolic !== null
                                    ? `BP ${intakeRecord.bpSystolic}/${intakeRecord.bpDiastolic}`
                                    : null,
                                  intakeRecord.spo2 !== null ? `SpO₂ ${intakeRecord.spo2}%` : null,
                                  intakeRecord.bloodSugarMgDl !== null ? `Sugar ${intakeRecord.bloodSugarMgDl} mg/dL` : null,
                                  intakeRecord.weightKg !== null ? `${intakeRecord.weightKg} kg` : null,
                                ]
                                  .filter(Boolean)
                                  .join(' · ') || 'Vitals recorded'}
                              </span>
                            </div>
                          )}
                          <div className="board-doc-line">
                            <Stethoscope size={14} />
                            {appointment.doctor.fullName}
                            <span className="board-dot">·</span>
                            <span className={cx('board-type', `board-type-${appointment.type}`)}>
                              {appointment.type === 'daycare' ? 'Day care' : appointment.type === 'followup' ? 'Follow-up' : 'OPD'}
                            </span>
                          </div>
                        </div>
                        <div className="board-side">
                          <StatusBadge status={appointment.status} />
                          <div className="board-actions">
                            {canCheckIn && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => checkIn.mutate(appointment.id)}
                                disabled={isChecking}
                                aria-label={`Check in ${appointment.patient.fullName}`}
                              >
                                {isChecking ? 'Checking in…' : 'Check in'}
                              </button>
                            )}
                            {canRecordIntakeNow && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => setIntakeTarget(appointment)}
                                aria-label={`${intakeRecord ? 'Edit' : 'Record'} vitals for ${appointment.patient.fullName}`}
                              >
                                {intakeRecord ? 'Edit vitals' : 'Record vitals'}
                              </button>
                            )}
                            {canCancel && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm board-cancel-btn"
                                onClick={() => setCancelTarget(appointment)}
                                aria-label={`Cancel appointment for ${appointment.patient.fullName}`}
                              >
                                Cancel
                              </button>
                            )}
                            {appointment.status === 'in_consult' && <span className="queue-awaiting">With doctor</span>}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
              <div className="queue-footnote">
                <span className="live-dot" aria-hidden="true" /> Board refreshes every 30 seconds
              </div>
            </section>

            <aside className="rail" aria-label="Front desk actions">
              <section className="card rail-card">
                <div className="rail-head">
                  <div className="rail-title">
                    <span className="rail-icon tone-sun"><CalendarPlus size={16} /></span>
                    <h3>Quick book</h3>
                  </div>
                </div>
                <div className="pathway-list">
                  {pathwayCards.map((card) => (
                    <button
                      key={card.type}
                      type="button"
                      className="pathway-tile"
                      onClick={() => openBooking({ patient: null, type: card.type })}
                    >
                      <CategoryArt tone={card.tone} icon={card.icon} className="category-art-sm" />
                      <span className="pathway-copy">
                        <strong>{card.title}</strong>
                        <small>{card.body}</small>
                      </span>
                      <ArrowRight size={15} />
                    </button>
                  ))}
                </div>
              </section>

              <section className="card rail-card">
                <div className="rail-head">
                  <div className="rail-title">
                    <span className="rail-icon tone-mint"><Stethoscope size={16} /></span>
                    <h3>Doctors on duty</h3>
                  </div>
                </div>
                <div className="rail-list">
                  {data.doctors.map((doctor) => (
                    <button
                      type="button"
                      key={doctor.id}
                      className="rail-item rail-item-button"
                      onClick={() => openBooking({ patient: null, type: 'opd', doctorId: doctor.id })}
                    >
                      <Avatar name={doctor.fullName} size="sm" />
                      <span className="rail-item-copy">
                        <strong>{doctor.fullName}</strong>
                        <small>{doctor.specialization ?? doctor.title ?? 'Doctor'}</small>
                      </span>
                      <span className="doctor-count">
                        <strong>{doctor.todayCount}</strong>
                        <small>today</small>
                      </span>
                    </button>
                  ))}
                </div>
              </section>

              <section className="card rail-card rail-tip">
                <div className="rail-title">
                  <span className="rail-icon tone-sky"><Users size={16} /></span>
                  <h3>Patient in front of you?</h3>
                </div>
                <p>
                  Search for them while booking and switch <strong>Check in now</strong> on. They land on the doctor’s
                  waiting list with their token immediately.
                </p>
              </section>
            </aside>
          </div>
        </>
      )}

      <RegisterPatientModal
        open={registerOpen}
        onClose={() => setRegisterOpen(false)}
        onCreated={(created) => {
          const pick = toPick({
            id: created.id,
            code: created.code,
            fullName: created.fullName,
            age: created.age,
            gender: created.gender,
            phone: created.phone,
          });
          setBookingSeed({ patient: pick, type: 'opd' });
          setBookingOpen(true);
        }}
      />

      <BookingModal
        open={bookingOpen}
        onClose={() => setBookingOpen(false)}
        initialDate={bookingSeed.patient ? today : date}
        seed={bookingSeed}
        doctors={data?.doctors ?? []}
        onCreated={(createdDate) => {
          setDate(createdDate);
          if (createdDate === today) setDate(today);
        }}
        onRegisterNew={openRegisterFromBooking}
      />

      <Modal
        open={!!cancelTarget}
        onClose={() => setCancelTarget(null)}
        eyebrow="Front desk"
        title="Cancel this appointment?"
        size="sm"
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setCancelTarget(null)}>
              Keep appointment
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => cancelTarget && cancel.mutate(cancelTarget.id)}
              disabled={cancel.isPending}
            >
              {cancel.isPending ? 'Cancelling…' : 'Cancel appointment'}
            </button>
          </>
        }
      >
        {cancelTarget && (
          <p className="modal-copy">
            <strong>{cancelTarget.patient.fullName}</strong> is booked with {cancelTarget.doctor.fullName} at{' '}
            {formatTime(cancelTarget.slot)} on {formatDate(cancelTarget.date)}. Cancelling frees the slot and removes
            them from the queue.
          </p>
        )}
      </Modal>

      {intakeTarget && (
        <IntakeVitalsModal
          key={intakeTarget.id}
          appointment={intakeTarget}
          record={intakeByAppointment.get(intakeTarget.id) ?? null}
          onClose={() => setIntakeTarget(null)}
        />
      )}
    </div>
  );
}
