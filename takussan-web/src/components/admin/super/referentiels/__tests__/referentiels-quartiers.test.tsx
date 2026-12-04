/**
 * TCK-3057 (audit 11 § 5, décision 4a) — Référentiels › Quartiers : la table à colonnes Photo / Texte et son résumé,
 * puis la fiche du quartier (photo de tête, texte de la page, les 5 dernières annonces, la page publique).
 *
 * Remplace `__tests__/PhotosDeQuartiers.test.tsx` (TCK-2844, TCK-3027) ; ses cas, repris au harnais (ADR-0140) :
 *  · « liste les approuvés, les plus fournis d'abord » → « la table… »
 *  · « la recherche par nom part au serveur », « le choix d'une ville filtre côté serveur » → mêmes noms
 *  · « AC8 — une proposition Wikimedia s'importe en un clic », « Wikimedia indisponible », « aucune proposition »,
 *    « Chercher sur Unsplash », « l'envoi d'un fichier valide part ; un mauvais type est refusé », « Retirer demande
 *    confirmation », « un quartier sans photo n'offre pas Retirer », « un refus <code> de l'API est traduit » → mêmes
 *    cas, dans la fiche
 *  · « TCK-3027 — Textes ouvre les textes du quartier » → « la fiche porte le texte de la page » (décision 4a : le
 *    bouton « Textes » de chaque ligne a disparu).
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { QuartiersDuReferentiel } from '@/components/admin/super/referentiels/QuartiersDuReferentiel';
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import type { FicheDeQuartier, QuartierDuReferentiel } from '@/lib/queries/referentiels';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/geo',
}));

const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };
const VIEWER: PlatformAbilities = { level: 'viewer', abilities: ['platform.console.access', 'platform.agencies.view'] };
const COMPTE = { utilisateur: { id: 1, roles: ['super_admin'] } };
const PHOTO = 'https://media.takussan.com/9/conversions/mermoz-display.webp';

const MERMOZ: QuartierDuReferentiel = {
  id: 41, name: 'Mermoz', city: { id: 3, name: 'Dakar' }, addresses_count: 52, photo: 'none', text: { fr: 'draft', en: 'none' }, cover: null,
};
const SACRE_COEUR: QuartierDuReferentiel = {
  id: 42, name: 'Sacré-Cœur', city: { id: 3, name: 'Dakar' }, addresses_count: 12, photo: 'commons', text: { fr: 'published', en: 'none' },
  cover: { url: PHOTO, source: 'wikimedia' },
};

function fiche(q: QuartierDuReferentiel, attributs: Partial<FicheDeQuartier> = {}): FicheDeQuartier {
  return {
    id: q.id, name: q.name, city: q.city, properties_count: q.addresses_count,
    photo: { state: q.photo, url: q.cover?.url ?? null, added_at: q.photo === 'uploaded' ? '2026-11-04T10:00:00+00:00' : null },
    text: q.text,
    latest_properties: [
      { id: 91, title: 'Studio Mermoz, près de l’ISM', reference: 'DK-0091', agency: { id: 2, name: 'Dakar Immo' }, created_at: '2026-11-30T10:00:00+00:00' },
      { id: 92, title: 'Villa R+2 Mermoz Pyrotechnie', reference: 'DK-0092', agency: null, created_at: '2026-11-29T10:00:00+00:00' },
    ],
    public_path: '/places/dakar/mermoz',
    ...attributs,
  };
}

const PROPOSITION = {
  title: 'File:Mermoz Dakar.jpg', thumb_url: 'https://upload.wikimedia.org/thumb/mermoz.jpg', width: 1600, height: 1200,
  author: null, license: 'CC0', page_url: 'https://commons.wikimedia.org/wiki/File:Mermoz_Dakar.jpg',
};

let lignes: QuartierDuReferentiel[] = [MERMOZ, SACRE_COEUR];
const api = doublerLApi();
api.sur('GET', '/api/admin/geo/neighborhoods', () => ({
  data: lignes,
  meta: { total: lignes.length, per_page: 25, current_page: 1, last_page: 1, summary: { neighborhoods: 48, without_text: 19, without_photo: 30 } },
}));
api.sur('GET', /^\/api\/admin\/geo\/neighborhoods\/\d+$/, ({ chemin }) => {
  const q = lignes.find((l) => chemin.endsWith(`/${l.id}`)) ?? MERMOZ;
  return { data: fiche(q) };
});
api.sur('GET', '/api/public/geo/cities', { data: [{ id: 3, region_id: 1, name: 'Dakar', slug: 'dakar', latitude: null, longitude: null }] });
api.sur('GET', /^\/api\/admin\/places\/neighborhood\/\d+\/texts\/(fr|en)$/, ({ chemin }) => ({
  data: { place: { type: 'neighborhood', id: 41, name: 'Mermoz', city: 'Dakar', public_path: '/places/dakar/mermoz' }, locale: chemin.slice(-2), text: null },
}));
api.sur('GET', '/api/admin/geo/neighborhoods/41/cover/suggestions', { data: [PROPOSITION], meta: { unavailable: false } });
// Le compte de l'onglet « Propositions » (la file de l'accueil).
api.sur('GET', '/api/admin/console/home', { data: { queues: [] } });

function monter(gestes: PlatformAbilities = SUPER) {
  lignes = [MERMOZ, SACRE_COEUR];
  return rendre(<QuartiersDuReferentiel />, { compte: COMPTE, gestes });
}

const lectures = () => api.appels('/api/admin/geo/neighborhoods');
const ecritures = () => api.appels().filter((a) => a.methode !== 'GET');

async function ouvrirLaFiche(nom = 'Mermoz', options: Parameters<typeof userEvent.setup>[0] = {}) {
  const user = userEvent.setup(options);
  // La table (dès `md`) ; les cartes du téléphone portent le même bouton, cachées par CSS.
  await user.click(await within(await screen.findByRole('table')).findByRole('button', { name: `Ouvrir la fiche de ${nom}` }));
  return { user, fiche: await screen.findByRole('complementary', { name: `Fiche de ${nom}` }) };
}

describe('Quartiers — la table', () => {
  it('quartier, ville, annonces, Photo, Texte : « Français · brouillon » quand `text.fr = draft` (AC4)', async () => {
    monter();

    expect(await screen.findByTestId('texte-41')).toHaveTextContent('Français · brouillon');
    expect(screen.getByTestId('photo-41')).toHaveTextContent('Aucune');
    expect(screen.getByTestId('photo-42')).toHaveTextContent('De Wikimedia');
    expect(screen.getByTestId('texte-42')).toHaveTextContent('Français · publié');
    expect(within(screen.getByTestId('quartier-41')).getByText('52')).toBeInTheDocument();
    // Les approuvés, les plus fournis d'abord, sans le bouton « Textes » répété sur chaque ligne (décision 4a).
    expect(lectures()[0].requete.get('filter[status]')).toBe('approved');
    expect(lectures()[0].requete.get('sort')).toBe('-addresses_count');
    expect(screen.queryByRole('button', { name: 'Textes' })).toBeNull();
    expect(screen.getByTestId('resume-quartiers')).toHaveTextContent('48 quartiers · 19 sans texte');
  });

  it('la recherche par nom part au serveur, page 1', async () => {
    const user = userEvent.setup();
    monter();
    await screen.findByTestId('quartier-41');

    await user.type(screen.getByPlaceholderText('Chercher un quartier'), 'mer{Enter}');

    await waitFor(() => expect(lectures().at(-1)?.requete.get('filter[search]')).toBe('mer'));
    expect(lectures().at(-1)?.requete.get('page')).toBe('1');
  });

  it('le choix d’une ville filtre côté serveur, et le résumé la nomme', async () => {
    const user = userEvent.setup();
    monter();
    await screen.findByTestId('quartier-41');

    await user.click(screen.getByLabelText('Ville'));
    await user.click(await screen.findByRole('option', { name: 'Dakar' }));

    await waitFor(() => expect(lectures().at(-1)?.requete.get('filter[geo_city_id]')).toBe('3'));
    expect(await screen.findByText('48 quartiers à Dakar · 19 sans texte')).toBeInTheDocument();
  });

  it('« Sans texte » demande `filter[text]=none`', async () => {
    const user = userEvent.setup();
    monter();
    await screen.findByTestId('quartier-41');

    await user.click(screen.getByLabelText('Texte'));
    await user.click(await screen.findByRole('option', { name: 'Sans texte' }));

    await waitFor(() => expect(lectures().at(-1)?.requete.get('filter[text]')).toBe('none'));
  });
});

describe('Quartiers — la fiche', () => {
  it('le clic ouvre la fiche : « Les 5 dernières annonces » et « Voir la page publique ↗ » (AC4)', async () => {
    monter();

    const { fiche: f } = await ouvrirLaFiche();

    expect(within(f).getByText('Dakar · 52 annonces')).toBeInTheDocument();
    expect(await within(f).findByText('Les 5 dernières annonces')).toBeInTheDocument();
    expect(within(f).getByRole('link', { name: 'Studio Mermoz, près de l’ISM · Dakar Immo' })).toHaveAttribute(
      'href',
      '/super-admin/properties?filter%5Bsearch%5D=DK-0091',
    );
    const publique = within(f).getByTestId('page-publique');
    expect(publique).toHaveAttribute('href', '/places/dakar/mermoz');
    expect(publique).toHaveAttribute('target', '_blank');
    expect(screen.getByTestId('quartier-41')).toHaveAttribute('aria-selected', 'true');
  });

  it('la fiche porte le texte de la page, en français et en anglais, avec l’état de chacun', async () => {
    monter();

    const { fiche: f } = await ouvrirLaFiche();

    expect(await within(f).findByRole('tab', { name: 'Français · brouillon' })).toBeInTheDocument();
    expect(within(f).getByRole('tab', { name: 'Anglais · aucun' })).toBeInTheDocument();
    expect(within(f).queryByRole('tab', { name: /Wolof/ })).toBeNull();
  });

  it('envoyer une photo depuis la fiche met la colonne Photo à jour (AC4) ; un mauvais type est refusé sans appel', async () => {
    api.sur('POST', '/api/admin/geo/neighborhoods/41/cover', () => {
      lignes = [{ ...MERMOZ, photo: 'uploaded', cover: { url: PHOTO, source: 'upload' } }, SACRE_COEUR];
      return { data: {} };
    });
    monter();
    const { user, fiche: f } = await ouvrirLaFiche('Mermoz', { applyAccept: false });
    const champ = await within(f).findByLabelText(/Photo de Mermoz/);

    await user.upload(champ, new File(['x'], 'mermoz.gif', { type: 'image/gif' }));
    expect(await within(f).findByRole('alert')).toHaveTextContent('Format refusé');
    expect(ecritures()).toHaveLength(0);

    await user.upload(champ, new File(['x'], 'mermoz.jpg', { type: 'image/jpeg' }));
    await waitFor(() => expect(ecritures().map((a) => `${a.methode} ${a.chemin}`)).toEqual(['POST /api/admin/geo/neighborhoods/41/cover']));
    expect(await within(f).findByRole('status')).toHaveTextContent('Photo enregistrée.');
    await waitFor(() => expect(screen.getByTestId('photo-41')).toHaveTextContent('Envoyée'));
    expect(await within(f).findByTestId('etat-photo')).toHaveTextContent('Envoyée le 4 nov.');
  });

  it('une proposition Wikimedia s’importe en un clic, par son titre', async () => {
    api.sur('POST', '/api/admin/geo/neighborhoods/41/cover/import', { data: {} });
    monter();
    const { user, fiche: f } = await ouvrirLaFiche();

    await user.click(await within(f).findByRole('button', { name: 'Propositions Wikimedia' }));
    await user.click(await within(f).findByRole('button', { name: 'Importer Mermoz Dakar.jpg' }));

    await waitFor(() => expect(ecritures()).toHaveLength(1));
    expect(ecritures()[0].corps).toEqual({ source: 'wikimedia', title: 'File:Mermoz Dakar.jpg' });
    expect(await within(f).findByRole('status')).toHaveTextContent('Photo importée.');
  });

  it.each([
    ['geo_cover.not_approved', 422, 'Ce quartier n’est plus approuvé : sa photo ne peut pas être modifiée.'],
    ['geo_cover.attribution_required', 422, 'Cette photo exige désormais un crédit : elle ne peut pas être importée.'],
    ['geo_cover.source_not_found', 422, 'Cette photo n’existe plus sur Wikimedia Commons.'],
    ['geo_cover.source_unavailable', 503, 'Wikimedia Commons ne répond pas : réessayez plus tard ou envoyez un fichier.'],
  ] as const)('un refus %s de l’API est traduit', async (code, status, texte) => {
    api.refuser('POST', '/api/admin/geo/neighborhoods/41/cover/import', status, { code, message: 'Prose du serveur' });
    monter();
    const { user, fiche: f } = await ouvrirLaFiche();

    await user.click(await within(f).findByRole('button', { name: 'Propositions Wikimedia' }));
    await user.click(await within(f).findByRole('button', { name: 'Importer Mermoz Dakar.jpg' }));

    expect(await within(f).findByRole('alert')).toHaveTextContent(texte);
  });

  it('Wikimedia indisponible : une phrase, et l’envoi et Unsplash restent là', async () => {
    api.sur('GET', '/api/admin/geo/neighborhoods/41/cover/suggestions', { data: [], meta: { unavailable: true } });
    monter();
    const { user, fiche: f } = await ouvrirLaFiche();

    await user.click(await within(f).findByRole('button', { name: 'Propositions Wikimedia' }));

    expect(await within(f).findByText(/Wikimedia ne répond pas pour le moment/)).toBeInTheDocument();
    expect(within(f).getByRole('button', { name: 'Envoyer une photo' })).toBeInTheDocument();
    expect(within(f).getByRole('link', { name: /Chercher sur Unsplash/ })).toBeInTheDocument();
  });

  it('aucune proposition : une autre phrase', async () => {
    api.sur('GET', '/api/admin/geo/neighborhoods/41/cover/suggestions', { data: [], meta: { unavailable: false } });
    monter();
    const { user, fiche: f } = await ouvrirLaFiche();

    await user.click(await within(f).findByRole('button', { name: 'Propositions Wikimedia' }));

    expect(await within(f).findByText('Wikimedia ne propose aucune photo libre de crédit pour ce quartier.')).toBeInTheDocument();
  });

  it('« Chercher sur Unsplash » ouvre unsplash.com en nouvel onglet, sur le quartier et la ville', async () => {
    monter();
    const { fiche: f } = await ouvrirLaFiche();

    const lien = await within(f).findByRole('link', { name: /Chercher sur Unsplash/ });
    expect(lien).toHaveAttribute('href', 'https://unsplash.com/s/photos/mermoz-dakar');
    expect(lien).toHaveAttribute('target', '_blank');
    expect(lien).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('un quartier sans photo n’offre pas « Retirer » ; avec photo, « Retirer » demande confirmation avant le DELETE', async () => {
    api.sur('DELETE', '/api/admin/geo/neighborhoods/42/cover', null);
    monter();
    const premiere = await ouvrirLaFiche();
    await within(premiere.fiche).findByTestId('etat-photo');
    expect(within(premiere.fiche).queryByRole('button', { name: 'Retirer' })).toBeNull();

    const { user, fiche: f } = await ouvrirLaFiche('Sacré-Cœur');
    await user.click(await within(f).findByRole('button', { name: 'Retirer' }));
    expect(ecritures()).toHaveLength(0);
    await user.click(within(f).getByRole('button', { name: 'Retirer la photo' }));

    await waitFor(() => expect(ecritures().map((a) => `${a.methode} ${a.chemin}`)).toEqual(['DELETE /api/admin/geo/neighborhoods/42/cover']));
  });

  it('sans le geste du super_admin : la fiche se lit, aucune écriture n’est rendue', async () => {
    monter(VIEWER);
    const { fiche: f } = await ouvrirLaFiche('Sacré-Cœur');

    expect(await within(f).findByTestId('etat-photo')).toHaveTextContent('De Wikimedia');
    for (const nom of ['Envoyer une autre', 'Propositions Wikimedia', 'Retirer']) {
      expect(within(f).queryByRole('button', { name: nom })).toBeNull();
    }
    expect(within(f).queryByLabelText(/Photo de Sacré-Cœur/)).toBeNull();
  });
});
