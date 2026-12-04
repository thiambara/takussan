/**
 * TCK-3062 (audit 12, chantier B, décisions 7a, 3a, 5a) — la fiche d'un annonceur par état : la tête d'état et son
 * prochain geste avant tout, « À faire » avant « Annonces » et « Identité », la ligne du haut (« ← <file> »,
 * « Annonceur n sur N › ») lue de la file d'où l'on vient, l'accord confirmé dit à chaque niveau, aucune section vide,
 * « Réservé » sans requête au `viewer`, et la pastille « réponses à lire » relue après un geste.
 *
 * Harnais (`rendre`, `doublerLApi`, TCK-3010) : les cas d'avant restent dans leurs fichiers (ADR-0140, rien d'absorbé).
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { radarKeys } from '@/lib/queries/radar';
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi, type AppelSimule } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { RadarAdvertiserDetail } from '@/types/radar';

import { gestesMasquesAuTelephone } from '../../__tests__/atteignable-au-telephone'; // TCK-3062
import { RadarAdvertiserCard } from '../RadarAdvertiserCard';
import { vueDesFiles } from '../files';
import { annonce, annonceur, apercuRelance, messageEnvoye, reponse, SANS_RELANCE } from './mocks';

const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };
const SUPPORT: PlatformAbilities = { level: 'support', abilities: ['platform.console.access', 'platform.radar.operate'] };
const VIEWER: PlatformAbilities = { level: 'viewer', abilities: ['platform.console.access', 'platform.reports.view'] };
const COMPTE = { utilisateur: { id: 179, roles: [] } };

const FICHE = '/api/admin/radar/advertisers/7';
const LISTE = '/api/admin/radar/advertisers';

const api = doublerLApi();
let serveur: RadarAdvertiserDetail;
/** Les identifiants de chaque file, dans l'ordre de la liste. */
let files: Record<string, number[]>;

beforeEach(() => {
  files = {};
  api
    .sur('GET', FICHE, () => ({ data: serveur }))
    .sur('GET', '/api/admin/radar/advertisers/7/activation-reminder', { data: SANS_RELANCE })
    .sur('GET', '/api/admin/radar/advertisers/7/claim-reminder', { data: apercuRelance() }) // TCK-3063
    .sur('GET', LISTE, (appel: AppelSimule) => {
      const ids = files[appel.requete.get('filter[queue]') ?? ''] ?? [];
      const parPage = Number(appel.requete.get('per_page'));
      const page = Number(appel.requete.get('page') ?? 1);
      return {
        data: ids.slice((page - 1) * parPage, page * parPage).map((id) => ({ id })),
        meta: { total: ids.length, per_page: parPage, current_page: page, last_page: Math.max(1, Math.ceil(ids.length / parPage)) },
      };
    });
});

async function monter(detail: RadarAdvertiserDetail, gestes: PlatformAbilities = SUPPORT, requete = '') {
  serveur = detail;
  const rendu = rendre(<RadarAdvertiserCard id={detail.id} vue={vueDesFiles(new URLSearchParams(requete))} />, { compte: COMPTE, gestes });
  await screen.findByTestId('radar-annonceur');
  return { ...rendu, utilisateur: userEvent.setup() };
}

const HIER = new Date(Date.now() - 86_400_000).toISOString();

/** Les quatre états de l'AC1, tels que l'API les rend. */
const ETATS = {
  reply_to_read: () => annonceur({
    listings: [annonce(12, { stage: 'contacted' })],
    outreaches: [messageEnvoye({ listing_ids: [12], consents: [reponse({ proof: 'provider_message', captures: [] })] })],
    state: { key: 'reply_to_read', since: HIER, next_action: 'decide_reply', queue: 'replied' },
  }),
  follow_up_due: () => annonceur({
    listings: [annonce(12, { stage: 'contacted' })],
    outreaches: [messageEnvoye({ listing_ids: [12], follow_up: { due_at: HIER, propose_no_answer: false } })],
    state: { key: 'follow_up_due', since: HIER, next_action: 'follow_up', queue: 'follow_up' },
  }),
  to_contact: () => annonceur({ state: { key: 'to_contact', since: HIER, next_action: 'prepare_message', queue: 'to_contact' } }),
  consented: () => annonceur({
    claim: null,
    listings: [annonce(28, { stage: 'consented', covered_by_consent: true }), annonce(19, { stage: 'consented', covered_by_consent: true })],
    state: { key: 'consented', since: HIER, next_action: 'publish', queue: 'consented', claim_expires_at: new Date(Date.now() + 27 * 86_400_000).toISOString() },
    publication_readiness: { ready: 1, total: 2, listings: [{ id: 28, ready: false, missing: ['photos'] }, { id: 19, ready: true, missing: [] }] },
  }),
} as const;

