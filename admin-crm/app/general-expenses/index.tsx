import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../../components/RouteLoadingSkeleton';

const RouteScreen = lazy(() => import('../../screens/integrated/RouteScreen_general-expenses'));

export default function GeneralExpensesRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <RouteScreen />
    </Suspense>
  );
}
