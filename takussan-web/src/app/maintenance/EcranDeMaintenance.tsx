'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { BarreDeMarque } from '@/components/brand/BarreDeMarque';
import { ContenuDeMaintenance } from '@/components/maintenance/ContenuDeMaintenance';
import { buttonVariants } from '@/components/ui/button';
import { appelBff } from '@/lib/bff';
import { cn } from '@/lib/utils';
import type { MaintenanceStatusResponse } from '@/types/super-admin';

/**
 * TCK-3009 — le statut ou une `ApiError` : le 502 `{ code }` du relais (l'API ne répond pas, le cas même d'une
 * maintenance) n'est plus pris pour un statut — `data.data.window` levait au rendu. L'écran garde son repli.
 */
function fetchStatus(): Promise<MaintenanceStatusResponse> {
  return appelBff<MaintenanceStatusResponse>('/api/maintenance/status');
}

export function EcranDeMaintenance() {
  const t = useTranslations('errors.maintenance');
  const query = useQuery({ queryKey: ['maintenance-status'], queryFn: fetchStatus, refetchInterval: 60_000 });
  const statut = query.data?.data;
  const window = statut?.window;
  // TCK-3452 (P294.03) — « ouvert » exige un statut LU, sans fenêtre `down` en cours. `isSuccess` seul ne suffit pas :
  // `useStatutDeMaintenance` partage cette clé de requête et y range `null` quand le relais échoue.
  const ouvert = query.isSuccess && statut != null && !(statut.active && window?.mode === 'down');

  return (
    // TCK-621 — l'écran de maintenance est servi seul, sans coque : il porte sa propre marque.
    <div className="flex min-h-dvh flex-col bg-background">
      <BarreDeMarque largeur="max-w-2xl" />
      <main className="flex flex-1 items-center justify-center px-4 py-12 sm:px-6">
        <section className="w-full max-w-xl rounded-xl bg-card p-6 text-center ring-1 ring-border sm:p-8">
          {ouvert ? (
            <>
              <h1 className="font-display text-3xl font-bold tracking-tight text-balance text-foreground">{t('openTitle')}</h1>
              <Link href="/" className={cn(buttonVariants({ size: 'lg' }), 'mt-6 h-11 px-4')}>
                {t('goHome')}
              </Link>
            </>
          ) : (
            <ContenuDeMaintenance fenetre={window} />
          )}
        </section>
      </main>
    </div>
  );
}
