import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../components/RouteLoadingSkeleton';

const MedicalRepsScreen = lazy(() => import('../screens/MedicalrepsScreen'));

export default function MedicalRepsScreenRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <MedicalRepsScreen />
    </Suspense>
  );
}
