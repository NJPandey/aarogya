import { ConsultClient } from './consult-client';

export default async function ConsultPage({
  params,
}: {
  params: Promise<{ appointmentId: string }>;
}) {
  const { appointmentId } = await params;
  return <ConsultClient appointmentId={appointmentId} />;
}
