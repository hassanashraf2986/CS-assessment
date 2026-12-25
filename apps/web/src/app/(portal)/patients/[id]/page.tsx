import type { Metadata } from 'next';
import { PatientView } from './patient-view';

// The title never names the patient, because titles are kept in the browser's history.
export const metadata: Metadata = { title: 'Patient results' };

/** Every result for one patient. The ID in the address is our own, never an NHS number. */
export default async function PatientPage({ params }: PageProps<'/patients/[id]'>) {
  const { id } = await params;
  return <PatientView id={id} />;
}
