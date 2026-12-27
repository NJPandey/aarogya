import { Outlet, Route, Routes, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { Navigate } from 'react-router-dom';

import AppLayout from '@/app/(app)/layout';
import AdminAuditPage from '@/app/(app)/admin/audit/page';
import AdminOverviewPage from '@/app/(app)/admin/page';
import AdminTeamPage from '@/app/(app)/admin/team/page';
import TeamAccessPage from '@/app/(app)/team/page';
import BillingPage from '@/app/(app)/billing/page';
import PatientPortalPage from '@/app/(app)/patient/page';
import { ConsultClient } from '@/app/(app)/doctor/consult/[appointmentId]/consult-client';
import DoctorTodayPage from '@/app/(app)/doctor/page';
import LabPage from '@/app/(app)/lab/page';
import NursePage from '@/app/(app)/nurse/page';
import { PatientProfileClient } from '@/app/(app)/patients/[id]/patient-profile-client';
import PatientsPage from '@/app/(app)/patients/page';
import InventoryPage from '@/app/(app)/pharmacy/inventory/page';
import PharmacyPage from '@/app/(app)/pharmacy/page';
import { PrescriptionClient } from '@/app/(app)/prescriptions/[visitId]/prescription-client';
import ReceptionPage from '@/app/(app)/reception/page';
import LoginPage from '@/app/login/page';
import SignupPage from '@/app/signup/page';
import HomePage from '@/app/page';

function ProtectedLayout() {
  return (
    <AppLayout>
      <Outlet />
    </AppLayout>
  );
}

function PatientProfileRoute() {
  const { id } = useParams();
  const [search] = useSearchParams();
  return <PatientProfileClient patientId={id ?? ''} initialTab={search.get('tab') ?? undefined} />;
}

function ConsultRoute() {
  const { appointmentId } = useParams();
  return <ConsultClient appointmentId={appointmentId ?? ''} />;
}

function PrescriptionRoute() {
  const { visitId } = useParams();
  return <PrescriptionClient visitId={visitId ?? ''} />;
}

function UnknownPage() {
  const location = useLocation();
  return (
    <div className="empty-state">
      <h1>Page not found</h1>
      <p>That link does not exist in this local demo ({location.pathname}).</p>
    </div>
  );
}

/**
 * All Next App Router page components, rendered inside the same Providers and
 * AppShell as production. Wrappers only translate dynamic routes to props.
 */
export function DemoRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route element={<ProtectedLayout />}>
        <Route path="/doctor" element={<DoctorTodayPage />} />
        <Route path="/doctor/consult/:appointmentId" element={<ConsultRoute />} />
        <Route path="/patients" element={<PatientsPage />} />
        <Route path="/patients/:id" element={<PatientProfileRoute />} />
        <Route path="/reception" element={<ReceptionPage />} />
        <Route path="/nurse" element={<NursePage />} />
        <Route path="/pharmacy" element={<PharmacyPage />} />
        <Route path="/pharmacy/inventory" element={<InventoryPage />} />
        <Route path="/lab" element={<LabPage />} />
        <Route path="/prescriptions/:visitId" element={<PrescriptionRoute />} />
        <Route path="/admin" element={<AdminOverviewPage />} />
        <Route path="/admin/team" element={<AdminTeamPage />} />
        <Route path="/team" element={<TeamAccessPage />} />
        <Route path="/billing" element={<BillingPage />} />
        <Route path="/patient" element={<PatientPortalPage />} />
        <Route path="/admin/audit" element={<AdminAuditPage />} />
        <Route path="*" element={<UnknownPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
