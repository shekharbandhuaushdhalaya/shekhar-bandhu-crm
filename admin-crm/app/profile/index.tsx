import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../../components/RouteLoadingSkeleton';

const RouteScreen = lazy(() => import('../../screens/integrated/RouteScreen_profile'));

export default function ProfileRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <RouteScreen />
    </Suspense>
  );
}
