/**
 * TCK-2388, TCK-2413 → TCK-3061 — les files d'annonceurs du Radar : six onglets comptés par `queue-counts`, « Réponses à
 * lire » en tête, une table par file, la file, la recherche et la page dans l'adresse, le geste « Publier pour lui »
 * au seul `super_admin`, « Réservé » sans requête au `viewer`, et au téléphone « Coller une annonce ».
 *
 * Porté au harnais (`rendre`, `doublerLApi`, ADR-0140) : il garde chaque cas de l'ancienne classe (vides explicatifs,
 * « Ne pas contacter », prise en charge, échéance de purge, « Proposer « sans réponse » », comptes par étape).
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi, type AppelSimule } from '@/test/api-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';
import type { RadarAdvertiserQueue, RadarAdvertiserRow } from '@/types/radar';

import { RadarAdvertiserList } from '../RadarAdvertiserList';

vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => '/super-admin/radar/advertisers',
}));

const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };
const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: ['platform.console.access', 'platform.users.view', 'platform.radar.operate'],
};
const VIEWER: PlatformAbilities = { level: 'viewer', abilities: ['platform.console.access', 'platform.reports.view'] };
const COMPTE = { utilisateur: { id: 179, roles: [] } };

const LISTE = '/api/admin/radar/advertisers';
const COMPTES = '/api/admin/radar/advertisers/queue-counts';

const ilYa = (heures: number) => new Date(Date.now() - heures * 3_600_000).toISOString();

function ligne(id: number, partiel: Partial<RadarAdvertiserRow> = {}): RadarAdvertiserRow {
  return {
    id,
    phone: '+221775989475',
    display_name: 'Moussa Immo',
    nature: 'probable_intermediary',
    do_not_contact_at: null,
    claim: null,
    counts: { reviewed: 2, contacted: 1, consented: 0 },
    follow_up: null,
    ...partiel,
  };
}

const api = doublerLApi();

let parFile: Partial<Record<RadarAdvertiserQueue, RadarAdvertiserRow[]>>;
let comptes: Record<RadarAdvertiserQueue, number>;
/** `total` d'une file servie, quand il n'est pas la longueur de la page (AC3). */
let totaux: Partial<Record<RadarAdvertiserQueue, number>>;

beforeEach(() => {
  navigationDeTest.reinitialiser('');
  parFile = {};
  totaux = {};
  comptes = { replied: 0, to_contact: 1, follow_up: 0, consented: 0, left_to_operator: 0, awaiting: 0 };
  api
    .sur('GET', COMPTES, () => ({ data: comptes }))
    .sur('GET', '/api/admin/radar/dashboard', { data: { follow_ups_due: 5, replies_to_read: 2, stages: { extracted: 4 } } })
    .sur('GET', LISTE, (appel: AppelSimule) => {
      const file = appel.requete.get('filter[queue]') as RadarAdvertiserQueue;
      const lignes = parFile[file] ?? [];
      const total = totaux[file] ?? lignes.length;
      return { data: lignes, meta: { total, per_page: 25, current_page: Number(appel.requete.get('page') ?? 1), last_page: Math.max(1, Math.ceil(total / 25)) } };
    });
});

function monter(gestes: PlatformAbilities = SUPPORT, url = '') {
  return rendre(<RadarAdvertiserList />, { compte: COMPTE, gestes, url });
}

const lectures = () => api.appels(LISTE);
const filesLues = () => lectures().map((a) => a.requete.get('filter[queue]'));

