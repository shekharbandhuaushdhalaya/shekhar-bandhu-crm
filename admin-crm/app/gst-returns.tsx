import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../components/RouteLoadingSkeleton';

const GstReturnsScreen = lazy(() => import('../screens/GstReturnsScreen'));

export default function GstReturnsScreenRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <GstReturnsScreen />
    </Suspense>
  );
}
