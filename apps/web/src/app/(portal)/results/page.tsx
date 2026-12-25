import type { Metadata } from 'next';
import { ResultsView } from './results-view';

export const metadata: Metadata = { title: 'Results' };

/** The doctor's page. */
export default function ResultsPage() {
  return <ResultsView />;
}
