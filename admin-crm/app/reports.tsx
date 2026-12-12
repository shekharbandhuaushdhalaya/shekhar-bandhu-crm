import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../components/RouteLoadingSkeleton';

const ReportsScreen = lazy(() => import('../screens/ReportsScreen'));

export default function ReportsScreenRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <ReportsScreen />
    </Suspense>
  );
}
