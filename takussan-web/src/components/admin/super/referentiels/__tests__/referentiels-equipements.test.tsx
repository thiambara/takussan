/**
 * TCK-3057 (audit 11 § 4, décision 5a) — Référentiels › Équipements et tags : le sous-filtre Équipements / Étiquettes
 * des agences (aucune étiquette par défaut), la colonne « Annonces », et des actions rendues SEULEMENT si l'API les dit
 * possibles (`mergeable`, `deletable`, TCK-3056) et sous le geste du `super_admin`.
 *
 * Remplace `components/admin-tags/__tests__/TagsManager.test.tsx` (TCK-066, TCK-292, TCK-633, TCK-1725) ; ses cas :
 *  · « renders the initial tags in the table » → « la vue par défaut… »
 *  · « filters by type via the tabs » → « le sous-filtre Étiquette… »
 *  · « TCK-633 — Caractéristiques n'est plus un type » → « la création ne propose pas « Caractéristiques » »
 *  · « surfaces a 409 from delete » → « une suppression refusée en 409… »
 *  · « opens the create dialog and calls createConsoleTagAction » → « Nouvel équipement… »
 *  · « rend les libellés FRANÇAIS de validation » → idem
 *  · « TCK-1725 — l'icône se choisit dans la liste » → idem.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TagsManager } from '@/components/admin-tags/TagsManager';
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import type { EquipementDeConsole } from '@/lib/queries/referentiels-serveur';
import { attendAucuneCleBrute } from '@/test/cles-brutes';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

const actions = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn(), remove: vi.fn(), fetch: vi.fn() }));
// Les actions serveur (jeton de l'opérateur) : leur réseau est éprouvé par `console.jeton-operateur.test.ts`.
vi.mock('@/app/actions/console', () => ({
  createConsoleTagAction: actions.create,
  updateConsoleTagAction: actions.update,
  deleteConsoleTagAction: actions.remove,
  fetchConsoleTagsAction: actions.fetch,
}));

const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };
const VIEWER: PlatformAbilities = { level: 'viewer', abilities: ['platform.console.access', 'platform.agencies.view'] };
const COMPTE = { utilisateur: { id: 1, roles: ['super_admin'] } };

function equipement(id: number, name: string, attributs: Partial<EquipementDeConsole> = {}): EquipementDeConsole {
  return {
    id, name, slug: name.toLowerCase(), type: 'amenity', icon: null, color: null, status: 'approved', properties_count: 0, clients_count: null,
    in_catalog: false, mergeable: true, deletable: true, ...attributs,
  };
}

// Du catalogue : ni fusion (`tags.catalog_merge_forbidden`), ni suppression (214 annonces).
const CLIMATISATION = equipement(1, 'Climatisation', { properties_count: 214, in_catalog: true, mergeable: false, deletable: false });
// Un doublon utilisé : fusionnable, pas supprimable.
const CLIM = equipement(2, 'Clim', { properties_count: 3, deletable: false });
const PISCINE = equipement(3, 'Piscine', { properties_count: 0 });
const PROPOSE = equipement(4, 'Jacuzzi', { status: 'pending' });
const VIP = equipement(5, 'Client VIP', { type: 'crm', clients_count: 12, mergeable: false, deletable: false });
const A_RAPPELER = equipement(6, 'À rappeler', { type: 'crm', clients_count: 0, mergeable: false, deletable: true });
const TOUS = [CLIMATISATION, CLIM, PISCINE, PROPOSE, VIP, A_RAPPELER];

const api = doublerLApi();
api.sur('POST', '/api/admin/tags/2/merge', { data: {} });

beforeEach(() => {
  for (const f of Object.values(actions)) f.mockReset();
  actions.fetch.mockResolvedValue({ ok: true, data: { data: TOUS.filter((e) => e.id !== 2), meta: { total: 5 } } });
});

function monter(gestes: PlatformAbilities = SUPER) {
  return rendre(<TagsManager initialTags={TOUS} />, { compte: COMPTE, gestes });
}
const ligne = (e: EquipementDeConsole) => screen.getByTestId(`equipement-${e.id}`);

describe('Équipements et tags — la liste', () => {
  it('la vue par défaut : les équipements en usage, aucune étiquette, aucune proposition ; nom, type, annonces (AC3)', () => {
    monter();

    expect(screen.getByRole('tab', { name: /Équipements/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /Équipements/ })).toHaveTextContent('3');
    expect(within(ligne(CLIMATISATION)).getByText('214')).toBeInTheDocument();
    expect(within(ligne(CLIMATISATION)).getByText('Équipement')).toBeInTheDocument();
    expect(screen.queryByText('Client VIP')).toBeNull();
    expect(screen.queryByText('Jacuzzi')).toBeNull();
    // Plus de « Slug » ni de « Couleur (hex) » affichés.
    expect(screen.queryByText('Slug')).toBeNull();
    expect(screen.queryByText('climatisation')).toBeNull();
  });

  it('le sous-filtre « Étiquettes des agences » ne montre que les étiquettes, avec leurs clients (AC3)', async () => {
    const user = userEvent.setup();
    monter();

    await user.click(screen.getByRole('tab', { name: /Étiquettes des agences/ }));

    expect(within(ligne(VIP)).getByText('12')).toBeInTheDocument();
    expect(screen.getByText('À rappeler')).toBeInTheDocument();
    expect(screen.queryByText('Climatisation')).toBeNull();
    expect(screen.getByText(/Les étiquettes appartiennent aux agences/)).toBeInTheDocument();
    // Une étiquette portée n'offre pas « Supprimer » ; une étiquette libre, si.
    expect(within(ligne(VIP)).queryByRole('button', { name: /Supprimer/ })).toBeNull();
    expect(within(ligne(A_RAPPELER)).getByRole('button', { name: /Supprimer/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nouvel équipement' })).toBeNull();
  });

  it('la recherche filtre côté client, sur la liste entière', async () => {
    const user = userEvent.setup();
    monter();

    await user.type(screen.getByLabelText('Chercher un nom'), 'clim');

    expect(screen.getByText('Climatisation')).toBeInTheDocument();
    expect(screen.getByText('Clim')).toBeInTheDocument();
    expect(screen.queryByText('Piscine')).toBeNull();
  });
});

describe('Équipements et tags — une action seulement si l’API la dit possible', () => {
  it('« Climatisation » (catalogue) n’offre ni « Fusionner » ni « Supprimer » ; « Clim » offre « Fusionner dans… » (AC3)', () => {
    monter();

    expect(within(ligne(CLIMATISATION)).getByRole('button', { name: 'Renommer Climatisation' })).toBeInTheDocument();
    expect(within(ligne(CLIMATISATION)).queryByRole('button', { name: /Fusionner/ })).toBeNull();
    expect(within(ligne(CLIMATISATION)).queryByRole('button', { name: /Supprimer/ })).toBeNull();
    expect(within(ligne(CLIM)).getByRole('button', { name: 'Fusionner Clim dans…' })).toBeInTheDocument();
  });

  it('« Fusionner dans… » envoie `POST admin/tags/{clim}/merge` vers l’équipement choisi, puis relit la liste (AC3)', async () => {
    const user = userEvent.setup();
    monter();

    await user.click(within(ligne(CLIM)).getByRole('button', { name: 'Fusionner Clim dans…' }));
    const dialogue = await screen.findByRole('dialog', { name: 'Fusionner « Clim » dans…' });
    expect(within(dialogue).getByRole('button', { name: 'Fusionner' })).toBeDisabled();
    await user.click(within(dialogue).getByLabelText('Équipement qui reste'));
    await user.click(await screen.findByRole('option', { name: 'Climatisation · 214 annonces' }));
    expect(within(dialogue).getByTestId('effet-fusion')).toHaveTextContent(
      'Les 3 annonces qui portent « Clim » passeront à « Climatisation » (217 en tout).',
    );
    await user.click(within(dialogue).getByRole('button', { name: 'Fusionner' }));

    await waitFor(() => expect(api.appels().filter((a) => a.methode === 'POST').map((a) => [a.chemin, a.corps])).toEqual([
      ['/api/admin/tags/2/merge', { into_id: 1 }],
    ]));
    await waitFor(() => expect(screen.queryByText('Clim')).toBeNull());
    expect(actions.fetch).toHaveBeenCalledTimes(1);
  });

  it('« Supprimer » un équipement utilisé et fusionnable : « 3 annonces l’utilisent : fusionnez-le plutôt. », puis la fusion', async () => {
    const user = userEvent.setup();
    monter();

    await user.click(within(ligne(CLIM)).getByRole('button', { name: 'Supprimer Clim' }));

    const dialogue = await screen.findByRole('dialog', { name: 'Supprimer « Clim » ?' });
    expect(dialogue).toHaveTextContent('3 annonces l’utilisent : fusionnez-le plutôt.');
    expect(actions.remove).not.toHaveBeenCalled();
    await user.click(within(dialogue).getByRole('button', { name: 'Fusionner dans…' }));
    expect(await screen.findByRole('dialog', { name: 'Fusionner « Clim » dans…' })).toBeInTheDocument();
  });

  it('« Supprimer » un équipement inutilisé part tout de suite ; une suppression refusée en 409 dit son message', async () => {
    const user = userEvent.setup();
    actions.remove.mockResolvedValueOnce({ ok: false, status: 409, message: 'Tag in use' });
    monter();

    await user.click(within(ligne(PISCINE)).getByRole('button', { name: 'Supprimer Piscine' }));

    expect(actions.remove).toHaveBeenCalledWith(3);
    expect(await within(ligne(PISCINE)).findByText(/ne peut pas être supprimé/)).toBeInTheDocument();

    // Le message peut se peindre avant la fin de l’envoi, qui tient le bouton inerte.
    await waitFor(() => expect(within(ligne(PISCINE)).getByRole('button', { name: 'Supprimer Piscine' })).not.toHaveAttribute('aria-disabled', 'true'));
    actions.remove.mockResolvedValueOnce({ ok: true });
    await user.click(within(ligne(PISCINE)).getByRole('button', { name: 'Supprimer Piscine' }));
    await waitFor(() => expect(screen.queryByText('Piscine')).toBeNull());
  });

  it('P306.04 — supprimée : le focus va à « Renommer » de la voisine, sinon à l’onglet du genre ; la phrase est lue', async () => {
    const user = userEvent.setup();
    let repondre: () => void = () => {};
    actions.remove.mockImplementationOnce(() => new Promise((r) => (repondre = () => r({ ok: true }))));
    monter();
    const supprimer = within(ligne(PISCINE)).getByRole('button', { name: 'Supprimer Piscine' });
    supprimer.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(supprimer).toHaveAttribute('aria-disabled', 'true'));
    expect(supprimer).not.toBeDisabled();
    await user.keyboard('{Enter}');
    repondre();

    // Dernière des équipements : la précédente à l’écran.
    await waitFor(() => expect(within(ligne(CLIM)).getByRole('button', { name: 'Renommer Clim' })).toHaveFocus());
    expect(screen.getByText('Étiquette supprimée').closest('[role="status"]')).not.toBeNull();
    await user.keyboard('{Enter}');
    expect(actions.remove).toHaveBeenCalledTimes(1);

    actions.remove.mockResolvedValueOnce({ ok: true });
    await user.click(screen.getByRole('tab', { name: /Étiquettes des agences/ }));
    await user.type(screen.getByLabelText('Chercher un nom'), 'rappeler');
    within(ligne(A_RAPPELER)).getByRole('button', { name: 'Supprimer À rappeler' }).focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.getByRole('tab', { name: /Étiquettes des agences/ })).toHaveFocus());
  });

  it('renommer en ligne : Entrée envoie le nom, la ligne garde ses drapeaux et son compte', async () => {
    const user = userEvent.setup();
    actions.update.mockResolvedValue({ ok: true, data: { id: 2, name: 'Climatiseur', slug: 'clim', type: 'amenity', icon: null, color: null, description: null } });
    monter();

    await user.click(within(ligne(CLIM)).getByRole('button', { name: 'Renommer Clim' }));
    const champ = within(ligne(CLIM)).getByLabelText('Nouveau nom de Clim');
    await user.clear(champ);
    await user.type(champ, 'Climatiseur{Enter}');

    expect(actions.update).toHaveBeenCalledWith(2, { name: 'Climatiseur' });
    expect(await within(ligne(CLIM)).findByText('Climatiseur')).toBeInTheDocument();
    expect(within(ligne(CLIM)).getByText('3')).toBeInTheDocument();
    expect(within(ligne(CLIM)).getByRole('button', { name: 'Fusionner Climatiseur dans…' })).toBeInTheDocument();
  });
});

describe('P306.05 — où va le focus quand le renommage se ferme', () => {
  const renommer = (nom: string) => within(ligne(CLIM)).getByRole('button', { name: `Renommer ${nom}` });
  const champ = () => within(ligne(CLIM)).getByLabelText('Nouveau nom de Clim');
  async function ouvrir() {
    const user = userEvent.setup();
    monter();
    await user.click(renommer('Clim'));
    return user;
  }

  it.each([
    ['Entrée', null],
    ['« Enregistrer »', 'Enregistrer'],
  ])('enregistré par %s : « Renommer »', async (_cas, bouton) => {
    actions.update.mockResolvedValue({ ok: true, data: { id: 2, name: 'Climatiseur', slug: 'clim', type: 'amenity', icon: null, color: null, description: null } });
    const user = await ouvrir();
    await user.clear(champ());
    await user.type(champ(), 'Climatiseur');
    if (bouton) within(ligne(CLIM)).getByRole('button', { name: bouton }).focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(renommer('Climatiseur')).toHaveFocus());
  });

  it.each([
    ['Échap', null, '{Escape}'],
    ['« Annuler »', 'Annuler', '{Enter}'],
    ['Entrée, nom inchangé', null, '{Enter}'],
  ])('fermé par %s : « Renommer »', async (_cas, bouton, touche) => {
    const user = await ouvrir();
    if (bouton) within(ligne(CLIM)).getByRole('button', { name: bouton }).focus();
    await user.keyboard(touche);
    await waitFor(() => expect(renommer('Clim')).toHaveFocus());
    expect(actions.update).not.toHaveBeenCalled();
  });

  it('refusé : le champ reste ouvert, le focus sur « Enregistrer », inerte pendant l’envoi', async () => {
    let repondre: () => void = () => {};
    actions.update.mockImplementationOnce(() => new Promise((r) => (repondre = () => r({ ok: false, status: 422, message: 'Nom déjà pris' }))));
    const user = await ouvrir();
    await user.type(champ(), ' neuf');
    const enregistrer = within(ligne(CLIM)).getByRole('button', { name: 'Enregistrer' });
    enregistrer.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(enregistrer).toHaveAttribute('aria-disabled', 'true'));
    expect(enregistrer).not.toBeDisabled();
    repondre();
    await screen.findByText('Nom déjà pris');
    expect(enregistrer).toHaveFocus();
    expect(champ()).toHaveValue('Clim neuf');
  });
});

describe('Équipements et tags — la création', () => {
  it('« Nouvel équipement » appelle `createConsoleTagAction`, puis relit la liste', async () => {
    const user = userEvent.setup();
    actions.create.mockResolvedValue({ ok: true, data: { id: 9, name: 'Ascenseur', slug: 'ascenseur', type: 'amenity', icon: null, color: null, description: null } });
    monter();

    await user.click(screen.getByRole('button', { name: 'Nouvel équipement' }));
    const dialogue = await screen.findByRole('dialog');
    expect(dialogue).not.toHaveTextContent(/slug/i);
    await user.type(within(dialogue).getByLabelText(/Libellé/), 'Ascenseur');
    await user.click(within(dialogue).getByRole('button', { name: 'Créer l’équipement' }));

    await waitFor(() => expect(actions.create).toHaveBeenCalledTimes(1));
    expect(actions.create.mock.calls[0][0]).toMatchObject({ name: 'Ascenseur', type: 'amenity' });
    await waitFor(() => expect(actions.fetch).toHaveBeenCalledTimes(1));
  });

  it('TCK-633 — la création ne propose pas « Caractéristiques »', async () => {
    const user = userEvent.setup();
    monter();

    await user.click(screen.getByRole('button', { name: 'Nouvel équipement' }));
    await user.click(await screen.findByLabelText(/^Type/));
    expect(await screen.findByRole('option', { name: 'Étiquette' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Caractéristique/ })).toBeNull();
  });

  it('rend les libellés FRANÇAIS de validation, jamais la clé (les messages de tagFormSchema)', async () => {
    const user = userEvent.setup();
    monter();
    await user.click(screen.getByRole('button', { name: 'Nouvel équipement' }));

    const nom = await screen.findByLabelText(/Libellé/);
    const couleur = screen.getByLabelText(/Couleur/);
    fireEvent.change(couleur, { target: { value: 'pas-une-couleur' } });
    await user.click(screen.getByRole('button', { name: 'Créer l’équipement' }));

    expect(await screen.findByText('Le libellé est requis.')).toBeInTheDocument();
    expect(screen.getByText('Couleur hexadécimale invalide (ex : #2563eb).')).toBeInTheDocument();
    attendAucuneCleBrute();
    expect(actions.create).not.toHaveBeenCalled();

    fireEvent.change(nom, { target: { value: 'n'.repeat(101) } });
    fireEvent.change(couleur, { target: { value: '#2563eb' } });
    await user.click(screen.getByRole('button', { name: 'Créer l’équipement' }));

    expect(await screen.findByText('Le libellé est trop long (100 caractères max).')).toBeInTheDocument();
    attendAucuneCleBrute();
    expect(actions.create).not.toHaveBeenCalled();
  });

  it('TCK-1725 — l’icône se choisit dans la liste des icônes de la fiche (« Icône par défaut » d’abord), et part par sa clé', async () => {
    const user = userEvent.setup();
    actions.create.mockResolvedValue({ ok: true, data: { id: 4, name: 'Bassin', slug: 'bassin', type: 'amenity', icon: 'piscine', color: null, description: null } });
    monter();
    await user.click(screen.getByRole('button', { name: 'Nouvel équipement' }));

    await user.type(await screen.findByLabelText(/Libellé/), 'Bassin');
    expect(screen.getByLabelText(/^Icône/)).toHaveTextContent('Icône par défaut');
    await user.click(screen.getByLabelText(/^Icône/));
    expect(await screen.findByRole('option', { name: 'Jardin' })).toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: 'Piscine' }));
    await user.click(screen.getByRole('button', { name: 'Créer l’équipement' }));

    await waitFor(() => expect(actions.create).toHaveBeenCalledTimes(1));
    expect(actions.create.mock.calls[0][0]).toMatchObject({ name: 'Bassin', icon: 'piscine' });
    attendAucuneCleBrute();
  });
});

describe('Équipements et tags — le geste avant le bouton', () => {
  it('sans le geste du super_admin : ni « Nouvel équipement », ni crayon, ni corbeille, ni fusion', async () => {
    monter(VIEWER);

    expect(screen.getByText('Climatisation')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nouvel équipement' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Renommer|Supprimer|Fusionner/ })).toBeNull();
    await api.auRepos();
    expect(api.appels()).toHaveLength(0);
  });
});

describe('TCK-4078 (P378.07) — renommer, pendant l’envoi', () => {
  it('le nom ne se modifie plus, et une seconde Entrée ne renvoie rien', async () => {
    const user = userEvent.setup();
    let repondre: () => void = () => {};
    actions.update.mockImplementationOnce(() => new Promise((r) => (repondre = () => r({ ok: true, data: { ...PISCINE, name: 'Piscine privée' } }))));
    monter();
    await user.click(within(ligne(PISCINE)).getByRole('button', { name: 'Renommer Piscine' }));
    const nom = within(ligne(PISCINE)).getByRole('textbox');
    await user.type(nom, ' privée{Enter}');
    await waitFor(() => expect(nom).toHaveAttribute('readonly'));
    await user.type(nom, ' et chauffée{Enter}');
    expect(nom).toHaveValue('Piscine privée');
    expect(actions.update).toHaveBeenCalledOnce();
    repondre();
    expect(await screen.findByRole('button', { name: 'Renommer Piscine privée' })).toBeInTheDocument();
  });
});
