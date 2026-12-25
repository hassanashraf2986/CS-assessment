import type { Metadata } from 'next';
import { HeldRecordsView } from './held-records-view';

export const metadata: Metadata = { title: 'Review list' };

/** The Lab Staff page for records that could not be imported safely. */
export default function HeldRecordsPage() {
  return <HeldRecordsView />;
}
