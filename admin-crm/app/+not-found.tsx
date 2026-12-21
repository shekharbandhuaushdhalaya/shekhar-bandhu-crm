import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../components/RouteLoadingSkeleton';

const RouteScreen = lazy(() => import('../screens/NotFoundScreen'));

export default function NotFoundRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <RouteScreen />
    </Suspense>
  );
}
