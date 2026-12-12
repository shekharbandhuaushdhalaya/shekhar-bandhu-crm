import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../components/RouteLoadingSkeleton';

const ManufacturingScreen = lazy(() => import('../screens/ManufacturingScreen'));

export default function ManufacturingScreenRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <ManufacturingScreen />
    </Suspense>
  );
}
