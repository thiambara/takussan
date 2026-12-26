import { fireEvent, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

import { EntreeDInvitation } from '@/app/invitations/accept/EntreeDInvitation';
import { ConnexionParTelephone } from '@/components/auth/ConnexionParTelephone';
import { FeuilleSansCompte } from '@/components/publication/FeuilleSansCompte';
import type { ApercuDInvitation } from '@/lib/invitation-apercu';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

/**
 * TCK-3789 (P329.05) — un numéro étranger juste n'est pas « pas valide » : l'API refuse son INDICATIF
 * (`phone_country_not_allowed`), et l'écran le dit, avec l'autre voie quand il en a une. Par SMS aussi, le
 * mot de passe se propose : l'API y réclame une adresse (TCK-3859). Partagée, elle ne s'ouvre que par le code.
 */
const api = doublerLApi();
const JETON = 'jeton-abc';
const REFUS = 'Les codes par SMS ne sont pas envoyés vers cet indicatif.';

function invitation(canal: 'email' | 'phone', codeSeul = false): ReactNode {
  const apercu: ApercuDInvitation = {
    role: 'owner',
    agence: null,
    invitant: 'Aïssatou',
    destinataire: { canal, masque: canal === 'email' ? 'm•••@gmail.com' : '+33 ••• 56 78' },
    compteExistant: false,
    codeSeul,
    expireLe: null,
    inviteeLe: null,
    prerempli: { prenom: 'Moussa', nom: 'Ndiaye' },
    attente: { biens: null, intervention: null },
  };
  return <EntreeDInvitation jeton={JETON} connecte={false} apercu={apercu} />;
}

const CODE_D_INVITATION = `/api/public/invitations/${JETON}/code`;
const CODE_DE_CONNEXION = '/api/auth/phone/request-code';

describe.each([
  { nom: 'la connexion', ecran: <ConnexionParTelephone onConnecte={vi.fn()} onEmail={vi.fn()} />, route: CODE_DE_CONNEXION, champ: 'Votre numéro', bouton: 'Recevoir un code', attendu: `${REFUS} Utilisez plutôt un e-mail.` },
  { nom: 'la publication sans compte', ecran: <FeuilleSansCompte ouverte onFermer={vi.fn()} rappel={null} envoi={false} onEmail={vi.fn()} onPublier={vi.fn()} />, route: CODE_DE_CONNEXION, champ: 'Votre numéro', bouton: 'Recevoir un code', attendu: `${REFUS} Utilisez plutôt un e-mail.` },
  { nom: 'l’invitation par e-mail', ecran: invitation('email'), route: CODE_D_INVITATION, champ: 'Votre numéro', bouton: 'Continuer avec mon numéro', attendu: `${REFUS} Utilisez plutôt un mot de passe.` },
  { nom: 'l’invitation par SMS', ecran: invitation('phone'), route: CODE_D_INVITATION, champ: null, bouton: 'Continuer avec mon numéro', attendu: `${REFUS} Utilisez plutôt un mot de passe.` },
  { nom: 'l’invitation partagée', ecran: invitation('phone', true), route: CODE_D_INVITATION, champ: null, bouton: 'Continuer avec mon numéro', attendu: REFUS },
])('$nom', ({ ecran, route, champ, bouton, attendu }) => {
  async function demander(corps: { code?: string; message: string; errors?: Record<string, string[]> }): Promise<string | null> {
    api.sur('GET', '/api/auth/oauth/providers', { data: { providers: [], phone_login: true } });
    api.refuser('POST', route, 422, corps);
    rendre(ecran, { compte: null });
    if (champ) fireEvent.change(await screen.findByLabelText(champ), { target: { value: '+33612345678' } });
    fireEvent.click(await screen.findByRole('button', { name: bouton }));
    return (await screen.findByRole('alert')).textContent;
  }

  it('un indicatif non servi se dit, avec l’autre voie de l’écran s’il en a une', async () => {
    expect(await demander({ code: 'phone_country_not_allowed', message: 'brut' })).toBe(attendu);
  });

  it('un numéro mal formé reste « pas valide »', async () => {
    expect(await demander({ message: 'Le numéro est invalide.', errors: { phone: ['Le numéro est invalide.'] } })).toMatch(/^Ce numéro n’est pas valide\./);
  });
});
