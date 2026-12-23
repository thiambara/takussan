'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';

import { useImpersonationCourante, useQuitterImpersonation } from '@/hooks/useImpersonation';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { cn } from '@/lib/utils';
import { FOCUS_RING } from '../styles-de-la-barre';

/**
 * TCK-3036 (K10, T5 ; ADR-0055 § 6) — la session d'impersonation EN COURS, dite dans la console : l'opérateur qui a
 * ouvert un compte en lecture le voit d'où qu'il soit, et le quitte d'ici. Lue sur `GET /api/impersonation/current`
 * (`useImpersonationCourante`, la lecture de `ImpersonationBanner`) par le route handler dédié : aucun jeton dans la
 * page. La console continue de lire avec le jeton de l'opérateur.
 *
 * Teintes : celles de la bannière de `/app` (`bg-warning`, `text-warning-foreground`), et non les hex de la maquette
 * — une seule bannière d'impersonation dans le produit (exception du ticket).
 *
 * « Quitter » ferme la session par `useQuitterImpersonation` ; la lecture courante est invalidée, le bandeau
 * disparaît sans quitter la page de la console.
 */
export function BandeauDImpersonationDeConsole() {
  const t = useTranslations('nav.superAdmin.coque.impersonation');
  const fmt = useFormatteurs();
  const { data: session, refetch } = useImpersonationCourante();
  const quitter = useQuitterImpersonation();

  if (!session) return null;

  const fin = new Date(session.expires_at).getTime();
  const valeurs = {
    cible: session.target.name || t('cibleInconnue', { id: session.target.id ?? 0 }),
    fin: Number.isFinite(fin) ? fmt.dateTime(new Date(fin), { hour: '2-digit', minute: '2-digit' }) : t('finInconnue'),
    strong: (morceaux: ReactNode) => <strong className="font-semibold">{morceaux}</strong>,
  };
  const sortir = () => quitter.mutate(undefined, { onSettled: () => void refetch() });

  return (
    <div
      role="status"
      data-slot="bandeau-d-impersonation"
      className="flex h-[2.5rem] shrink-0 items-center gap-2 border-b border-warning-foreground/20 bg-warning pr-1 pl-4 text-ui text-warning-foreground md:h-[2.25rem] md:gap-3 md:px-5"
    >
      <span className="size-2 shrink-0 rounded-full bg-warning-foreground" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate md:hidden">{t.rich('telephone', valeurs)}</span>
      <span className="hidden min-w-0 flex-1 truncate md:inline">{t.rich('bureau', valeurs)}</span>
      {/* TCK-3176 — un chargement complet, jamais une navigation interne : cet onglet tient encore le jeton et le
          cache de l'opérateur. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/app" className={cn('hidden shrink-0 rounded-sm font-medium underline underline-offset-2 md:inline', FOCUS_RING)}>
        {t('ouvrirSonEspace')}
      </a>
      <button
        type="button"
        onClick={sortir}
        disabled={quitter.isPending}
        className={cn(
          'inline-flex h-[2.5rem] shrink-0 items-center px-3 font-semibold underline underline-offset-2 disabled:opacity-60',
          'md:h-[1.625rem] md:rounded-md md:bg-warning-foreground md:text-warning md:no-underline',
          FOCUS_RING,
        )}
      >
        {quitter.isPending ? t('sortie') : t('quitter')}
      </button>
    </div>
  );
}