/** Les gestes de la fiche dans l'ordre du document, hors prise en charge et hors ligne du haut. */
function gestesDansLOrdre(): HTMLElement[] {
  const fiche = screen.getByTestId('radar-annonceur');
  const prise = screen.getByTestId('radar-annonceur-prise');
  return [...fiche.querySelectorAll<HTMLElement>('button, a[href]')].filter((el) => !prise.contains(el));
}

const avant = (a: HTMLElement, b: HTMLElement) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('AC1 — le prochain geste en tête, « À faire » avant « Annonces » et « Identité »', () => {
  it.each([
    ['reply_to_read', SUPPORT, 'Poser l’issue'],
    ['follow_up_due', SUPPORT, 'Préparer la relance'],
    ['to_contact', SUPPORT, 'Préparer le message'],
    ['consented', SUPER, 'Publier pour lui'],
  ] as const)('%s : « %s » est le premier geste après la prise en charge', async (etat, gestes, geste) => {
    files[ETATS[etat]().state.queue!] = [7];
    await monter(ETATS[etat](), gestes);

    expect(gestesDansLOrdre()[0]).toHaveAccessibleName(geste);
    const aFaire = screen.getByTestId('radar-annonceur-a-faire');
    expect(avant(aFaire, screen.getByTestId('radar-annonceur-annonces'))).toBe(true);
    expect(avant(aFaire, screen.getByTestId('radar-annonceur-identite'))).toBe(true);
  });

  it('« Poser l’issue » ouvre LE dialogue du message (un seul), et l’issue posée fait relire la pastille « réponses à lire »', async () => {
    files.replied = [7];
    const posees: unknown[] = [];
    api.sur('POST', '/api/admin/radar/outreaches/5/outcome', (appel: AppelSimule) => {
      posees.push(appel.corps);
      return { data: messageEnvoye({ status: 'closed', outcome: 'consented' }) };
    });
    const { client, utilisateur } = await monter(ETATS.reply_to_read());
    client.setQueryData(radarKeys.dashboard(), { data: { replies_to_read: 1 } });

    await utilisateur.click(screen.getByRole('button', { name: 'Poser l’issue' }));
    const dialogue = await screen.findByRole('dialog');
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    await utilisateur.click(within(dialogue).getByRole('checkbox', { name: /^J’ai lu la réponse/ }));
    await utilisateur.click(within(dialogue).getByRole('button', { name: /^(Confirmer|Poser l’issue)/ }));

    await waitFor(() => expect(posees).toEqual([{ outcome: 'consented' }]));
    // La coque lit `replies_to_read` sous cette clé (`CLE_TABLEAU_DU_RADAR`) : le geste la rend périmée, elle se relit.
    await waitFor(() => expect(client.getQueryState(radarKeys.dashboard())?.isInvalidated).toBe(true));
  });

  it('prise d’un autre opérateur : « Poser l’issue » est fermé, comme le panneau du message', async () => {
    files.replied = [7];
    const detail = ETATS.reply_to_read();
    await monter({ ...detail, claim: { by: { id: 2, name: 'Pape Ndiaye' }, until: HIER, mine: false } });
    expect(screen.getByRole('button', { name: 'Poser l’issue' })).toBeDisabled();
    expect(screen.getByTestId('radar-annonceur-prise')).toHaveTextContent(/Pape Ndiaye traite cet annonceur.*Vous ne pouvez rien y préparer/);
  });

  it('relance due sous une réponse non tranchée : « Préparer la relance » de la tête est fermé', async () => {
    files.follow_up = [7];
    const detail = ETATS.follow_up_due();
    await monter({
      ...detail,
      outreaches: [
        ...detail.outreaches,
        messageEnvoye({ id: 6, listing_ids: [13], consents: [reponse({ proof: 'provider_message', captures: [] })] }),
      ],
    });
    expect(screen.getByTestId('radar-annonceur-prochain-geste')).toBeDisabled();
  });

  it('l’état et les messages en désaccord : pas de bouton plutôt qu’un geste sur le mauvais message', async () => {
    files.replied = [7];
    await monter({ ...ETATS.reply_to_read(), outreaches: [] });
    expect(screen.queryByTestId('radar-annonceur-prochain-geste')).not.toBeInTheDocument();
  });
});

