'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Printer, TriangleAlert } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { hasPermission } from '@/lib/access';
import { formatDate } from '@/lib/format';
import { useDocumentTitle } from '@/lib/hooks';
import type { VisitFull } from '@/lib/types';
import { Banner, ErrorState, LoadingBlock, Skeleton } from '@/components/ui';
import { PrescriptionSheet } from '@/components/prescription-sheet';

export function PrescriptionClient({ visitId }: { visitId: string }) {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ['visit', visitId],
    queryFn: () => api<{ visit: VisitFull }>(`/visits/${visitId}`),
    retry: false,
  });
  const visit = query.data?.visit;
  useDocumentTitle(visit ? `Prescription · ${visit.patient.fullName}` : 'Prescription');

  const backHref = !hasPermission(user, 'patients.read')
    ? user?.homePath ?? '/'
    : visit
      ? `/patients/${visit.patient.id}`
      : user?.homePath ?? '/';
  const backLabel = !hasPermission(user, 'patients.read')
    ? user?.homePath === '/pharmacy'
      ? 'Prescriptions'
      : user?.homePath === '/nurse'
        ? 'Care floor'
        : 'Back to workspace'
    : 'Patient profile';

  if (query.isError) {
    return (
      <div className="page-stack">
        <Link href={backHref} className="back-link">
          <ArrowLeft size={15} /> {backLabel}
        </Link>
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      </div>
    );
  }

  if (!visit) {
    return (
      <div className="page-stack">
        <div className="card">
          <LoadingBlock label="Opening the prescription…" />
        </div>
        <div className="rx-loading-sheet card">
          <Skeleton width="32%" height={22} />
          <Skeleton width="70%" height={14} />
          <Skeleton width="100%" height={88} radius={16} />
          <Skeleton width="88%" height={14} />
          <Skeleton width="94%" height={14} />
          <Skeleton width="58%" height={14} />
        </div>
      </div>
    );
  }

  return (
    <div className="page-stack rx-page">
      <div className="rx-page-top no-print">
        <div>
          <Link href={backHref} className="back-link">
            <ArrowLeft size={15} /> {backLabel}
          </Link>
          <div className="eyebrow rx-page-eyebrow">Prescription · {formatDate(visit.visitDate)}</div>
          <h1 className="rx-page-title">
            {visit.patient.fullName}’s <em className="title-accent">prescription.</em>
          </h1>
        </div>
        <div className="rx-page-actions">
          {hasPermission(user, 'visits.write') && (
            <Link href={`/patients/${visit.patient.id}`} className="btn btn-secondary">
              Patient timeline <ArrowRight size={15} />
            </Link>
          )}
          <button type="button" className="btn btn-primary" onClick={() => window.print()}>
            <Printer size={16} /> Print prescription
          </button>
        </div>
      </div>

      {visit.status === 'draft' && (
        <div className="no-print">
          <Banner
            tone="warning"
            title="This is a draft — not a final prescription"
            action={
              hasPermission(user, 'visits.write') ? (
                <Link href={`/doctor/consult/${visit.appointment.id}`} className="btn btn-secondary btn-sm">
                  Continue editing
                </Link>
              ) : undefined
            }
          >
            {hasPermission(user, 'visits.write')
              ? 'Patients, pharmacy and the lab only see this record after you finalize the visit.'
              : 'Finalized records only are shared with your role.'}
          </Banner>
        </div>
      )}

      {visit.status === 'finalized' && visit.appointment.appointmentType === 'daycare' && (
        <div className="no-print">
          <Banner tone="info">
            This was a day-care visit. The nursing team can view this care plan on the Care floor.
          </Banner>
        </div>
      )}

      <div className="rx-paper-wrap">
        <PrescriptionSheet visit={visit} />
      </div>
      <p className="rx-print-hint no-print">
        <TriangleAlert size={14} /> For best print output choose A4, portrait, with “Background graphics” off. The app chrome is hidden automatically.
      </p>
    </div>
  );
}
