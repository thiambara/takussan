/**
 * TCK-3057 (ADR-0142 § 4, décision 12a) — Référentiels › Propositions : la file UNIQUE (équipements et quartiers dans
 * la même liste, dans l'ordre de l'API), l'annonce source en lien vers le catalogue de la console, le compte de
 * l'onglet (la file `proposals` de l'accueil) qui baisse après une décision, et les gestes sous `<Geste>`.
 *
 * Remplace `__tests__/FileDePropositions.test.tsx` (TCK-633) ; ses cas, repris au harnais (ADR-0140) :
 *  · « liste les quartiers en attente : nom, lieu, auteur, nombre d'annonces » → « une seule file »
 *  · « une proposition dit les quartiers approuvés proches » / « sans quartier proche, aucune mention » → idem
 *  · « une file vide le dit » → « Propositions vide »
 *  · « une file en erreur se relance » → « une panne se relance »
 *  · « approuver », « refuser », « renommer », « fusionner », « un geste refusé » → mêmes noms.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { FileDePropositions } from '@/components/admin/super/FileDePropositions';
import { useComptesDeLaConsole } from '@/components/layout/console/donnees-de-la-coque';
import { FAMILLES_DE_CONSOLE } from '@/lib/navigation/inventaire-console';
import { ApiError } from '@/lib/api';
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import type { PropositionDeLaFile } from '@/lib/queries/referentiels';
import { doublerLApi } from '@/test/api-simulee';
import { rendre, rendreLeHook } from '@/test/rendu';

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/tags/proposals',
}));

const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };
const SUPPORT: PlatformAbilities = { level: 'support', abilities: ['platform.console.access', 'platform.users.view'] };
const COMPTE = { utilisateur: { id: 1, roles: ['super_admin'] } };

const CLIM: PropositionDeLaFile = {
  kind: 'amenity',
  id: 7,
  name: 'Clim',
  city: null,
  proposed_by: { id: 4, name: 'Awa Diop' },
  proposed_at: '2026-11-02T10:00:00+00:00',
  properties_count: 3,
  similar: [],
  sources: [{ property_id: 91, title: 'Studio Mermoz, près de l’ISM', reference: 'DK-0091', agency: { id: 2, name: 'Dakar Immo' } }],
  location: null,
};
// Même `id` que l'équipement : la clé de ligne est `kind-id`.
const LIBERTE_7: PropositionDeLaFile = {
  kind: 'neighborhood',
  id: 7,
  name: 'Liberté 7',
  city: { id: 3, name: 'Dakar' },
  proposed_by: null,
  proposed_at: '2026-11-05T10:00:00+00:00',
  properties_count: 2,
  similar: [{ id: 2, name: 'Liberté 6' }],
  sources: [{ property_id: 92, title: 'Villa R+2 Liberté', reference: 'DK-0092', agency: null }],
  location: { lat: 14.71, lng: -17.46 },
};

let file: PropositionDeLaFile[] = [CLIM, LIBERTE_7];
let enAttente = 2;
const api = doublerLApi();
api.sur('GET', '/api/admin/referentials/proposals', ({ requete }) => {
  const genre = requete.get('filter[kind]');
  const lignes = genre ? file.filter((p) => p.kind === genre) : file;
  return {
    data: lignes,
    meta: {
      total: lignes.length,
      per_page: 20,
      current_page: 1,
      last_page: 1,
      counts: { amenity: file.filter((p) => p.kind === 'amenity').length, neighborhood: file.filter((p) => p.kind === 'neighborhood').length, total: file.length },
    },
  };
});
api.sur('GET', '/api/admin/console/home', () => ({
  data: { queues: [{ key: 'proposals', count: enAttente, oldest_at: null, due_at: null, amount: null, urgency: 'low', detail: null, unavailable: false }] },
}));

function monter(gestes: PlatformAbilities = SUPER, lignes: PropositionDeLaFile[] = [CLIM, LIBERTE_7]) {
  file = lignes;
  enAttente = lignes.length;
  return rendre(<FileDePropositions />, { compte: COMPTE, gestes });
}

const ligne = (cle: string) => screen.findByTestId(`proposition-${cle}`);
const ecritures = () => api.appels().filter((a) => a.methode !== 'GET');

describe('Référentiels › Propositions — une seule file', () => {
  it('une ligne d’équipement et une de quartier dans la MÊME liste, dans l’ordre de l’API (AC2)', async () => {
    monter();

    const clim = await ligne('amenity-7');
    const liberte = await ligne('neighborhood-7');
    const liste = clim.closest('ul') as HTMLElement;
    expect(liberte.closest('ul')).toBe(liste);
    expect(within(liste).getAllByRole('listitem').map((li) => li.getAttribute('aria-label'))).toEqual(['Clim', 'Liberté 7']);
    expect(within(clim).getByText('Équipement')).toBeInTheDocument();
    expect(within(liberte).getByText('Quartier · Dakar')).toBeInTheDocument();
    expect(within(clim).getByText('3 annonces')).toBeInTheDocument();
    expect(within(clim).getByText(/Proposé par Awa Diop/)).toBeInTheDocument();
    expect(within(liberte).getByText(/Auteur inconnu/)).toBeInTheDocument();
    expect(api.appels('/api/admin/referentials/proposals')[0].requete.get('filter[kind]')).toBeNull();
  });

  it('l’annonce source mène au catalogue de la console filtré sur sa référence (AC2)', async () => {
    monter();

    const lien = within(await ligne('amenity-7')).getByTestId('lien-source');
    expect(lien).toHaveTextContent('« Studio Mermoz, près de l’ISM »');
    const url = new URL(lien.getAttribute('href') ?? '', 'http://x');
    expect(url.pathname).toBe('/super-admin/properties');
    expect(url.searchParams.get('filter[search]')).toBe('DK-0091');
    expect(within(await ligne('amenity-7')).getByText(/\(Dakar Immo\)/)).toBeInTheDocument();
  });

  it('« Proche de : … » pour un double probable ; aucune mention sinon (TCK-788)', async () => {
    monter();

    expect(within(await ligne('neighborhood-7')).getByText('Proche de : Liberté 6')).toBeInTheDocument();
    expect(within(await ligne('amenity-7')).queryByText(/Proche de/)).not.toBeInTheDocument();
  });

  it('le sous-filtre « Quartiers » demande `filter[kind]=neighborhood` ; les comptes ne bougent pas', async () => {
    const user = userEvent.setup();
    monter();
    await ligne('amenity-7');

    await user.click(screen.getByRole('tab', { name: /Quartiers/ }));

    await waitFor(() => expect(api.appels('/api/admin/referentials/proposals').at(-1)?.requete.get('filter[kind]')).toBe('neighborhood'));
    expect(await ligne('neighborhood-7')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Tout/ })).toHaveTextContent('2');
  });

  it('Propositions vide : « Aucune proposition en attente. », et aucune pastille à zéro', async () => {
    monter(SUPER, []);

    expect(await screen.findByText('Aucune proposition en attente.')).toBeInTheDocument();
    expect(screen.getByText('Les mots saisis hors des listes arriveront ici.')).toBeInTheDocument();
    await api.auRepos();
    expect(screen.queryByTestId('pastille-propositions')).toBeNull();
  });

  it('une panne se dit en gris et se relance', async () => {
    const user = userEvent.setup();
    let pannes = 1;
    api.sur('GET', '/api/admin/referentials/proposals', () => {
      if (pannes-- > 0) throw new ApiError(500, { message: 'panne' });
      return { data: [CLIM], meta: { total: 1, per_page: 20, current_page: 1, last_page: 1, counts: { amenity: 1, neighborhood: 0, total: 1 } } };
    });
    monter();

    await user.click(await screen.findByRole('button', { name: 'Réessayer' }));
    expect(await ligne('amenity-7')).toBeInTheDocument();
    expect(screen.queryByText(/Erreur de chargement/)).toBeNull();
  });
});

describe('Référentiels › Propositions — les décisions', () => {
  it('approuver : un appel sur la route du genre, « Décision enregistrée. », et le compte de l’onglet baisse (AC2)', async () => {
    const user = userEvent.setup();
    api.sur('POST', '/api/admin/tags/7/approve', () => {
      file = [LIBERTE_7];
      enAttente = 1;
      return { data: {} };
    });
    monter();
    expect(await screen.findByTestId('pastille-propositions')).toHaveTextContent('2');

    await user.click(within(await ligne('amenity-7')).getByRole('button', { name: 'Approuver' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Décision enregistrée.');
    expect(ecritures().map((a) => `${a.methode} ${a.chemin}`)).toEqual(['POST /api/admin/tags/7/approve']);
    await waitFor(() => expect(screen.getByTestId('pastille-propositions')).toHaveTextContent('1'));
    await waitFor(() => expect(screen.queryByTestId('proposition-amenity-7')).toBeNull());
  });

  it('refuser un quartier : la confirmation dit les annonces détachées, puis la route du quartier (TCK-3676)', async () => {
    const user = userEvent.setup();
    api.sur('POST', '/api/admin/geo/neighborhoods/7/reject', { data: {} });
    monter();

    await user.click(within(await ligne('neighborhood-7')).getByRole('button', { name: 'Refuser' }));
    const dialogue = await screen.findByRole('dialog', { name: 'Refuser « Liberté 7 » ?' });
    expect(dialogue).toHaveTextContent('2 annonces seront détachées de ce quartier');
    expect(dialogue).toHaveTextContent('ces annonces ne lui seront pas rattachées');
    await user.click(within(dialogue).getByRole('button', { name: 'Annuler' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await api.auRepos();
    expect(ecritures()).toHaveLength(0);

    await user.click(within(await ligne('neighborhood-7')).getByRole('button', { name: 'Refuser' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Refuser' }));

    await waitFor(() => expect(ecritures().map((a) => `${a.methode} ${a.chemin}`)).toEqual(['POST /api/admin/geo/neighborhoods/7/reject']));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('un refus que l’API n’accepte pas se dit dans la confirmation, qui reste ouverte', async () => {
    const user = userEvent.setup();
    api.refuser('POST', '/api/admin/tags/7/reject', 409, { code: 'tags.not_pending', message: 'Cet équipement n’est plus en attente de modération.' });
    monter();

    await user.click(within(await ligne('amenity-7')).getByRole('button', { name: 'Refuser' }));
    const dialogue = await screen.findByRole('dialog', { name: 'Refuser « Clim » ?' });
    expect(dialogue).toHaveTextContent('3 annonces perdront cet équipement');
    await user.click(within(dialogue).getByRole('button', { name: 'Refuser' }));

    expect(await within(dialogue).findByRole('alert')).toHaveTextContent('n’est plus en attente');
  });

  it('renommer : le nouveau nom, sans espaces autour ; inchangé, rien ne part', async () => {
    const user = userEvent.setup();
    api.sur('PATCH', '/api/admin/geo/neighborhoods/7', { data: {} });
    monter();
    const l = await ligne('neighborhood-7');

    await user.click(within(l).getByRole('button', { name: 'Renommer' }));
    const champ = within(l).getByLabelText('Nouveau nom');
    expect(champ).toHaveValue('Liberté 7');
    expect(champ).toHaveAttribute('maxLength', '120');
    expect(within(l).getByRole('button', { name: 'Valider' })).toBeDisabled();

    await user.clear(champ);
    await user.type(champ, '  Liberté 6 Extension ');
    await user.click(within(l).getByRole('button', { name: 'Valider' }));

    await waitFor(() => expect(ecritures()).toHaveLength(1));
    expect(ecritures()[0].corps).toEqual({ name: 'Liberté 6 Extension' });
    await waitFor(() => expect(within(l).queryByLabelText('Nouveau nom')).not.toBeInTheDocument());
  });

  it('renommer un équipement : 100 caractères au plus', async () => {
    const user = userEvent.setup();
    monter();
    const l = await ligne('amenity-7');

    await user.click(within(l).getByRole('button', { name: 'Renommer' }));
    expect(within(l).getByLabelText('Nouveau nom')).toHaveAttribute('maxLength', '100');
    await user.click(within(l).getByRole('button', { name: 'Annuler' }));
    expect(within(l).queryByLabelText('Nouveau nom')).not.toBeInTheDocument();
  });

  it('fusionner : les quartiers approuvés de la même ville, choisis dans la liste', async () => {
    const user = userEvent.setup();
    api.sur('GET', '/api/admin/geo/neighborhoods', ({ requete }) => {
      expect(requete.get('filter[status]')).toBe('approved');
      expect(requete.get('filter[geo_city_id]')).toBe('3');
      return { data: [{ id: 2, name: 'Liberté 6' }, { id: 5, name: 'Sacré-Cœur' }], meta: { total: 2, per_page: 100, current_page: 1, last_page: 1 } };
    });
    api.sur('POST', '/api/admin/geo/neighborhoods/7/merge', { data: {} });
    monter();
    const l = await ligne('neighborhood-7');

    await user.click(within(l).getByRole('button', { name: 'Fusionner dans…' }));
    expect(within(l).getByRole('button', { name: 'Valider' })).toBeDisabled();
    await user.type(within(l).getByLabelText('Fusionner dans'), 'lib');
    await user.click(await screen.findByRole('option', { name: 'Liberté 6' }));
    await user.click(within(l).getByRole('button', { name: 'Valider' }));

    await waitFor(() => expect(ecritures().map((a) => a.chemin)).toEqual(['/api/admin/geo/neighborhoods/7/merge']));
    expect(ecritures()[0].corps).toEqual({ into_id: 2 });
  });

  it('fusionner : une recherche sans résultat dit « Aucun résultat dans la liste des approuvés »', async () => {
    const user = userEvent.setup();
    api.sur('GET', '/api/admin/tags/proposals', { data: [{ id: 1, name: 'Climatisation' }], meta: { total: 1, per_page: 100, current_page: 1, last_page: 1 } });
    monter();
    const l = await ligne('amenity-7');

    await user.click(within(l).getByRole('button', { name: 'Fusionner dans…' }));
    await user.type(within(l).getByLabelText('Fusionner dans'), 'zz');
    expect(await screen.findByText('Aucun résultat dans la liste des approuvés.')).toBeInTheDocument();
  });

  it('un geste refusé par l’API est annoncé, et le formulaire reste ouvert', async () => {
    const user = userEvent.setup();
    api.refuser('PATCH', '/api/admin/tags/7', 422, { message: 'Nom déjà pris', errors: { name: ['Nom déjà pris'] } });
    monter();
    const l = await ligne('amenity-7');

    await user.click(within(l).getByRole('button', { name: 'Renommer' }));
    await user.type(within(l).getByLabelText('Nouveau nom'), ' bis');
    await user.click(within(l).getByRole('button', { name: 'Valider' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('La décision n’a pas pu être enregistrée.');
    expect(within(l).getByLabelText('Nouveau nom')).toHaveValue('Clim bis');
  });
});

describe('Référentiels › Propositions — « Refusées » (TCK-3676)', () => {
  const REFUSEE: PropositionDeLaFile = { ...LIBERTE_7, id: 8, name: 'Liberté 8', properties_count: 0, similar: [], sources: [], location: null };

  /** La route rend les refus sous `filter[status]=rejected`, la file sinon. */
  function servirLesRefus(refus: PropositionDeLaFile[]) {
    api.sur('GET', '/api/admin/referentials/proposals', ({ requete }) => {
      const lignes = requete.get('filter[status]') === 'rejected' ? refus : [CLIM];
      return { data: lignes, meta: { total: lignes.length, per_page: 20, current_page: 1, last_page: 1, counts: { amenity: 1, neighborhood: 0, total: 1 } } };
    });
  }

  it('liste les refus ; « Approuver » est leur seul geste, et part sur la route du genre', async () => {
    const user = userEvent.setup();
    servirLesRefus([REFUSEE]);
    api.sur('POST', '/api/admin/geo/neighborhoods/8/approve', { data: {} });
    monter();
    await ligne('amenity-7');

    await user.click(screen.getByRole('button', { name: 'Refusées' }));
    const refusee = await ligne('neighborhood-8');
    expect(screen.getByRole('button', { name: 'Refusées' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByTestId('proposition-amenity-7')).toBeNull();
    expect(within(refusee).getAllByRole('button').map((b) => b.textContent)).toEqual(['Approuver']);
    // Les comptes des genres sont ceux de l'attente : ils ne se posent pas sur les refus.
    expect(screen.getByRole('tab', { name: 'Tout' })).toHaveTextContent(/^Tout$/);

    await user.click(within(refusee).getByRole('button', { name: 'Approuver' }));
    await waitFor(() => expect(ecritures().map((a) => a.chemin)).toEqual(['/api/admin/geo/neighborhoods/8/approve']));
    expect(await screen.findByRole('status')).toHaveTextContent('Décision enregistrée.');
  });

  it('un nom repris entre-temps par un quartier actif se dit', async () => {
    const user = userEvent.setup();
    servirLesRefus([REFUSEE]);
    api.refuser('POST', '/api/admin/geo/neighborhoods/8/approve', 409, { code: 'geo.name_taken', message: 'pris' });
    monter();

    await user.click(await screen.findByRole('button', { name: 'Refusées' }));
    await user.click(within(await ligne('neighborhood-8')).getByRole('button', { name: 'Approuver' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Un quartier actif de cette ville porte déjà ce nom.');
  });

  it('aucun refus : l’écran le dit', async () => {
    const user = userEvent.setup();
    servirLesRefus([]);
    monter();

    await user.click(await screen.findByRole('button', { name: 'Refusées' }));
    expect(await screen.findByText('Aucune proposition refusée.')).toBeInTheDocument();
  });
});

describe('Référentiels › Propositions — le geste avant le bouton', () => {
  it('sans le geste du super_admin : la file se lit, aucune décision n’est rendue', async () => {
    monter(SUPPORT);

    const l = await ligne('amenity-7');
    for (const nom of ['Approuver', 'Fusionner dans…', 'Renommer', 'Refuser']) {
      expect(within(l).queryByRole('button', { name: nom })).toBeNull();
    }
    await api.auRepos();
    // Ni le compte de l'accueil (geste du super_admin), ni aucune écriture.
    expect(api.appels('/api/admin/console/home')).toHaveLength(0);
    expect(ecritures()).toHaveLength(0);
  });
});

describe('Référentiels › Propositions — l’entrée de la colonne', () => {
  const familles = FAMILLES_DE_CONSOLE.map((f) => ({ ...f, entrees: f.entrees.filter((e) => e.id === 'droits' || e.id === 'referentiels') })).filter(
    (f) => f.entrees.length > 0,
  );

  it('« Référentiels » lit la file `proposals` de l’accueil, « Demandes de droits » la sienne : une requête, deux comptes (AC2)', async () => {
    api.sur('GET', '/api/admin/console/home', {
      data: {
        queues: [
          { key: 'privacy_requests', count: 2, oldest_at: null, due_at: null, amount: null, urgency: 'deadline', detail: null, unavailable: false },
          { key: 'proposals', count: 7, oldest_at: null, due_at: null, amount: null, urgency: 'low', detail: null, unavailable: false },
        ],
      },
    });
    const { result } = rendreLeHook(() => useComptesDeLaConsole(familles), { compte: COMPTE, gestes: SUPER });

    await waitFor(() => expect(result.current.get('referentiels')).toBe(7));
    expect(result.current.get('droits')).toBe(2);
    expect(api.appels('/api/admin/console/home')).toHaveLength(1);
  });
});
