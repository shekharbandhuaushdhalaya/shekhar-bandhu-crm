import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../components/RouteLoadingSkeleton';

const SalesWorkspaceScreen = lazy(() => import('../screens/SalesWorkspaceScreen'));

export default function SalesWorkspaceScreenRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <SalesWorkspaceScreen />
    </Suspense>
  );
}
