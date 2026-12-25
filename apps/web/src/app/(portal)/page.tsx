'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { HOME_PAGES, useSession } from '@/components/session';
import { Loading } from '@/components/ui';

/** Sends each user to the first page for their role. */
export default function HomePage() {
  const router = useRouter();
  const { user } = useSession();
  useEffect(() => router.replace(HOME_PAGES[user.role]), [router, user.role]);
  return <Loading label="Opening your page" />;
}
