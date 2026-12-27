'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ChevronRight,
  Clock,
  Phone,
  Search,
  ShieldCheck,
  TriangleAlert,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { hasPermission } from '@/lib/access';
import { formatDate, patientMeta, todayISO } from '@/lib/format';
import { useDebouncedValue, useDocumentTitle } from '@/lib/hooks';
import type { PatientListItem } from '@/lib/types';
import {
  Avatar,
  EmptyState,
  ErrorState,
  LoadingRows,
  PageHeader,
} from '@/components/ui';
import { RegisterPatientModal } from '@/components/register-patient-modal';

function nextAppointmentLabel(date: string | null): string | null {
  if (!date) return null;
  const today = todayISO();
  if (date === today) return 'Today';
  const tomorrow = new Date(`${today}T00:00:00`);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (date === tomorrow.toLocaleDateString('en-CA')) return 'Tomorrow';
  return formatDate(date);
}

function PatientRow({ patient }: { patient: PatientListItem }) {
  const conditions = patient.conditions ?? [];
  const allergies = patient.allergies ?? [];
  const next = nextAppointmentLabel(patient.nextAppointmentDate);
  const hasFlags = conditions.length > 0 || allergies.length > 0;
  return (
    <Link href={`/patients/${patient.id}`} className="patient-row" aria-label={`Open ${patient.fullName}`}>
      <Avatar name={patient.fullName} size="lg" />
      <div className="patient-row-main">
        <div className="patient-row-name-line">
          <strong>{patient.fullName}</strong>
          <span className="mono patient-code">{patient.code}</span>
        </div>
        <div className="patient-row-meta">
          <span>{patientMeta(patient.age, patient.gender)}</span>
          {patient.bloodGroup && <span className="blood-pill">{patient.bloodGroup}</span>}
          <span className="phone-inline"><Phone size={12} /> {patient.phone}</span>
        </div>
        {hasFlags && (
          <div className="patient-row-flags">
            {allergies.slice(0, 2).map((allergy) => (
              <span key={allergy.allergen} className="chip chip-allergy">
                <TriangleAlert size={12} /> {allergy.allergen}
              </span>
            ))}
            {conditions.slice(0, 2).map((condition) => (
              <span key={condition.name} className="chip chip-condition">{condition.name}</span>
            ))}
            {conditions.length + allergies.length > 4 && (
              <span className="chip chip-more">+{conditions.length + allergies.length - 4} more</span>
            )}
          </div>
        )}
      </div>
      <div className="patient-row-visits">
        <span className="patient-visit-line">
          <Clock size={13} /> Last visit
        </span>
        <strong>{patient.lastVisitDate ? formatDate(patient.lastVisitDate) : 'No visits yet'}</strong>
        {next && <small>Next appointment · {next}</small>}
      </div>
      <ChevronRight size={18} className="patient-row-chevron" aria-hidden="true" />
    </Link>
  );
}

export default function PatientsPage() {
  useDocumentTitle('Patients');
  const router = useRouter();
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [registerOpen, setRegisterOpen] = useState(false);
  const debounced = useDebouncedValue(query, 250);
  const canRegister = hasPermission(user, 'patients.create');
  const isReception = !hasPermission(user, 'patients.clinical.read');

  const patientsQuery = useQuery({
    queryKey: ['patients', debounced],
    queryFn: () =>
      api<{ items: PatientListItem[] }>(
        `/patients${debounced.trim() ? `?q=${encodeURIComponent(debounced.trim())}` : ''}`,
      ),
  });
  const patients = patientsQuery.data?.items ?? [];

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Patient records"
        title={
          <>
            People in <em className="title-accent">your care.</em>
          </>
        }
        subtitle={
          isReception
            ? 'Find a patient by name, phone or patient ID to help with registration and appointments.'
            : 'Search a name, phone number or patient ID — their full clinical story is one click away.'
        }
        actions={
          canRegister ? (
            <button type="button" className="btn btn-primary" onClick={() => setRegisterOpen(true)}>
              <UserPlus size={16} /> Register patient
            </button>
          ) : undefined
        }
      />

      {isReception && (
        <div className="privacy-note">
          <ShieldCheck size={16} aria-hidden="true" />
          <span>Clinical notes, diagnoses and prescriptions stay with the treating clinical team.</span>
        </div>
      )}

      <section className="card search-card" aria-label="Search patients">
        <div className="patient-search">
          <Search size={19} className="patient-search-icon" aria-hidden="true" />
          <input
            className="patient-search-input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by name, phone or patient code…"
            aria-label="Search patients by name, phone or patient code"
            autoComplete="off"
            autoFocus
          />
          {query && (
            <button
              type="button"
              className="btn btn-icon btn-ghost patient-search-clear"
              onClick={() => setQuery('')}
              aria-label="Clear patient search"
            >
              <X size={17} />
            </button>
          )}
        </div>
        <div className="patient-search-foot">
          <span>
            {patientsQuery.isFetching
              ? 'Searching…'
              : debounced.trim()
                ? `${patients.length} patient${patients.length === 1 ? '' : 's'} match “${debounced.trim()}”`
                : `${patients.length} patient${patients.length === 1 ? '' : 's'} on record`}
          </span>
          <span className="patient-search-hint">Try a phone number or A1-0001 style code</span>
        </div>
      </section>

      {patientsQuery.isError && (
        <ErrorState message={errorMessage(patientsQuery.error)} onRetry={() => void patientsQuery.refetch()} />
      )}

      {patientsQuery.isLoading && (
        <div className="card patient-list-card">
          <LoadingRows rows={5} />
        </div>
      )}

      {!patientsQuery.isLoading && !patientsQuery.isError && patients.length === 0 && (
        <div className="card">
          <EmptyState
            icon={Users}
            title={debounced.trim() ? 'No patients match that search' : 'No patients on record yet'}
            body={
              debounced.trim()
                ? 'Check the spelling, try the 10-digit phone number, or clear the search to see everyone.'
                : canRegister
                  ? 'Register the first patient to start their clinical story.'
                  : 'Reception can register a patient for you.'
            }
            action={
              debounced.trim() ? (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setQuery('')}>
                  Clear search
                </button>
              ) : canRegister ? (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setRegisterOpen(true)}>
                  <UserPlus size={15} /> Register patient
                </button>
              ) : undefined
            }
          />
        </div>
      )}

      {patients.length > 0 && (
        <section className="card patient-list-card" aria-label="Patient list">
          <div className="patient-list-head">
            <span>Patient</span>
            <span>Last visit</span>
          </div>
          <div className="patient-list">
            {patients.map((patient) => (
              <PatientRow key={patient.id} patient={patient} />
            ))}
          </div>
        </section>
      )}

      <RegisterPatientModal
        open={registerOpen}
        onClose={() => setRegisterOpen(false)}
        onCreated={(patient) => router.push(`/patients/${patient.id}`)}
      />
    </div>
  );
}
