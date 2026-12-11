import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../components/RouteLoadingSkeleton';

const CreditNotesScreen = lazy(() => import('../screens/CreditNotesScreen'));

export default function CreditNotesScreenRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <CreditNotesScreen />
    </Suspense>
  );
}
