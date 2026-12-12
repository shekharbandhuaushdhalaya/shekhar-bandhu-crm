import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../components/RouteLoadingSkeleton';

const IncomingQcScreen = lazy(() => import('../screens/IncomingQcScreen'));

export default function IncomingQcScreenRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <IncomingQcScreen />
    </Suspense>
  );
}
