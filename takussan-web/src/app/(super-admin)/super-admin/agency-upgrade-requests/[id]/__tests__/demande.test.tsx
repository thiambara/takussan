import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DemandeDePassage } from '@/components/admin/super/passages/DemandeDePassage';
import { Toaster, ToastProvider } from '@/components/ui/toast';
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

/**
 * TCK-3086 (audit 09, chantier F ; décision 3b) — une demande de passage, en page : la conséquence avant le geste,
 * « Approuver » désactivé avec sa raison quand le KYC manque, « Relancer pour le KYC ». Absorbe les tests de la page
 * d'avant (TCK-1003 : blocage sans KYC vérifié ; TCK-1744 : le retour rend la liste quittée).
 */
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };
const MAINTENANT = new Date('2026-12-03T10:00:00Z');

const demande = (id: number, extra: Record<string, unknown> = {}) => ({
  id, agency_id: 11, submitted_by: 53, rc: 'SN-THS-2025-B-0217', ninea: '0071882023922', rib_pro: 'SN08 0100 1520 0360 0418',
  company_legal_name: 'Keur Fatou Immobilier SARL', address_fiscale: 'Cité Ballabey, Thiès', planned_agents_count: 4,
  status: 'pending', submitted_at: '2026-12-02T09:00:00Z', reviewed_by: null, reviewed_at: null, review_comment: null,
  created_at: null, updated_at: null, resubmit_of_id: null,
  shared_identifiers: { ninea: [], rib_pro: [] },
  agency: {
    id: 11, name: 'Keur Fatou Immobilier', slug: 'keur-fatou', kind: 'individual', status: 'active', kyc_status: 'verified',
    kyc_reviewed_at: '2026-11-21T10:00:00Z', kyc_reviewer_name: 'Cheikh Ba', created_at: '2025-03-01T00:00:00Z',
  },
  submitter: { id: 53, first_name: 'Fatou', last_name: 'Sow', email: 'fatou.sow@keurfatou.sn', phone: '+221775081142' },
  offer: { plan: { code: 'pro', label: 'Pro' }, monthly_amount: '25000.00', currency: 'XOF', starts: 'on_approval' },
  last_kyc_reminder_at: null,
  reviewer: null,
  documents: [{ id: 5, name: 'Statuts signés.pdf', type: 'statuts', media_url: 'https://api.test/media/5?signature=x' }],
  counts: { properties: 6, other_requests: 1 },
  ...extra,
});

const FATOU = demande(3);
const AMINATA = demande(1, {
  company_legal_name: 'Studio d’Aminata SARL', submitted_at: '2026-11-12T09:00:00Z', documents: [],
  agency: { ...FATOU.agency, id: 14, name: 'Studio d’Aminata', kyc_status: null, kyc_reviewed_at: null, kyc_reviewer_name: null },
  submitter: { id: 51, first_name: 'Aminata', last_name: 'Ndiaye', email: 'aminata@studio.sn', phone: null },
});

const api = doublerLApi();
api.sur('GET', '/api/admin/agency-upgrade-requests/3', { data: FATOU });
api.sur('GET', '/api/admin/agency-upgrade-requests/1', { data: AMINATA });

const monter = (id: number, url = '') => {
  const rendu = rendre(
    <ToastProvider>
      <DemandeDePassage id={id} />
      <Toaster />
    </ToastProvider>,
    { compte: { utilisateur: { id: 1, roles: [] } }, gestes: SUPER, url },
  );
  // La pastille de la colonne de la coque : une lecture déjà en cache, que la décision doit invalider.
  rendu.client.setQueryData(['super-admin', 'agency-upgrade-requests', 'pending-count'], 3);
  return rendu;
};

const colonne = () => screen.getByTestId('colonne-de-decision');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(MAINTENANT);
});
afterEach(() => vi.useRealTimers());

