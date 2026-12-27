import Link from 'next/link';
import { Compass } from 'lucide-react';
import { BrandLockup } from '@/components/art';

export default function NotFound() {
  return (
    <div className="not-found-screen">
      <BrandLockup />
      <div className="not-found-card">
        <span className="empty-icon">
          <Compass size={26} />
        </span>
        <div className="eyebrow">404 · Off the map</div>
        <h1>This page isn’t part of the clinic.</h1>
        <p>The link may be old, or the screen may have moved. Your workspace is still right where you left it.</p>
        <Link href="/" className="btn btn-primary">
          Back to my workspace
        </Link>
      </div>
    </div>
  );
}
