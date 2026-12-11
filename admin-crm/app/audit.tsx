import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../components/RouteLoadingSkeleton';

const AuditLogsScreen = lazy(() => import('../screens/AuditScreen'));

export default function AuditLogsScreenRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <AuditLogsScreen />
    </Suspense>
  );
}
