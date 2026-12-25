import type { Metadata } from 'next';
import { ImportsView } from './imports-view';

export const metadata: Metadata = { title: 'Upload files' };

/** The Lab Staff page for uploading files. */
export default function ImportsPage() {
  return <ImportsView />;
}
