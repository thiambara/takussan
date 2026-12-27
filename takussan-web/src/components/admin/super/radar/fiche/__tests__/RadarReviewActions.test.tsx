import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { doublerLApi } from '@/test/api-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import type { RadarListingDetail } from '@/types/radar';
import { ANNONCE, BIEN_PRIVE, BIEN_PUBLIC, cheminFiche, ecritures, enSuite, fiche, LISTE, rendreFiche, reponseMatches, type OptionsDeFiche } from './support';

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/radar/1',
}));

Element.prototype.scrollIntoView = vi.fn();

const TITRE_DOUBLON = 'Marquer comme doublon';

const api = doublerLApi();
const FICHE = cheminFiche(42);
const VALIDER = cheminFiche(42, '/review');
const DOUBLON = cheminFiche(42, '/duplicate');
const ECARTER = cheminFiche(42, '/discard');
// Les gestes par défaut, au niveau du module : une déclaration d'un test les recouvre.
api.sur('PATCH', FICHE, { data: fiche() });
api.sur('POST', VALIDER, { data: fiche({ stage: 'reviewed' }) });
api.sur('POST', DOUBLON, { data: fiche({ stage: 'duplicate' }) });
api.sur('POST', ECARTER, { data: fiche({ stage: 'discarded' }) });

const push = navigationDeTest.push;
const monter = (detail: RadarListingDetail, options: OptionsDeFiche = {}) => rendreFiche(api, detail, options);
/** Les envois d'un geste (méthode et chemin exacts). */
const envois = (methode: string, chemin: string) => api.appels(chemin).filter((a) => a.methode === methode);
/** Les lectures de la liste qui cherchent une annonce (`filter[search]`), hors lecture de la suivante. */
const recherchesDAnnonces = () => api.appels(LISTE).filter((a) => a.methode === 'GET' && a.requete.has('filter[search]'));
/** Les lectures de la suivante (`fields[radar_listings]=id`). */
const lecturesDeLaSuivante = () => api.appels(LISTE).filter((a) => a.requete.get('fields[radar_listings]') === 'id');

beforeEach(() => {
  vi.mocked(Element.prototype.scrollIntoView).mockClear();
  navigationDeTest.reinitialiser();
});

const NON_VERIFIES = 'Les doublons de l’annonce n° 42 n’ont pas pu être vérifiés.';
const CTRL_ENTREE = '{Control>}{Enter}{/Control}';