describe('AC2 — la ligne du haut lit la file d’où l’on vient', () => {
  it('arrivé par `?queue=follow_up` sur le 2ᵉ de 5 : « Annonceur 2 sur 5 › » mène au 3ᵉ ; « ← À relancer » rétablit la file', async () => {
    files.follow_up = [3, 7, 11, 12, 13];
    await monter(ETATS.follow_up_due(), SUPPORT, 'queue=follow_up&q=77&page=1');

    const suivant = await screen.findByTestId('radar-annonceur-suivant');
    expect(suivant).toHaveTextContent('Annonceur 2 sur 5');
    expect(suivant).toHaveAttribute('href', '/super-admin/radar/advertisers/11?queue=follow_up&q=77');
    expect(screen.getByTestId('radar-annonceur-retour')).toHaveAttribute('href', '/super-admin/radar/advertisers?queue=follow_up&q=77');
    expect(screen.getByTestId('radar-annonceur-retour')).toHaveTextContent('À relancer');
    const lue = api.appels(LISTE).at(-1)!.requete;
    expect(lue.get('fields[radar_advertisers]')).toBe('id');
    expect(lue.get('filter[search]')).toBe('77');
    expect(lue.get('per_page')).toBe('25');
  });

  it('au-delà d’une page : la place se cherche à partir de la page de l’adresse, le suivant peut être sur la page d’après', async () => {
    files.follow_up = [...Array.from({ length: 24 }, (_, i) => 100 + i), 7, 200];
    await monter(ETATS.follow_up_due(), SUPPORT, 'queue=follow_up&page=1');

    const suivant = await screen.findByTestId('radar-annonceur-suivant');
    expect(suivant).toHaveTextContent('Annonceur 25 sur 26');
    expect(suivant).toHaveAttribute('href', '/super-admin/radar/advertisers/200?queue=follow_up&page=2');
  });

  it('sorti de la file (son issue vient d’être posée) : « Annonceur suivant » est le premier de la page qu’il occupait', async () => {
    files.follow_up = [3, 11];
    await monter(ETATS.follow_up_due(), SUPPORT, 'queue=follow_up');
    const suivant = await screen.findByTestId('radar-annonceur-suivant');
    expect(suivant).toHaveTextContent('Annonceur suivant');
    expect(suivant).toHaveAttribute('href', '/super-admin/radar/advertisers/3?queue=follow_up');
  });

  it('le dernier de la file : sa place, sans lien', async () => {
    files.follow_up = [3, 7];
    await monter(ETATS.follow_up_due(), SUPPORT, 'queue=follow_up');
    expect(await screen.findByTestId('radar-annonceur-position')).toHaveTextContent('Annonceur 2 sur 2');
    expect(screen.queryByTestId('radar-annonceur-suivant')).not.toBeInTheDocument();
  });

  it('sans `?queue=` : la file est celle de l’état (`state.queue`)', async () => {
    files.to_contact = [7, 9];
    await monter(ETATS.to_contact());
    expect(await screen.findByTestId('radar-annonceur-suivant')).toHaveTextContent('Annonceur 1 sur 2');
    expect(screen.getByTestId('radar-annonceur-retour')).toHaveTextContent('À contacter');
  });
});

