'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Legacy admin-only team URL now opens the role-hierarchy aware /team page. */
export default function LegacyAdminTeamRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/team');
  }, [router]);
  return (
    <div className="card">
      <p>Opening team & roles…</p>
    </div>
  );
}