describe('les trois gestes de la fiche (TCK-2387)', () => {
  describe('valider', () => {
    it('Ctrl+Entrée depuis un champ envoie la correction en attente PUIS la validation, et ouvre la fiche suivante', async () => {
      const { user } = await monter(fiche());
      const prix = screen.getByLabelText('Prix (XOF)');
      await user.type(prix, '0');
      await user.keyboard(CTRL_ENTREE);

      await waitFor(() => expect(push).toHaveBeenCalledWith('/super-admin/radar/99', undefined));
      expect(envois('PATCH', FICHE).map((a) => a.corps)).toEqual([{ price: 3500000 }]);
      // La correction PUIS la validation : l'ordre du journal est celui du fil.
      expect(ecritures(api)).toEqual([`PATCH ${FICHE}`, `POST ${VALIDER}`]);
      // La suivante : deux lignes de la file `extracted` (la 42 en tête, que le client écarte) — d'où la 99.
      expect(lecturesDeLaSuivante().map((a) => [a.requete.get('filter[stage]'), a.requete.get('per_page')])).toEqual([['extracted', '2']]);
    });

    it('sans correction, aucun PATCH ne part ; sans fiche suivante, retour à la liste', async () => {
      const { user, serveur } = await monter(fiche());
      serveur.suivante = null;
      await user.keyboard(CTRL_ENTREE);

      await waitFor(() => expect(push).toHaveBeenCalledWith('/super-admin/radar', undefined));
      await api.auRepos();
      expect(ecritures(api)).toEqual([`POST ${VALIDER}`]);
    });

    it('un PATCH refusé arrête le geste : la validation ne part pas, la correction reste', async () => {
      api.refuser('PATCH', FICHE, 409, { code: 'radar.listing.stage_conflict', message: 'x' });
      const { user } = await monter(fiche());
      await user.type(screen.getByLabelText('Prix (XOF)'), '0');
      await user.keyboard(CTRL_ENTREE);

      expect(await screen.findByText('Cette fiche a changé d’étape entre-temps ; rechargez-la.')).toBeInTheDocument();
      await api.auRepos();
      expect(envois('POST', VALIDER)).toEqual([]);
      expect(push).not.toHaveBeenCalled();
      expect(screen.getByLabelText('Prix (XOF)')).toHaveValue('3500000');
    });

    it('le 422 « incomplet » nomme les champs manquants et met le focus sur le premier', async () => {
      api.refuser('POST', VALIDER, 422, { code: 'radar.review.incomplete', message: 'prose', params: { fields: ['neighborhood_id'] } });
      const { user } = await monter(fiche());
      await user.click(screen.getByRole('button', { name: /^Valider/ }));

      expect(await screen.findByText('Champs à compléter : Quartier.')).toBeInTheDocument();
      const zone = document.querySelector('[data-champ="neighborhood"]');
      expect(zone).not.toBeNull();
      await waitFor(() => expect(zone).toContainElement(document.activeElement as HTMLElement));
      expect(push).not.toHaveBeenCalled();
    });
  });

  describe('raccourcis D et E', () => {
    it('D et E ne partent pas depuis un champ, une zone de texte ou une liste déroulante', async () => {
      const { user } = await monter(fiche());

      await user.click(screen.getByLabelText('Titre'));
      await user.keyboard('de');
      expect(screen.getByLabelText('Titre')).toHaveValue('Appartement F3de');

      await user.click(screen.getByLabelText('Description'));
      await user.keyboard('de');
      expect(screen.getByLabelText('Description')).toHaveValue('de');

      screen.getByLabelText('Ville du référentiel').focus();
      await user.keyboard('d');
      await user.keyboard('e');

      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('D sur la page ouvre le dialogue de doublon, E celui de l\'écart', async () => {
      const { user } = await monter(fiche());

      await user.keyboard('d');
      const doublon = await screen.findByRole('dialog');
      expect(within(doublon).getByRole('heading', { name: TITRE_DOUBLON })).toBeInTheDocument();
      await user.click(within(doublon).getByRole('button', { name: 'Annuler' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

      await user.keyboard('e');
      const ecart = await screen.findByRole('dialog');
      expect(within(ecart).getByRole('heading', { name: 'Écarter l’annonce' })).toBeInTheDocument();
    });

    it('un dialogue ouvert garde les raccourcis : ni D, ni E, ni Ctrl+Entrée ne touchent la fiche derrière', async () => {
      const { user } = await monter(fiche());
      await user.keyboard('e');
      const ecart = await screen.findByRole('dialog');

      await user.keyboard('d');
      await user.keyboard(CTRL_ENTREE);

      expect(screen.getAllByRole('dialog')).toHaveLength(1);
      expect(within(ecart).getByRole('heading', { name: 'Écarter l’annonce' })).toBeInTheDocument();
      await api.auRepos();
      expect(envois('POST', VALIDER)).toEqual([]);
    });

    it('un dialogue modal garde les raccourcis même quand le focus n\'y est pas (encore) : la touche part du corps de la page', async () => {
      const { user } = await monter(fiche());
      await user.keyboard('e');
      await screen.findByRole('dialog');
      (document.activeElement as HTMLElement).blur();
      expect(document.activeElement).toBe(document.body);

      await user.keyboard('d');
      expect(screen.queryByRole('heading', { name: TITRE_DOUBLON })).toBeNull();
      expect(screen.getAllByRole('dialog')).toHaveLength(1);
    });

    it('les boutons portent leur raccourci, affiché et déclaré', async () => {
      await monter(fiche());

      expect(screen.getByRole('button', { name: /^Valider/ })).toHaveAttribute('aria-keyshortcuts', 'Control+Enter Meta+Enter');
      expect(screen.getByRole('button', { name: /^Doublon/ })).toHaveAttribute('aria-keyshortcuts', 'D');
      expect(screen.getByRole('button', { name: /^Écarter/ })).toHaveAttribute('aria-keyshortcuts', 'E');
      expect(within(screen.getByTestId('radar-gestes')).getAllByText(/^(D|E|⌘\/Ctrl \+ Entrée)$/)).toHaveLength(3);
    });
  });

  describe('doublon', () => {
    // TCK-3066 — plus d'identifiant à saisir : la cible se cherche par titre ou numéro.
    it('recherche d\'une annonce par son numéro : `{of_listing_id}` part seul, puis la suivante s\'ouvre', async () => {
      const { user, serveur } = await monter(fiche());
      serveur.annonces = [{ id: 17, title: 'Villa Ngor' }, { id: 42, title: 'elle-même' }];
      await user.keyboard('d');
      const dialogue = await screen.findByRole('dialog');
      expect(dialogue).toHaveTextContent('« Appartement F3 » est-il le doublon');

      await user.click(within(dialogue).getByRole('radio', { name: 'Une autre annonce ou un autre bien' }));
      await user.type(within(dialogue).getByRole('searchbox'), '17');
      const trouvee = await within(dialogue).findByRole('radio', { name: 'Annonce n° 17 · Villa Ngor' });
      // L'annonce elle-même n'est jamais proposée.
      expect(within(dialogue).queryByRole('radio', { name: /Annonce n° 42/ })).toBeNull();
      expect(recherchesDAnnonces().at(-1)?.requete.get('filter[search]')).toBe('17');
      await user.click(trouvee);
      await user.click(within(dialogue).getByRole('button', { name: TITRE_DOUBLON }));

      await waitFor(() => expect(push).toHaveBeenCalledWith('/super-admin/radar/99', undefined));
      expect(envois('POST', DOUBLON).map((a) => a.corps)).toEqual([{ of_listing_id: 17 }]);
    });

    it('recherche d\'un bien du catalogue par sa référence : `{of_property_id}`', async () => {
      const { user, serveur } = await monter(fiche());
      serveur.recherche = [
        { type: 'property', id: 7, label: 'Villa aux Almadies', sublabel: 'PR-00123', agency: null, url: '/x' },
        { type: 'user', id: 8, label: 'Un compte', sublabel: null, agency: null, url: '/y' },
      ] as typeof serveur.recherche;
      await user.keyboard('d');
      const dialogue = await screen.findByRole('dialog');

      await user.click(within(dialogue).getByRole('radio', { name: 'Une autre annonce ou un autre bien' }));
      await user.type(within(dialogue).getByRole('searchbox'), 'PR-00123');
      await user.click(await within(dialogue).findByRole('radio', { name: 'Bien · Villa aux Almadies (PR-00123)' }));
      expect(within(dialogue).queryByRole('radio', { name: /Un compte/ })).toBeNull();
      await user.click(within(dialogue).getByRole('button', { name: TITRE_DOUBLON }));

      await waitFor(() => expect(envois('POST', DOUBLON)).toHaveLength(1));
      expect(envois('POST', DOUBLON)[0]!.corps).toEqual({ of_property_id: 7 });
      expect(api.appels('/api/admin/search').at(-1)?.requete.get('q')).toBe('PR-00123');
    });

    it('depuis un rapprochement : la cible vient du rapprochement, une seule clé part', async () => {
      const { user } = await monter(fiche(), { matches: reponseMatches([BIEN_PUBLIC, ANNONCE]) });
      const carte = await screen.findByTestId('radar-match-property-7');
      await user.click(within(carte).getByRole('button', { name: 'Doublon de celui-ci' }));
      const dialogue = await screen.findByRole('dialog');
      await user.click(within(dialogue).getByRole('button', { name: TITRE_DOUBLON }));

      await waitFor(() => expect(envois('POST', DOUBLON)).toHaveLength(1));
      // `toEqual` sur le corps décodé : une seule clé part, aucune autre (pas même `of_listing_id: null`).
      expect(envois('POST', DOUBLON)[0]!.corps).toEqual({ of_property_id: 7 });
      expect(Object.keys(envois('POST', DOUBLON)[0]!.corps as object)).toHaveLength(1);
    });

    it('une chaîne de doublons (422) s\'affiche par son libellé dans le dialogue, sans navigation', async () => {
      api.refuser('POST', DOUBLON, 422, { code: 'radar.duplicate.chain', message: 'prose' });
      const { user, serveur } = await monter(fiche());
      await user.keyboard('d');
      const dialogue = await screen.findByRole('dialog');
      serveur.annonces = [{ id: 17, title: 'Villa Ngor' }];
      await user.click(within(dialogue).getByRole('radio', { name: 'Une autre annonce ou un autre bien' }));
      await user.type(within(dialogue).getByRole('searchbox'), '17');
      await user.click(await within(dialogue).findByRole('radio', { name: 'Annonce n° 17 · Villa Ngor' }));
      await user.click(within(dialogue).getByRole('button', { name: TITRE_DOUBLON }));

      expect(await within(dialogue).findByText(/déjà un doublon, ou pointe déjà vers celle-ci/)).toBeInTheDocument();
      await api.auRepos();
      expect(push).not.toHaveBeenCalled();
    });
  });

  describe('écarter', () => {
    it('envoie `{reason}` du motif choisi, après les corrections en attente', async () => {
      const { user } = await monter(fiche());
      await user.type(screen.getByLabelText('Prix (XOF)'), '0');
      await user.keyboard('{Escape}');
      screen.getByLabelText('Prix (XOF)').blur();
      await user.keyboard('e');
      const dialogue = await screen.findByRole('dialog');

      const confirmer = within(dialogue).getByRole('button', { name: 'Écarter' });
      expect(confirmer).toBeDisabled();
      const motif = within(dialogue).getAllByRole('radio')[0];
      await user.click(motif);
      await user.click(confirmer);

      await waitFor(() => expect(push).toHaveBeenCalledWith('/super-admin/radar/99', undefined));
      // La correction en attente PUIS l'écart, chacun une fois, sur la fiche 42.
      expect(ecritures(api)).toEqual([`PATCH ${FICHE}`, `POST ${ECARTER}`]);
      const { reason } = envois('POST', ECARTER)[0]!.corps as { reason: unknown };
      expect(typeof reason).toBe('string');
    });
  });

  describe('selon l\'étape', () => {
    it('une fiche déjà validée ne se valide plus, mais se ferme encore', async () => {
      const { user } = await monter(fiche({ stage: 'reviewed' }));

      expect(screen.getByRole('button', { name: /^Valider/ })).toBeDisabled();
      expect(screen.getByRole('button', { name: /^Doublon/ })).toBeEnabled();
      await user.keyboard(CTRL_ENTREE);
      await api.auRepos();
      expect(envois('POST', VALIDER)).toEqual([]);
      await user.keyboard('d');
      expect(await screen.findByRole('dialog')).toBeInTheDocument();
    });

    it('`do_not_contact` : aucun geste, ni bouton ni raccourci', async () => {
      const { user } = await monter(fiche({ stage: 'do_not_contact' }));

      expect(screen.getByRole('button', { name: /^Valider/ })).toBeDisabled();
      expect(screen.getByRole('button', { name: /^Doublon/ })).toBeDisabled();
      expect(screen.getByRole('button', { name: /^Écarter/ })).toBeDisabled();
      await user.keyboard('d');
      await user.keyboard('e');
      await user.keyboard(CTRL_ENTREE);
      expect(screen.queryByRole('dialog')).toBeNull();
      await api.auRepos();
      expect(ecritures(api)).toEqual([]);
    });
  });
});

describe('revue de la Task 8 (TCK-2387)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelectorAll('[data-test-chat]').forEach((n) => n.remove());
  });

  describe('valider relit les rapprochements', () => {
    it('une correction qui fait apparaître un rapprochement fort arrête la validation : l\'alerte s\'affiche, le geste suivant valide', async () => {
      const { user } = await monter(fiche(), { matches: enSuite(reponseMatches([]), reponseMatches([BIEN_PRIVE])) });
      await user.type(screen.getByLabelText('Prix (XOF)'), '0');
      await user.keyboard(CTRL_ENTREE);

      expect(await screen.findByTestId('radar-geste-avertissement')).toHaveTextContent('De nouveaux rapprochements sont apparus');
      await api.auRepos();
      expect(ecritures(api)).toEqual([`PATCH ${FICHE}`]);
      expect(push).not.toHaveBeenCalled();
      expect(await screen.findByTestId('radar-match-property-8')).toBeInTheDocument();
      expect(screen.getAllByRole('alert').length).toBeGreaterThan(0);

      await user.keyboard(CTRL_ENTREE);
      await waitFor(() => expect(push).toHaveBeenCalledWith('/super-admin/radar/99', undefined));
      expect(envois('POST', VALIDER)).toHaveLength(1);
    });

    it('un rapprochement que l\'opérateur avait déjà sous les yeux ne retient pas la validation', async () => {
      const { user } = await monter(fiche(), { matches: reponseMatches([BIEN_PRIVE]) });
      await screen.findByTestId('radar-match-property-8');
      await user.keyboard(CTRL_ENTREE);

      await waitFor(() => expect(envois('POST', VALIDER)).toHaveLength(1));
      expect(screen.queryByTestId('radar-geste-avertissement')).toBeNull();
    });

    it('un rapprochement faible qui apparaît ne retient rien', async () => {
      const { user } = await monter(fiche(), { matches: enSuite(reponseMatches([]), reponseMatches([ANNONCE])) });
      await user.type(screen.getByLabelText('Prix (XOF)'), '0');
      await user.keyboard(CTRL_ENTREE);

      await waitFor(() => expect(envois('POST', VALIDER)).toHaveLength(1));
    });

    it('rapprochements illisibles au moment de valider : la validation part, et un avis le dit', async () => {
      const { user } = await monter(fiche(), {
        matches: enSuite(reponseMatches([]), new ApiError(500, { message: 'panne' })),
      });
      await user.type(screen.getByLabelText('Prix (XOF)'), '0');
      await user.keyboard(CTRL_ENTREE);

      await waitFor(() => expect(envois('POST', VALIDER)).toHaveLength(1));
      // TCK-3387 (P285.07) — la fiche suivante s'ouvre aussitôt : l'avis nomme l'annonce validée et y ramène.
      await waitFor(() => expect(push).toHaveBeenCalledWith('/super-admin/radar/99', undefined));
      expect((await screen.findAllByText(NON_VERIFIES)).length).toBeGreaterThan(0);
      expect(screen.getByRole('link', { name: 'Ouvrir la fiche Radar' })).toHaveAttribute('href', '/super-admin/radar/42');
    });

    it('TCK-3387 — rapprochements relus : aucun avis', async () => {
      const { user } = await monter(fiche());
      await user.keyboard(CTRL_ENTREE);
      await waitFor(() => expect(push).toHaveBeenCalledWith('/super-admin/radar/99', undefined));
      await api.auRepos();
      expect(screen.queryByText(NON_VERIFIES)).toBeNull();
    });

    it('TCK-3387 — rapprochements illisibles et validation refusée : le refus seul se dit', async () => {
      api.refuser('POST', VALIDER, 409, { code: 'radar.listing.stage_conflict', message: 'x' });
      const { user } = await monter(fiche(), { matches: enSuite(reponseMatches([]), new ApiError(500, { message: 'panne' })) });
      await user.keyboard(CTRL_ENTREE);
      expect(await screen.findByText('Cette fiche a changé d’étape entre-temps ; rechargez-la.')).toBeInTheDocument();
      expect(screen.queryByText(NON_VERIFIES)).toBeNull();
    });
  });

  describe('dialogue non modal', () => {
    const poserUnWidget = () => {
      const widget = document.createElement('div');
      widget.setAttribute('role', 'dialog');
      widget.setAttribute('aria-label', 'discussion');
      widget.setAttribute('tabindex', '0');
      widget.setAttribute('data-test-chat', '');
      document.body.appendChild(widget);
      return widget;
    };

    it('un `role="dialog"` non modal posé sur la page ne coupe pas les raccourcis', async () => {
      poserUnWidget();
      const { user } = await monter(fiche());

      await user.keyboard('d');
      expect(await screen.findByRole('heading', { name: TITRE_DOUBLON })).toBeInTheDocument();
    });

    it('mais une touche partie de l\'intérieur d\'un dialogue lui appartient', async () => {
      const widget = poserUnWidget();
      const { user } = await monter(fiche());

      widget.focus();
      await user.keyboard('d');
      await user.keyboard('e');
      expect(screen.queryByRole('heading', { name: TITRE_DOUBLON })).toBeNull();
      expect(screen.queryByRole('heading', { name: 'Écarter l’annonce' })).toBeNull();
    });
  });

  describe('un seul envoi', () => {
    it('deux ⌘/Ctrl+Entrée coup sur coup n\'envoient qu\'une validation', async () => {
      let liberer: (valeur: { data: ReturnType<typeof fiche> }) => void = () => undefined;
      api.sur('POST', VALIDER, () => new Promise<{ data: ReturnType<typeof fiche> }>((resolve) => { liberer = resolve; }));
      const { user } = await monter(fiche());

      // Dans le même tick : aucun rendu ne sépare les deux, seul un drapeau hors état les distingue.
      fireEvent.keyDown(document.body, { key: 'Enter', ctrlKey: true });
      fireEvent.keyDown(document.body, { key: 'Enter', ctrlKey: true });
      await waitFor(() => expect(envois('POST', VALIDER)).toHaveLength(1));
      await user.keyboard(CTRL_ENTREE);
      expect(envois('POST', VALIDER)).toHaveLength(1);

      liberer({ data: fiche({ stage: 'reviewed' }) });
      await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    });

    it('une touche maintenue (keydown répété) n\'envoie rien de plus', async () => {
      await monter(fiche());

      fireEvent.keyDown(document.body, { key: 'Enter', ctrlKey: true, repeat: true });
      await new Promise((resolve) => setTimeout(resolve, 20));
      await api.auRepos();
      expect(envois('POST', VALIDER)).toEqual([]);

      fireEvent.keyDown(document.body, { key: 'Enter', ctrlKey: true });
      await waitFor(() => expect(envois('POST', VALIDER)).toHaveLength(1));
    });
  });

  it('l\'échec de l\'enregistrement d\'une correction s\'affiche DANS le dialogue du geste', async () => {
    api.refuser('PATCH', FICHE, 409, { code: 'radar.listing.stage_conflict', message: 'x' });
    const { user } = await monter(fiche());
    await user.type(screen.getByLabelText('Prix (XOF)'), '0');
    screen.getByLabelText('Prix (XOF)').blur();
    await user.keyboard('e');
    const dialogue = await screen.findByRole('dialog');
    await user.click(within(dialogue).getAllByRole('radio')[0]);
    await user.click(within(dialogue).getByRole('button', { name: 'Écarter' }));

    expect(await within(dialogue).findByText('Cette fiche a changé d’étape entre-temps ; rechargez-la.')).toBeInTheDocument();
    await api.auRepos();
    expect(envois('POST', ECARTER)).toEqual([]);
  });

  it('un 422 « incomplet » : le focus gagne le champ, la source montre son passage, et seule la source défile', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockReturnValue(400);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(20);
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(100);
    api.refuser('POST', VALIDER, 422, { code: 'radar.review.incomplete', message: 'prose', params: { fields: ['neighborhood_id'] } });
    const { user } = await monter(fiche());
    await user.click(screen.getByRole('button', { name: /^Valider/ }));

    const zone = document.querySelector('[data-champ="neighborhood"]');
    await waitFor(() => expect(zone).toContainElement(document.activeElement as HTMLElement));
    // Le focus a déclenché `onFocus` : le passage cité est entouré dans la source, qui seule défile.
    await waitFor(() => expect(document.querySelector('mark')?.textContent).toBe('aux Almadies'));
    expect(screen.getByTestId('radar-source-text').scrollTop).toBe(320);
    expect(scrollTo).not.toHaveBeenCalled();
    // Le seul `scrollIntoView` est celui du champ ramené à l'écran : jamais la source, jamais le passage.
    const cibles = vi.mocked(Element.prototype.scrollIntoView).mock.contexts as Element[];
    expect(cibles.length).toBeGreaterThan(0);
    for (const cible of cibles) expect(zone).toContainElement(cible as HTMLElement);
  });
});

