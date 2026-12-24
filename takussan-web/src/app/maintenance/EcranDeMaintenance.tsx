'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { BarreDeMarque } from '@/components/brand/BarreDeMarque';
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
  const locale = useLocale();
  const query = useQuery({ queryKey: ['maintenance-status'], queryFn: fetchStatus, refetchInterval: 60_000 });
  const statut = query.data?.data;
  const window = statut?.window;
  // TCK-3452 (P294.03) — « ouvert » exige un statut LU, sans fenêtre `down` en cours. `isSuccess` seul ne suffit pas :
  // `MaintenanceBanner` partage cette clé de requête et y range `null` quand le relais échoue.
  const ouvert = query.isSuccess && statut != null && !(statut.active && window?.mode === 'down');
  // Le message de fenêtre vient du super-admin, qui le rédige lui-même par locale ; seul le
  // repli est à nous. Le type admet `en` et `wo` optionnels : on lit celui de la locale quand
  // il est rédigé, sinon `fr` (le seul que l'API garantit), sinon notre libellé traduit.
  const messages = window?.messages;
  const message =
    messages?.[locale as keyof typeof messages] || messages?.fr || t('defaultMessage');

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
            <>
              <p className="text-sm font-semibold uppercase tracking-[0.12em] text-primary">{t('eyebrow')}</p>
              <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-balance text-foreground">{t('title')}</h1>
              <p className="mt-4 text-pretty text-muted-foreground">{message}</p>
              {window ? (
                <p className="mt-4 text-sm tabular-nums text-muted-foreground">
                  {t('backAt', { date: new Date(window.ends_at).toLocaleString(`${locale}-SN`) })}
                </p>
              ) : null}
            </>
          )}
        </section>
      </main>
    </div>
  );
}
