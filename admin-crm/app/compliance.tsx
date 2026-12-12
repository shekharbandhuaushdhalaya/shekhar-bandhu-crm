import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../components/RouteLoadingSkeleton';

const ComplianceScreen = lazy(() => import('../screens/ComplianceScreen'));

export default function ComplianceScreenRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <ComplianceScreen />
    </Suspense>
  );
}
