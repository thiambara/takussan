/**
 * P287.03 (TCK-3409, ADR-0133 § 14) — un refus se dit dans la surface restée ouverte, au-dessus de ses boutons, et non
 * dans un toast qui part seul. Une seule règle, jouée sur chaque surface : la raison y est une fois, avant le bouton ;
 * elle s'efface au nouvel essai et à la fermeture ; la surface ne se ferme pas pendant l'envoi (son refus serait perdu).
 *
 * Le passage outre d'un paiement en ligne est éprouvé avec son échéancier (`LeaseSchedule.test.tsx`).
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { FeuilleDuBien } from '@/components/accueil/admin/FeuilleDuBien';
import { UpgradeRequestStatus } from '@/components/agency/UpgradeRequestStatus';
import { AdminAgencySubscriptionPanel } from '@/components/billing/AdminAgencySubscriptionPanel';
import { AccesEtDepart } from '@/components/owners/fiche/AccesEtDepart';
import { InviteOwnerSheet } from '@/components/owners/InviteOwnerSheet';
import { InviteServiceProviderSheet } from '@/components/service-providers/InviteServiceProviderSheet';
import { ToastProvider, Toaster } from '@/components/ui/toast';
import { ApiError } from '@/lib/api';
import type { ModerationProperty } from '@/lib/queries/property-moderation';
import type { OwnerProfileDetail } from '@/lib/queries/owners';
import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import type { AgencyUpgradeRequest } from '@/types/agency-upgrade';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const api = doublerLApi();
type Utilisateur = ReturnType<typeof userEvent.setup>;

const RAISON = 'Ce geste n’est plus possible.';

function Rouvrable({ children }: { readonly children: (ouvert: boolean, changer: (o: boolean) => void) => ReactNode }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOuvert(true)}>Ouvrir</button>
      {children(ouvert, setOuvert)}
    </>
  );
}

const ouvrirPar = (nom: string) => async (user: Utilisateur) => user.click(await screen.findByRole('button', { name: nom }));

const BAILLEUR = {
  id: 12,
  user_id: 40,
  agency_id: 3,
  status: 'active',
  joined_at: null,
  departed_at: null,
  contact: { first_name: 'Awa', last_name: 'Ndiaye', full_name: 'Awa Ndiaye', email: 'awa@exemple.sn', phone: null },
  figures: null,
} as unknown as OwnerProfileDetail;
const ficheDuBailleur = () => <AccesEtDepart owner={BAILLEUR} agencyId={3} peutSuspendre peutRetirer devise="XOF" nom="Awa Ndiaye" />;

async function saisirLInvitation(user: Utilisateur) {
  await user.type(screen.getByLabelText('Email'), 'awa@exemple.sn');
  await user.type(screen.getByLabelText('Prénom'), 'Awa');
  await user.type(screen.getByLabelText('Nom'), 'Ndiaye');
}

const ABONNEMENT = {
  id: 11, agency_id: 3, plan_id: 2, status: 'active', trial_ends_at: null, ended_at: null,
  current_period_start: '2026-11-14T10:00:00+00:00', current_period_end: '2026-12-14T10:00:00+00:00',
  platform_fee_pct_override: null, limits_override: {}, effective_platform_fee_pct: 3, effective_limits: {},
  plan: null, created_at: null, updated_at: null,
};

interface Surface {
  readonly nom: string;
  readonly ui: () => ReactNode;
  readonly preparer?: () => void;
  readonly ouvrir: (user: Utilisateur) => Promise<unknown>;
  readonly saisir?: (user: Utilisateur) => Promise<void>;
  readonly methode: 'POST' | 'PATCH' | 'DELETE';
  readonly chemin: string;
  readonly refus: ApiError;
  readonly raison: string;
  readonly titre?: string;
  readonly envoyer: string;
  /** Le bouton qui ferme ; à défaut, la touche Échap (surface sans « Annuler »). */
  readonly fermer?: string;
}

const refusDeLApi = (statut = 409) => new ApiError(statut, { message: RAISON });

