/**
 * Le registre des encaissements (`EncaissementsAgence.tsx`) au plafond de lignes de l'API : ses totaux ne portent que
 * sur les lignes gardées, et l'écran le dit comme « Mes paiements » (P258.08, TCK-3142).
 */
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { EncaissementsAgence } from '../EncaissementsAgence';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const api = doublerLApi();
api.parDefaut({ data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } });

function historique(plafonne: boolean) {
  const totals = { count: 5000, amount: 9_000_000, paid_amount: 9_000_000, remaining_amount: 0 };
  api.sur('GET', '/api/payments/history', {
    data: [],
    meta: { current_page: 1, last_page: 250, per_page: 20, total: 5000, totals, truncated: plafonne, limit: 5000 },
  });
}

/** Les quatre places du registre : la bande des totaux n'existe qu'au bureau, sans filtre de statut. */
const PLACES = [
  ['au bureau, dans la bande des totaux', { telephone: false, variante: 'registre', url: '' }],
  ['au bureau, sous un statut (sans bande)', { telephone: false, variante: 'registre', url: 'status=paid' }],
  ['au bureau, sous le point du mois', { telephone: false, variante: 'apercu', url: '' }],
  ['au téléphone, dans le résumé', { telephone: true, variante: 'registre', url: '' }],
] as const;

describe.each(PLACES)('le plafond du registre %s (P258.08)', (_nom, { telephone, variante, url }) => {
  const monter = () => rendre(<EncaissementsAgence courant="2026-11" telephone={telephone} variante={variante} agencyId={1} />, { url });

  it('`meta.truncated` : l’avis est affiché une fois', async () => {
    historique(true);
    monter();
    expect(await screen.findAllByText(/\(plafond 5000\)/)).toHaveLength(1);
  });

  it('sans plafond atteint : aucun avis', async () => {
    historique(false);
    monter();
    await api.auRepos();
    expect(screen.queryByText(/plafond/)).not.toBeInTheDocument();
  });
});
