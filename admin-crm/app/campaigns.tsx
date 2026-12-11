import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../components/RouteLoadingSkeleton';

const CampaignsScreen = lazy(() => import('../screens/CampaignsScreen'));

export default function CampaignsScreenRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <CampaignsScreen />
    </Suspense>
  );
}
