import { PrescriptionClient } from './prescription-client';

export default async function PrescriptionPage({
  params,
}: {
  params: Promise<{ visitId: string }>;
}) {
  const { visitId } = await params;
  return <PrescriptionClient visitId={visitId} />;
}
