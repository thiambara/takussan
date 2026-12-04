'use client';

import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { DeclarerEnTete } from '@/components/layout/en-tete-de-la-coque';

import { usePlatformAbilities } from '@/components/admin/super/PlatformAbilitiesProvider';
import { cleDuNomDeLaPage, familleEnCarte, niveauRequis } from '@/lib/navigation/gestes-de-console';
import { routeDeConsole, type Autorisation, type PageInventoriee } from '@/lib/navigation/inventaire-console';

import { useAutorisation } from './Geste';
import { CarteReservee, FamilleReservee, PageReservee } from './PageReservee';

/**
 * Clôture du 2026-12-04 — les sous-pages de fiche dont la maquette dessine le refus en CARTE sous la tête de la page
 * (`CarteReservee`) : le geste de la sous-page → sa clé sous `superAdmin.briques.reservee.sousPages`.
 */
const SOUS_PAGES_EN_CARTE: Readonly<Record<string, string>> = { 'platform.radar.publish': 'publier' };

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
  const chemin = usePathname();
  const page = routeDeConsole(chemin);
  const peut = useAutorisation();
  if (page === null || peut(page.geste)) return <>{children}</>;
  return <ReserveeDeLaPage page={page} chemin={chemin} />;
}

/**
 * TCK-3068 — la FICHE d'où l'on vient, quand la page réservée en est une sous-page au geste plus haut que le sien
 * (`/radar/advertisers/4/publish` → `/radar/advertisers/4`) et que l'opérateur, lui, peut l'ouvrir : le retour y mène,
 * au lieu de l'accueil. Le geste avant le lien : une fiche que l'opérateur ne peut pas ouvrir ne se propose pas.
 */
export function ficheDeRetour(chemin: string | null, page: PageInventoriee, peut: Autorisation): string | null {
  if (!chemin) return null;
  const parent = chemin.replace(/[?#].*$/, '').replace(/\/[^/]+\/?$/, '');
  const fiche = routeDeConsole(parent);
  if (fiche === null || fiche.motif === page.motif || !/\]$/.test(fiche.motif) || fiche.geste === page.geste) return null;
  return peut(fiche.geste) ? parent : null;
}

/** L'état « Réservé » d'une page de l'inventaire, pour l'opérateur courant. */
export function ReserveeDeLaPage({ page, chemin = null }: { readonly page: PageInventoriee; readonly chemin?: string | null }) {
  const t = useTranslations('nav.superAdmin.items');
  const tReservee = useTranslations('superAdmin.briques.reservee');
  const tFamilles = useTranslations('nav.superAdmin.familles');
  const { level, niveauxMinimaux } = usePlatformAbilities();
  // TCK-3068 — `chemin` (l'adresse courante, que la garde de la coque connaît) permet le retour à la fiche ; sans lui, l'accueil.
  const fiche = ficheDeRetour(chemin, page, useAutorisation());
  const sousPage = fiche ? SOUS_PAGES_EN_CARTE[page.geste] : undefined;
  if (fiche && sousPage) {
    const titre = tReservee(`sousPages.${sousPage}.titre`);
    return (
      <>
        <DeclarerEnTete forme="detail" titre={titre} repli={fiche} />
        <CarteReservee
          titre={titre}
          phrase={tReservee(`sousPages.${sousPage}.phrase`)}
          niveau={level}
          retour={{ href: fiche, libelle: tReservee('retourFiche') }}
        />
      </>
    );
  }
  const famille = familleEnCarte(page);
  if (famille) {
    return (
      <FamilleReservee
        famille={famille}
        nomDeLaPage={t(cleDuNomDeLaPage(page))}
        nomDeLaFamille={tFamilles(page.famille.cleLibelle)}
        niveau={level}
      />
    );
  }
  return (
    <PageReservee
      nomDeLaPage={t(cleDuNomDeLaPage(page))}
      niveauRequis={niveauRequis(page.geste, niveauxMinimaux)}
      niveau={level}
      retour={fiche ? { href: fiche, libelle: tReservee('retourFiche') } : undefined}
    />
  );
}
