import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../components/RouteLoadingSkeleton';

const DoctorsScreen = lazy(() => import('../screens/DoctorsScreen'));

export default function DoctorsScreenRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <DoctorsScreen />
    </Suspense>
  );
}
