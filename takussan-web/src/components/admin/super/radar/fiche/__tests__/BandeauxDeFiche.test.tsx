import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addRadarListingSource,
  fetchNextRadarListingId,
  fetchRadarMatches,
  postRadarListings,
  radarKeys,
  reviewRadarListing,
} from '@/lib/queries/radar';
import type { RadarListingClosure } from '@/types/radar';
import { BIEN_PUBLIC, fiche, rendreFiche, reponseMatches } from './support';

/**
 * TCK-3066 (audit 12, chantier D) — la fiche « les champs d'abord » : la fiche close (bandeau, aucun geste), l'extraction
 * échouée réparée sur place (texte, captures, relance d'une URL), la tête (retour à la file d'où l'on vient, son compte,
 * la ligne de méta) et la suivante qui garde cette file.
 */

const { push, recherche } = vi.hoisted(() => ({ push: vi.fn(), recherche: { from: '' } }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams(recherche.from ? { from: recherche.from } : {}),
  usePathname: () => '/super-admin/radar/42',
}));
vi.mock('@/lib/queries/radar', async (importOriginal) => (await import('./mocks')).mockRadarQueries(await importOriginal<object>()));
vi.mock('@/lib/queries/referentiel-public', async () => (await import('./mocks')).mockReferentiel());

Element.prototype.scrollIntoView = vi.fn();

beforeEach(() => {
  push.mockReset();
  recherche.from = '';
  vi.mocked(fetchRadarMatches).mockReset().mockResolvedValue(reponseMatches([BIEN_PUBLIC]));
  vi.mocked(addRadarListingSource).mockReset();
  vi.mocked(postRadarListings).mockReset();
  vi.mocked(reviewRadarListing).mockReset().mockResolvedValue({ data: fiche({ stage: 'reviewed' }) });
  vi.mocked(fetchNextRadarListingId).mockReset().mockResolvedValue(99);
});

const PAR_PAPE: RadarListingClosure = {
  event: 'radar_listing_marked_duplicate',
  by: { id: 3, name: 'Pape Ndiaye' },
  at: '2026-12-01T10:00:00+00:00',
};

const GESTES = ['Valider', 'Doublon', 'Écarter'];

