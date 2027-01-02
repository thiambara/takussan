import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { radarKeys } from '@/lib/queries/radar';
import { doublerLApi } from '@/test/api-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import type { RadarListingClosure } from '@/types/radar';
import { BIEN_PUBLIC, cheminFiche, fiche, LISTE, rendreFiche, reponseMatches, type OptionsDeFiche } from './support';
import { partirDuJour } from '@/test/jour-de-depart';

partirDuJour();

/**
 * TCK-3066 (audit 12, chantier D) — la fiche « les champs d'abord » : la fiche close (bandeau, aucun geste), l'extraction
 * échouée réparée sur place (texte, captures, relance d'une URL), la tête (retour à la file d'où l'on vient, son compte,
 * la ligne de méta) et la suivante qui garde cette file.
 */

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/radar/42',
}));

Element.prototype.scrollIntoView = vi.fn();

const api = doublerLApi();
const SOURCE = cheminFiche(42, '/source');
const MATCHES = reponseMatches([BIEN_PUBLIC]);
api.sur('POST', cheminFiche(42, '/review'), { data: fiche({ stage: 'reviewed' }) });

const monter = (detail: ReturnType<typeof fiche>, options: OptionsDeFiche = {}) =>
  rendreFiche(api, detail, { matches: MATCHES, ...options });

/** La file d'où l'on vient, portée par `?from=` comme la liste la pose. */
const depuis = (from: string) => navigationDeTest.reinitialiser(new URLSearchParams({ from }).toString());

beforeEach(() => {
  navigationDeTest.reinitialiser();
});

const PAR_PAPE: RadarListingClosure = {
  event: 'radar_listing_marked_duplicate',
  by: { id: 3, name: 'Pape Ndiaye' },
  at: '2026-12-01T10:00:00+00:00',
};

const GESTES = ['Valider', 'Doublon', 'Écarter'];

