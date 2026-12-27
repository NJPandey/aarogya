'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { FullPageLoader } from '@/components/app-shell';
import { homeForUser } from '@/lib/access';
import { useAuth } from '@/lib/auth';

export default function HomePage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    router.replace(user ? homeForUser(user) : '/login');
  }, [loading, user, router]);

  return (
    <FullPageLoader
      label={loading ? 'Opening your workspace…' : user ? 'Taking you to your desk…' : 'Taking you to sign in…'}
    />
  );
}
