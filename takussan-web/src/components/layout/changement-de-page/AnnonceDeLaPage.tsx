'use client';

import { usePathname } from 'next/navigation';

import { useAnnonceDeLaPage } from './useAnnonceDeLaPage';

/**
 * ADR-0156 § 1 — la région qui dit la page neuve, montée UNE fois, par le layout racine : la règle vaut donc aussi pour le
 * site public, la connexion, `/onboarding` et `/publish`, et pour le passage d'une surface à l'autre, que ni la page quittée
 * ni la page neuve ne peuvent tenir (TCK-4079, P379.01).
 */
export function AnnonceDeLaPage() {
  const region = useAnnonceDeLaPage(usePathname());
  return <div ref={region} aria-live="polite" aria-atomic="true" data-slot="annonce-de-la-page" className="sr-only" />;
}
