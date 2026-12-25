import type { Metadata } from 'next';
import { SignInFlow } from './sign-in-flow';

export const metadata: Metadata = { title: 'Sign in' };

const MESSAGES: Record<string, string> = {
  idle: 'You were signed out because the portal was not used for a while.',
  ended: 'Your session has ended. Please sign in again.',
  'signed-out': 'You have signed out.',
};

/** The sign-in page. */
export default async function SignInPage({ searchParams }: PageProps<'/sign-in'>) {
  const { reason } = await searchParams;
  const message = typeof reason === 'string' ? MESSAGES[reason] : undefined;
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
      <p className="mb-6 text-2xl font-bold text-brand">Lab Results Portal</p>
      <SignInFlow message={message} />
      <p className="mt-6 text-sm text-muted">
        For authorised staff only. Everything you view or change is recorded.
      </p>
    </main>
  );
}
