import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CLE_PROFILS } from '@/lib/cache-d-espace';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { MyProfilesSection } from '../MyProfilesSection';

/**
 * TCK-3975 (P335.05) — sous « Prestataire », les agences avec lesquelles la personne travaille, leur statut en clair, et
 * « Quitter », sous une confirmation qui dit ce que le geste emporte.
 */
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const LISTE = '/api/me/service-provider/agencies';
const COMPTE = { compte: { utilisateur: { id: 4, roles: ['service_provider'] } } };

function ligne(id: number, name: string, status: string) {
  return {
    collaboration_id: id,
    agency_id: id * 10,
    agency: { id: id * 10, name, slug: `agence-${id}`, kind: 'standard', status: 'active' },
    status,
    started_at: '2026-01-05',
    ended_at: status === 'ended' ? '2026-11-02' : null,
  };
}

const api = doublerLApi();
let lignes: ReturnType<typeof ligne>[];

function servirLesProfils(status = 'active', type = 'service_provider') {
  api.sur('GET', '/api/me/profiles', {
    data: [{ id: `${type}:2`, type, numeric_id: 2, agency_id: null, status, created_at: null }],
    meta: { active_profile_id: `${type}:2` },
  });
}

beforeEach(() => {
  lignes = [ligne(1, 'Teranga Immo', 'ended'), ligne(2, 'Baobab Gestion', 'paused'), ligne(3, 'Dakar Immo', 'active')];
  servirLesProfils();
  api.sur('GET', LISTE, () => ({ data: lignes, meta: { total: lignes.length, service_provider_profile_id: 2 } }));
});

const agence = async (nom: string) => (await screen.findByText(nom)).closest('li')!;
const envois = () => api.appels().filter((a) => a.methode !== 'GET');

async function ouvrirLaConfirmation(nom: string) {
  const user = userEvent.setup();
  await user.click(within(await agence(nom)).getByRole('button', { name: `Quitter ${nom}` }));
  return { user, dialogue: await screen.findByRole('dialog') };
}

