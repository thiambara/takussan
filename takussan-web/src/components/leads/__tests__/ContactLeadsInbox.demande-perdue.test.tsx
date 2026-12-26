/**
 * P262.05 (TCK-3164) — la demande ouverte (`?ouverte=`) que l'API ne laisse plus lire (403) ou qui n'existe plus
 * (404) quitte l'écran : un état la remplace, sans numéro, message, geste ni raccourci, et aucune autre demande ne
 * s'ouvre d'office. Une panne la laisse. Vraies requêtes, réseau simulé.
 */
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ContexteDuMenuDeLaCoque } from '@/components/layout/contexte-du-menu-de-la-coque';
import { ToastProvider } from '@/components/ui/toast';
import { ApiError } from '@/lib/api';
import { lirePagesRecentes } from '@/lib/navigation/pages-recentes';
import { contactLeadsQueryKeys } from '@/lib/queries/contact-leads';
import { doublerLApi } from '@/test/api-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';
import type { User } from '@/types/user';

import { ContactLeadsInbox } from '../ContactLeadsInbox';

const ecran = vi.hoisted(() => ({ large: true }));
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/hooks/useMatchesMedia', () => ({ useMatchesMedia: () => ecran.large }));
vi.mock('@/hooks/usePersonnelActif', () => ({ useAgenceDuPersonnelActif: () => 3 }));

const api = doublerLApi();
const LISTE = '/api/contact-leads';
const ESPACE = 'agent:3';
const MOI = { id: 7, roles: ['agent'], agency_id: 3 };
const PERDUE = 'Cette demande n’est plus dans votre boîte.';
const RETOUR = 'Retour à la liste';

const demande = (id: number, name: string, message: string) => ({
  id, name, message, property_id: null, agency_id: 3, recipient_user_id: 7, channel: 'form', source: null, medium: null, email: null, phone: `+22177000000${id}`,
  handled_at: null, handled_by_id: null, customer_id: null, created_at: '2026-12-20T09:00:00Z', property: null, recipient: null,
});
const AWA = demande(1, 'Awa Diop', 'La villa est-elle libre ?');
const OMAR = demande(2, 'Omar Sy', 'Je cherche un studio');

/** `dansLaListe` : ce que la boîte rend ; `statut` : ce que rend la lecture de la demande d'Awa. */
function servir(dansLaListe: readonly object[]) {
  const etat = { statut: 200, liste: dansLaListe, latence: 0 };
  api.parDefaut({ data: [], meta: { total: 0, last_page: 1, current_page: 1, per_page: 15 } });
  api.sur('GET', '/api/me/capabilities', { data: { capabilities: [] } });
  api.sur('GET', LISTE, () => ({ data: etat.liste, meta: { total: etat.liste.length, last_page: 1, current_page: 1, per_page: 20 } }));
  api.sur('GET', `${LISTE}/1`, async () => {
    if (etat.latence) await new Promise((r) => setTimeout(r, etat.latence));
    if (etat.statut !== 200) throw new ApiError(etat.statut, { message: 'Erreur' });
    return { data: AWA };
  });
  return etat;
}

function ouvrir(url: string) {
  const { client } = rendre(
    <ToastProvider>
      <ContexteDuMenuDeLaCoque.Provider value={{ user: MOI as unknown as User, modulesMasques: [], espaceActif: ESPACE }}>
        <ContactLeadsInbox />
      </ContexteDuMenuDeLaCoque.Provider>
    </ToastProvider>,
    { compte: { utilisateur: MOI }, url },
  );
  return {
    client,
    relire: (cle: readonly unknown[]) =>
      act(async () => {
        await client.refetchQueries({ queryKey: cle });
        await api.auRepos();
      }),
  };
}

const ouverte = () => document.querySelector('[data-slot="demande-ouverte"]');
const lienDAppel = () => document.querySelectorAll('a[href*="770000001"]');

beforeEach(() => {
  ecran.large = true;
  window.localStorage.clear();
});

describe.each([['au bureau', true], ['au téléphone', false]])('la demande ouverte n’est plus lisible, %s', (_nom, large) => {
  beforeEach(() => {
    ecran.large = large;
  });

  it.each([403, 404])('relue en %i : un état la remplace, sans numéro, message ni geste', async (statut) => {
    const etat = servir([OMAR]);
    const { client, relire } = ouvrir('ouverte=1');
    await waitFor(() => expect(ouverte()).toHaveTextContent('La villa est-elle libre ?'));
    expect(lirePagesRecentes(7, ESPACE)).toHaveLength(1);

    // La page gardée d'une autre vue porte aussi la demande.
    client.setQueryData(contactLeadsQueryKeys.list('all', 1), { data: [AWA, OMAR] });
    etat.statut = statut;
    api.oublierLesAppels();
    await relire(contactLeadsQueryKeys.detail(1));

    expect(screen.getByText(PERDUE)).toBeInTheDocument();
    expect(ouverte()).toBeNull();
    expect(screen.queryByText(/La villa est-elle libre/)).toBeNull();
    expect(lienDAppel()).toHaveLength(0);
    // Sortie du cache et des récents ; la liste est relue, la demande ne l'est pas de nouveau.
    expect(client.getQueryData(contactLeadsQueryKeys.detail(1))).toBeUndefined();
    expect(client.getQueryData(contactLeadsQueryKeys.list('all', 1))).toBeUndefined();
    expect(lirePagesRecentes(7, ESPACE)).toEqual([]);
    expect(api.appels(LISTE).some((a) => a.requete.get('per_page') === '20')).toBe(true);
    expect(api.appels(`${LISTE}/1`)).toHaveLength(1);
  });

  it('« Retour à la liste » retire `?ouverte=`', async () => {
    servir([OMAR]).statut = 403;
    ouvrir('ouverte=1&q=x');
    fireEvent.click(await screen.findByRole('button', { name: RETOUR }));
    expect(navigationDeTest.requete()).toBe('q=x');
    await waitFor(() => expect(screen.queryByText(PERDUE)).toBeNull());
    expect(screen.getAllByText('Omar Sy').length).toBeGreaterThan(0);
  });

  it('relue en 503 : elle reste', async () => {
    const etat = servir([OMAR]);
    const { relire } = ouvrir('ouverte=1');
    await waitFor(() => expect(ouverte()).toHaveTextContent('La villa est-elle libre ?'));
    etat.statut = 503;
    await relire(contactLeadsQueryKeys.detail(1));
    expect(ouverte()).toHaveTextContent('La villa est-elle libre ?');
    expect(screen.queryByText(PERDUE)).toBeNull();
  });
});