describe('AC2 — KYC vérifié : la conséquence avant le geste, répétée par la confirmation', () => {
  it('dit « 25 000 F CFA par mois » avant tout clic, la confirmation répète la phrase, un seul POST approve', async () => {
    api.sur('POST', '/api/admin/agency-upgrade-requests/3/approve', { data: { ...FATOU, status: 'approved' } });
    const user = userEvent.setup();
    const { client } = monter(3);
    await screen.findByTestId('colonne-de-decision');

    // P337.01 — l'onglet nomme le demandeur.
    expect(document.title).toBe('Demande de Fatou Sow · Console Takussan');
    const consequence = within(colonne()).getByTestId('consequence-de-l-approbation');
    expect(consequence).toHaveTextContent('L’approbation ouvre l’abonnement Pro');
    expect(consequence.textContent).toMatch(/25\s000\sF\sCFA par mois · dès aujourd’hui · Fatou Sow devient admin de Keur Fatou Immobilier et peut inviter ses 4 agents\./);
    expect(within(colonne()).getByText('KYC vérifié le 21 nov. par Cheikh Ba')).toBeInTheDocument();
    expect(api.appels().filter((a) => a.methode === 'POST')).toEqual([]);

    await user.click(within(screen.getByTestId('verbes-de-la-colonne')).getByRole('button', { name: /Approuver/ }));
    const dialogue = await screen.findByRole('dialog');
    expect(within(dialogue).getByRole('heading', { name: /Approuver la demande de Fatou Sow \?/ })).toBeInTheDocument();
    expect(dialogue.textContent).toMatch(/25\s000\sF\sCFA par mois · dès aujourd’hui/);
    // Le commentaire est facultatif, et compté (« n / 2000 »).
    await user.type(within(dialogue).getByRole('textbox'), 'RAS');
    expect(within(dialogue).getByText(/3 \/ 2000/)).toBeInTheDocument();
    await user.click(within(dialogue).getByRole('button', { name: 'Approuver' }));

    await waitFor(() => expect(api.appels('/api/admin/agency-upgrade-requests/3/approve')).toHaveLength(1));
    expect(api.appels('/api/admin/agency-upgrade-requests/3/approve')[0].corps).toEqual({ comment: 'RAS' });
    // AC7 — la pastille de la colonne est invalidée après la décision.
    await waitFor(() => expect(client.getQueryState(['super-admin', 'agency-upgrade-requests', 'pending-count'])?.isInvalidated).toBe(true));
  });

  it('offre indisponible : « Approuver » désactivé, l’approbation serait refusée', async () => {
    api.sur('GET', '/api/admin/agency-upgrade-requests/3', { data: { ...FATOU, offer: null } });
    monter(3);
    await screen.findByTestId('colonne-de-decision');
    expect(within(colonne()).getByTestId('offre-indisponible')).toHaveTextContent('Le plan du passage est indisponible : l’approbation sera refusée.');
    expect(within(screen.getByTestId('verbes-de-la-colonne')).getByRole('button', { name: /Approuver/ })).toBeDisabled();
  });
});

describe('AC3 — KYC à compléter : désactivé avec sa raison, et la relance', () => {
  it('« Approuver » désactivé, sa raison lue ; « Relancer » appelle remind-kyc une fois puis dit « aujourd’hui »', async () => {
    api.sur('POST', '/api/admin/agency-upgrade-requests/1/remind-kyc', { data: { last_kyc_reminder_at: MAINTENANT.toISOString() } });
    const user = userEvent.setup();
    monter(1);
    await screen.findByTestId('colonne-de-decision');

    const raison = within(colonne()).getByText('On ne peut pas approuver tant que le KYC n’est pas vérifié. Relancez Aminata Ndiaye : ce message lui sera envoyé.');
    const approuver = within(screen.getByTestId('verbes-de-la-colonne')).getByRole('button', { name: /Approuver/ });
    expect(approuver).toBeDisabled();
    expect(approuver).toHaveAttribute('aria-describedby', raison.id);
    expect(within(colonne()).getByText(/Votre demande de passage en agence professionnelle est en attente/)).toBeInTheDocument();
    expect(within(colonne()).getByTestId('derniere-relance')).toHaveTextContent('Dernière relance : aucune · demande reçue il y a 21 j.');
    // Au téléphone, la barre du bas dit la même raison.
    expect(within(screen.getByTestId('barre-de-decision-du-passage')).getByRole('button', { name: /Approuver/ })).toBeDisabled();

    await user.click(within(colonne()).getByRole('button', { name: /Relancer pour le KYC/ }));
    await waitFor(() => expect(api.appels('/api/admin/agency-upgrade-requests/1/remind-kyc')).toHaveLength(1));
    expect(await within(colonne()).findByText(/Dernière relance : aujourd’hui/)).toBeInTheDocument();
  });

  it('un refus `remind_too_soon` se lit traduit', async () => {
    api.refuser('POST', '/api/admin/agency-upgrade-requests/1/remind-kyc', 422, {
      code: 'agency_upgrade.remind_too_soon', message: 'A reminder was already sent less than 24 hours ago.',
    });
    const user = userEvent.setup();
    monter(1);
    await user.click(within(await screen.findByTestId('colonne-de-decision')).getByRole('button', { name: /Relancer pour le KYC/ }));
    expect(await screen.findByText('Une relance a déjà été envoyée il y a moins de 24 heures : réessayez demain.')).toBeInTheDocument();
  });
});

