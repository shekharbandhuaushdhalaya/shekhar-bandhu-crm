import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../../components/RouteLoadingSkeleton';

// Preserve the legacy named export used by customer and vendor payment ledgers.
export { AddPaymentModal } from '../../components/AddPaymentModal';

const RouteScreen = lazy(() => import('../../screens/integrated/RouteScreen_payments'));

export default function PaymentsRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <RouteScreen />
    </Suspense>
  );
}