const SURFACES: readonly Surface[] = [
  {
    nom: 'inviter un bailleur',
    ui: () => <Rouvrable>{(o, changer) => <InviteOwnerSheet open={o} onOpenChange={changer} agencyId={7} />}</Rouvrable>,
    ouvrir: ouvrirPar('Ouvrir'),
    saisir: saisirLInvitation,
    methode: 'POST',
    chemin: '/api/agencies/7/owners/invite',
    refus: new ApiError(409, { code: 'owner.invite_departed', message: RAISON }),
    raison: 'Ce propriétaire a quitté votre agence : il ne peut pas y être invité de nouveau.',
    titre: "Impossible d'envoyer l'invitation",
    envoyer: "Envoyer l'invitation",
    fermer: 'Annuler',
  },
  {
    nom: 'inviter un prestataire',
    ui: () => <Rouvrable>{(o, changer) => <InviteServiceProviderSheet open={o} onOpenChange={changer} agencyId={7} />}</Rouvrable>,
    ouvrir: ouvrirPar('Ouvrir'),
    saisir: saisirLInvitation,
    methode: 'POST',
    chemin: '/api/agencies/7/service-providers/invite',
    refus: refusDeLApi(422),
    raison: RAISON,
    titre: "Impossible d'envoyer l'invitation",
    envoyer: "Envoyer l'invitation",
    fermer: 'Annuler',
  },
  {
    nom: 'retirer un bailleur',
    ui: ficheDuBailleur,
    preparer: () =>
      api.sur('GET', '/api/owners/12/departure', {
        data: {
          blocking: { properties: 0, leases: 0, positive_balance: 0, upcoming_payouts: 0, unpaid_out_pieces: 0 },
          balance: { remaining_to_pay: 0, as_of: '2026-12-24' },
          can_depart: true,
        },
      }),
    ouvrir: ouvrirPar('Retirer de l’agence'),
    methode: 'DELETE',
    chemin: '/api/owners/12',
    refus: refusDeLApi(),
    raison: RAISON,
    titre: 'Le bailleur n’a pas été retiré',
    envoyer: 'Retirer de l’agence',
    fermer: 'Annuler',
  },
  {
    nom: 'suspendre l’accès d’un bailleur',
    ui: ficheDuBailleur,
    ouvrir: ouvrirPar('Suspendre l’accès'),
    methode: 'POST',
    chemin: '/api/agencies/3/team/40/suspend',
    refus: refusDeLApi(422),
    raison: RAISON,
    titre: 'L’accès n’a pas été modifié',
    envoyer: 'Suspendre',
    fermer: 'Annuler',
  },
  {
    nom: 'révoquer une demande de passage en pro',
    ui: () => <UpgradeRequestStatus agencyId={4} request={{ id: 2, agency_id: 4, status: 'pending', submitted_at: null, reviewed_at: null, review_comment: null } as unknown as AgencyUpgradeRequest} />,
    ouvrir: ouvrirPar('Révoquer la demande'),
    methode: 'DELETE',
    chemin: '/api/agencies/4/upgrade-requests/2',
    refus: refusDeLApi(),
    raison: RAISON,
    titre: 'La demande n’a pas été révoquée',
    envoyer: 'Révoquer',
    fermer: 'Garder la demande',
  },
  {
    nom: 'valider un bien',
    ui: () => (
      <Rouvrable>
        {(o, changer) =>
          o ? (
            <FeuilleDuBien
              bien={{ id: 9, title: 'Appartement F3', price: 350_000, currency: 'XOF', main_photo_url: null, reference_number: null, owner: null } as unknown as ModerationProperty}
              onFermer={() => changer(false)}
              onRefuse={() => changer(false)}
            />
          ) : null
        }
      </Rouvrable>
    ),
    ouvrir: ouvrirPar('Ouvrir'),
    methode: 'POST',
    chemin: '/api/properties/9/approve',
    refus: refusDeLApi(422),
    raison: RAISON,
    envoyer: 'Valider le bien',
  },
  {
    nom: 'modifier les dérogations d’un abonnement',
    ui: () => <AdminAgencySubscriptionPanel agencyId={3} />,
    preparer: () => api.sur('GET', '/api/admin/agencies/3/subscription', { data: ABONNEMENT }),
    ouvrir: ouvrirPar('Modifier les dérogations…'),
    methode: 'PATCH',
    chemin: '/api/admin/agencies/3/subscription/overrides',
    refus: refusDeLApi(),
    raison: RAISON,
    titre: 'Enregistrement des dérogations impossible',
    envoyer: 'Enregistrer les dérogations',
  },
];

const surface = () => screen.getByRole('dialog');
const boutonDe = (s: Surface) => within(surface()).getByRole('button', { name: s.envoyer });

async function essuyerUnRefus(s: Surface): Promise<Utilisateur> {
  const user = userEvent.setup();
  s.preparer?.();
  api.sur(s.methode, s.chemin, () => {
    throw s.refus;
  });
  rendre(
    <ToastProvider>
      {s.ui()}
      <Toaster />
    </ToastProvider>,
    { gestes: SUPER_ADMIN },
  );
  await s.ouvrir(user);
  await screen.findByRole('dialog');
  await s.saisir?.(user);
  await user.click(await within(surface()).findByRole('button', { name: s.envoyer }));
  await screen.findByText(s.raison);
  return user;
}

describe.each(SURFACES)('P287.03 — $nom', (s) => {
  it('le refus se lit une fois, dans la surface, avant son bouton ; la saisie est gardée', async () => {
    await essuyerUnRefus(s);

    const alerte = within(surface()).getByRole('alert');
    expect(alerte).toHaveTextContent(s.raison);
    if (s.titre) expect(alerte).toHaveTextContent(s.titre);
    expect(alerte.compareDocumentPosition(boutonDe(s)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Aucun toast à côté : il répéterait la raison.
    expect(screen.getAllByText(s.raison)).toHaveLength(1);
    if (s.saisir) expect(screen.getByLabelText('Email')).toHaveValue('awa@exemple.sn');
  });

  it('un nouvel essai l’efface ; la surface reste ouverte pendant l’envoi et dit le second refus', async () => {
    const user = await essuyerUnRefus(s);
    const { promise, reject } = Promise.withResolvers<object>();
    api.sur(s.methode, s.chemin, () => promise);

    await user.click(boutonDe(s));
    await waitFor(() => expect(screen.queryByText(s.raison)).not.toBeInTheDocument());
    await waitFor(() => expect(api.appels(s.chemin).filter((a) => a.methode === s.methode)).toHaveLength(2));
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    reject(s.refus);
    expect(await within(surface()).findByText(s.raison)).toBeInTheDocument();
  });

  it('la fermeture l’efface', async () => {
    const user = await essuyerUnRefus(s);

    if (s.fermer) await user.click(within(surface()).getByRole('button', { name: s.fermer }));
    else await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await s.ouvrir(user);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByText(s.raison)).not.toBeInTheDocument();
  });
});

it('P287.03 — « Valider » un bien : un 403 ferme la feuille, et son toast reste', async () => {
  const s = SURFACES.find(({ nom }) => nom === 'valider un bien')!;
  await essuyerUnRefus({ ...s, refus: refusDeLApi(403), raison: 'Vous ne pouvez pas valider ce bien.' });
  await waitFor(() => expect(screen.queryByRole('button', { name: s.envoyer })).not.toBeInTheDocument());
});
