import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
// Le vrai traducteur, et non `mockTraductionsServeur` : celui-ci ne rend ni les valeurs ni les pluriels du délai.
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  const messages = await (await import('@/test/intl')).mockTraductionsServeur().getMessages();
  return { getTranslations: async (namespace?: never) => createTranslator({ locale: 'fr', messages: messages as Record<string, never>, namespace }) };
});
// La coque est un composant serveur asynchrone, que jsdom ne rend pas : elle n'a rien à dire du refus.
vi.mock('@/components/onboarding/OnboardingShell', () => ({ OnboardingShell: ({ children }: { children: ReactNode }) => children }));
vi.mock('@/lib/session', () => ({ getToken: async () => null }));

import { EcranFerme } from '@/app/invitations/accept/EcranFerme';
import { EntreeDInvitation } from '@/app/invitations/accept/EntreeDInvitation';
import PageDInvitation from '@/app/invitations/accept/page';
import { ConnexionParTelephone } from '@/components/auth/ConnexionParTelephone';
import { PageDuLienDAction } from '@/components/lien-d-action/PageDuLienDAction';
import { DigestUnsubscribeAction } from '@/components/notifications/DigestUnsubscribeAction';
import { FeuilleSansCompte } from '@/components/publication/FeuilleSansCompte';
import { RadarClaimReception } from '@/components/radar-claim/RadarClaimReception';
import { SearchAlertLinkAction } from '@/components/search-alerts/SearchAlertLinkAction';
import { ShareReception } from '@/components/share/ShareReception';
import type { ApercuDInvitation } from '@/lib/invitation-apercu';
import { doublerLApi, type CorpsDeRefus } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

/**
 * Le recensement des écrans sans session qui doivent dire QUAND réessayer (P329.04, P329.07) : chaque surface joue les mêmes
 * refus, et son texte affiché doit porter le délai. Une page de lien neuve, ou un écran de code neuf, s'ajoute à la table.
 *
 * - `phone.send_limit`, `phone.send_limit_day` : la borne de codes du numéro, dont l'API dit la phrase (TCK-622) ;
 * - `http.too_many_requests` : le limiteur de la route, avec ses secondes ;
 * - `maintenance.in_progress` : la fenêtre de maintenance, avec sa fin (TCK-3456).
 */
const api = doublerLApi();

const LIMITEUR: CorpsDeRefus = { code: 'http.too_many_requests', message: 'Too Many Attempts.', retry_after: 599 };
const BORNE_DU_QUART_D_HEURE: CorpsDeRefus = { code: 'phone.send_limit', message: 'Trop de codes demandés pour ce numéro. Réessayez dans 9 min.', params: { minutes: 9 }, retry_after: 540 };
const BORNE_DU_JOUR: CorpsDeRefus = { code: 'phone.send_limit_day', message: "Trop de codes demandés aujourd'hui pour ce numéro. Réessayez dans 24 h.", params: { hours: 24 }, retry_after: 84_960 };

const maintenance = (): CorpsDeRefus => ({
  code: 'maintenance.in_progress',
  message: 'Maintenance en cours. Réessayez dans quelques instants.',
  maintenance: { window: { ends_at: new Date(Date.now() + 3_600_000).toISOString() } },
});

const JETON = 'jeton-abc';
const INVITATION: ApercuDInvitation = {
  role: 'owner',
  agence: null,
  invitant: 'Aïssatou',
  destinataire: { canal: 'phone', masque: '77 ••• 45 67' },
  compteExistant: false,
  codeSeul: false,
  expireLe: null,
  inviteeLe: null,
  prerempli: { prenom: 'Moussa', nom: 'Ndiaye' },
  attente: { biens: null, intervention: null },
};
const RECLAMATION = {
  data: {
    advertiser: { first_name: 'Awa', phone_masked: '+221 •• ••• •• 67' },
    account: { state: 'new', space_name: 'Espace de Awa', viewer_is_owner: false, viewer_is_other: false, space: null, space_unavailable: false, space_unverified: false },
    listings: [],
    publishing: [],
    awaiting_review: [],
    awaiting_approval: [],
    published: [],
    terms_version: '2026-10-29',
    mandate: { properties_count: 1 },
    demand: null,
  },
};