describe('AC1 — la file d’ouverture', () => {
  it('sans `queue`, deux réponses à lire : la page s’ouvre sur « Réponses à lire », extrait et verdict', async () => {
    comptes.replied = 2;
    parFile.replied = [
      ligne(1, {
        display_name: 'Moussa Diop',
        reply: { excerpt: 'Oui c’est d’accord, vous pouvez publier.', proof: 'provider_message', received_at: ilYa(2), ai_verdict: { decision: 'consent', confidence: 'high' }, verification_status: 'done', deposited_by: null, listing: { id: 1036, title: 'Duplex 4 chambres', neighborhood: 'Ouakam' } },
        claim: { by: { id: 2, name: 'Pape Ndiaye' }, until: ilYa(-1), mine: false },
      }),
      ligne(2, {
        display_name: 'Aïssatou Sow',
        reply: { excerpt: 'Je dois d’abord en parler à mon frère.', proof: 'screenshot', received_at: ilYa(26), ai_verdict: { decision: 'question', confidence: 'medium' }, verification_status: 'done', deposited_by: { id: 7, name: 'Pape Ndiaye' }, listing: { id: 1037, title: 'Appartement 2 chambres à Liberté 5', neighborhood: 'Liberté 5' } },
      }),
    ];
    monter();

    const un = await screen.findByTestId('radar-annonceur-1');
    expect(within(un).getByText('« Oui c’est d’accord, vous pouvez publier. »')).toBeInTheDocument();
    expect(within(un).getByText('Accord')).toBeInTheDocument();
    expect(within(un).getByText('confiance élevée')).toBeInTheDocument();
    // La réponse date d'« il y a 2 h » : entre 0 h et 2 h, elle tombe la veille (« hier à 22:29 »).
    // TCK-3061 (clôture) — le canal, puis l'annonce du message (titre · quartier lus).
    expect(within(un).getByText(/^Reçue par WhatsApp (?:hier )?à \d\d:\d\d · Duplex 4 chambres · Ouakam$/)).toBeInTheDocument();
    expect(within(un).getByText('il y a 2 h')).toBeInTheDocument();
    expect(within(un).getByText('par Pape Ndiaye')).toBeInTheDocument();
    const deux = screen.getByTestId('radar-annonceur-2');
    expect(within(deux).getByText('Question')).toBeInTheDocument();
    // Qui a déposé les captures ; le quartier déjà dans le titre ne se redit pas.
    expect(within(deux).getByText(/^Captures déposées par Pape Ndiaye (?:hier|le .+) à \d\d:\d\d · Appartement 2 chambres à Liberté 5$/)).toBeInTheDocument();
    expect(within(deux).getByText('hier')).toBeInTheDocument();
    expect(within(deux).getByText('Personne')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Réponses à lire/ })).toHaveAttribute('aria-current', 'page');
    // La liste a attendu les comptes : elle n'a lu que la file d'ouverture.
    expect(filesLues()).toEqual(['replied']);
  });

  it('sans réponse à lire : « À contacter »', async () => {
    monter();
    expect(await screen.findByText('Personne à contacter')).toBeInTheDocument();
    expect(filesLues()).toEqual(['to_contact']);
  });

  it('une file inconnue dans l’adresse vaut une file absente', async () => {
    monter(SUPPORT, 'queue=inconnue');
    await screen.findByTestId('radar-annonceurs-vide');
    expect(filesLues()).toEqual(['to_contact']);
  });
});

describe('AC2 — la file, la recherche et la page vivent dans l’adresse', () => {
  // TCK-3062 — la ligne porte aussi `q` et `page` : le « ← À relancer » de la fiche ramène à cette vue-ci.
  it('au retour d’une fiche, « À relancer », la recherche et la page sont rétablies ; la ligne mène à la fiche avec `?queue=&q=&page=`', async () => {
    totaux.follow_up = 60;
    parFile.follow_up = [ligne(8, { follow_up: { outreach_id: 3, sent_at: ilYa(400), due_at: ilYa(48), rank: 0, propose_no_answer: false } })];
    monter(SUPPORT, 'queue=follow_up&q=77%20598&page=2');

    const rangee = await screen.findByTestId('radar-annonceur-8');
    const lue = lectures().at(-1)!.requete;
    expect(lue.get('filter[queue]')).toBe('follow_up');
    expect(lue.get('filter[search]')).toBe('77 598');
    expect(lue.get('page')).toBe('2');
    expect(lue.get('per_page')).toBe('25');
    expect(lue.get('fields[radar_advertisers]')).toBe('id,phone,display_name,nature,do_not_contact_at');
    expect(within(rangee).getByRole('link', { name: 'Moussa Immo' })).toHaveAttribute('href', '/super-admin/radar/advertisers/8?queue=follow_up&q=77+598&page=2');
    expect(screen.getByRole('searchbox', { name: 'Rechercher un annonceur' })).toHaveValue('77 598');
    expect(screen.getByRole('link', { name: /À relancer/ })).toHaveAttribute('aria-current', 'page');
  });

  it('un onglet garde la recherche et repart de la page 1 ; une recherche neuve repart de la page 1', async () => {
    monter(SUPPORT, 'queue=to_contact&q=Awa&page=3');
    await screen.findByTestId('radar-annonceurs-vide');
    expect(screen.getByRole('link', { name: /À relancer/ })).toHaveAttribute('href', '?queue=follow_up&q=Awa');

    const champ = screen.getByRole('searchbox', { name: 'Rechercher un annonceur' });
    await userEvent.setup().clear(champ);
    await userEvent.setup().type(champ, 'Moussa');
    await waitFor(() => expect(navigationDeTest.requete()).toBe('queue=to_contact&q=Moussa'));
  });

  it('une file ouverte sans `queue` le garde en recherche : la recherche ne fait pas retomber sur une autre file', async () => {
    comptes.replied = 1;
    monter();
    await screen.findByText('Aucune réponse à lire');
    await userEvent.setup().type(screen.getByRole('searchbox', { name: 'Rechercher un annonceur' }), 'Awa');
    await waitFor(() => expect(navigationDeTest.requete()).toBe('queue=replied&q=Awa'));
    expect(await screen.findByText('Aucun annonceur trouvé')).toBeInTheDocument();
  });
});

