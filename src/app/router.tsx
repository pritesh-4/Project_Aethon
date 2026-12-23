import { lazy, Suspense, type ComponentType } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router';

import { AppLayout } from '@/components/layout/AppLayout.tsx';
import { Skeleton, SkeletonRows } from '@/components/ui/states.tsx';

/** Pages load on demand; the placeholder has the shape of a page, so nothing jumps. */
function page(load: () => Promise<{ default: ComponentType }>) {
  const Page = lazy(load);
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <Skeleton className="h-7 w-52" />
          <SkeletonRows />
        </div>
      }
    >
      <Page />
    </Suspense>
  );
}

const router = createBrowserRouter([
  {
    path: '/',
    element: <AppLayout />,
    children: [
      { index: true, element: page(() => import('@/pages/Landing/index.tsx')) },
      { path: 'overview', element: page(() => import('@/pages/Overview/index.tsx')) },
      { path: 'discover', element: page(() => import('@/pages/Discover/index.tsx')) },
      { path: 'observatory', element: page(() => import('@/pages/Observatory/index.tsx')) },
      { path: 'candidates', element: page(() => import('@/pages/Candidates/index.tsx')) },
      { path: 'analysis/:signalId?', element: page(() => import('@/pages/Analysis/index.tsx')) },
      { path: 'cadence', element: page(() => import('@/pages/Cadence/index.tsx')) },
      { path: 'archive', element: page(() => import('@/pages/Archive/index.tsx')) },
      { path: 'model', element: page(() => import('@/pages/Model/index.tsx')) },
      { path: 'blc1', element: page(() => import('@/pages/Blc1/index.tsx')) },
      { path: 'about', element: page(() => import('@/pages/About/index.tsx')) },
      { path: '*', element: page(() => import('@/pages/NotFound/index.tsx')) },
    ],
  },
]);

export function AppRouter() {
  return <RouterProvider router={router} />;
}
