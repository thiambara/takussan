'use client';

import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { usePlatformAbilities } from '@/components/admin/super/PlatformAbilitiesProvider';
import { cleDuNomDeLaPage, niveauRequis } from '@/lib/navigation/gestes-de-console';
import { routeDeConsole, type PageInventoriee } from '@/lib/navigation/inventaire-console';

import { useAutorisation } from './Geste';
import { PageReservee } from './PageReservee';

/**
 * TCK-3037 (ADR-0142 § 2) — la face NAVIGATEUR de la garde de page, posée par la coque autour de `{children}`.
 *
 * Elle lit le geste de la route courante dans l'inventaire (`routeDeConsole`) et les gestes de l'opérateur, AVANT de
 * monter la page : sans le geste, la page n'est pas montée — aucune de ses requêtes ne part, et l'écran n'affiche
 * jamais, même une fraction de seconde, le refus de l'API. Elle rend l'état « Réservé » à sa place, dans la coque.
 *
 * Une route hors inventaire (une redirection, une page inconnue) passe : elle n'exige aucun geste, et Next rend sa
 * redirection ou son 404.
 *
 * ⚠ Elle n'arrête PAS une page SERVEUR, qui a déjà lu quand la coque monte : celle-ci appelle `garderPageDeConsole`
 * en tête (`@/lib/navigation/garde-de-page-de-console-server`).
 */
export function GardeDePageDeConsole({ children }: { readonly children: ReactNode }) {
  const page = routeDeConsole(usePathname());
  const peut = useAutorisation();
  if (page === null || peut(page.geste)) return <>{children}</>;
  return <ReserveeDeLaPage page={page} />;
}

/** L'état « Réservé » d'une page de l'inventaire, pour l'opérateur courant. */
export function ReserveeDeLaPage({ page }: { readonly page: PageInventoriee }) {
  const t = useTranslations('nav.superAdmin.items');
  const { level, niveauxMinimaux } = usePlatformAbilities();
  return (
    <PageReservee
      nomDeLaPage={t(cleDuNomDeLaPage(page))}
      niveauRequis={niveauRequis(page.geste, niveauxMinimaux)}
      niveau={level}
    />
  );
}