interface Surface {
  readonly nom: string;
  readonly route: string;
  /** L'écran, ou le rendu d'une page serveur. */
  readonly ecran: ReactNode | (() => Promise<ReactNode>);
  /** Ce que la page lit avant le refus. */
  readonly preparer?: () => void;
  /** Le geste qui reçoit le refus ; absent, c'est la lecture de la page. */
  readonly geste?: (user: UserEvent) => Promise<void>;
  /** La méthode de la route refusée : par défaut `POST` pour un geste, `GET` pour une lecture. */
  readonly methode?: 'GET' | 'POST';
}

const drapeau = () => void api.sur('GET', '/api/auth/oauth/providers', { data: { providers: [], phone_login: true } });
const cliquer = (nom: string) => async (user: UserEvent) => user.click(await screen.findByRole('button', { name: nom }));
const saisirLeNumero = async (user: UserEvent) => {
  fireEvent.change(await screen.findByLabelText('Votre numéro'), { target: { value: '771234567' } });
  await cliquer('Recevoir un code')(user);
};
const ouvrirLaReclamation = () => void api.sur('GET', `/api/radar/claims/${JETON}`, RECLAMATION);

const CODES: readonly Surface[] = [
  {
    nom: 'invitation, demande du code',
    route: `/api/public/invitations/${JETON}/code`,
    ecran: <EntreeDInvitation jeton={JETON} connecte={false} apercu={INVITATION} />,
    preparer: drapeau,
    geste: cliquer('Continuer avec mon numéro'),
  },
  {
    nom: 'invitation, vérification du code',
    route: `/api/public/invitations/${JETON}/verify`,
    ecran: <EntreeDInvitation jeton={JETON} connecte={false} apercu={INVITATION} />,
    preparer: () => {
      drapeau();
      api.sur('POST', `/api/public/invitations/${JETON}/code`, { data: { retry_after: 60 } });
    },
    geste: async (user) => {
      await cliquer('Continuer avec mon numéro')(user);
      fireEvent.change(await screen.findByLabelText('Code reçu par SMS'), { target: { value: '123456' } });
    },
  },
  {
    nom: 'connexion, demande du code',
    route: '/api/auth/phone/request-code',
    ecran: <ConnexionParTelephone onConnecte={vi.fn()} onEmail={vi.fn()} />,
    preparer: drapeau,
    geste: saisirLeNumero,
  },
  {
    nom: 'connexion, vérification du code',
    route: '/api/auth/phone/verify-code',
    ecran: <ConnexionParTelephone onConnecte={vi.fn()} onEmail={vi.fn()} />,
    preparer: () => {
      drapeau();
      api.sur('POST', '/api/auth/phone/request-code', { data: { retry_after: 60 } });
    },
    geste: async (user) => {
      await saisirLeNumero(user);
      fireEvent.change(await screen.findByLabelText('Code reçu par SMS'), { target: { value: '123456' } });
    },
  },
  {
    nom: 'publication sans compte, demande du code',
    route: '/api/auth/phone/request-code',
    ecran: <FeuilleSansCompte ouverte onFermer={vi.fn()} rappel={null} envoi={false} onEmail={vi.fn()} onPublier={vi.fn()} />,
    geste: saisirLeNumero,
  },
  {
    nom: 'réclamation du Radar, demande du code',
    route: `/api/radar/claims/${JETON}/otp`,
    ecran: <RadarClaimReception token={JETON} />,
    preparer: ouvrirLaReclamation,
    geste: async (user) => {
      await user.click(await screen.findByRole('checkbox', { name: /conditions d'utilisation/ }));
      await cliquer('Recevoir le code par SMS')(user);
    },
  },
  {
    nom: 'réclamation du Radar, « Ce n’est pas moi »',
    route: `/api/radar/claims/${JETON}/decline`,
    ecran: <RadarClaimReception token={JETON} />,
    preparer: ouvrirLaReclamation,
    geste: async (user) => {
      await cliquer('Ce n’est pas moi')(user);
      await cliquer('Confirmer')(user);
    },
  },
];

/** La forme d'un jeton d'alerte (base64url de 32 octets) et d'une signature d'URL. */
const JETON_D_ALERTE = 'Zm9vYmFyYmF6cXV4cXV1eGNvcmdlZ3JhdWx0Z2FycGx5';
const SIGNATURE = 'a'.repeat(64);
const DOCUMENT = { data: { token: JETON, document: { id: 4, name: 'Bail signé.pdf', type: 'other', size: 2048 }, expires_at: null, downloads_count: 0, max_downloads: null } };

const LIENS: readonly Surface[] = [
  {
    nom: 'alerte, désinscription',
    route: '/api/public/search-alerts/unsubscribe',
    ecran: <SearchAlertLinkAction mode="unsubscribe" token={JETON_D_ALERTE} />,
    preparer: () => void api.refuser('GET', '/api/public/search-alerts/by-token', 500, {}),
    geste: cliquer('Me désinscrire'),
  },
  {
    nom: 'résumé par courriel, désabonnement',
    route: '/api/notifications/digest/unsubscribe/42',
    ecran: <DigestUnsubscribeAction user="42" expires="1893456000" signature={SIGNATURE} />,
    geste: cliquer('Me désabonner'),
  },
  { nom: 'document partagé, lecture', route: `/api/share/${JETON}`, ecran: <ShareReception token={JETON} /> },
  {
    nom: 'document partagé, téléchargement',
    route: `/api/share/${JETON}/download`,
    ecran: <ShareReception token={JETON} />,
    preparer: () => void api.sur('GET', `/api/share/${JETON}`, DOCUMENT),
    geste: cliquer('Télécharger'),
    methode: 'GET',
  },
  {
    nom: 'invitation, lecture au serveur',
    route: `/api/public/invitations/${JETON}`,
    ecran: () => PageDInvitation({ searchParams: Promise.resolve({ token: JETON }) }),
  },
  {
    nom: 'invitation expirée, demande d’une nouvelle',
    route: `/api/public/invitations/${JETON}/renewal-request`,
    ecran: <EcranFerme etat="expiree" jeton={JETON} />,
    geste: cliquer('Demander une nouvelle invitation'),
  },
];

/** Le 429 du lien d'action a son propre écran (TCK-2983) : seule la maintenance l'éprouve ici. */
const LIEN_D_ACTION: Surface = { nom: 'lien d’action, lecture', route: `/api/a/${JETON}`, ecran: <PageDuLienDAction jeton={JETON} /> };

async function jouer(surface: Surface, statut: number, corps: CorpsDeRefus) {
  surface.preparer?.();
  api.refuser(surface.methode ?? (surface.geste ? 'POST' : 'GET'), surface.route, statut, corps);
  const user = userEvent.setup();
  rendre(typeof surface.ecran === 'function' ? await surface.ecran() : surface.ecran, { compte: null });
  await surface.geste?.(user);
  await waitFor(() => expect(api.appels(surface.route)).not.toHaveLength(0));
}

describe.each(CODES)('$nom', (surface) => {
  it.each([
    ['la borne du quart d’heure', BORNE_DU_QUART_D_HEURE, 'Trop de codes demandés pour ce numéro. Réessayez dans 9 min.'],
    ['la borne du jour', BORNE_DU_JOUR, "Trop de codes demandés aujourd'hui pour ce numéro. Réessayez dans 24 h."],
    ['le limiteur de la route', LIMITEUR, 'Trop de tentatives. Réessayez dans 10 min.'],
  ])('%s dit son délai', async (_refus, corps, attendu) => {
    await jouer(surface, 429, corps);
    expect(await screen.findByText(attendu)).toBeInTheDocument();
  });
});

describe.each(LIENS)('$nom', (surface) => {
  it('le limiteur de la route dit son délai', async () => {
    await jouer(surface, 429, LIMITEUR);
    expect(await screen.findByText('Trop de tentatives. Réessayez dans 10 min.')).toBeInTheDocument();
  });
});

describe.each([...CODES, ...LIENS, LIEN_D_ACTION])('$nom', (surface) => {
  it('une fenêtre de maintenance dit sa fin', async () => {
    await jouer(surface, 503, maintenance());
    expect(await screen.findByText(/^Maintenance en cours jusqu'au .+ Réessayez ensuite\.$/)).toBeInTheDocument();
  });
});
