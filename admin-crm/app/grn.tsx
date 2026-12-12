import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../components/RouteLoadingSkeleton';

const GrnScreen = lazy(() => import('../screens/GrnScreen'));

export default function GrnScreenRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <GrnScreen />
    </Suspense>
  );
}
