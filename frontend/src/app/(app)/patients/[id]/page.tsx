import { PatientProfileClient } from './patient-profile-client';

export default async function PatientProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { id } = await params;
  const { tab } = await searchParams;
  return <PatientProfileClient patientId={id} initialTab={tab} />;
}
