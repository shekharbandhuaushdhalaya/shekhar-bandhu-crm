import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../../components/RouteLoadingSkeleton';

const RouteScreen = lazy(() => import('../../screens/integrated/RouteScreen_paymentRuns'));

export default function PaymentRunsRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <RouteScreen />
    </Suspense>
  );
}