describe('la demande sort de la liste pendant qu’elle est ouverte', () => {
  /** Au clic, et non par l'URL d'emblée : la boîte la porte, elle n'a jamais été lue à part. */
  async function ouvrirAwaDepuisLaListe() {
    const page = ouvrir('');
    fireEvent.click(await screen.findByRole('button', { name: /Ouvrir la demande de Awa Diop/ }));
    await waitFor(() => expect(ouverte()).toHaveTextContent('La villa est-elle libre ?'));
    expect(api.appels(`${LISTE}/1`)).toHaveLength(0);
    return page;
  }

  it('attribuée à un collègue : l’état paraît, et jamais une autre demande entre-temps', async () => {
    const etat = servir([OMAR, AWA]);
    const { relire } = await ouvrirAwaDepuisLaListe();

    etat.liste = [OMAR];
    etat.statut = 403;
    etat.latence = 60;
    const vues: string[] = [];
    const temoin = new MutationObserver(() => void vues.push(ouverte()?.textContent ?? ''));
    temoin.observe(document.body, { childList: true, subtree: true, characterData: true });
    await relire(['contact-leads', 'list']);
    await screen.findByText(PERDUE);
    temoin.disconnect();
    expect(vues.filter((v) => v.includes('Je cherche un studio'))).toEqual([]);
  });

  it('la lecture tombe en panne : la demande affichée reste', async () => {
    const etat = servir([OMAR, AWA]);
    const { relire } = await ouvrirAwaDepuisLaListe();
    etat.liste = [OMAR];
    etat.statut = 503;
    await relire(['contact-leads', 'list']);
    expect(api.appels(`${LISTE}/1`).length).toBeGreaterThan(0);
    expect(ouverte()).toHaveTextContent('La villa est-elle libre ?');
  });

  it('rendue à la boîte, elle s’y rouvre', async () => {
    const etat = servir([OMAR]);
    etat.statut = 403;
    const { relire } = ouvrir('ouverte=1');
    await screen.findByText(PERDUE);
    await act(() => api.auRepos());
    etat.liste = [OMAR, AWA];
    await relire(['contact-leads', 'list']);
    expect(screen.queryByText(PERDUE)).toBeNull();
    expect(ouverte()).toHaveTextContent('La villa est-elle libre ?');
  });
});

describe('au bureau, l’état posé', () => {
  it('désignée aussi par une notification (`?lead=`) : l’état tient, sans relire la demande en boucle', async () => {
    const etat = servir([OMAR]);
    const { client, relire } = ouvrir('lead=1&ouverte=1');
    await waitFor(() => expect(ouverte()).toHaveTextContent('La villa est-elle libre ?'));
    etat.statut = 403;
    api.oublierLesAppels();
    await relire(contactLeadsQueryKeys.detail(1));
    await act(() => api.auRepos());
    expect(screen.getByText(PERDUE)).toBeInTheDocument();
    expect(screen.queryByText(/Awa Diop/)).toBeNull();
    expect(client.getQueryData(contactLeadsQueryKeys.detail(1))).toBeUndefined();
    expect(api.appels(`${LISTE}/1`).length).toBeLessThanOrEqual(3);
  });

  it('ni T, ni V, ni J n’agissent, et la planification ouverte pour elle se ferme', async () => {
    const etat = servir([OMAR]);
    const { relire } = ouvrir('ouverte=1');
    await waitFor(() => expect(ouverte()).toHaveTextContent('La villa est-elle libre ?'));
    fireEvent.keyDown(document.body, { key: 'v' });
    await screen.findByRole('dialog');

    etat.statut = 403;
    await relire(contactLeadsQueryKeys.detail(1));
    await screen.findByText(PERDUE);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    api.oublierLesAppels();
    for (const key of ['t', 'v', 'j', 'k']) fireEvent.keyDown(document.body, { key });
    await act(() => api.auRepos());
    expect(api.appels().filter((a) => a.methode !== 'GET')).toEqual([]);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(navigationDeTest.requete()).toBe('ouverte=1');
    expect(document.querySelector('[data-slot="pied-des-raccourcis"]')).toBeNull();
  });

  it('la seule demande de la boîte est perdue : l’état paraît, et non « Aucune demande en attente »', async () => {
    servir([]).statut = 403;
    ouvrir('ouverte=1');
    expect(await screen.findByText(PERDUE)).toBeInTheDocument();
  });
});
