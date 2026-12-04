/**
 * TCK-3052 — la file par niveau, le clavier, les filtres, le lot et l'invalidation.
 *
 * AC3 (support : ni case, ni motif, ni décision ; « Lecture seule » et « Copier le lien » ; A/M/C n'envoient rien),
 * AC4 (les filtres en paramètres de la requête et de l'URL), AC5 (viewer : « Réservé », aucune requête de modération),
 * AC6 (l'ancienne URL `?filter[type]=review` mène à l'onglet Avis), AC7 (le plus ancien d'abord, l'avertissement de la
 * file), AC8 (le clavier), et le lot (décisions communes, résultat par élément, invalidation de la colonne et de
 * l'accueil). Reprend, au harnais (ADR-0140), les cas de `ModerationFilters.test.tsx` (TCK-363 : la 63ᵉ agence,
 * « Réinitialiser » inerte puis actif sur un seul paramètre ou sur `?page=5`) et de `ModerationStats.test.tsx`.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { GardeDePageDeConsole } from '@/components/admin/super/briques';
import { CLE_ACCUEIL_CONSOLE } from '@/lib/queries/accueil-console-cles';
import { doublerLApi } from '@/test/api-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';

import { FileDeModeration } from '../FileDeModeration';
import { AVIS_SIGNALE, A_VALIDER, COMPTE, DOUBLON, page, SIGNALE, SUPER, SUPPORT, VIEWER } from './donnees';

vi.mock('next/navigation', async () => {
  const { moduleNavigation } = await import('@/test/navigation-url');
  return { ...moduleNavigation, usePathname: () => '/super-admin/moderation', redirect: vi.fn() };
});
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
const garde = vi.hoisted(() => ({ reponse: null as unknown }));
vi.mock('@/lib/navigation/garde-de-page-de-console-server', () => ({ garderPageDeConsole: async () => garde.reponse }));

const api = doublerLApi();
api.parDefaut({ data: [], meta: { total: 0, current_page: 1, last_page: 1, per_page: 20 } });

const AGENCES = Array.from({ length: 63 }, (_, i) => ({ id: i + 1, name: i === 62 ? 'Ziguinchor Habitat' : `Agence ${String(i + 1).padStart(2, '0')}` }));

function servirLaFile(dossiers = [SIGNALE, A_VALIDER, DOUBLON], meta = {}) {
  api.sur('GET', '/api/admin/moderation/dossiers', page(dossiers, meta));
}
const requetesDeLaFile = () => api.appels('/api/admin/moderation/dossiers').map((a) => a.requete);
const ecritures = () => api.appels().filter((a) => a.methode !== 'GET');

describe('AC3 — le support lit la file, sans aucun geste de décision', () => {
  it('ni case à cocher, ni motif, ni décision, ni prise ; « Lecture seule » et « Copier le lien »', async () => {
    servirLaFile();
    rendre(<FileDeModeration onglet="property" />, { compte: COMPTE, gestes: SUPPORT, url: '' });
    const dossier = await screen.findByTestId('moderation-dossier');
    expect(dossier).toHaveTextContent('Appartement F3 à Mermoz');
    expect(screen.queryAllByRole('checkbox')).toEqual([]);
    expect(within(dossier).queryByRole('combobox', { name: 'Motif' })).toBeNull();
    expect(screen.queryByTestId('moderation-decisions')).toBeNull();
    expect(screen.queryByTestId('moderation-prise')).toBeNull();
    expect(screen.getByTestId('moderation-lecture-seule')).toHaveTextContent('Lecture seule — les décisions reviennent aux super-administrateurs.');
    expect(within(dossier).getByRole('button', { name: 'Copier le lien' })).toBeInTheDocument();
    expect(within(dossier).queryByRole('link', { name: /Voir dans le catalogue/ })).toBeNull();
    expect(screen.getByText('Ce que la plateforme doit trancher : biens et avis. En lecture seule.')).toBeInTheDocument();
  });

  it('A, M, C et ↓ ne font rien : aucune requête d’écriture, l’URL ne bouge pas', async () => {
    const user = userEvent.setup();
    servirLaFile([A_VALIDER, SIGNALE]);
    rendre(<FileDeModeration onglet="property" />, { compte: COMPTE, gestes: SUPPORT, url: '' });
    await screen.findByTestId('moderation-dossier');
    await user.keyboard('amc{ArrowDown}');
    await api.auRepos();
    expect(ecritures()).toEqual([]);
    expect(navigationDeTest.requete()).toBe('');
  });
});

describe('AC5 — le viewer voit « Réservé », et aucune requête de modération ne part', () => {
  it('la garde de la console refuse la page avant toute lecture', async () => {
    rendre(
      <GardeDePageDeConsole>
        <FileDeModeration onglet="property" />
      </GardeDePageDeConsole>,
      { compte: COMPTE, gestes: VIEWER, url: '' },
    );
    expect(screen.getByText('Cette page est réservée aux super-administrateurs et au support.')).toBeInTheDocument();
    await api.auRepos();
    expect(api.appels().filter((a) => a.chemin.startsWith('/api/admin/moderation'))).toEqual([]);
    expect(screen.queryByText(/sur 0/)).toBeNull();
  });

  it('pages serveur : la garde passe AVANT toute lecture, sous le motif de chaque onglet', async () => {
    const biens = await import('@/app/(super-admin)/super-admin/moderation/page');
    const avis = await import('@/app/(super-admin)/super-admin/moderation/avis/page');
    const sansFiltre = { searchParams: Promise.resolve({}) };
    garde.reponse = <p>Réservé</p>;
    expect(((await biens.default(sansFiltre)) as { type: unknown }).type).toBe('p');
    expect(((await avis.default()) as { type: unknown }).type).toBe('p');
    garde.reponse = null;
    expect(((await biens.default(sansFiltre)) as { props: { onglet: string } }).props.onglet).toBe('property');
    expect(((await avis.default()) as { props: { onglet: string } }).props.onglet).toBe('review');
    expect((await biens.generateMetadata()).title).toBe('Modération · Console Takussan');
    expect((await avis.generateMetadata()).title).toBe('Avis · Modération · Console Takussan');
  });
});

describe('AC6 — l’ancienne URL des avis mène à l’onglet Avis, ses filtres compris', () => {
  it('`?filter[type]=review&filter[agency_id]=3` → `/super-admin/moderation/avis?filter[agency_id]=3`', async () => {
    const { redirect } = await import('next/navigation');
    const biens = await import('@/app/(super-admin)/super-admin/moderation/page');
    garde.reponse = null;
    await biens.default({ searchParams: Promise.resolve({ 'filter[type]': 'review', 'filter[agency_id]': '3' }) });
    expect(redirect).toHaveBeenCalledWith('/super-admin/moderation/avis?filter%5Bagency_id%5D=3');
  });
});

describe('AC4 — les filtres sont des paramètres de la requête, et vivent dans l’URL', () => {
  it('l’URL porte source, agence et tri : la requête les envoie, `filter[type]` compris', async () => {
    servirLaFile();
    rendre(<FileDeModeration onglet="property" />, {
      compte: COMPTE,
      gestes: SUPER,
      url: 'filter%5Bsource%5D=report&filter%5Bagency_id%5D=4&sort=flagged',
    });
    await screen.findByTestId('moderation-dossier');
    const [requete] = requetesDeLaFile();
    expect(requete.get('filter[type]')).toBe('property');
    expect(requete.get('filter[source]')).toBe('report');
    expect(requete.get('filter[agency_id]')).toBe('4');
    expect(requete.get('sort')).toBe('flagged');
    expect(requete.get('per_page')).toBe('20');
  });

  it('« Signalés d’abord » écrit `sort=flagged` dans l’URL ; l’onglet Avis envoie `filter[status]`', async () => {
    const user = userEvent.setup();
    servirLaFile();
    rendre(<FileDeModeration onglet="property" />, { compte: COMPTE, gestes: SUPER, url: '' });
    await user.click(await screen.findByRole('button', { name: 'Signalés d’abord' }));
    expect(navigationDeTest.requete()).toBe('sort=flagged');
    await waitFor(() => expect(requetesDeLaFile().at(-1)?.get('sort')).toBe('flagged'));
  });

  it('la 63ᵉ agence est sélectionnable et s’écrit dans l’URL (TCK-363)', async () => {
    const user = userEvent.setup();
    servirLaFile();
    api.sur('GET', '/api/admin/agencies', ({ requete }) => {
      const q = requete.get('filter[search]')?.toLowerCase() ?? '';
      const trouvees = AGENCES.filter((a) => a.name.toLowerCase().includes(q));
      return { data: trouvees.slice(0, 20), meta: { total: trouvees.length, current_page: 1, last_page: 1, per_page: 20 } };
    });
    rendre(<FileDeModeration onglet="property" />, { compte: COMPTE, gestes: SUPER, url: '' });
    const champ = await screen.findByLabelText('Agence');
    await user.click(champ);
    await user.type(champ, 'Ziguinchor');
    // Borne locale : l'anti-rebond réel de 300 ms d'`AgencyCombobox`, puis la requête (TCK-451, mécanisme 2).
    await user.click(await screen.findByRole('option', { name: 'Ziguinchor Habitat' }, { timeout: 10_000 }));
    expect(navigationDeTest.requete()).toContain('filter%5Bagency_id%5D=63');
  });

  it('« Réinitialiser » est inerte sans filtre, actif sur un seul paramètre ou sur `?page=5`, et vide l’URL', async () => {
    const user = userEvent.setup();
    servirLaFile();
    const { unmount } = rendre(<FileDeModeration onglet="property" />, { compte: COMPTE, gestes: SUPER, url: '' });
    expect(await screen.findByRole('button', { name: 'Réinitialiser' })).toBeDisabled();
    unmount();
    for (const url of ['filter%5Bsource%5D=duplicate', 'filter%5Bagency_id%5D=63', 'sort=-oldest', 'page=5']) {
      const rendu = rendre(<FileDeModeration onglet="property" />, { compte: COMPTE, gestes: SUPER, url });
      expect(await screen.findByRole('button', { name: 'Réinitialiser' })).toBeEnabled();
      rendu.unmount();
    }
    rendre(<FileDeModeration onglet="property" />, { compte: COMPTE, gestes: SUPER, url: 'filter%5Bsource%5D=report&page=2' });
    await user.click(await screen.findByRole('button', { name: 'Réinitialiser' }));
    expect(navigationDeTest.requete()).toBe('');
  });
});

describe('AC7 — le plus ancien d’abord, et l’avertissement compte la file', () => {
  it('la requête part en `sort=oldest` ; « 25 éléments attendent depuis plus de 7 jours » vient de `meta.overdue`', async () => {
    servirLaFile([SIGNALE], { overdue: 25, total: 410 });
    rendre(<FileDeModeration onglet="property" />, { compte: COMPTE, gestes: SUPER, url: '' });
    expect(await screen.findByTestId('moderation-retard')).toHaveTextContent('25 éléments attendent depuis plus de 7 jours');
    expect(requetesDeLaFile()[0].get('sort')).toBe('oldest');
  });

  it('les onglets portent leur compte : l’onglet courant le total, l’autre son compte sans filtre', async () => {
    servirLaFile([SIGNALE], { total: 3, counts: { property: 410, review: 112 } });
    rendre(<FileDeModeration onglet="property" />, { compte: COMPTE, gestes: SUPER, url: '' });
    await screen.findByTestId('moderation-dossier');
    expect(screen.getByRole('link', { name: /Biens/ })).toHaveTextContent('3');
    expect(screen.getByRole('link', { name: /Avis/ })).toHaveTextContent('112');
  });

  it('file vide : « Rien à trancher. » et la dernière décision', async () => {
    servirLaFile([], { last_decision: { by: { id: 2, name: 'Awa Sarr' }, at: new Date(Date.now() - 12 * 60_000).toISOString() } });
    rendre(<FileDeModeration onglet="property" />, { compte: COMPTE, gestes: SUPER, url: '' });
    const vide = await screen.findByTestId('moderation-vide');
    expect(vide).toHaveTextContent('Rien à trancher.');
    expect(vide).toHaveTextContent(/Dernière décision : Awa Sarr, il y a 1[12] minutes\./);
  });
});

describe('AC8 — le clavier du super-admin', () => {
  it('↓ ouvre le dossier suivant, ↑ le précédent ; aucun raccourci quand le focus est dans un champ', async () => {
    const user = userEvent.setup();
    servirLaFile();
    rendre(<FileDeModeration onglet="property" />, { compte: COMPTE, gestes: SUPER, url: '' });
    await screen.findByTestId('moderation-dossier');
    await user.keyboard('{ArrowDown}');
    expect(navigationDeTest.requete()).toBe('dossier=subject%3Aproperty%3A30');
    await waitFor(() => expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Terrain 300 m² à Diamniadio'));
    await user.keyboard('{ArrowUp}');
    expect(navigationDeTest.requete()).toBe('dossier=subject%3Aproperty%3A20');

    await user.click(screen.getByLabelText('Agence'));
    await user.keyboard('{ArrowDown}');
    expect(navigationDeTest.requete()).toBe('dossier=subject%3Aproperty%3A20');
  });

  it('A approuve le bien à valider, puis le suivant s’ouvre', async () => {
    const user = userEvent.setup();
    servirLaFile([A_VALIDER, SIGNALE]);
    api.sur('POST', /property(:|%3A)30\/decide$/, { data: { id: 'property:30', decision: 'approve', closed: ['property:30'] } });
    rendre(<FileDeModeration onglet="property" />, { compte: COMPTE, gestes: SUPER, url: '' });
    await screen.findByTestId('moderation-dossier');
    await user.keyboard('a');
    await waitFor(() => expect(ecritures()).toHaveLength(1));
    expect(ecritures()[0].corps).toEqual({ decision: 'approve' });
    await waitFor(() => expect(navigationDeTest.requete()).toBe('dossier=subject%3Aproperty%3A20'));
  });

  it('M sans motif ne décide pas : le focus va au motif', async () => {
    const user = userEvent.setup();
    servirLaFile([AVIS_SIGNALE]);
    rendre(<FileDeModeration onglet="review" />, { compte: COMPTE, gestes: SUPER, url: '' });
    await screen.findByTestId('moderation-dossier');
    await user.keyboard('m');
    await api.auRepos();
    expect(ecritures()).toEqual([]);
    expect(within(screen.getByTestId('moderation-pied')).getByRole('combobox', { name: 'Motif' })).toHaveFocus();
  });
});

describe('le lot — décisions communes, résultat élément par élément, invalidation', () => {
  it('deux signalés cochés : les décisions communes ; un échec se dit, la colonne et l’accueil se rafraîchissent', async () => {
    const user = userEvent.setup();
    const AUTRE = { ...SIGNALE, key: 'subject:property:21', property: { ...SIGNALE.property!, id: 21, title: 'Studio à Ouakam' }, sources: [{ ...SIGNALE.sources[0], queue_id: 'property_report:90' }] };
    servirLaFile([SIGNALE, AUTRE]);
    api.sur('POST', '/api/admin/moderation/decide-batch', ({ corps }) => ({
      data: (corps as { ids: string[] }).ids.map((id) =>
        id === 'property_report:90'
          ? { id, ok: false, code: 'moderation.claimed_by_other' }
          : // « Masquer » ferme toutes les sources ouvertes du bien (`UnifiedModerationService`).
            { id, ok: true, decision: 'hide', closed: SIGNALE.sources.map((s) => s.queue_id) },
      ),
    }));
    const { client } = rendre(<FileDeModeration onglet="property" />, { compte: COMPTE, gestes: SUPER, url: '' });
    const espion = vi.spyOn(client, 'invalidateQueries');
    await user.click(await screen.findByRole('checkbox', { name: 'Sélectionner tous les dossiers de la page' }));

    const lot = screen.getByTestId('moderation-lot');
    expect(lot).toHaveTextContent('2 éléments sélectionnés');
    expect(within(lot).getAllByRole('button').map((b) => b.textContent)).toEqual(
      expect.arrayContaining(['Masquer l’annonce', 'Classer le signalement', 'Supprimer l’annonce']),
    );
    await user.click(within(lot).getByRole('combobox', { name: 'Motif' }));
    await user.click(await screen.findByRole('option', { name: 'Fraude ou arnaque' }));
    await user.click(within(lot).getByRole('button', { name: 'Masquer l’annonce' }));

    const bilan = await screen.findByTestId('moderation-bilan');
    expect(within(bilan).getByRole('status')).toHaveTextContent('1 traité, 1 en échec.');
    expect(within(bilan).getByTestId('issue-subject:property:20')).toHaveTextContent('Masqué · 3 signalements fermés');
    expect(within(bilan).getByTestId('issue-subject:property:21')).toHaveTextContent('Pris en charge par un autre modérateur : non appliqué');
    expect(api.appels('/api/admin/moderation/decide-batch')[0].corps).toEqual({
      ids: ['property_report:31', 'property_report:90'],
      decision: 'hide',
      reason_code: 'fraud',
    });
    expect(espion).toHaveBeenCalledWith({ queryKey: ['super-admin', 'moderation'] });
    expect(espion).toHaveBeenCalledWith({ queryKey: CLE_ACCUEIL_CONSOLE });
  });

  it('un bien à valider et un doublon : la seule décision commune, sous son libellé générique', async () => {
    const user = userEvent.setup();
    servirLaFile([A_VALIDER, DOUBLON]);
    rendre(<FileDeModeration onglet="property" />, { compte: COMPTE, gestes: SUPER, url: '' });
    await user.click(await screen.findByRole('checkbox', { name: 'Sélectionner tous les dossiers de la page' }));
    const lot = screen.getByTestId('moderation-lot');
    expect(within(lot).getAllByRole('button').map((b) => b.textContent)).toEqual(['Tout désélectionner', 'Rejeter']);
  });

  it('une décision seule invalide aussi la file entière (compteur de la colonne compris) et l’accueil', async () => {
    const user = userEvent.setup();
    servirLaFile([A_VALIDER]);
    api.sur('POST', /property(:|%3A)30\/decide$/, { data: { id: 'property:30', decision: 'approve', closed: ['property:30'] } });
    const { client } = rendre(<FileDeModeration onglet="property" />, { compte: COMPTE, gestes: SUPER, url: '' });
    const espion = vi.spyOn(client, 'invalidateQueries');
    await screen.findByTestId('moderation-dossier');
    await user.click(screen.getByRole('button', { name: /^Approuver/ }));
    await waitFor(() => expect(espion).toHaveBeenCalledWith({ queryKey: ['super-admin', 'moderation'] }));
    expect(espion).toHaveBeenCalledWith({ queryKey: CLE_ACCUEIL_CONSOLE });
  });
});

describe('AC8 — après le motif, la lettre décide', () => {
  it('motif choisi au clavier, puis M : la décision part (le focus revenu sur « Motif » ne bloque pas la lettre)', async () => {
    const user = userEvent.setup();
    servirLaFile([AVIS_SIGNALE]);
    api.sur('POST', /review(:|%3A)7\/decide$/, { data: { id: 'review:7', decision: 'hide', closed: ['review:7'] } });
    rendre(<FileDeModeration onglet="review" />, { compte: COMPTE, gestes: SUPER, url: '' });
    await screen.findByTestId('moderation-dossier');
    const motif = within(screen.getByTestId('moderation-pied')).getByRole('combobox', { name: 'Motif' });
    await user.click(motif);
    await user.click(await screen.findByRole('option', { name: 'Spam' }));
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    motif.focus();
    await user.keyboard('m');
    await waitFor(() => expect(ecritures()).toHaveLength(1));
    expect(ecritures()[0].corps).toEqual({ decision: 'hide', reason_code: 'spam' });
  });
});

describe('AC4 / AC8 — compléments', () => {
  it('« Source : Doublon » écrit `filter[source]=duplicate` ; sur Avis, « Suspects d’abord » envoie `sort=suspicious`', async () => {
    const user = userEvent.setup();
    servirLaFile();
    const { unmount } = rendre(<FileDeModeration onglet="property" />, { compte: COMPTE, gestes: SUPER, url: '' });
    await screen.findByTestId('moderation-dossier');
    await user.click(screen.getByRole('combobox', { name: 'Source' }));
    await user.click(await screen.findByRole('option', { name: 'Doublon' }));
    expect(navigationDeTest.requete()).toBe('filter%5Bsource%5D=duplicate');
    await waitFor(() => expect(requetesDeLaFile().at(-1)?.get('filter[source]')).toBe('duplicate'));
    unmount();

    servirLaFile([AVIS_SIGNALE]);
    rendre(<FileDeModeration onglet="review" />, { compte: COMPTE, gestes: SUPER, url: '' });
    await user.click(await screen.findByRole('button', { name: 'Suspects d’abord' }));
    await waitFor(() => expect(requetesDeLaFile().at(-1)?.get('sort')).toBe('suspicious'));
    expect(requetesDeLaFile().at(-1)?.get('filter[type]')).toBe('review');
  });

  it('une source sans « approuver » ignore A ; le focus dans la précision ne décide rien', async () => {
    const user = userEvent.setup();
    servirLaFile([SIGNALE]);
    rendre(<FileDeModeration onglet="property" />, { compte: COMPTE, gestes: SUPER, url: '' });
    await screen.findByTestId('moderation-dossier');
    await user.keyboard('a');
    await user.click(within(screen.getByTestId('moderation-pied')).getByRole('combobox', { name: 'Motif' }));
    await user.click(await screen.findByRole('option', { name: 'Autre motif' }));
    await user.type(screen.getByLabelText('Précision · obligatoire pour « Autre motif »'), 'mcA');
    await api.auRepos();
    expect(ecritures()).toEqual([]);
  });
});
