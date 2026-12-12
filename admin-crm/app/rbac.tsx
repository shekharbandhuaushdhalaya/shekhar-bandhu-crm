import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../components/RouteLoadingSkeleton';

const RbacScreen = lazy(() => import('../screens/RbacScreen'));

export default function RbacScreenRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <RbacScreen />
    </Suspense>
  );
}
