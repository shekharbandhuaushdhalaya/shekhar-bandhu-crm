import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../components/RouteLoadingSkeleton';

const SalesCrmScreen = lazy(() => import('../screens/SalesCrmScreen'));

export default function SalesCrmScreenRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <SalesCrmScreen />
    </Suspense>
  );
}
