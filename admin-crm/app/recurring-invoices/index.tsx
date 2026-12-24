import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../../components/RouteLoadingSkeleton';

const RouteScreen = lazy(() => import('../../screens/integrated/RouteScreen_recurring-invoices'));

export default function RecurringInvoicesRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <RouteScreen />
    </Suspense>
  );
}
