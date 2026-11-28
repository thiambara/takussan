import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import type { LigneDeSignauxWeb } from '@/lib/queries/super-admin-web-vitals';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { SignauxWebDesVisiteursTable } from '../SignauxWebDesVisiteurs';

/**
 * TCK-3025 (ADR-0141 § 6) — la console lit le 75ᵉ centile des Core Web Vitals par gabarit : une
 * ligne par gabarit, LCP / INP / CLS au téléphone et au bureau, avec leur note, sur 7 ou 28 jours.
 */

function ligne(surcharges: Partial<LigneDeSignauxWeb>): LigneDeSignauxWeb {
  return {
    template: 'property',
    metric: 'LCP',
    device: 'mobile',
    p75_7d: 3100,
    rating_7d: 'needs-improvement',
    samples_7d: 12,
    p75_28d: 2400,
    rating_28d: 'good',
    samples_28d: 48,
    ...surcharges,
  };
}

const api = doublerLApi();

function servir(rows: LigneDeSignauxWeb[]) {
  api.sur('GET', '/api/admin/web-vitals', { data: { windows: [7, 28], rows } });
}

describe('SignauxWebDesVisiteursTable', () => {
  it('rend une ligne par gabarit, le p75 et sa note, sur 28 jours par défaut', async () => {
    servir([
      ligne({}),
      ligne({ metric: 'CLS', device: 'desktop', p75_7d: 0.31, rating_7d: 'poor', p75_28d: 0.04, rating_28d: 'good' }),
      ligne({ template: 'home', metric: 'INP', p75_28d: 320, rating_28d: 'needs-improvement', samples_28d: 1 }),
    ]);
    rendre(<SignauxWebDesVisiteursTable />);

    const fiche = await screen.findByTestId('p75-property-LCP-mobile');
    expect(within(fiche).getByText('2,4 s')).toBeInTheDocument();
    expect(within(fiche).getByText('Bon')).toBeInTheDocument();
    expect(within(fiche).getByText('48 mesures')).toBeInTheDocument();
    expect(within(screen.getByTestId('p75-property-CLS-desktop')).getByText('0,04')).toBeInTheDocument();
    const accueil = screen.getByTestId('p75-home-INP-mobile');
    expect(within(accueil).getByText('320 ms')).toBeInTheDocument();
    expect(within(accueil).getByText('À améliorer')).toBeInTheDocument();
    expect(within(accueil).getByText('1 mesure')).toBeInTheDocument();

    // L'accueil d'abord, la fiche ensuite : l'ordre du parcours, pas celui de l'API.
    const lignes = screen.getAllByRole('row').slice(1);
    expect(lignes.map((l) => within(l).getAllByRole('cell')[0].textContent)).toEqual(['Accueil', "Fiche d'un bien"]);
  });

  it('bascule sur 7 jours, et dit « — » quand la fenêtre n’a aucune mesure', async () => {
    servir([ligne({}), ligne({ metric: 'INP', p75_7d: null, rating_7d: null, samples_7d: 0, p75_28d: 150 })]);
    rendre(<SignauxWebDesVisiteursTable />);
    await screen.findByTestId('p75-property-LCP-mobile');

    await userEvent.click(screen.getByRole('button', { name: '7 jours' }));

    expect(screen.getByRole('button', { name: '7 jours' })).toHaveAttribute('aria-pressed', 'true');
    const fiche = screen.getByTestId('p75-property-LCP-mobile');
    expect(within(fiche).getByText('3,1 s')).toBeInTheDocument();
    expect(within(fiche).getByText('À améliorer')).toBeInTheDocument();
    expect(screen.queryByTestId('p75-property-INP-mobile')).toBeNull();
  });

  it('sans mesure, un état vide', async () => {
    servir([]);
    rendre(<SignauxWebDesVisiteursTable />);

    expect(await screen.findByText("Aucune mesure pour l'instant")).toBeInTheDocument();
  });
});
