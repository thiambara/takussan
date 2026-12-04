import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import { rendre } from '@/test/rendu';

import { SousNavigation } from '../SousNavigation';

/**
 * TCK-3037 (ADR-0142 § 4) — les onglets de page, lus dans l'inventaire et filtrés par geste (AC5).
 */
let chemin = '/super-admin/system/health';
vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => chemin,
}));

const VIEWER: PlatformAbilities = {
  level: 'viewer',
  abilities: ['platform.console.access', 'platform.reports.view', 'platform.health.view', 'platform.agencies.view'],
};
const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };

function onglets(gestes: PlatformAbilities, ui = <SousNavigation />) {
  rendre(ui, { compte: { utilisateur: { id: 1, roles: [] } }, gestes });
  const nav = screen.queryByTestId('sous-navigation');
  return nav
    ? within(nav).getAllByRole('link').map((l) => ({ libelle: l.textContent, href: l.getAttribute('href'), courant: l.getAttribute('aria-current') === 'page' }))
    : null;
}

describe('SousNavigation — les onglets de l’entrée courante, filtrés par geste', () => {
  it('viewer sur Santé : « État » et « Planificateur », pas « Tâches en échec »', () => {
    chemin = '/super-admin/system/health';
    expect(onglets(VIEWER)).toEqual([
      { libelle: 'État', href: '/super-admin/system/health', courant: true },
      { libelle: 'Planificateur', href: '/super-admin/system/scheduler', courant: false },
    ]);
  });

  it('super_admin sur Santé : les trois, « Tâches en échec » courant sur sa page', () => {
    chemin = '/super-admin/system/jobs';
    expect(onglets(SUPER)?.map((o) => [o.libelle, o.courant])).toEqual([
      ['État', false],
      ['Tâches en échec', true],
      ['Planificateur', false],
    ]);
  });

  it('Mise en avant (ex-BoostsNav) : ses quatre onglets, dans l’ordre', () => {
    chemin = '/super-admin/boosts/stats';
    expect(onglets(SUPER)).toEqual([
      // TCK-3048 — l'ordre et les libellés de la refonte.
      { libelle: 'Annonces', href: '/super-admin/boosts', courant: false },
      { libelle: 'Agences dans l’annuaire', href: '/super-admin/boosts/agences', courant: false },
      { libelle: 'Offres et prix', href: '/super-admin/boosts/catalogue', courant: false },
      { libelle: 'Mesure', href: '/super-admin/boosts/stats', courant: true },
    ]);
  });

  it('Référentiels, Paramètres et Rapports : les onglets de l’inventaire', () => {
    chemin = '/super-admin/tags/proposals';
    expect(onglets(SUPER)?.map((o) => o.href)).toEqual([
      '/super-admin/tags', '/super-admin/geo', '/super-admin/tags/proposals', '/super-admin/enums',
    ]);
  });

  it('un seul onglet ouvert, ou une entrée sans onglets : aucune rangée', () => {
    chemin = '/super-admin/system/health';
    expect(onglets({ level: 'viewer', abilities: ['platform.console.access', 'platform.health.view'] }, <SousNavigation onglets={['/super-admin/system/health', '/super-admin/system/jobs']} />)).toBeNull();
    chemin = '/super-admin/agencies';
    expect(onglets(SUPER)).toBeNull();
  });

  it('les onglets sont des liens marqués comme onglets de page (ils collent sous l’en-tête du téléphone)', () => {
    chemin = '/super-admin/reports';
    onglets(VIEWER);
    expect(screen.getByTestId('sous-navigation')).toHaveAttribute('data-onglets-de-page');
    expect(screen.getByRole('navigation', { name: 'Pages : Rapports' })).toBeInTheDocument();
  });

  it('refuse une adresse hors de l’inventaire', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => onglets(SUPER, <SousNavigation onglets={['/super-admin/inconnue']} />)).toThrow(/inventaire/);
  });

  it('coque gelée (2026-12-04) — 44 px de cible au téléphone, sans défilement vertical : le filet est hors du conteneur de défilement', () => {
    chemin = '/super-admin/reports';
    onglets(VIEWER);
    const rangee = screen.getByTestId('sous-navigation');
    const nav = screen.getByRole('navigation', { name: 'Pages : Rapports' });
    // Le filet et le fond sur l'enveloppe ; le conteneur de défilement porte le remplissage compensé (8 px + 3 px).
    expect(rangee).toHaveClass('border-b', 'border-border');
    expect(nav).not.toHaveClass('border-b');
    expect(nav).toHaveClass('overflow-x-auto', 'max-md:-mt-2', 'max-md:pt-2', 'max-md:-mb-0.75', 'max-md:pb-0.75');
    for (const lien of within(nav).getAllByRole('link')) {
      // La cible de 44 px : 8 + 33 + 3, dans le remplissage — ni rognée, ni débordante.
      expect(lien).toHaveClass('max-md:before:absolute', 'max-md:before:-top-2', 'max-md:before:-bottom-0.75');
    }
    // Le trait de l'onglet courant reste dans la boîte de remplissage (`-bottom-px` débordait d'1 px : 34 contre 33).
    const courant = within(nav).getAllByRole('link').find((l) => l.getAttribute('aria-current') === 'page');
    expect(courant).toHaveClass('after:bottom-0', 'after:h-px');
    expect(courant?.className).not.toMatch(/after:-bottom-px/);
  });
});
