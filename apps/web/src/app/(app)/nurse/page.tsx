'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  CalendarDays,
  CircleCheck,
  Clock,
  Dumbbell,
  FileText,
  HeartPulse,
  Phone,
  Pill,
  PlayCircle,
  Save,
  Sparkles,
  Stethoscope,
  Utensils,
} from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import {
  formatDate,
  formatDateTime,
  formatTime,
  patientMeta,
  todayISO,
} from '@/lib/format';
import { useDocumentTitle } from '@/lib/hooks';
import type { DaycareSession } from '@/lib/types';
import {
  Avatar,
  Banner,
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  Segmented,
  StatCard,
  StatusBadge,
  cx,
} from '@/components/ui';
import { useToast } from '@/components/toast';

type StatusFilter = 'all' | 'scheduled' | 'in_progress' | 'completed';

function parseNum(value: string): number | null {
  if (value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function SessionDetail({ session }: { session: DaycareSession }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const completed = session.status === 'completed';
  const [bpSystolic, setBpSystolic] = useState(session.vitals.bpSystolic === null ? '' : String(session.vitals.bpSystolic));
  const [bpDiastolic, setBpDiastolic] = useState(session.vitals.bpDiastolic === null ? '' : String(session.vitals.bpDiastolic));
  const [pulse, setPulse] = useState(session.vitals.pulse === null ? '' : String(session.vitals.pulse));
  const [temperatureC, setTemperatureC] = useState(session.vitals.temperatureC === null ? '' : String(session.vitals.temperatureC));
  const [spo2, setSpo2] = useState(session.vitals.spo2 === null ? '' : String(session.vitals.spo2));
  const [weightKg, setWeightKg] = useState(session.vitals.weightKg === null ? '' : String(session.vitals.weightKg));
  const [notes, setNotes] = useState(session.notes ?? '');
  const [formError, setFormError] = useState<string | null>(null);

  const observationPayload = (): Record<string, unknown> => {
    const payload: Record<string, unknown> = { notes };
    if (bpSystolic.trim() !== '') payload.bpSystolic = parseNum(bpSystolic);
    if (bpDiastolic.trim() !== '') payload.bpDiastolic = parseNum(bpDiastolic);
    if (pulse.trim() !== '') payload.pulse = parseNum(pulse);
    if (temperatureC.trim() !== '') payload.temperatureC = parseNum(temperatureC);
    if (spo2.trim() !== '') payload.spo2 = parseNum(spo2);
    if (weightKg.trim() !== '') payload.weightKg = parseNum(weightKg);
    return payload;
  };

  const validateBp = (): boolean => {
    if ((bpSystolic.trim() === '') !== (bpDiastolic.trim() === '')) {
      setFormError('Enter both systolic and diastolic blood pressure, or leave both blank.');
      return false;
    }
    setFormError(null);
    return true;
  };

  const mutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      api<{ session: DaycareSession }>(`/nurse/daycare/${session.id}`, {
        method: 'PATCH',
        body: payload,
      }),
    onSuccess: (result, variables) => {
      const wasStatus = typeof variables.status === 'string';
      if (variables.status === 'in_progress') toast('Care started — observations saved', 'success');
      else if (variables.status === 'completed') toast('Day-care session completed', 'success');
      else if (wasStatus) toast('Session updated', 'success');
      else toast('Observations saved', 'success');
      void queryClient.invalidateQueries({ queryKey: ['nurse', 'daycare'] });
      void queryClient.invalidateQueries({ queryKey: ['patient', session.patient.id] });
      void queryClient.invalidateQueries({ queryKey: ['daycare', result.session.id] });
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const saveObservations = () => {
    if (!validateBp()) return;
    mutation.mutate(observationPayload());
  };
  const startCare = () => {
    if (!validateBp()) return;
    mutation.mutate({ ...observationPayload(), status: 'in_progress' });
  };
  const completeCare = () => {
    if (!validateBp()) return;
    mutation.mutate({ ...observationPayload(), status: 'completed' });
  };

  const planGroups = [
    { category: 'advice' as const, label: 'Advice', icon: Sparkles, tone: 'sun' },
    { category: 'exercise' as const, label: 'Exercise', icon: Dumbbell, tone: 'sky' },
    { category: 'food' as const, label: 'Food plan', icon: Utensils, tone: 'mint' },
  ];

  return (
    <section className="card floor-detail" aria-label={`Day-care session for ${session.patient.fullName}`}>
      <div className="floor-detail-head">
        <div className="floor-patient">
          <Avatar name={session.patient.fullName} size="lg" />
          <div>
            <div className="eyebrow">Day-care session · Token {session.tokenNo ? String(session.tokenNo).padStart(2, '0') : '—'}</div>
            <h2 className="card-title">{session.patient.fullName}</h2>
            <p className="floor-patient-meta">
              {patientMeta(session.patient.age, session.patient.gender)} · {session.patient.code}
              <a href={`tel:${session.patient.phone}`} className="floor-phone"><Phone size={12} /> {session.patient.phone}</a>
            </p>
          </div>
        </div>
        <StatusBadge status={session.status} />
      </div>

      <div className="floor-meta-grid">
        <div>
          <span><Clock size={14} /> Scheduled</span>
          <strong>{formatTime(session.scheduledTime)} · {formatDate(session.sessionDate)}</strong>
        </div>
        <div>
          <span><Stethoscope size={14} /> Doctor</span>
          <strong>{session.doctor.fullName}</strong>
        </div>
        <div className="span-2">
          <span><Activity size={14} /> Planned procedure</span>
          <strong>{session.plannedProcedure}</strong>
        </div>
      </div>

      <div className="floor-clinical">
        <div className="floor-clinical-head">
          <div>
            <div className="eyebrow">Doctor’s plan</div>
            <h3>What the doctor has asked for</h3>
          </div>
          <Link href={`/patients/${session.patient.id}`} className="link-btn">
            Full patient record
          </Link>
        </div>
        {session.clinical ? (
          <>
            {session.clinical.diagnoses.length > 0 && (
              <div className="diagnosis-chips">
                {session.clinical.diagnoses.map((diagnosis) => (
                  <span key={diagnosis.id} className="dx-chip">
                    <code>{diagnosis.code}</code> {diagnosis.name}
                  </span>
                ))}
              </div>
            )}
            {session.clinical.medicines.length > 0 && (
              <ul className="floor-med-list">
                {session.clinical.medicines.map((medicine) => (
                  <li key={medicine.id}>
                    <span className="floor-med-icon tone-mint"><Pill size={14} /></span>
                    <div>
                      <strong>{medicine.drugName} {medicine.strength}</strong>
                      <span>{medicine.dose} · {medicine.frequency}{medicine.timing ? ` · ${medicine.timing}` : ''}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {session.clinical.planItems.length > 0 && (
              <div className="floor-plan-list">
                {planGroups.map((group) => {
                  const items = session.clinical!.planItems.filter((item) => item.category === group.category);
                  if (items.length === 0) return null;
                  return (
                    <div key={group.category} className="floor-plan-group">
                      <span className={cx('plan-icon', `tone-${group.tone}`)}><group.icon size={15} /></span>
                      <div>
                        <strong>{group.label}</strong>
                        <ul>
                          {items.map((item) => <li key={item.id}>{item.text}</li>)}
                        </ul>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {session.clinical.medicines.length === 0 && session.clinical.planItems.length === 0 && session.clinical.diagnoses.length === 0 && (
              <p className="muted-text">No specific in-session instructions were recorded by the doctor.</p>
            )}
          </>
        ) : (
          <div className="inline-empty">
            <FileText size={18} />
            <span>
              The doctor’s diagnosis and prescriptions will appear here once the consultation is finalized.
              You can still record baseline vitals and observations.
            </span>
          </div>
        )}
      </div>

      <div className="floor-vitals-head">
        <div>
          <h3>Vitals &amp; observations</h3>
          <p>{completed ? 'This session is complete and locked.' : 'Record what you see during the session.'}</p>
        </div>
        {session.recordedAt && (
          <span className="last-saved"><Save size={13} /> Saved {formatDateTime(session.recordedAt)}</span>
        )}
      </div>

      {formError && <Banner tone="danger">{formError}</Banner>}

      <div className="vitals-grid floor-vitals-grid">
        <label className="field vital-field">
          <span className="field-label">BP systolic</span>
          <span className="input-unit-wrap">
            <input className="input" type="number" inputMode="numeric" disabled={completed} value={bpSystolic} onChange={(event) => setBpSystolic(event.target.value)} aria-label="BP systolic in mmHg" placeholder="—" />
            <span className="input-unit">mmHg</span>
          </span>
        </label>
        <label className="field vital-field">
          <span className="field-label">BP diastolic</span>
          <span className="input-unit-wrap">
            <input className="input" type="number" inputMode="numeric" disabled={completed} value={bpDiastolic} onChange={(event) => setBpDiastolic(event.target.value)} aria-label="BP diastolic in mmHg" placeholder="—" />
            <span className="input-unit">mmHg</span>
          </span>
        </label>
        <label className="field vital-field">
          <span className="field-label">Pulse</span>
          <span className="input-unit-wrap">
            <input className="input" type="number" inputMode="numeric" disabled={completed} value={pulse} onChange={(event) => setPulse(event.target.value)} aria-label="Pulse in beats per minute" placeholder="—" />
            <span className="input-unit">/min</span>
          </span>
        </label>
        <label className="field vital-field">
          <span className="field-label">Temperature</span>
          <span className="input-unit-wrap">
            <input className="input" type="number" step="0.1" inputMode="decimal" disabled={completed} value={temperatureC} onChange={(event) => setTemperatureC(event.target.value)} aria-label="Temperature in Celsius" placeholder="—" />
            <span className="input-unit">°C</span>
          </span>
        </label>
        <label className="field vital-field">
          <span className="field-label">SpO₂</span>
          <span className="input-unit-wrap">
            <input className="input" type="number" inputMode="numeric" disabled={completed} value={spo2} onChange={(event) => setSpo2(event.target.value)} aria-label="SpO2 in percent" placeholder="—" />
            <span className="input-unit">%</span>
          </span>
        </label>
        <label className="field vital-field">
          <span className="field-label">Weight</span>
          <span className="input-unit-wrap">
            <input className="input" type="number" step="0.1" inputMode="decimal" disabled={completed} value={weightKg} onChange={(event) => setWeightKg(event.target.value)} aria-label="Weight in kilograms" placeholder="—" />
            <span className="input-unit">kg</span>
          </span>
        </label>
      </div>
      <label className="field">
        <span className="field-label">Observation notes</span>
        <textarea
          className="textarea"
          rows={3}
          value={notes}
          disabled={completed}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="How is the patient during care? Dressing, tolerance, complaints, advice given…"
          aria-label="Observation notes"
        />
      </label>

      {completed ? (
        <Banner tone="success" title="Care complete">
          Completed {session.completedAt ? formatDateTime(session.completedAt) : 'and locked'}. Vitals and notes are read-only in the record.
        </Banner>
      ) : (
        <div className="floor-action-row">
          {session.status === 'scheduled' ? (
            <>
              <button type="button" className="btn btn-primary" onClick={startCare} disabled={mutation.isPending}>
                <PlayCircle size={17} /> {mutation.isPending && mutation.variables?.status === 'in_progress' ? 'Starting…' : 'Start care'}
              </button>
              <button type="button" className="btn btn-secondary" onClick={saveObservations} disabled={mutation.isPending}>
                <Save size={16} /> Save observations
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-secondary" onClick={saveObservations} disabled={mutation.isPending}>
                <Save size={16} /> {mutation.isPending && mutation.variables?.status === undefined ? 'Saving…' : 'Save observations'}
              </button>
              <button type="button" className="btn btn-primary" onClick={completeCare} disabled={mutation.isPending}>
                <CircleCheck size={17} /> {mutation.isPending && mutation.variables?.status === 'completed' ? 'Completing…' : 'Complete care'}
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}

export default function NursePage() {
  useDocumentTitle('Care floor');
  const today = todayISO();
  const [date, setDate] = useState(today);
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ['nurse', 'daycare', date],
    queryFn: () => api<{ date: string; items: DaycareSession[] }>(`/nurse/daycare?date=${date}`),
    refetchInterval: 30_000,
  });
  const items = query.data?.items ?? [];
  const counts = {
    all: items.length,
    scheduled: items.filter((item) => item.status === 'scheduled').length,
    in_progress: items.filter((item) => item.status === 'in_progress').length,
    completed: items.filter((item) => item.status === 'completed').length,
  };
  const filtered = filter === 'all' ? items : items.filter((item) => item.status === filter);
  const selected = filtered.find((item) => item.id === selectedId) ?? filtered[0] ?? null;

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow={`Care floor · ${formatDate(date)}`}
        title={
          <>
            Day care, <em className="title-accent">in hand.</em>
          </>
        }
        subtitle="Every session’s doctor plan, vitals and observations in one calm view — so nothing is missed during the day."
        actions={
          <div className="date-control date-control-lg">
            <CalendarDays size={16} />
            <input
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value || today)}
              aria-label="Care floor date"
            />
          </div>
        }
      />

      {query.isError && <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />}

      {query.isLoading && (
        <>
          <div className="stat-grid stat-grid-3">
            {Array.from({ length: 3 }).map((_, index) => <div className="stat-card" key={index}><span className="skeleton" style={{ width: '40%', height: 12 }} /><span className="skeleton" style={{ width: '24%', height: 36 }} /></div>)}
          </div>
          <LoadingBlock label="Loading today’s care floor…" />
        </>
      )}

      {query.data && (
        <>
          <div className="stat-grid stat-grid-3">
            <StatCard label="Scheduled" value={counts.scheduled} hint="Waiting to begin" icon={CalendarDays} tone="sun" />
            <StatCard label="In care" value={counts.in_progress} hint="With the nursing team" icon={HeartPulse} tone="sky" />
            <StatCard label="Completed" value={counts.completed} hint="Observations locked" icon={CircleCheck} tone="mint" />
          </div>

          {items.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={HeartPulse}
                title="No day-care sessions for this date"
                body="When reception books a day-care appointment, the session appears here with the patient and doctor."
              />
            </div>
          ) : (
            <div className="floor-layout">
              <section className="card floor-list-card" aria-label="Day-care sessions">
                <div className="card-head">
                  <div>
                    <div className="eyebrow">Sessions</div>
                    <h2 className="card-title">{items.length} on the floor</h2>
                  </div>
                </div>
                <Segmented
                  ariaLabel="Filter day-care sessions"
                  value={filter}
                  onChange={setFilter}
                  options={[
                    { value: 'all', label: 'All', count: counts.all },
                    { value: 'scheduled', label: 'Scheduled', count: counts.scheduled },
                    { value: 'in_progress', label: 'In care', count: counts.in_progress },
                    { value: 'completed', label: 'Done', count: counts.completed },
                  ]}
                  className="segmented-scroll"
                />
                {filtered.length === 0 ? (
                  <EmptyState icon={HeartPulse} title="Nothing in this view" body="Try another status filter to see the rest of the floor." />
                ) : (
                  <div className="floor-session-list">
                    {filtered.map((session) => (
                      <button
                        key={session.id}
                        type="button"
                        className={cx('floor-session', selected?.id === session.id && 'is-selected')}
                        onClick={() => setSelectedId(session.id)}
                        aria-pressed={selected?.id === session.id}
                      >
                        <span className="floor-session-time">
                          <strong>{formatTime(session.scheduledTime)}</strong>
                          <small>Token {session.tokenNo ? String(session.tokenNo).padStart(2, '0') : '—'}</small>
                        </span>
                        <span className="floor-session-copy">
                          <strong>{session.patient.fullName}</strong>
                          <span>{session.plannedProcedure}</span>
                          <small>{session.patient.age} yrs · {session.doctor.fullName}</small>
                        </span>
                        <StatusBadge status={session.status} />
                      </button>
                    ))}
                  </div>
                )}
              </section>

              {selected ? (
                <SessionDetail
                  key={`${selected.id}:${selected.status}:${selected.recordedAt ?? ''}:${selected.completedAt ?? ''}`}
                  session={selected}
                />
              ) : (
                <div className="card floor-detail">
                  <EmptyState
                    icon={FileText}
                    title="Choose a session"
                    body="Select a patient from the list to see the doctor’s plan and record vitals."
                  />
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
