import React, { lazy, Suspense } from 'react';
import { RouteLoadingSkeleton } from '../../components/RouteLoadingSkeleton';

const TasksScreen = lazy(() => import('../../features/tasks/TasksScreen').then(module => ({ default: module.TasksScreen })));

export default function TasksRoute() {
  return (
    <Suspense fallback={<RouteLoadingSkeleton />}>
      <TasksScreen />
    </Suspense>
  );
}