describe('une fiche close (TCK-3066)', () => {
  it('doublon : le bandeau dit de quelle annonce, sur quel site, par qui et quand, et mène à elle ; aucun geste', async () => {
    await rendreFiche(fiche({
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
    await rendreFiche(fiche({ stage: 'duplicate', duplicate_of_property_id: 7, closed: { event: null, by: null, at: null } }));
    const bandeau = screen.getByTestId('radar-fiche-close');
    expect(bandeau).toHaveTextContent(/^Doublon du bien n° 7\. Cette fiche/);
    expect(bandeau.textContent).not.toMatch(/undefined|null|User #/);
    expect(within(bandeau).queryByRole('link')).toBeNull();
  });

  it('fusion automatique : aucun auteur, la date seule', async () => {
    await rendreFiche(fiche({
      stage: 'duplicate',
      duplicate_of_listing_id: 1039,
      closed: { event: 'radar_listing_auto_merged', by: null, at: '2026-12-01T10:00:00+00:00' },
    }));
    expect(screen.getByTestId('radar-fiche-close')).toHaveTextContent('Fusionnée automatiquement avec l’annonce n° 1039 · le 1 déc.');
  });

  it('écartée : le motif traduit', async () => {
    await rendreFiche(fiche({ stage: 'discarded', stage_reason: 'radar.discard.not_real_estate', closed: { ...PAR_PAPE, event: 'radar_listing_discarded' } }));
    expect(screen.getByTestId('radar-fiche-close')).toHaveTextContent('Écartée : pas une annonce immobilière · marquée par Pape Ndiaye');
    expect(screen.queryByRole('button', { name: /^Valider/ })).toBeNull();
  });

  it('relue : la lecture seule dit qui l’a validée', async () => {
    await rendreFiche(fiche({ stage: 'reviewed', closed: { ...PAR_PAPE, event: 'radar_listing_reviewed' } }));
    expect(screen.getByTestId('radar-fiche-lecture-seule')).toHaveTextContent('Validée par Pape Ndiaye le 1 déc.');
  });
});

describe('une extraction échouée se répare sur la fiche (TCK-3066)', () => {
  it('saisie par texte : « Coller le texte » envoie le texte à la MÊME annonce ; pas de relance', async () => {
    vi.mocked(addRadarListingSource).mockResolvedValue({ data: fiche({ stage: 'captured', extracted: null }) });
    const { user } = await rendreFiche(fiche({ stage: 'extraction_failed', stage_reason: 'radar.extraction.empty_source', extracted: null }));

    const bandeau = screen.getByTestId('radar-fiche-echouee');
    expect(bandeau).toHaveTextContent('L’extraction a échoué : il n’y avait rien à lire : page vide ou aucune capture');
    expect(screen.getByTestId('radar-champs-a-venir')).toBeInTheDocument();
    expect(screen.queryByLabelText('Prix (XOF)')).toBeNull();
    expect(within(bandeau).queryByRole('button', { name: /Relancer/ })).toBeNull();
    expect(fetchRadarMatches).not.toHaveBeenCalled();

    await user.click(within(bandeau).getByRole('button', { name: 'Coller le texte' }));
    const dialogue = await screen.findByRole('dialog');
    await user.type(within(dialogue).getByLabelText('Texte de l’annonce'), 'Villa F4 à louer à Ngor, 600 000 F par mois, 77 000 00 00');
    await user.click(within(dialogue).getByRole('button', { name: 'Lire ce texte' }));

    await waitFor(() => expect(addRadarListingSource).toHaveBeenCalledWith(42, { kind: 'text', text: 'Villa F4 à louer à Ngor, 600 000 F par mois, 77 000 00 00' }));
    expect(await screen.findByText('La source est ajoutée : l’extraction est relancée.')).toBeInTheDocument();
  });

  it('des captures déposées partent à la même annonce', async () => {
    vi.mocked(addRadarListingSource).mockResolvedValue({ data: fiche({ stage: 'captured', extracted: null }) });
    const { user } = await rendreFiche(fiche({ stage: 'extraction_failed', stage_reason: 'radar.fetch.robots', extracted: null }));
    const capture = new File(['x'], 'capture.png', { type: 'image/png' });
    await user.upload(screen.getByLabelText('Captures de la page de l’annonce'), capture);
    await waitFor(() => expect(addRadarListingSource).toHaveBeenCalledWith(42, { kind: 'captures', files: [capture] }));
  });

  it('saisie par URL : « Relancer l’extraction » renvoie l’URL', async () => {
    vi.mocked(postRadarListings).mockResolvedValue({ data: [] } as never);
    const { user } = await rendreFiche(fiche({
      stage: 'extraction_failed', stage_reason: 'radar.fetch.timeout', extracted: null,
      source_kind: 'url', source_url: 'https://www.expat-dakar.com/annonce/1',
    }));
    await user.click(screen.getByRole('button', { name: 'Relancer l’extraction' }));
    await waitFor(() => expect(postRadarListings).toHaveBeenCalledWith({ kind: 'urls', urls: ['https://www.expat-dakar.com/annonce/1'] }));
  });

  it('« Écarter l’annonce » ouvre le dialogue d’écart', async () => {
    const { user } = await rendreFiche(fiche({ stage: 'extraction_failed', stage_reason: 'radar.fetch.timeout', extracted: null }));
    await user.click(screen.getByRole('button', { name: 'Écarter l’annonce' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});

describe('la tête et la suivante gardent la file d’où l’on vient (TCK-3066)', () => {
  it('« ← Échouées (3) » ramène à la même vue ; la méta dit le numéro, le site et l’âge', async () => {
    recherche.from = 'stage=extraction_failed&site=expat_dakar';
    const { queryClient } = await rendreFiche(fiche({ source_site: 'expat_dakar' }));
    const retour = screen.getByTestId('radar-fiche-retour');
    expect(retour).toHaveAttribute('href', '/super-admin/radar?stage=extraction_failed&site=expat_dakar');
    // Une vue filtrée par site : le compte de l'étape ne serait pas le sien.
    expect(retour).toHaveTextContent(/^Échouées$/);
    expect(screen.getByText(/^n° 42 · Expat-Dakar · saisie /)).toBeInTheDocument();
    expect(queryClient.getQueryState(radarKeys.dashboard())?.fetchStatus ?? 'idle').toBe('idle');
  });

  it('le compte de la file vient du tableau déjà en cache, sans requête', async () => {
    const { queryClient } = await rendreFiche(fiche());
    queryClient.setQueryData(radarKeys.dashboard(), { data: { stages: { extracted: 4 } } });
    expect(await screen.findByText('À relire (4)')).toBeInTheDocument();
  });

  it('après un geste, la suivante s’ouvre dans la même file', async () => {
    recherche.from = 'stage=extracted&q=ngor';
    const { user } = await rendreFiche(fiche());
    await user.keyboard('{Control>}{Enter}{/Control}');
    await waitFor(() => expect(push).toHaveBeenCalledWith('/super-admin/radar/99?from=q%3Dngor'));
  });
});

describe('les gestes, deux niveaux et l’ordre de la colonne (TCK-3066, AC1, AC6)', () => {
  const SUPPORT = { level: 'support', abilities: ['platform.console.access', 'platform.radar.operate'] } as const;

  it('`support` a les mêmes gestes que `super_admin` : Valider, Doublon, Écarter, « Coller le texte »', async () => {
    await rendreFiche(fiche(), 'fr', { ...SUPPORT, abilities: [...SUPPORT.abilities] });
    for (const nom of GESTES) expect(screen.getByRole('button', { name: new RegExp(`^${nom}`) })).toBeEnabled();
  });

  it('`support` répare une extraction échouée', async () => {
    await rendreFiche(fiche({ stage: 'extraction_failed', stage_reason: 'radar.fetch.timeout', extracted: null }), 'fr', { ...SUPPORT, abilities: [...SUPPORT.abilities] });
    expect(screen.getByRole('button', { name: 'Coller le texte' })).toBeEnabled();
  });

  it('l’alerte résumée précède « Le bien », qui précède « Rapprochements »', async () => {
    await rendreFiche(fiche());
    const alerte = await screen.findByTestId('radar-matches-alerte');
    const bien = screen.getByRole('heading', { name: 'Le bien' });
    const rapprochements = screen.getByRole('heading', { name: /^Rapprochements/ });
    expect(alerte.compareDocumentPosition(bien) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(bien.compareDocumentPosition(rapprochements) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