describe('AC3 — chaque onglet porte le compte de `queue-counts`', () => {
  it('six onglets, dans l’ordre, chacun avec son compte — pas la longueur de la page', async () => {
    comptes = { replied: 2, to_contact: 30, follow_up: 5, consented: 1, left_to_operator: 0, awaiting: 1 };
    parFile.to_contact = Array.from({ length: 25 }, (_, i) => ligne(100 + i));
    totaux.to_contact = 30;
    monter(SUPPORT, 'queue=to_contact');

    await screen.findByTestId('radar-annonceur-100');
    const onglets = within(screen.getByTestId('radar-files-onglets')).getAllByRole('link');
    expect(onglets.map((o) => o.textContent)).toEqual([
      'Réponses à lire22 annonceurs',
      'À contacter3030 annonceurs',
      'À relancer55 annonceurs',
      'Accord reçu11 annonceur',
      'À reprendre00 annonceur',
      'En attente11 annonceur',
    ]);
    expect(screen.getByTestId('radar-compte-to_contact')).toHaveTextContent('30');
    expect(screen.getByTestId('radar-compte-replied')).toHaveClass('bg-warning');
    expect(screen.getByTestId('radar-compte-follow_up')).not.toHaveClass('bg-warning');
  });
});

describe('AC4 — le geste, trois niveaux', () => {
  beforeEach(() => {
    comptes.consented = 1;
    parFile.consented = [
      ligne(41, {
        display_name: 'Ibrahima Fall',
        consent: { confirmed_at: '2026-11-20T10:00:00+00:00', claim_expires_at: new Date(Date.now() + 17 * 86_400_000).toISOString(), consented_count: 2 },
      }),
    ];
  });

  it('super_admin : « Publier pour lui › » mène à la publication', async () => {
    monter(SUPER, 'queue=consented');
    const rangee = await screen.findByTestId('radar-annonceur-41');
    expect(within(rangee).getByRole('link', { name: /Publier pour lui/ })).toHaveAttribute('href', '/super-admin/radar/advertisers/41/publish');
    expect(within(rangee).getByText('réclamation attendue')).toBeInTheDocument();
    expect(within(rangee).getByText('2 annonces')).toBeInTheDocument();
    expect(within(rangee).getByText(/^le 20 nov/)).toBeInTheDocument();
  });

  it('support : « Publier pour lui » est absent (ni grisé), la ligne reste', async () => {
    monter(SUPPORT, 'queue=consented');
    const rangee = await screen.findByTestId('radar-annonceur-41');
    expect(within(rangee).getByRole('link', { name: 'Ibrahima Fall' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Publier pour lui/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Publier pour lui/ })).toBeNull();
  });

  it('un lien déjà expiré se dit', async () => {
    parFile.consented = [ligne(42, { consent: { confirmed_at: ilYa(800), claim_expires_at: ilYa(24), consented_count: 1 } })];
    monter(SUPER, 'queue=consented');
    expect(within(await screen.findByTestId('radar-annonceur-42')).getByText('lien expiré')).toBeInTheDocument();
  });

  it('viewer : « Réservé », et aucune requête du Radar', async () => {
    monter(VIEWER);
    expect(screen.getByText(/Cette page est réservée/)).toBeInTheDocument();
    await api.auRepos();
    expect(api.appels().filter((a) => a.chemin.startsWith('/api/admin/radar'))).toEqual([]);
  });
});

