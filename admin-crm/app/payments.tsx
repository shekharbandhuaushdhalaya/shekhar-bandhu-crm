import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../components/RouteLoadingSkeleton';
export { AddPaymentModal } from '../components/AddPaymentModal';

const PaymentsScreen = lazy(() => import('../screens/PaymentsScreen'));

export default function PaymentsScreenRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <PaymentsScreen />
    </Suspense>
  );
}
