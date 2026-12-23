import { Outlet, ScrollRestoration, useLocation } from 'react-router';
import { Toaster } from 'sonner';

import { AppShell } from '@/components/navigation/AppShell.tsx';

const TOAST = { fontFamily: 'var(--font-sans)', fontSize: '13px', borderRadius: '6px' };

export function AppLayout() {
  const isLanding = useLocation().pathname === '/';
  return (
    <>
      {isLanding ? (
        <div className="min-h-dvh bg-instrument text-instrument-ink">
          <Outlet />
        </div>
      ) : (
        <AppShell>
          <Outlet />
        </AppShell>
      )}
      <ScrollRestoration />
      <Toaster
        theme={isLanding ? 'dark' : 'light'}
        position="bottom-right"
        toastOptions={{
          style: isLanding
            ? {
                ...TOAST,
                background: 'var(--color-instrument-surface)',
                border: '1px solid var(--color-instrument-border)',
                color: 'var(--color-instrument-ink)',
              }
            : {
                ...TOAST,
                background: 'var(--color-surface-card)',
                border: '1px solid var(--color-border-default)',
                color: 'var(--color-ink)',
              },
        }}
      />
    </>
  );
}