describe('AC5 — une table par file : les colonnes de l’une ne paraissent pas dans l’autre', () => {
  it.each([
    ['replied', ['Annonceur', 'Réponse', 'Verdict de l’IA', 'Reçue', 'Gestes']],
    ['to_contact', ['Annonceur', 'Annonces relues', 'Saisie de la plus ancienne', 'Prise en charge']],
    ['follow_up', ['Annonceur', 'Message du', 'Relance due depuis', 'Rang', 'Prise en charge']],
    ['consented', ['Annonceur', 'Accord confirmé', 'Lien valable jusqu’au', 'Annonces', 'Gestes']],
    ['left_to_operator', ['Annonceur', 'Annonces', 'Échéance de purge', 'Prise en charge']],
    ['awaiting', ['Annonceur', 'Message du', 'Échéance de relance', 'Annonces', 'Prise en charge']],
  ] as const)('%s', async (file, entetes) => {
    parFile[file] = [ligne(5)];
    monter(SUPPORT, `queue=${file}`);
    await screen.findByTestId('radar-annonceur-5');
    expect(within(screen.getByTestId(`table-${file}`)).getAllByRole('columnheader').map((th) => th.textContent)).toEqual(entetes);
  });

  it('« À contacter » : les annonces relues et l’âge de la plus ancienne saisie, sans verdict', async () => {
    parFile.to_contact = [ligne(6, { counts: { reviewed: 1, contacted: 0, consented: 0 }, oldest_reviewed_at: ilYa(4 * 24 + 1) })];
    monter(SUPPORT, 'queue=to_contact');
    const rangee = await screen.findByTestId('radar-annonceur-6');
    expect(within(rangee).getByText('1 relue')).toBeInTheDocument();
    expect(within(rangee).getByText('il y a 4 j')).toBeInTheDocument();
    expect(screen.queryByText('Verdict de l’IA')).toBeNull();
  });
});

