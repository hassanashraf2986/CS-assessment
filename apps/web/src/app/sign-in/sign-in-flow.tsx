'use client';

import { useEffect, useState } from 'react';
import type { CurrentUser, SignInStep } from '@lrp/shared';
import { Loading, Notice } from '@/components/ui';
import { callApi } from '@/lib/api';
import { CodeForm } from './code-form';
import { CodeSetup } from './code-setup';
import { PasswordForm } from './password-form';

const findStep = async (): Promise<SignInStep> =>
  (await callApi<CurrentUser>('/auth/me', { redirectWhenSignedOut: false })).nextStep;

/** Leads the user through the password and, if needed, the one-time code. */
export function SignInFlow({ message }: { message?: string }) {
  const [step, setStep] = useState<SignInStep | 'PASSWORD' | 'CHECKING'>('CHECKING');

  useEffect(() => {
    // Someone may already be signed in, or may have reloaded the page halfway through.
    findStep().then(setStep, () => setStep('PASSWORD'));
  }, []);
  useEffect(() => {
    // A full page load starts the portal with nothing left over from this page.
    if (step === 'DONE') window.location.replace('/');
  }, [step]);

  const goOn = async (): Promise<void> => setStep(await findStep());

  return (
    <>
      {message && step === 'PASSWORD' && (
        <div className="mb-4">
          <Notice look="info">{message}</Notice>
        </div>
      )}
      {step === 'PASSWORD' && <PasswordForm onDone={goOn} />}
      {step === 'ENTER_CODE' && <CodeForm onDone={goOn} />}
      {step === 'SET_UP_CODE' && <CodeSetup onDone={goOn} />}
      {(step === 'CHECKING' || step === 'DONE') && <Loading label="Please wait" rows={2} />}
    </>
  );
}
