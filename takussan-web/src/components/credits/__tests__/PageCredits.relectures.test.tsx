/**
 * P284.09 (TCK-3376) — « Mettre en avant » ouvert, la page Crédits se relit : ni les profils, ni le solde, ni les offres
 * en panne ne ferment le dialogue ou n'en vident la recherche. Un refus, lui, remplace la page (TCK-3160).
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import { ApiError } from '@/lib/api';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { PageCredits } from '../PageCredits';

const etat = vi.hoisted(() => ({ telephone: false }));
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/hooks/useMatchesMedia', () => ({ useMatchesMedia: () => etat.telephone }));

const api = doublerLApi();

const boost = (id: number, titre: string) => ({
  id,
  kind: 'featured',
  variant: null,
  status: 'ended',
  price_credits: 20,
  duration_days: 7,
  starts_at: '2026-10-28T00:00:00Z',
  ends_at: '2026-11-04T00:00:00Z',
  ended_at: '2026-11-04T00:00:00Z',
  property: { id: 40 + id, title: titre, main_photo_url: null, quarter: 'Kaolack' },
  measures: { impressions: 900, clicks: 380, contacts: 6, visits: 2 },
});

const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Le statut de chaque lecture ; 200 la sert. */
function servir() {
  const statuts = { profils: 200, credits: 200, offres: 200 };
  const ou = (lecture: keyof typeof statuts, corps: object) => async () => {
    await attendre(20);
    if (statuts[lecture] !== 200) throw new ApiError(statuts[lecture], { message: 'Erreur' });
    return corps;
  };
  api.parDefaut({ data: [], meta: { current_page: 1, last_page: 1, per_page: 10, total: 0 } });
  api.sur('GET', '/api/me/profiles', ou('profils', { data: [], meta: { active_profile_id: null } }));
  api.sur('GET', '/api/credits', ou('credits', { data: { balance: 60, lots: [] }, movements: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } }));
  api.sur('GET', '/api/boost-products', ou('offres', { data: [] }));
  api.sur('GET', '/api/credits/boosts', ({ requete }) => {
    const page = Number(requete.get('page'));
    return { data: [boost(page, `Villa de la page ${page}`)], meta: { current_page: page, last_page: 2, per_page: 10, total: 11, from: 1, to: 10 } };
  });
  return statuts;
}

function monter() {
  const { client } = rendre(
    <ToastProvider>
      <PageCredits />
    </ToastProvider>,
  );
  // Hors d'`act()`, avec le délai d'une vraie réponse : `act` regroupe les rendus, et l'écran de chargement que la
  // relecture ferait passer ne se monterait jamais.
  return async () => {
    await client.refetchQueries({ type: 'active' });
    await attendre(50);
  };
}

async function ouvrirEtChercher() {
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Mettre un bien en avant' }));
  const dialogue = await screen.findByRole('dialog');
  const champ = await within(dialogue).findByLabelText('Chercher un bien en ligne, par titre ou référence');
  await user.type(champ, 'Kaolack');
  return champ;
}

beforeEach(() => {
  etat.telephone = false;
});

describe.each([
  ['au bureau', false],
  ['au téléphone', true],
])('PageCredits, « Mettre en avant » ouvert %s', (_ou, telephone) => {
  beforeEach(() => {
    etat.telephone = telephone;
  });

  it('profils en 500 dès l’ouverture : chaque relecture garde le même dialogue et sa recherche', async () => {
    servir().profils = 500;
    const relire = monter();
    const champ = await ouvrirEtChercher();

    await relire();
    await relire();

    expect(champ).toBeInTheDocument();
    expect(champ).toHaveValue('Kaolack');
  });

  it.each(['credits', 'offres'] as const)('%s relu en 503 : le dialogue et sa recherche restent', async (lecture) => {
    const statuts = servir();
    const relire = monter();
    const champ = await ouvrirEtChercher();

    statuts[lecture] = 503;
    await relire();

    expect(champ).toBeInTheDocument();
    expect(champ).toHaveValue('Kaolack');
  });
});

describe('PageCredits, le solde relu', () => {
  it('en 503 : la page garde le solde, et ses autres lectures continuent (page suivante)', async () => {
    const statuts = servir();
    const relire = monter();
    await screen.findByText('Villa de la page 1');

    statuts.credits = 503;
    await relire();
    await userEvent.setup().click(screen.getByRole('button', { name: /suivante?$/i }));

    expect(await screen.findByText('Villa de la page 2')).toBeInTheDocument();
  });

  it('en 403 : l’état « réservé » remplace la page', async () => {
    const statuts = servir();
    const relire = monter();
    await screen.findByText('Villa de la page 1');

    statuts.credits = 403;
    await relire();

    await waitFor(() => expect(document.querySelector('[data-slot=credits-reserve]')).not.toBeNull());
    expect(screen.queryByText('Villa de la page 1')).toBeNull();
  });
});