describe('AC7 — non-régression (inventaire « à garder » de l’audit 12)', () => {
  it('une ligne : nom en lien, nature, numéro formaté ; « Ne pas contacter » ; la prise en charge', async () => {
    parFile.awaiting = [
      ligne(10, { claim: { by: { id: 2, name: 'Fatou Sow' }, until: ilYa(-1), mine: false } }),
      ligne(11, { do_not_contact_at: '2026-10-20T10:00:00+00:00', display_name: null, claim: { by: { id: 179, name: 'Moi' }, until: ilYa(-1), mine: true } }),
    ];
    monter(SUPPORT, 'queue=awaiting');
    const dix = await screen.findByTestId('radar-annonceur-10');
    expect(within(dix).getByText('Intermédiaire probable', { exact: false })).toBeInTheDocument();
    expect(within(dix).getByText('+221 77 598 94 75')).toBeInTheDocument();
    expect(within(dix).getByText('Pris en charge par Fatou Sow')).toBeInTheDocument();
    expect(within(dix).getByText(/À contacter :/).textContent).toBe('À contacter : 2');
    expect(within(dix).getByText(/Contactées :/).textContent).toBe('Contactées : 1');
    expect(within(dix).getByText(/Accord :/).textContent).toBe('Accord : 0');
    const onze = screen.getByTestId('radar-annonceur-11');
    expect(within(onze).getByText('Ne pas contacter')).toBeInTheDocument();
    expect(within(onze).getByText('Annonceur sans nom')).toBeInTheDocument();
    expect(within(onze).getByText('Pris en charge par vous')).toBeInTheDocument();
  });

  it('en anglais, les comptes n’ont pas l’espace avant les deux-points : « To contact: 2 »', async () => {
    parFile.awaiting = [ligne(7)];
    rendre(<RadarAdvertiserList />, { compte: COMPTE, gestes: SUPPORT, url: 'queue=awaiting', locale: 'en' });
    expect(within(await screen.findByTestId('radar-annonceur-7')).getByText(/To contact:/).textContent).toBe('To contact: 2');
  });

  it('l’échéance de relance est celle de l’API, et « sans réponse » se signale', async () => {
    parFile.follow_up = [
      ligne(8, { follow_up: { outreach_id: 3, sent_at: '2026-10-01T10:00:00+00:00', due_at: '2026-10-15T10:00:00+00:00', rank: 0, propose_no_answer: false } }),
      ligne(9, { follow_up: { outreach_id: 4, sent_at: '2026-09-01T10:00:00+00:00', due_at: '2026-09-22T10:00:00+00:00', rank: 1, propose_no_answer: true } }),
    ];
    monter(SUPPORT, 'queue=follow_up');
    const huit = await screen.findByTestId('radar-annonceur-8');
    expect(huit.textContent).toMatch(/15 oct/);
    expect(within(huit).getByText('relance 1')).toBeInTheDocument();
    expect(within(huit).queryByText('Proposer « sans réponse »')).toBeNull();
    const neuf = screen.getByTestId('radar-annonceur-9');
    expect(neuf.textContent).toMatch(/22 sept/);
    expect(within(neuf).getByText('relance 2')).toBeInTheDocument();
    expect(within(neuf).getByText('Proposer « sans réponse »')).toBeInTheDocument();
  });

  it('« À reprendre » : l’échéance de purge de la première annonce laissée', async () => {
    parFile.left_to_operator = [ligne(31, { left_purge_at: '2027-01-25T10:00:00+00:00' }), ligne(32, { display_name: 'Sans échéance', left_purge_at: null })];
    monter(SUPPORT, 'queue=left_to_operator');
    const rangee = await screen.findByTestId('radar-annonceur-31');
    expect(rangee).toHaveTextContent(/2027/);
    expect(rangee).toHaveTextContent('Première annonce laissée, si personne ne la publie');
    expect(screen.getByTestId('radar-annonceur-32')).not.toHaveTextContent('Première annonce laissée');
  });

  it.each([
    ['to_contact', 'Personne à contacter'],
    ['awaiting', 'Aucun message en attente'],
    ['follow_up', 'Rien à relancer'],
    ['left_to_operator', 'Rien à reprendre'],
    ['replied', 'Aucune réponse à lire'],
    ['consented', 'Aucun accord en attente'],
  ] as const)('une file vide dit pourquoi : %s', async (file, titre) => {
    monter(SUPPORT, `queue=${file}`);
    expect(await screen.findByText(titre)).toBeInTheDocument();
  });

  it('chaque file a sa phrase', async () => {
    parFile.replied = [ligne(1)];
    monter(SUPPORT, 'queue=replied');
    expect(await screen.findByTestId('radar-note-de-file')).toHaveTextContent(
      'Une réponse reçue par WhatsApp ou déposée reste ici jusqu’à ce que son issue soit posée. La plus ancienne en tête.',
    );
  });
});

describe('AC6 — téléphone : des cartes, et « Coller une annonce »', () => {
  it('« Réponses à lire » en cartes (extrait, verdict, « Lire et trancher ») ; « Coller une annonce » ouvre la saisie rapide', async () => {
    parFile.replied = [
      ligne(1, { reply: { excerpt: 'Oui', proof: 'provider_message', received_at: ilYa(2), ai_verdict: null, verification_status: 'pending' } }),
    ];
    monter(SUPPORT, 'queue=replied');
    const carte = await screen.findByTestId('radar-carte-1');
    expect(within(carte).getByText('Oui')).toBeInTheDocument();
    expect(within(carte).getByText('Verdict en cours')).toBeInTheDocument();
    expect(within(carte).getByRole('link', { name: /Lire et trancher/ })).toHaveAttribute('href', '/super-admin/radar/advertisers/1?queue=replied');
    expect(await screen.findByTestId('radar-aussi')).toHaveTextContent('Aussi : 4 annonces à relire · 5 relances dues');

    await userEvent.setup().click(screen.getByRole('button', { name: 'Coller une annonce' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /URL/ })).toHaveAttribute('aria-selected', 'true');
  });
});
