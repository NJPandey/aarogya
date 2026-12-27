'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AppShell, FullPageLoader } from '@/components/app-shell';
import { useAuth } from '@/lib/auth';

export default function AppLayout({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname() ?? '/';

  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [loading, user, router, pathname]);

  if (loading) return <FullPageLoader />;
  if (!user) return <FullPageLoader label="Taking you to sign in…" />;
  return <AppShell user={user}>{children}</AppShell>;
}