describe('AC3 — l’accord confirmé, par niveau', () => {
  it('super_admin : « Publier pour lui › », l’échéance du lien et « 1 annonce prête sur 2 »', async () => {
    files.consented = [7];
    await monter(ETATS.consented(), SUPER);
    expect(within(screen.getByTestId('radar-annonceur-publier')).getByRole('link', { name: 'Publier pour lui' }))
      .toHaveAttribute('href', '/super-admin/radar/advertisers/7/publish');
    expect(screen.getByTestId('radar-annonceur-preparation')).toHaveTextContent('1 annonce prête sur 2 · la n° 28 attend des photos');
    expect(screen.getByTestId('radar-annonceur-lien-reclamation')).toHaveTextContent(/valable jusqu’au .* · 27 jours/);
    expect(screen.getByTestId('radar-annonceur-a-faire')).toHaveTextContent('À faire · publier, si l’annonceur ne le fait pas');
  });

  it('support : pas de « Publier pour lui » même sur une fiche qui le rendrait, la phrase du super-administrateur, « 1 annonce prête sur 2 »', async () => {
    files.consented = [7];
    // Une charge qui OFFRIRAIT le lien sans `<Geste>` (annonces couvertes, `next_action` de l'autre niveau) : seule la
    // garde du geste l'écarte.
    await monter(ETATS.consented(), SUPPORT);
    expect(screen.queryByTestId('radar-annonceur-publier')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Publier pour lui' })).not.toBeInTheDocument();
    expect(screen.getByTestId('radar-annonceur-accord-support')).toHaveTextContent('un super-administrateur peut publier pour lui');
    expect(screen.getByTestId('radar-annonceur-preparation')).toHaveTextContent('1 annonce prête sur 2');
    expect(screen.getByTestId('radar-annonceur-a-faire')).toHaveTextContent('À faire · suivre la réclamation');
  });
});

describe('AC4 — plus de section vide', () => {
  it('annonceur neuf sans message : ni « Messages envoyés » ni « … en attente d’une issue », l’identité repliée avec son compte', async () => {
    files.to_contact = [7];
    await monter(ETATS.to_contact());
    const fiche = screen.getByTestId('radar-annonceur');
    expect(fiche).not.toHaveTextContent('Messages envoyés');
    expect(fiche).not.toHaveTextContent('en attente d’une issue');
    expect(screen.queryByTestId('radar-annonceur-historique')).not.toBeInTheDocument();
    expect(screen.getByTestId('radar-annonceur-repli-identite')).not.toHaveAttribute('open');
    expect(screen.getByTestId('radar-annonceur-repli-identite')).toHaveTextContent('Intermédiaire probable · 1 indice relevé');
  });

  it('un message envoyé : l’historique replié dit son compte', async () => {
    files.follow_up = [7];
    await monter(ETATS.follow_up_due());
    expect(screen.getByTestId('radar-annonceur-repli-historique')).toHaveTextContent('Historique (1)');
  });
});

describe('AC6 — viewer : « Réservé », aucune requête du Radar', () => {
  it('rien n’est lu, ni la fiche ni la file', async () => {
    serveur = ETATS.to_contact();
    rendre(<RadarAdvertiserCard id={7} vue={vueDesFiles(new URLSearchParams('queue=to_contact'))} />, { compte: COMPTE, gestes: VIEWER });
    expect(screen.getByText(/Cette page est réservée/)).toBeInTheDocument();
    await api.auRepos();
    expect(api.appels().filter((a) => a.chemin.startsWith('/api/admin/radar'))).toEqual([]);
  });
});

describe('Le champ de fichiers du dépôt', () => {
  it('traduit (« Choisir des captures »), et « Déposer la réponse » au second plan de « Saisir l’issue »', async () => {
    files.follow_up = [7];
    await monter(ETATS.follow_up_due());
    expect(screen.getByText('Choisir des captures')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Déposer la réponse' })).not.toHaveClass('bg-primary');
    expect(screen.getByRole('button', { name: 'Saisir l’issue' })).toHaveClass('bg-primary');
  });
});

// TCK-3062 — la fiche du téléphone (maquette `ReponseTelephone`) se recompose sans retirer un geste du bureau.
describe('Téléphone — chaque geste du bureau reste atteignable sous `md`', () => {
  it.each([
    ['reply_to_read', SUPPORT],
    ['follow_up_due', SUPPORT],
    ['to_contact', SUPPORT],
    ['consented', SUPPORT],
    ['consented', SUPER],
  ] as const)('%s (%s) : aucun geste masqué à 390 px, et le prochain geste en barre basse', async (etat, gestes) => {
    files[ETATS[etat]().state.queue!] = [7];
    await monter(ETATS[etat](), gestes);
    const fiche = screen.getByTestId('radar-annonceur');
    expect(fiche.querySelectorAll('button, a[href]').length).toBeGreaterThan(0);
    expect(gestesMasquesAuTelephone(fiche)).toEqual([]);
    // La tête d'état perd son cadre au téléphone, jamais son geste.
    expect(screen.getByTestId('radar-annonceur-etat')).toHaveClass('max-md:border-0');
  });
});
