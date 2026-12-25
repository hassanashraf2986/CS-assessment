import { PortalShell } from '@/components/portal-shell';

/** Wraps every page that needs a signed-in user. */
export default function PortalLayout({ children }: LayoutProps<'/'>) {
  return <PortalShell>{children}</PortalShell>;
}
