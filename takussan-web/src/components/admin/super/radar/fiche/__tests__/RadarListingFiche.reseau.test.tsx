/**
 * TCK-3066 (audit 12, chantier D) — la fiche à la couture du réseau (harnais `rendre` / `doublerLApi`, aucun module de
 * requêtes doublé) : ce qui part VRAIMENT vers l'API quand on répare une extraction échouée (texte en JSON, captures
 * en `captures[]`) et quand on marque un doublon trouvé par la recherche (référence `PR-…` → recherche globale →
 * `duplicate` avec `of_property_id`, puis la suivante à relire).
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import type { PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';
import type { RadarListingDetail } from '@/types/radar';
import { gestesMasquesAuTelephone } from '../../__tests__/atteignable-au-telephone'; // TCK-3066
import { RadarListingFiche } from '../RadarListingFiche';
import { fiche, QUARTIERS, VILLES } from './support';

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/radar/42',
}));

Element.prototype.scrollIntoView = vi.fn();

const api = doublerLApi();
const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: ['platform.console.access', 'platform.radar.operate', 'platform.search.global'],
};
const PAGE_VIDE = { data: [], meta: { total: 0, per_page: 6, current_page: 1, last_page: 1 } };

function monter(detail: RadarListingDetail) {
  api.sur('GET', '/api/admin/radar/listings/42', { data: detail });
  // Le référentiel géographique du champ « Quartier », servi comme l'API publique le rend.
  api.sur('GET', '/api/public/geo/cities', { data: VILLES });
  api.sur('GET', '/api/public/geo/neighborhoods', (appel) => ({ data: appel.requete.get('city') === '1' ? QUARTIERS : [] }));
  api.sur('GET', '/api/admin/radar/listings/42/matches', { data: { photos: { status: 'none', total: 0, done: 0 }, matches: [] } });
  api.sur('GET', '/api/admin/radar/listings', (appel) => (
    appel.requete.get('fields[radar_listings]') === 'id'
      ? { data: [{ id: 42 }, { id: 99 }], meta: { total: 2, per_page: 2, current_page: 1, last_page: 1 } }
      : PAGE_VIDE
  ));
  return rendre(<ToastProvider><RadarListingFiche id={42} /></ToastProvider>, { compte: { utilisateur: { id: 179, roles: [] } }, gestes: SUPPORT });
}

const ECHOUEE = fiche({ stage: 'extraction_failed', stage_reason: 'radar.extraction.empty_source', extracted: null });

beforeEach(() => {
  navigationDeTest.reinitialiser();
});

describe('la fiche à la couture du réseau (TCK-3066)', () => {
  it('« Coller le texte » : `POST …/listings/42/source` avec `{text}`, sur la même annonce', async () => {
    api.sur('POST', '/api/admin/radar/listings/42/source', { data: fiche({ stage: 'captured', extracted: null }) });
    monter(ECHOUEE);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Coller le texte' }));
    const dialogue = await screen.findByRole('dialog');
    await user.type(within(dialogue).getByLabelText('Texte de l’annonce'), 'Villa F4 à louer à Ngor, 600 000 F par mois');
    await user.click(within(dialogue).getByRole('button', { name: 'Lire ce texte' }));

    await waitFor(() => expect(api.appels('/api/admin/radar/listings/42/source')).toHaveLength(1));
    const [envoi] = api.appels('/api/admin/radar/listings/42/source');
    expect(envoi!.methode).toBe('POST');
    expect(envoi!.corps).toEqual({ text: 'Villa F4 à louer à Ngor, 600 000 F par mois' });
    await api.auRepos();
  });

  it('« Déposer des captures » : `captures[]` en multipart', async () => {
    api.sur('POST', '/api/admin/radar/listings/42/source', { data: fiche({ stage: 'captured', extracted: null }) });
    monter(ECHOUEE);
    const user = userEvent.setup();
    const capture = new File(['x'], 'capture.png', { type: 'image/png' });
    await user.upload(await screen.findByLabelText('Captures de la page de l’annonce'), capture);

    await waitFor(() => expect(api.appels('/api/admin/radar/listings/42/source')).toHaveLength(1));
    const corps = api.appels('/api/admin/radar/listings/42/source')[0]!.corps;
    expect(corps).toBeInstanceOf(FormData);
    expect((corps as FormData).getAll('captures[]')).toHaveLength(1);
    await api.auRepos();
  });

  it('doublon par recherche : « PR-00123 » trouve le bien, `duplicate` part avec `of_property_id`, la suivante s’ouvre', async () => {
    api.sur('GET', '/api/admin/search', (appel) => ({
      data: appel.requete.get('q') === 'PR-00123'
        ? [{ type: 'property', id: 7, label: 'Villa aux Almadies', sublabel: 'PR-00123', agency: null, url: '/x' }]
        : [],
    }));
    api.sur('POST', '/api/admin/radar/listings/42/duplicate', { data: fiche({ stage: 'duplicate', duplicate_of_property_id: 7 }) });
    monter(fiche());
    const user = userEvent.setup();
    await screen.findByLabelText('Prix (XOF)');
    await user.keyboard('d');
    const dialogue = await screen.findByRole('dialog');
    await user.click(within(dialogue).getByRole('radio', { name: 'Une autre annonce ou un autre bien' }));
    // Deux caractères : les annonces se cherchent, la recherche globale (qui refuserait par un 422) n'est pas appelée.
    await user.type(within(dialogue).getByRole('searchbox'), '17');
    await waitFor(() => expect(api.appels('/api/admin/radar/listings').some((a) => a.requete.get('filter[search]') === '17')).toBe(true));
    await api.auRepos();
    expect(api.appels('/api/admin/search')).toEqual([]);
    await user.clear(within(dialogue).getByRole('searchbox'));
    await user.type(within(dialogue).getByRole('searchbox'), 'PR-00123');
    await user.click(await within(dialogue).findByRole('radio', { name: 'Bien · Villa aux Almadies (PR-00123)' }));
    await user.click(within(dialogue).getByRole('button', { name: 'Marquer comme doublon' }));

    await waitFor(() => expect(navigationDeTest.push).toHaveBeenCalledWith('/super-admin/radar/99', undefined));
    expect(api.appels('/api/admin/radar/listings/42/duplicate')[0]!.corps).toEqual({ of_property_id: 7 });
    await api.auRepos();
  });
});

// TCK-3066 — la fiche du téléphone (maquette `FicheTelephone`) se recompose sans retirer un geste du bureau.
describe('Téléphone — chaque geste du bureau reste atteignable sous `md`', () => {
  it.each([
    ['à relire', fiche({ photo_urls: ['https://exemple.sn/1.jpg'], source_url: 'https://exemple.sn/annonce' })],
    ['extraction échouée', ECHOUEE],
  ] as const)('%s : aucun geste masqué à 390 px (Valider, Doublon, Écarter, Enregistrer, champs, source)', async (_nom, detail) => {
    monter(detail);
    const racine = await screen.findByTestId('radar-fiche');
    const page = racine.closest('main') ?? document.body;
    expect(racine.querySelectorAll('button, a[href]').length).toBeGreaterThan(0);
    expect(gestesMasquesAuTelephone(page)).toEqual([]);
    await api.auRepos();
  });
});