describe('AC7 — non-régression de la demande', () => {
  it('récapitulatif complet, NINEA et RIB masqués avec « afficher », historique et fiche agence', async () => {
    const user = userEvent.setup();
    monter(3);
    const societe = await screen.findByTestId('bloc-societe');
    for (const texte of ['Keur Fatou Immobilier SARL', 'Cité Ballabey, Thiès', 'SN-THS-2025-B-0217', '•••• 3922', '•••• 0418']) {
      expect(within(societe).getByText(texte)).toBeInTheDocument();
    }
    expect(within(societe).queryByText('0071882023922')).toBeNull();
    await user.click(within(societe).getByRole('button', { name: 'Afficher le NINEA en clair' }));
    expect(within(societe).getByText('0071882023922')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Récap|User #|Demande #|\bRC\b|upgrade/);

    const historique = screen.getByTestId('bloc-historique');
    expect(within(historique).getByText('Compte individuel')).toBeInTheDocument();
    expect(within(historique).getByRole('link', { name: 'Ouvrir la fiche agence' })).toHaveAttribute('href', '/super-admin/agencies/11');
    expect(within(screen.getByTestId('bloc-demandeur')).getByRole('link', { name: 'Ouvrir sa fiche' })).toHaveAttribute('href', '/super-admin/users/53');
    expect(screen.getByText('Statuts de la société · 1 pièce')).toBeInTheDocument();
  });

  it('identifiants partagés (TCK-601) et « Aucun document attaché. »', async () => {
    api.sur('GET', '/api/admin/agency-upgrade-requests/3', {
      data: { ...FATOU, documents: [], shared_identifiers: { ninea: [{ id: 9, name: 'Autre Agence' }], rib_pro: [] } },
    });
    monter(3);
    expect(await screen.findByTestId('kyc-shared-identifiers')).toHaveTextContent('Autre Agence');
    expect(screen.getByText('Aucun document attaché.')).toBeInTheDocument();
    expect(within(colonne()).getByText('NINEA ou RIB déjà porté par une autre agence')).toBeInTheDocument();
  });

  it('rejet : motifs fréquents en jetons, motif ≥ 5, la note dit ce que la demandeuse recevra', async () => {
    api.sur('POST', '/api/admin/agency-upgrade-requests/3/reject', { data: { ...FATOU, status: 'rejected' } });
    const user = userEvent.setup();
    monter(3);
    await user.click(within(await screen.findByTestId('verbes-de-la-colonne')).getByRole('button', { name: 'Rejeter…' }));
    const dialogue = await screen.findByRole('dialog');
    expect(within(dialogue).getByRole('heading', { name: /Rejeter la demande de Fatou Sow \?/ })).toBeInTheDocument();
    expect(within(dialogue).getByText('Fatou Sow recevra ce motif et pourra déposer une nouvelle demande. Son compte reste tel quel.')).toBeInTheDocument();
    const confirmer = within(dialogue).getByRole('button', { name: 'Rejeter la demande' });
    expect(confirmer).toBeDisabled();
    await user.click(within(dialogue).getByRole('button', { name: 'Statuts non signés' }));
    expect(within(dialogue).getByRole('textbox')).toHaveValue('Statuts non signés');
    await user.click(confirmer);
    await waitFor(() => expect(api.appels('/api/admin/agency-upgrade-requests/3/reject')).toHaveLength(1));
    expect(api.appels('/api/admin/agency-upgrade-requests/3/reject')[0].corps).toEqual({ comment: 'Statuts non signés' });
  });

  it('une demande tranchée se lit : statut, date, par, commentaire — et aucun verbe', async () => {
    api.sur('GET', '/api/admin/agency-upgrade-requests/3', {
      data: {
        ...FATOU, status: 'rejected', reviewed_at: '2026-11-04T10:00:00Z', review_comment: 'RCCM au nom d’une autre société',
        reviewer: { id: 2, first_name: 'Cheikh', last_name: 'Ba', email: 'cheikh@takussan.sn' },
      },
    });
    monter(3);
    const tranchee = await screen.findByTestId('decision-tranchee');
    expect(within(tranchee).getByText('Rejetée')).toBeInTheDocument();
    expect(within(tranchee).getByText('Cheikh Ba')).toBeInTheDocument();
    expect(within(tranchee).getByText('RCCM au nom d’une autre société')).toBeInTheDocument();
    expect(within(tranchee).getByText(/4 nov\. 2026/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Approuver|Rejeter/ })).toBeNull();
    expect(screen.queryByTestId('barre-de-decision-du-passage')).toBeNull();
  });

  it('le retour rend la liste quittée, bornée (TCK-1744)', async () => {
    monter(3, `liste=${encodeURIComponent('status=decided&x=1')}`);
    expect(await screen.findByRole('link', { name: 'Retour aux passages en agence' }))
      .toHaveAttribute('href', '/super-admin/agency-upgrade-requests?status=decided');
  });
});