describe('<AgencesDuPrestataire>', () => {
  it('dit le statut de chaque agence, celles en cours d’abord', async () => {
    rendre(<MyProfilesSection />, COMPTE);

    expect(await agence('Dakar Immo')).toHaveTextContent('Active');
    expect(await agence('Baobab Gestion')).toHaveTextContent('En pause');
    expect(await agence('Teranga Immo')).toHaveTextContent('Terminée');
    const noms = within(screen.getByRole('list', { name: 'Vos agences' })).getAllByRole('listitem').map((li) => li.textContent);
    expect(noms.map((n) => n?.match(/Dakar|Baobab|Teranga/)?.[0])).toEqual(['Dakar', 'Baobab', 'Teranga']);
  });

  it('une pause se lit et ne se lève pas ; une collaboration terminée ne se quitte plus', async () => {
    rendre(<MyProfilesSection />, COMPTE);

    const enPause = await agence('Baobab Gestion');
    expect(enPause).toHaveTextContent('Seule l’agence peut reprendre la collaboration.');
    expect(within(enPause).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Quitter Baobab Gestion']);
    expect(within(await agence('Teranga Immo')).queryByRole('button')).toBeNull();
  });

  it('quitter : la confirmation nomme l’agence et les conséquences, puis l’agence passe à « Terminée »', async () => {
    api.sur('PATCH', `/api/me/service-provider/collaborations/3`, () => {
      lignes = lignes.map((l) => (l.collaboration_id === 3 ? { ...l, status: 'ended', ended_at: '2026-12-26' } : l));
      return { data: { id: 3, agency_id: 30, status: 'ended', started_at: '2026-01-05', ended_at: '2026-12-26' } };
    });
    rendre(<MyProfilesSection />, COMPTE);

    const { user, dialogue } = await ouvrirLaConfirmation('Dakar Immo');
    expect(dialogue).toHaveTextContent('Quitter Dakar Immo ?');
    expect(dialogue).toHaveTextContent(/interventions non terminées .* vous seront retirées/);
    expect(dialogue).toHaveTextContent(/que si l’agence vous invite/);
    expect(envois()).toHaveLength(0);

    await user.click(within(dialogue).getByRole('button', { name: 'Quitter l’agence' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(envois().map((a) => [a.methode, a.chemin, a.corps])).toEqual([
      ['PATCH', '/api/me/service-provider/collaborations/3', { status: 'ended' }],
    ]);
    const quittee = await agence('Dakar Immo');
    await waitFor(() => expect(quittee).toHaveTextContent('Terminée'));
    expect(within(quittee).queryByRole('button')).toBeNull();
    // Le bouton d'ouverture a disparu et la ligne a changé de place : le focus va au titre, pas en haut de la page.
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Vos agences' })).toHaveFocus());
  });

  it('annuler : rien ne part', async () => {
    rendre(<MyProfilesSection />, COMPTE);

    const { user, dialogue } = await ouvrirLaConfirmation('Dakar Immo');
    await user.click(within(dialogue).getByRole('button', { name: 'Annuler' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await api.auRepos();
    expect(envois()).toHaveLength(0);
    expect(await agence('Dakar Immo')).toHaveTextContent('Active');
  });

  it('échec : dit dans la confirmation, l’agence reste ; rouverte, la confirmation repart vierge', async () => {
    api.refuser('PATCH', '/api/me/service-provider/collaborations/3', 500, {});
    rendre(<MyProfilesSection />, COMPTE);

    const { user, dialogue } = await ouvrirLaConfirmation('Dakar Immo');
    await user.click(within(dialogue).getByRole('button', { name: 'Quitter l’agence' }));

    expect(await within(dialogue).findByRole('alert')).not.toBeEmptyDOMElement();
    expect(await agence('Dakar Immo')).toHaveTextContent('Active');

    await user.click(within(dialogue).getByRole('button', { name: 'Annuler' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const rouvert = await ouvrirLaConfirmation('Dakar Immo');
    expect(within(rouvert.dialogue).queryByRole('alert')).toBeNull();
  });

  it('pendant l’envoi, le bouton qui confirme est inerte mais garde le focus', async () => {
    let repondre = () => {};
    const reponse = new Promise<object>((resoudre) => {
      repondre = () => resoudre({ data: { id: 3, agency_id: 30, status: 'ended', started_at: '2026-01-05', ended_at: '2026-12-26' } });
    });
    api.sur('PATCH', '/api/me/service-provider/collaborations/3', () => reponse);
    rendre(<MyProfilesSection />, COMPTE);

    const { user, dialogue } = await ouvrirLaConfirmation('Dakar Immo');
    const confirmer = within(dialogue).getByRole('button', { name: 'Quitter l’agence' });
    await user.click(confirmer);

    await waitFor(() => expect(confirmer).toHaveAttribute('aria-disabled', 'true'));
    // jsdom garde le focus sur un bouton `disabled`, un navigateur non : c'est l'attribut qui juge.
    expect(confirmer).not.toHaveAttribute('disabled');
    await user.keyboard('{Enter}');
    expect(envois()).toHaveLength(1);

    repondre();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('une relecture des espaces en panne ne ferme pas la confirmation ouverte', async () => {
    const { client } = rendre(<MyProfilesSection />, COMPTE);
    await ouvrirLaConfirmation('Dakar Immo');

    api.refuser('GET', '/api/me/profiles', 500, {});
    await act(() => client.invalidateQueries({ queryKey: CLE_PROFILS }));

    // React Query prévient ses lecteurs au tour suivant : sans cette attente, le cas est vert quoi que fasse l'écran.
    await api.auRepos();
    expect(client.getQueryState(CLE_PROFILS)?.status).toBe('error');
    expect(screen.getByRole('dialog')).toHaveTextContent('Quitter Dakar Immo ?');
  });

  it('une lecture en échec se dit, jamais « aucune agence »', async () => {
    api.refuser('GET', LISTE, 500, {});
    rendre(<MyProfilesSection />, COMPTE);

    expect(await screen.findByText('Impossible de charger vos agences.')).toBeInTheDocument();
    expect(screen.queryByText(/aucune agence/)).toBeNull();
  });

  it('aucune collaboration : l’écran le dit', async () => {
    lignes = [];
    rendre(<MyProfilesSection />, COMPTE);

    expect(await screen.findByText('Vous ne travaillez avec aucune agence pour le moment.')).toBeInTheDocument();
  });

  // `paused` y veut dire « invitation en attente » (TCK-592), pas une pause posée par l'agence.
  it.each([
    ['un profil de prestataire encore en brouillon', 'draft', 'service_provider'],
    ['un profil d’agent', 'active', 'agent'],
  ])('%s : aucune liste, aucune lecture', async (_cas, status, type) => {
    servirLesProfils(status, type);
    rendre(<MyProfilesSection />, COMPTE);

    await screen.findByTestId(`my-profile-card-${type}:2`);
    await api.auRepos();
    expect(api.appels(LISTE)).toHaveLength(0);
    expect(screen.queryByText('Vos agences')).toBeNull();
  });
});
