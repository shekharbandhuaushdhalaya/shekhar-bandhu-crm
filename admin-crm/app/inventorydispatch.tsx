import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../components/RouteLoadingSkeleton';

const InventoryDispatchScreen = lazy(() => import('../screens/InventoryDispatchScreen'));

export default function InventoryDispatchScreenRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <InventoryDispatchScreen />
    </Suspense>
  );
}
