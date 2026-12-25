import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

import { EntreeDInvitation } from '@/app/invitations/accept/EntreeDInvitation';
import { ConnexionParTelephone } from '@/components/auth/ConnexionParTelephone';
import { FeuilleSansCompte } from '@/components/publication/FeuilleSansCompte';
import { RadarClaimReception } from '@/components/radar-claim/RadarClaimReception';
import type { ApercuDInvitation } from '@/lib/invitation-apercu';
import { doublerLApi, type CorpsDeRefus } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

/**
 * Le recensement des écrans sans session qui doivent dire QUAND réessayer (P329.04) : chaque surface joue les mêmes
 * refus, et son texte affiché doit porter le délai. Une page de lien neuve, ou un écran de code neuf, s'ajoute à la table.
 *
 * - `phone.send_limit`, `phone.send_limit_day` : la borne de codes du numéro, dont l'API dit la phrase (TCK-622) ;
 * - `http.too_many_requests` : le limiteur de la route, avec ses secondes.
 */
const api = doublerLApi();

const LIMITEUR: CorpsDeRefus = { code: 'http.too_many_requests', message: 'Too Many Attempts.', retry_after: 599 };
const BORNE_DU_QUART_D_HEURE: CorpsDeRefus = { code: 'phone.send_limit', message: 'Trop de codes demandés pour ce numéro. Réessayez dans 9 min.', params: { minutes: 9 }, retry_after: 540 };
const BORNE_DU_JOUR: CorpsDeRefus = { code: 'phone.send_limit_day', message: "Trop de codes demandés aujourd'hui pour ce numéro. Réessayez dans 24 h.", params: { hours: 24 }, retry_after: 84_960 };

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
  readonly ecran: ReactNode;
  /** Ce que la page lit avant le refus. */
  readonly preparer?: () => void;
  /** Le geste qui reçoit le refus ; absent, c'est la lecture de la page. */
  readonly geste?: (user: UserEvent) => Promise<void>;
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

async function jouer(surface: Surface, statut: number, corps: CorpsDeRefus) {
  surface.preparer?.();
  api.refuser(surface.geste ? 'POST' : 'GET', surface.route, statut, corps);
  const user = userEvent.setup();
  rendre(surface.ecran, { compte: null });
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
