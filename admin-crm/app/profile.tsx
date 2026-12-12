import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../components/RouteLoadingSkeleton';

const ProfileScreen = lazy(() => import('../screens/ProfileScreen'));

export default function ProfileScreenRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <ProfileScreen />
    </Suspense>
  );
}
