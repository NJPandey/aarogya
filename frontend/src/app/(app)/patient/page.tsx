'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileHeart, FlaskConical, HeartPulse, ReceiptText, Stethoscope } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import {
  appointmentTypeLabel,
  diagnosisCountLabel,
  formatDate,
  formatDateTime,
  formatLabResult,
  patientMeta,
} from '@/lib/format';
import { useDocumentTitle } from '@/lib/hooks';
import type { PatientPortalOverview, VisitFull } from '@/lib/types';
import { PrescriptionSheet } from '@/components/prescription-sheet';
import {
  Badge,
  EmptyState,
  ErrorState,
  LoadingBlock,
  Modal,
  PageHeader,
  StatCard,
} from '@/components/ui';

function inr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export default function PatientPortalPage() {
  useDocumentTitle('My health');
  const { user } = useAuth();
  const [activeVisit, setActiveVisit] = useState<VisitFull | null>(null);
  const query = useQuery({
    queryKey: ['portal', 'overview', user?.id],
    queryFn: () => api<PatientPortalOverview>('/portal/overview'),
    enabled: Boolean(user?.patientId),
  });
  const data = query.data;

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Patient portal · Your records"
        title={
          <>
            Your health, <em className="title-accent">your own copy.</em>
          </>
        }
        subtitle="Final prescriptions, released lab reports and your payment receipts — nothing from anyone else’s file."
      />

      {!user?.patientId && (
        <div className="card">
          <EmptyState
            icon={HeartPulse}
            title="This sign-in is not linked to a patient"
            body="Ask the clinic desk to link your patient record to this portal account."
          />
        </div>
      )}

      {query.isError && <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />}
      {query.isLoading && <LoadingBlock label="Opening your health record…" />}

      {data && (
        <>
          <section className="card profile-hero">
            <div className="profile-hero-main">
              <div>
                <div className="eyebrow">Patient record · {data.patient.code}</div>
                <h2 className="profile-name">{data.patient.fullName}</h2>
                <div className="profile-meta">
                  <span>{patientMeta(data.patient.age, data.patient.gender)}</span>
                  {data.patient.bloodGroup && <span className="blood-pill">{data.patient.bloodGroup}</span>}
                  {data.patient.phone && <span>{data.patient.phone}</span>}
                </div>
              </div>
            </div>
            <div className="profile-hero-actions">
              <div className="card-sub">
                <strong>{data.clinic.name}</strong>
                <br />
                {data.clinic.city} · {data.clinic.phone}
              </div>
            </div>
          </section>

          <div className="stat-grid stat-grid-3">
            <StatCard label="Prescriptions" value={data.prescriptions.length} hint="Finalized consultations only" icon={FileHeart} tone="mint" />
            <StatCard label="Lab reports" value={data.labReports.length} hint="Released to you" icon={FlaskConical} tone="sky" />
            <StatCard label="Payment receipts" value={data.receipts.length} hint="Always your own" icon={ReceiptText} tone="sun" />
          </div>

          <section className="card" aria-label="My prescriptions">
            <div className="card-head">
              <div>
                <div className="eyebrow">Medicines & advice</div>
                <h2 className="card-title">Prescriptions</h2>
                <p className="card-sub">Finalized by your doctor. Open one to read or print the full prescription.</p>
              </div>
            </div>
            {data.prescriptions.length === 0 ? (
              <EmptyState icon={Stethoscope} title="No finalized prescriptions yet" body="When your doctor completes a consultation, it will appear here." />
            ) : (
              <div style={{ display: 'grid', gap: 10 }}>
                {data.prescriptions.map((visit) => (
                  <button
                    key={visit.id}
                    type="button"
                    onClick={() => setActiveVisit(visit)}
                    className="patient-row"
                    style={{ width: '100%', textAlign: 'left', cursor: 'pointer' }}
                  >
                    <div>
                      <strong>{formatDate(visit.visitDate)}</strong>
                      <div className="card-sub">
                        {visit.doctorName} · {visit.medicines.length} medicine{visit.medicines.length === 1 ? '' : 's'} · {diagnosisCountLabel(visit.diagnoses.length)}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 7, alignItems: 'center' }}>
                      <Badge tone={visit.appointment.appointmentType === 'daycare' ? 'sky' : 'sand'}>
                        {appointmentTypeLabel(visit.appointment.appointmentType)}
                      </Badge>
                      {visit.followUpDate && <Badge tone="sun">Follow-up {formatDate(visit.followUpDate)}</Badge>}
                      <Badge tone="mint">View prescription</Badge>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="card" aria-label="My lab reports">
            <div className="card-head">
              <div>
                <div className="eyebrow">Diagnostics</div>
                <h2 className="card-title">Lab reports</h2>
                <p className="card-sub">Only completed reports are released here.</p>
              </div>
            </div>
            {data.labReports.length === 0 ? (
              <EmptyState icon={FlaskConical} title="No lab reports released yet" body="Your care team will release results here once they are ready." />
            ) : (
              <div style={{ display: 'grid', gap: 10 }}>
                {data.labReports.map((lab) => (
                  <article
                    key={lab.id}
                    style={{ border: '1px solid var(--border)', borderRadius: 16, padding: '14px 16px', display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}
                  >
                    <div style={{ flex: '1 1 220px' }}>
                      <strong>{lab.testName}</strong>
                      <div className="card-sub">Ordered by {lab.doctorName} · {formatDate(lab.appointment.visitDate)}</div>
                    </div>
                    <div style={{ minWidth: 130 }}>
                      <strong>{formatLabResult(lab.resultValue, lab.resultUnit)}</strong>
                      <div className="card-sub">{lab.referenceRange ? `Ref: ${lab.referenceRange}` : 'Reference range not supplied'}</div>
                    </div>
                    <div style={{ display: 'flex', gap: 7, alignItems: 'center' }}>
                      {lab.resultFlag && (
                        <Badge tone={lab.resultFlag === 'normal' ? 'mint' : 'sun'}>{lab.resultFlag}</Badge>
                      )}
                      <Badge tone="sky">Released {formatDateTime(lab.completedAt)}</Badge>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="card" aria-label="My payment receipts">
            <div className="card-head">
              <div>
                <div className="eyebrow">Payments</div>
                <h2 className="card-title">Payment receipts</h2>
                <p className="card-sub">A dated receipt for every payment the clinic has recorded for you.</p>
              </div>
            </div>
            {data.receipts.length === 0 ? (
              <EmptyState icon={ReceiptText} title="No payment receipts yet" body="Receipts issued at the front desk will appear here." />
            ) : (
              <div style={{ display: 'grid', gap: 10 }}>
                {data.receipts.map((receipt) => (
                  <article
                    key={receipt.id}
                    style={{ border: '1px solid var(--border)', borderRadius: 16, padding: '14px 16px', display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}
                  >
                    <div style={{ minWidth: 100 }}>
                      <div className="eyebrow">Receipt</div>
                      <strong>{receipt.receiptNo}</strong>
                    </div>
                    <div style={{ flex: '1 1 200px' }}>
                      <strong>{receipt.category}</strong>
                      <div className="card-sub">{receipt.notes || 'Clinic payment'} · {formatDateTime(receipt.issuedAt)}</div>
                    </div>
                    <Badge tone="neutral">{receipt.method}</Badge>
                    <strong>{inr(receipt.amountInr)}</strong>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      <Modal
        open={Boolean(activeVisit)}
        onClose={() => setActiveVisit(null)}
        eyebrow="Patient copy"
        title={activeVisit ? `${activeVisit.patient.fullName}’s prescription` : 'Prescription'}
        size="lg"
      >
        {activeVisit && <PrescriptionSheet visit={activeVisit} />}
      </Modal>
    </div>
  );
}
