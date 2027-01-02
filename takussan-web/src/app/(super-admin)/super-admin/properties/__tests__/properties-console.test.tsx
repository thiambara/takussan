/**
 * TCK-3053 — le catalogue des biens de la console : la table et sa colonne « Confiance », les filtres en paramètres de
 * la requête (AC8 : `filter[public]=1` de la tuile « Biens publiés », non-régression TCK-2087), la fiche latérale, le
 * verrou (AC6), « Retirer du site… » et son motif (AC5), l'archivage en lot motivé et son résultat par bien (AC7).
 * Reprend, au harnais (ADR-0140), les cas de `biens-publies.tck-2087.test.tsx`, retiré avec l'ancienne page.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { CatalogueDesBiens } from '@/components/admin/super/biens/CatalogueDesBiens';
import { COMPTE, SUPER } from '@/components/admin/super/moderation/__tests__/donnees';
import { CATALOGUE_FIELDS, type BienDuCatalogue, type FicheDuBien } from '@/lib/queries/catalogue-des-biens';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { partirDuJour } from '@/test/jour-de-depart';

partirDuJour();

vi.mock('next/navigation', async () => {
  const { moduleNavigation } = await import('@/test/navigation-url');
  return { ...moduleNavigation, usePathname: () => '/super-admin/properties' };
});

const api = doublerLApi();
api.parDefaut({ data: [], meta: { total: 0, current_page: 1, last_page: 1, per_page: 20 } });

const SANS_SIGNAL = { platform_hold_at: null, open_reports: 0, open_duplicates: 0, pending_review: false };

function bien(id: number, title: string, extra: Partial<BienDuCatalogue> = {}): BienDuCatalogue {
  return {
    id,
    reference_number: `TK-${id}`,
    title,
    type: 'apartment',
    contract_type: 'rent',
    rent_period: 'monthly',
    status: 'available',
    price: 450000,
    currency: 'XOF',
    published_at: '2026-10-02T10:00:00Z',
    updated_at: '2026-11-20T10:00:00Z',
    location: { city: 'Dakar' },
    agency: { id: 3, name: 'Teranga Immo' },
    trust: SANS_SIGNAL,
    ...extra,
  };
}

const SIGNALE = bien(12, 'Appartement F3 à Mermoz', { trust: { ...SANS_SIGNAL, open_reports: 2 } });
const VERROUILLE = bien(13, 'Villa aux Almadies', {
  status: 'rejected',
  trust: { ...SANS_SIGNAL, platform_hold_at: '2026-11-18T10:00:00Z' },
  agency: { id: 4, name: 'Keur Immo' },
});
const DOUBLON = bien(14, 'Studio à Ouakam', { trust: { ...SANS_SIGNAL, open_duplicates: 1, pending_review: true }, status: 'pending_review' });

function fiche(b: BienDuCatalogue, extra: Partial<FicheDuBien> = {}): FicheDuBien {
  return {
    ...b,
    location: { city: b.location.city, neighborhood: 'Mermoz' },
    photos: [],
    hold: null,
    history: [
      { event: 'report_received', at: '2026-11-21T09:00:00Z', causer: null, reason_code: 'fraud' },
      { event: 'published', at: '2026-10-02T10:00:00Z', causer: { id: 9, name: 'Awa Ndiaye' }, reason_code: null },
    ],
    moderation_key: 'subject:property:12',
    public_slug: 'appartement-f3-a-mermoz',
    ...extra,
  } as FicheDuBien;
}

function servirLeCatalogue(biens = [SIGNALE, VERROUILLE, DOUBLON]) {
  api.sur('GET', '/api/admin/properties', { data: biens, meta: { total: 572, current_page: 1, last_page: 29, per_page: 20 } });
  api.sur('GET', '/api/admin/properties/12', { data: fiche(SIGNALE) });
  api.sur('GET', '/api/admin/properties/13', {
    data: fiche(VERROUILLE, {
      hold: { at: '2026-11-18T10:00:00Z', by: { id: 5, name: 'Mariama Diallo' }, reason_code: 'fraud', reason: null },
      moderation_key: null,
      public_slug: null,
    }),
  });
}
const requetesDuCatalogue = () => api.appels('/api/admin/properties').filter((a) => a.methode === 'GET').map((a) => a.requete);

async function ouvrirLaFiche(user: ReturnType<typeof userEvent.setup>, titre: string) {
  await user.click(screen.getAllByRole('button', { name: `Ouvrir la fiche de « ${titre} »` })[0]);
  return screen.findByTestId('fiche-du-bien');
}

describe('la table : « Confiance », le compte, les filtres en paramètres de la requête', () => {
  it('les pastilles de confiance, « 572 biens », et la lecture par l’espace de la console', async () => {
    servirLeCatalogue();
    rendre(<CatalogueDesBiens />, { compte: COMPTE, gestes: SUPER, url: '' });
    const ligne = await screen.findByTestId('catalogue-bien-12');
    expect(within(ligne).getByText('2 signalements')).toBeInTheDocument();
    expect(within(screen.getByTestId('catalogue-bien-13')).getByText('Verrou plateforme')).toBeInTheDocument();
    const doublon = screen.getByTestId('catalogue-bien-14');
    expect(within(doublon).getByText('Doublon soupçonné')).toBeInTheDocument();
    expect(within(doublon).getByText('À valider')).toBeInTheDocument();
    expect(screen.getByTestId('catalogue-compte')).toHaveTextContent('572 biens');
    const [requete] = requetesDuCatalogue();
    expect(requete.get('fields[properties]')).toBe(CATALOGUE_FIELDS.join(','));
    expect(requete.get('sort')).toBe('-updated_at');
    expect(requete.get('per_page')).toBe('20');
    expect(api.appels().some((a) => a.chemin.startsWith('/api/properties'))).toBe(false);
  });

  it('TCK-3053 — la carte du téléphone porte la vignette de 64 px, demandée par `include=mainPhoto`', async () => {
    servirLeCatalogue([{ ...SIGNALE, main_photo_url: 'https://cdn.test/12-thumbnail.jpg' }, { ...VERROUILLE, main_photo_url: null }]);
    rendre(<CatalogueDesBiens />, { compte: COMPTE, gestes: SUPER, url: '' });
    await screen.findByTestId('catalogue-bien-12');
    const [requete] = requetesDuCatalogue();
    expect(requete.get('include')).toBe('address,agency,mainPhoto');
    const vignettes = screen.getAllByTestId('catalogue-vignette');
    expect(vignettes).toHaveLength(2);
    expect(vignettes[0].querySelector('img')).toHaveAttribute('src', 'https://cdn.test/12-thumbnail.jpg');
    expect(vignettes[1].querySelector('img')).toBeNull();
  });

  it('`filter[trust]` et les autres filtres de l’URL partent dans la requête', async () => {
    servirLeCatalogue([VERROUILLE]);
    rendre(<CatalogueDesBiens />, { compte: COMPTE, gestes: SUPER, url: 'filter%5Btrust%5D=hold&filter%5Bagency_id%5D=4&sort=price' });
    await screen.findByTestId('catalogue-bien-13');
    const [requete] = requetesDuCatalogue();
    expect(requete.get('filter[trust]')).toBe('hold');
    expect(requete.get('filter[agency_id]')).toBe('4');
    expect(requete.get('sort')).toBe('price');
    expect(screen.getByRole('combobox', { name: 'Confiance' })).toHaveTextContent('Verrou plateforme');
  });

  it('AC8 — `filter[public]=1` (tuile « Biens publiés ») part dans la requête et se lit dans « Publication »', async () => {
    servirLeCatalogue();
    rendre(<CatalogueDesBiens />, { compte: COMPTE, gestes: SUPER, url: 'filter%5Bpublic%5D=1' });
    await screen.findByTestId('catalogue-bien-12');
    expect(requetesDuCatalogue()[0].get('filter[public]')).toBe('1');
    expect(screen.getByRole('combobox', { name: 'Publication' })).toHaveTextContent('Publiés sur le site');
    expect(screen.getByRole('button', { name: 'Effacer les filtres' })).toBeEnabled();
  });

  it('sans le paramètre, la liste ne filtre pas sur `public`', async () => {
    servirLeCatalogue();
    rendre(<CatalogueDesBiens />, { compte: COMPTE, gestes: SUPER, url: '' });
    await screen.findByTestId('catalogue-bien-12');
    expect(requetesDuCatalogue()[0].has('filter[public]')).toBe(false);
  });

  it('aucun bien sous un filtre : « Aucun bien ne correspond à ces filtres. » et « Effacer les filtres »', async () => {
    servirLeCatalogue([]);
    rendre(<CatalogueDesBiens />, { compte: COMPTE, gestes: SUPER, url: 'filter%5Btrust%5D=duplicate' });
    const vide = await screen.findAllByText('Aucun bien ne correspond à ces filtres.');
    expect(vide.length).toBeGreaterThan(0);
    expect(screen.queryByText(/Aucun bien à afficher/)).toBeNull();
    // Lot fidélité 5 — un seul « Effacer les filtres » : celui de l'état vide ; la rangée ne le porte plus (maquette).
    const effacer = screen.getAllByRole('button', { name: 'Effacer les filtres' });
    expect(effacer).toHaveLength(1);
    expect(within(screen.getByTestId('catalogue-vide')).getByRole('button', { name: 'Effacer les filtres' })).toBe(effacer[0]);
  });
});

describe('AC5 — la fiche : aucun geste d’agence, « Retirer du site… » ouvre le dialogue à motif', () => {
  it('ni « Publier », ni « Dépublier », ni « Supprimer » seul, ni lien vers `/app` ; dossier et site en lien', async () => {
    const user = userEvent.setup();
    servirLeCatalogue();
    rendre(<CatalogueDesBiens />, { compte: COMPTE, gestes: SUPER, url: '' });
    await screen.findByTestId('catalogue-bien-12');
    const laFiche = await ouvrirLaFiche(user, 'Appartement F3 à Mermoz');
    expect(within(laFiche).getByText('Appartement F3 à Mermoz', { selector: 'h2' })).toBeInTheDocument();
    expect(within(laFiche).getByText('Signalement reçu (anonyme) : « Fraude ou arnaque »')).toBeInTheDocument();
    expect(within(laFiche).getByText('Publiée par Awa Ndiaye')).toBeInTheDocument();
    expect(within(laFiche).getByRole('link', { name: /Ouvrir le dossier de modération/ })).toHaveAttribute(
      'href',
      '/super-admin/moderation?filter%5Bagency_id%5D=3&dossier=subject%3Aproperty%3A12',
    );
    expect(within(laFiche).getByRole('link', { name: /Voir sur le site/ })).toHaveAttribute('href', '/properties/appartement-f3-a-mermoz');
    expect(within(laFiche).getByRole('link', { name: /Voir sur le site/ })).toHaveAttribute('target', '_blank');

    const gestes = screen.queryAllByRole('button').map((b) => b.textContent?.trim() ?? '');
    expect(gestes.filter((n) => /^(Publier|Dépublier|Supprimer)$/.test(n))).toEqual([]);
    expect(document.querySelectorAll('a[href^="/app"]')).toHaveLength(0);

    await user.click(within(laFiche).getByRole('button', { name: 'Retirer du site…' }));
    const dialogue = await screen.findByTestId('retrait-du-site');
    expect(within(dialogue).getByText('Retirer du site « Appartement F3 à Mermoz » ?')).toBeInTheDocument();
    expect(within(dialogue).getByRole('radio', { name: 'Masquer l’annonce' })).toBeChecked();
    expect(dialogue).toHaveTextContent('L’agence Teranga Immo sera prévenue.');
    expect(within(dialogue).getByRole('button', { name: 'Retirer et verrouiller' })).toBeDisabled();
  });

  it('le motif est exigé, la précision aussi pour « Autre motif » ; le retrait part avec son code', async () => {
    const user = userEvent.setup();
    servirLeCatalogue();
    api.sur('POST', '/api/admin/properties/12/withdraw', { data: fiche(SIGNALE) });
    rendre(<CatalogueDesBiens />, { compte: COMPTE, gestes: SUPER, url: '' });
    await screen.findByTestId('catalogue-bien-12');
    const laFiche = await ouvrirLaFiche(user, 'Appartement F3 à Mermoz');
    await user.click(within(laFiche).getByRole('button', { name: 'Retirer du site…' }));
    const dialogue = await screen.findByTestId('retrait-du-site');
    const confirmer = within(dialogue).getByRole('button', { name: 'Retirer et verrouiller' });

    await user.click(within(dialogue).getByRole('radio', { name: 'Autre motif' }));
    expect(within(dialogue).getByText('Précision (obligatoire)')).toBeInTheDocument();
    expect(confirmer).toBeDisabled();

    await user.click(within(dialogue).getByRole('radio', { name: 'Fraude ou arnaque' }));
    expect(confirmer).toBeEnabled();
    await user.click(confirmer);

    await waitFor(() => expect(api.appels('/api/admin/properties/12/withdraw')).toHaveLength(1));
    expect(api.appels('/api/admin/properties/12/withdraw')[0].corps).toEqual({ decision: 'hide', reason_code: 'fraud' });
    expect(await screen.findByTestId('catalogue-annonce')).toHaveTextContent('« Appartement F3 à Mermoz » est retirée du site et verrouillée.');
  });

  it('un bien déjà verrouillé : le 409 de l’API est dit dans le dialogue', async () => {
    const user = userEvent.setup();
    servirLeCatalogue();
    api.refuser('POST', '/api/admin/properties/12/withdraw', 409, { code: 'moderation.platform_hold_exists', message: 'Cette annonce est déjà retirée par la plateforme : son verrou se lève par la file de modération.' });
    rendre(<CatalogueDesBiens />, { compte: COMPTE, gestes: SUPER, url: '' });
    await screen.findByTestId('catalogue-bien-12');
    const laFiche = await ouvrirLaFiche(user, 'Appartement F3 à Mermoz');
    await user.click(within(laFiche).getByRole('button', { name: 'Retirer du site…' }));
    const dialogue = await screen.findByTestId('retrait-du-site');
    await user.click(within(dialogue).getByRole('radio', { name: 'Spam' }));
    await user.click(within(dialogue).getByRole('button', { name: 'Retirer et verrouiller' }));
    expect(await within(dialogue).findByTestId('retrait-erreur')).toHaveTextContent(/déjà retirée par la plateforme/);
  });
});

describe('AC6 — un bien verrouillé : la phrase du verrou, et pas « Retirer du site… »', () => {
  it('quand, par qui, le motif traduit ; l’agence ne peut pas la remettre en ligne', async () => {
    const user = userEvent.setup();
    servirLeCatalogue();
    rendre(<CatalogueDesBiens />, { compte: COMPTE, gestes: SUPER, url: '' });
    await screen.findByTestId('catalogue-bien-13');
    const laFiche = await ouvrirLaFiche(user, 'Villa aux Almadies');
    const verrou = within(laFiche).getByTestId('fiche-verrou');
    expect(verrou).toHaveTextContent(/Masquée le 18 nov\.? par Mariama Diallo : « Fraude ou arnaque »\./);
    expect(verrou).toHaveTextContent('L’agence Keur Immo ne peut pas la remettre en ligne.');
    expect(within(laFiche).queryByRole('button', { name: 'Retirer du site…' })).toBeNull();
    expect(within(laFiche).queryByRole('link', { name: /Voir sur le site/ })).toBeNull();
    expect(laFiche).toHaveTextContent('Le verrou se lève depuis la file de modération');
  });
});

describe('AC7 — l’archivage en lot : un motif exigé, un résultat par bien', () => {
  it('« Archiver les 3 biens » attend un motif ; un refus est dit sous la table, les deux autres archivés', async () => {
    const user = userEvent.setup();
    servirLeCatalogue();
    api.sur('POST', '/api/admin/properties/bulk-archive', {
      data: [
        { id: 12, ok: true, code: null },
        { id: 13, ok: false, code: 'property.already_archived' },
        { id: 14, ok: true, code: null },
      ],
      meta: { archived: 2 },
    });
    rendre(<CatalogueDesBiens />, { compte: COMPTE, gestes: SUPER, url: '' });
    await screen.findByTestId('catalogue-bien-12');
    for (const titre of ['Appartement F3 à Mermoz', 'Villa aux Almadies', 'Studio à Ouakam']) {
      await user.click(screen.getByRole('checkbox', { name: `Sélectionner « ${titre} »` }));
    }
    const barre = screen.getByTestId('barre-du-lot');
    expect(barre).toHaveTextContent('3 biens sélectionnés');
    await user.click(within(barre).getByRole('button', { name: /Archiver/ }));

    const dialogue = await screen.findByTestId('archivage');
    expect(within(dialogue).getByText('Archiver 3 biens ?')).toBeInTheDocument();
    const confirmer = within(dialogue).getByRole('button', { name: 'Archiver les 3 biens' });
    expect(confirmer).toBeDisabled();
    await user.click(within(dialogue).getByRole('radio', { name: 'Autre motif' }));
    expect(confirmer).toBeDisabled();
    await user.click(within(dialogue).getByRole('radio', { name: 'Demande de l’agence' }));
    await user.click(confirmer);

    await waitFor(() => expect(api.appels('/api/admin/properties/bulk-archive')).toHaveLength(1));
    expect(api.appels('/api/admin/properties/bulk-archive')[0].corps).toEqual({ ids: [12, 13, 14], reason: 'Demande de l’agence' });
    const refus = await screen.findByTestId('catalogue-refus');
    expect(refus).toHaveTextContent('1 bien n’a pas été archivé :');
    expect(refus).toHaveTextContent('Villa aux Almadies — déjà archivé');
    expect(screen.getByTestId('catalogue-annonce')).toHaveTextContent('2 biens archivés.');
  });
});

/** TCK-3924 (P336.06, ADR-0155) — le succès et la fermeture d'abord, la relecture ensuite. */
describe('TCK-3924 — un bien archivé ou retiré quitte la liste sans attendre la relecture', () => {
  /** Le catalogue lu une fois, puis retenu : une relecture qui ne répond pas. */
  function catalogueRetenu() {
    servirLeCatalogue();
    let rendre = () => {};
    const porte = new Promise<void>((fin) => (rendre = fin));
    let lectures = 0;
    api.sur('GET', '/api/admin/properties', async () => {
      lectures += 1;
      if (lectures > 1) await porte;
      return { data: lectures > 1 ? [VERROUILLE, DOUBLON] : [SIGNALE, VERROUILLE, DOUBLON], meta: { total: 572, current_page: 1, last_page: 29, per_page: 20 } };
    });
    return { rendre: () => rendre(), lectures: () => lectures };
  }
  const archiverLePremier = async (user: ReturnType<typeof userEvent.setup>) => {
    rendre(<CatalogueDesBiens />, { compte: COMPTE, gestes: SUPER, url: '' });
    await screen.findByTestId('catalogue-bien-12');
    await user.click(screen.getByRole('checkbox', { name: 'Sélectionner « Appartement F3 à Mermoz »' }));
    await user.click(within(screen.getByTestId('barre-du-lot')).getByRole('button', { name: /Archiver/ }));
    const dialogue = await screen.findByTestId('archivage');
    await user.click(within(dialogue).getByRole('radio', { name: 'Demande de l’agence' }));
    await user.click(within(dialogue).getByRole('button', { name: /^Archiver/ }));
  };

  it('archivé, relecture retenue : dialogue fermé, ligne absente, focus à la voisine', async () => {
    const user = userEvent.setup();
    const catalogue = catalogueRetenu();
    api.sur('POST', '/api/admin/properties/bulk-archive', { data: [{ id: 12, ok: true, code: null }], meta: { archived: 1 } });
    await archiverLePremier(user);

    await waitFor(() => expect(screen.queryByTestId('archivage')).toBeNull());
    expect(screen.queryByTestId('catalogue-bien-12')).toBeNull();
    expect(screen.getByTestId('catalogue-bien-13')).toBeInTheDocument();
    expect(screen.getByTestId('catalogue-annonce')).toHaveTextContent('1 bien archivé');
    expect(catalogue.lectures()).toBe(2);
    await waitFor(() => expect(within(screen.getByTestId('catalogue-bien-13')).getByRole('button', { name: /Villa aux Almadies/ })).toHaveFocus());
    catalogue.rendre();
    await api.auRepos();
  });

  it('archivage refusé : dialogue ouvert, erreur dite, ligne présente', async () => {
    const user = userEvent.setup();
    servirLeCatalogue();
    api.refuser('POST', '/api/admin/properties/bulk-archive', 500, { message: 'Server Error' });
    await archiverLePremier(user);
    expect(await within(await screen.findByTestId('archivage')).findByRole('alert')).toBeInTheDocument();
    expect(screen.getByTestId('catalogue-bien-12')).toBeInTheDocument();
  });

  it('retiré du site, relecture retenue : dialogue fermé, ligne absente', async () => {
    const user = userEvent.setup();
    const catalogue = catalogueRetenu();
    api.sur('POST', '/api/admin/properties/12/withdraw', { data: fiche(SIGNALE) });
    rendre(<CatalogueDesBiens />, { compte: COMPTE, gestes: SUPER, url: '' });
    await screen.findByTestId('catalogue-bien-12');
    const laFiche = await ouvrirLaFiche(user, 'Appartement F3 à Mermoz');
    await user.click(within(laFiche).getByRole('button', { name: 'Retirer du site…' }));
    const dialogue = await screen.findByTestId('retrait-du-site');
    await user.click(within(dialogue).getByRole('radio', { name: 'Fraude ou arnaque' }));
    await user.click(within(dialogue).getByRole('button', { name: 'Retirer et verrouiller' }));

    await waitFor(() => expect(screen.queryByTestId('retrait-du-site')).toBeNull());
    expect(screen.queryByTestId('catalogue-bien-12')).toBeNull();
    expect(catalogue.lectures()).toBe(2);
    catalogue.rendre();
    await api.auRepos();
  });
});
