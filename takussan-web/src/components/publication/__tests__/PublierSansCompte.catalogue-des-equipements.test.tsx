import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { moteurEnMemoire, ouvrirBrouillonLocal, type MoteurDeStockage } from '@/lib/publication/brouillon-local';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

/**
 * TCK-3960 (P344.07) — sans compte, un catalogue d'équipements non lu n'est pas un catalogue vide : les équipements du
 * brouillon restent, la panne se dit, et « Réessayer » relance la lecture du navigateur, pas la page serveur.
 */
const routeur = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => routeur, usePathname: () => '/publish', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/components/property-form/useReferentielGeo', () => import('@/test/doublure-referentiel-geo'));
vi.mock('@/components/map/LocationPickerMapLoader', () => ({ LocationPickerMapLoader: () => <div data-testid="carte" /> }));
vi.mock('@/components/providers/UserLocationProvider', () => ({ useUserLocation: () => ({ location: null, loading: false }) }));

import { PublierSansCompte } from '../PublierSansCompte';

const CATALOGUE = '/api/public/amenities';
const ASCENSEUR_ET_BALCON = { data: [{ id: 1, name: 'Ascenseur', slug: 'ascenseur' }, { id: 2, name: 'Balcon', slug: 'balcon' }] };
const api = doublerLApi();
api.parDefaut({ data: [] });

/** Un brouillon arrêté aux caractéristiques : deux équipements du catalogue et un nom proposé. */
async function reprendre(): Promise<MoteurDeStockage> {
  const moteur = moteurEnMemoire();
  const valeurs = { type: 'studio', contract_type: 'sale', city: 'Dakar', country: 'SN', furnished: false, currency: 'XOF', tag_ids: [1, 2], tag_names: ['Puits'] };
  await moteur.ecrire('valeurs', { etape: 2, valeurs, majLe: Date.now() });
  rendre(<PublierSansCompte brouillonLocal={() => ouvrirBrouillonLocal({ moteur })} />, { compte: null });
  await screen.findByRole('button', { name: /Puits/ });
  return moteur;
}
const equipementsGardes = async (moteur: MoteurDeStockage) => {
  const { tag_ids, tag_names } = (await moteur.lire('valeurs'))!.valeurs;
  return { tag_ids, tag_names };
};

it('catalogue en panne : l’échec se dit, retirer un nom proposé garde les équipements, et « Réessayer » relit le catalogue', async () => {
  api.sur('GET', CATALOGUE, { message: 'Panne.' }, 500);
  const user = userEvent.setup();
  const moteur = await reprendre();
  expect(await screen.findByRole('alert')).toHaveTextContent('Une erreur est survenue');

  await user.click(screen.getByRole('button', { name: /Puits/ }));
  await waitFor(async () => expect(await equipementsGardes(moteur)).toEqual({ tag_ids: [1, 2], tag_names: [] }), { timeout: 3000 });

  api.sur('GET', CATALOGUE, ASCENSEUR_ET_BALCON);
  await user.click(screen.getByRole('button', { name: 'Réessayer' }));
  expect(await screen.findByRole('button', { name: /Ascenseur/ })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Balcon/ })).toBeInTheDocument();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(routeur.refresh).not.toHaveBeenCalled();
});

it('catalogue en cours de lecture : rien ne se perd, et aucun échec ne se dit', async () => {
  let repondre = () => {};
  const attente = new Promise<void>((r) => (repondre = r));
  api.sur('GET', CATALOGUE, async () => {
    await attente;
    return ASCENSEUR_ET_BALCON;
  });
  const user = userEvent.setup();
  const moteur = await reprendre();
  expect(screen.queryByRole('alert')).toBeNull();

  await user.click(screen.getByRole('button', { name: /Puits/ }));
  await waitFor(async () => expect(await equipementsGardes(moteur)).toEqual({ tag_ids: [1, 2], tag_names: [] }), { timeout: 3000 });

  repondre();
  expect(await screen.findByRole('button', { name: /Ascenseur/ })).toBeInTheDocument();
});
