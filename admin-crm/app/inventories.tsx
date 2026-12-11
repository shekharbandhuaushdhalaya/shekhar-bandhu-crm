import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../components/RouteLoadingSkeleton';

const InventoriesScreen = lazy(() => import('../screens/InventoriesScreen'));

export default function InventoriesScreenRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <InventoriesScreen />
    </Suspense>
  );
}