describe('une fiche close (TCK-3066)', () => {
  it('doublon : le bandeau dit de quelle annonce, sur quel site, par qui et quand, et mène à elle ; aucun geste', async () => {
    await monter(fiche({
      stage: 'duplicate',
      duplicate_of_listing_id: 1039,
      closed: PAR_PAPE,
      provenances: [
        { listing_id: 1039, is_root: true, source_kind: 'url', source_site: 'expat_dakar', source_url: null, stage: 'reviewed', merged_at: null } as never,
      ],
    }));

    const bandeau = screen.getByTestId('radar-fiche-close');
    expect(bandeau).toHaveTextContent('Doublon de l’annonce n° 1039 · Expat-Dakar · marquée par Pape Ndiaye le 1 déc. Cette fiche');
    expect(bandeau).toHaveTextContent('Cette fiche n’est plus à corriger.');
    expect(within(bandeau).getByRole('link', { name: 'Ouvrir la n° 1039 ›' })).toHaveAttribute('href', '/super-admin/radar/1039');

    await screen.findByTestId('radar-match-property-7');
    for (const nom of GESTES) expect(screen.queryByRole('button', { name: new RegExp(`^${nom}`) })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Doublon de celui-ci' })).toBeNull();
    expect(screen.queryByTestId('radar-matches-alerte')).toBeNull();
    expect(screen.queryByTestId('radar-fiche-actions')).toBeNull();
  });

  it('sans événement au journal : ni auteur ni date, jamais « undefined »', async () => {
    await monter(fiche({ stage: 'duplicate', duplicate_of_property_id: 7, closed: { event: null, by: null, at: null } }));
    const bandeau = screen.getByTestId('radar-fiche-close');
    expect(bandeau).toHaveTextContent(/^Doublon du bien n° 7\. Cette fiche/);
    expect(bandeau.textContent).not.toMatch(/undefined|null|User #/);
    expect(within(bandeau).queryByRole('link')).toBeNull();
  });

  it('fusion automatique : aucun auteur, la date seule', async () => {
    await monter(fiche({
      stage: 'duplicate',
      duplicate_of_listing_id: 1039,
      closed: { event: 'radar_listing_auto_merged', by: null, at: '2026-12-01T10:00:00+00:00' },
    }));
    expect(screen.getByTestId('radar-fiche-close')).toHaveTextContent('Fusionnée automatiquement avec l’annonce n° 1039 · le 1 déc.');
  });

  it('écartée : le motif traduit', async () => {
    await monter(fiche({ stage: 'discarded', stage_reason: 'radar.discard.not_real_estate', closed: { ...PAR_PAPE, event: 'radar_listing_discarded' } }));
    expect(screen.getByTestId('radar-fiche-close')).toHaveTextContent('Écartée : pas une annonce immobilière · marquée par Pape Ndiaye');
    expect(screen.queryByRole('button', { name: /^Valider/ })).toBeNull();
  });

  it('relue : la lecture seule dit qui l’a validée', async () => {
    await monter(fiche({ stage: 'reviewed', closed: { ...PAR_PAPE, event: 'radar_listing_reviewed' } }));
    expect(screen.getByTestId('radar-fiche-lecture-seule')).toHaveTextContent('Validée par Pape Ndiaye le 1 déc.');
  });
});

describe('une extraction échouée se répare sur la fiche (TCK-3066)', () => {
  it('saisie par texte : « Coller le texte » envoie le texte à la MÊME annonce ; pas de relance', async () => {
    api.sur('POST', SOURCE, { data: fiche({ stage: 'captured', extracted: null }) });
    const { user } = await monter(fiche({ stage: 'extraction_failed', stage_reason: 'radar.extraction.empty_source', extracted: null }));

    const bandeau = screen.getByTestId('radar-fiche-echouee');
    expect(bandeau).toHaveTextContent('L’extraction a échoué : il n’y avait rien à lire : page vide ou aucune capture');
    expect(screen.getByTestId('radar-champs-a-venir')).toBeInTheDocument();
    expect(screen.queryByLabelText('Prix (XOF)')).toBeNull();
    expect(within(bandeau).queryByRole('button', { name: /Relancer/ })).toBeNull();
    await api.auRepos();
    expect(api.appels(cheminFiche(42, '/matches'))).toEqual([]);

    await user.click(within(bandeau).getByRole('button', { name: 'Coller le texte' }));
    const dialogue = await screen.findByRole('dialog');
    await user.type(within(dialogue).getByLabelText('Texte de l’annonce'), 'Villa F4 à louer à Ngor, 600 000 F par mois, 77 000 00 00');
    await user.click(within(dialogue).getByRole('button', { name: 'Lire ce texte' }));

    await waitFor(() => expect(api.appels(SOURCE)).toHaveLength(1));
    expect(api.appels(SOURCE)[0]).toMatchObject({ methode: 'POST', corps: { text: 'Villa F4 à louer à Ngor, 600 000 F par mois, 77 000 00 00' } });
    expect(await screen.findByText('La source est ajoutée : l’extraction est relancée.')).toBeInTheDocument();
  });

  it('des captures déposées partent à la même annonce', async () => {
    api.sur('POST', SOURCE, { data: fiche({ stage: 'captured', extracted: null }) });
    const { user } = await monter(fiche({ stage: 'extraction_failed', stage_reason: 'radar.fetch.robots', extracted: null }));
    const capture = new File(['x'], 'capture.png', { type: 'image/png' });
    await user.upload(screen.getByLabelText('Captures de la page de l’annonce'), capture);
    await waitFor(() => expect(api.appels(SOURCE)).toHaveLength(1));
    const corps = api.appels(SOURCE)[0]!.corps as FormData;
    expect(corps).toBeInstanceOf(FormData);
    expect(corps.getAll('captures[]')).toEqual([capture]);
  });

  it('saisie par URL : « Relancer l’extraction » renvoie l’URL', async () => {
    api.sur('POST', LISTE, { data: [] });
    const { user } = await monter(fiche({
      stage: 'extraction_failed', stage_reason: 'radar.fetch.timeout', extracted: null,
      source_kind: 'url', source_url: 'https://www.expat-dakar.com/annonce/1',
    }));
    await user.click(screen.getByRole('button', { name: 'Relancer l’extraction' }));
    await waitFor(() => expect(api.appels(LISTE).filter((a) => a.methode === 'POST')).toHaveLength(1));
    expect(api.appels(LISTE).find((a) => a.methode === 'POST')!.corps).toEqual({ urls: ['https://www.expat-dakar.com/annonce/1'] });
  });

  it('« Écarter l’annonce » ouvre le dialogue d’écart', async () => {
    const { user } = await monter(fiche({ stage: 'extraction_failed', stage_reason: 'radar.fetch.timeout', extracted: null }));
    await user.click(screen.getByRole('button', { name: 'Écarter l’annonce' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});

describe('la tête et la suivante gardent la file d’où l’on vient (TCK-3066)', () => {
  it('« ← Échouées (3) » ramène à la même vue ; la méta dit le numéro, le site et l’âge', async () => {
    depuis('stage=extraction_failed&site=expat_dakar');
    const { queryClient } = await monter(fiche({ source_site: 'expat_dakar' }));
    const retour = screen.getByTestId('radar-fiche-retour');
    expect(retour).toHaveAttribute('href', '/super-admin/radar?stage=extraction_failed&site=expat_dakar');
    // Une vue filtrée par site : le compte de l'étape ne serait pas le sien.
    expect(retour).toHaveTextContent(/^Échouées$/);
    expect(screen.getByText(/^n° 42 · Expat-Dakar · saisie /)).toBeInTheDocument();
    expect(queryClient.getQueryState(radarKeys.dashboard())?.fetchStatus ?? 'idle').toBe('idle');
  });

  it('le compte de la file vient du tableau déjà en cache, sans requête', async () => {
    const { queryClient } = await monter(fiche());
    queryClient.setQueryData(radarKeys.dashboard(), { data: { stages: { extracted: 4 } } });
    expect(await screen.findByText('À relire (4)')).toBeInTheDocument();
  });

  it('après un geste, la suivante s’ouvre dans la même file', async () => {
    depuis('stage=extracted&q=ngor');
    const { user } = await monter(fiche());
    await user.keyboard('{Control>}{Enter}{/Control}');
    await waitFor(() => expect(navigationDeTest.push).toHaveBeenCalledWith('/super-admin/radar/99?from=q%3Dngor', undefined));
  });
});

describe('les gestes, deux niveaux et l’ordre de la colonne (TCK-3066, AC1, AC6)', () => {
  const SUPPORT = { level: 'support', abilities: ['platform.console.access', 'platform.radar.operate'] } as const;

  it('`support` a les mêmes gestes que `super_admin` : Valider, Doublon, Écarter, « Coller le texte »', async () => {
    await monter(fiche(), { gestes: { ...SUPPORT, abilities: [...SUPPORT.abilities] } });
    for (const nom of GESTES) expect(screen.getByRole('button', { name: new RegExp(`^${nom}`) })).toBeEnabled();
  });

  it('`support` répare une extraction échouée', async () => {
    await monter(fiche({ stage: 'extraction_failed', stage_reason: 'radar.fetch.timeout', extracted: null }), { gestes: { ...SUPPORT, abilities: [...SUPPORT.abilities] } });
    expect(screen.getByRole('button', { name: 'Coller le texte' })).toBeEnabled();
  });

  it('l’alerte résumée précède « Le bien », qui précède « Rapprochements »', async () => {
    await monter(fiche());
    const alerte = await screen.findByTestId('radar-matches-alerte');
    const bien = screen.getByRole('heading', { name: 'Le bien' });
    const rapprochements = screen.getByRole('heading', { name: /^Rapprochements/ });
    expect(alerte.compareDocumentPosition(bien) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(bien.compareDocumentPosition(rapprochements) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
