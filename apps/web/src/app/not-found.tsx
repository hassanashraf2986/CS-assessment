import Link from 'next/link';
import { EmptyState } from '@/components/ui';

/** Shown for an address that does not exist. */
export default function NotFound() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-16">
      <EmptyState title="Page not found">
        <Link href="/" className="font-semibold text-brand underline">
          Go to the portal
        </Link>
      </EmptyState>
    </main>
  );
}
