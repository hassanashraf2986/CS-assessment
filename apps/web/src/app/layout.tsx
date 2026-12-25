import type { Metadata } from 'next';
import { connection } from 'next/server';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Lab Results Portal', template: '%s · Lab Results Portal' },
  description: 'Check, flag and review lab results.',
  robots: { index: false, follow: false },
};

/** The outermost page. Built for each request, because the security headers change every time. */
export default async function RootLayout({ children }: LayoutProps<'/'>) {
  await connection();
  return (
    <html lang="en-GB">
      <body className="min-h-dvh font-sans antialiased">{children}</body>
    </html>
  );
}
