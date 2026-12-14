import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../../components/RouteLoadingSkeleton';

const RouteScreen = lazy(() => import('../../screens/integrated/RouteScreen_payments'));

export default function PaymentsRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <RouteScreen />
    </Suspense>
  );
}
