import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../components/RouteLoadingSkeleton';

const OrdersScreen = lazy(() => import('../screens/OrdersScreen'));

export default function OrdersScreenRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <OrdersScreen />
    </Suspense>
  );
}
