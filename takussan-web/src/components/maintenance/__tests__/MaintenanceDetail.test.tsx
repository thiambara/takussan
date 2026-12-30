import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { withIntl } from '@/test/intl';
import { MaintenanceDetail } from '../MaintenanceDetail';
import type { MaintenanceAbilities, MaintenanceRequest } from '@/types/maintenance';

const mutation = {
  mutate: vi.fn(),
  mutateAsync: vi.fn(),
  isPending: false,
  isError: false,
};

const maintenanceQuery = {
  data: undefined as { data: MaintenanceRequest } | undefined,
  isLoading: false,
  isError: false,
  error: null,
};

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/lib/queries/maintenance', async () => {
  const actual = await vi.importActual<typeof import('@/lib/queries/maintenance')>(
    '@/lib/queries/maintenance',
  );
  return {
    ...actual,
    useMaintenanceRequest: () => maintenanceQuery,
    useRequestMaintenanceQuote: () => mutation,
    useApproveMaintenanceQuote: () => mutation,
    useReopenMaintenanceQuote: () => mutation,
    useStartMaintenance: () => mutation,
    useSubmitMaintenanceQuote: () => mutation,
    useRejectMaintenanceQuote: () => mutation,
    useAcceptMaintenance: () => mutation,
    useDeclineMaintenance: () => mutation,
    useConfirmMaintenanceResolution: () => mutation,
    useContestMaintenanceResolution: () => mutation,
    useUploadMaintenancePhotos: () => mutation,
    useCompleteMaintenanceRequest: () => mutation,
    useTransitionMaintenanceStatus: () => transitionMutation,
    useUpdateMaintenanceRequest: () => updateMutation,
    useAssignableProviders: () => ({ data: { data: [] }, isError: false }),
    useAssignableStaff: () => ({ data: { data: [] }, isError: false }),
  };
});

// TCK-592 — la mutation générique (`PUT …/status`) et l'assignation (`PATCH`) sont isolées : les
// critères portent précisément sur ce qu'elles reçoivent, et sur ce qu'elles ne reçoivent JAMAIS.
const transitionMutation = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false, isError: false };
const updateMutation = {
  mutate: vi.fn(),
  mutateAsync: vi.fn().mockResolvedValue({}),
  isPending: false,
  isError: false,
  error: null,
};

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 99, agency_id: 3, roles: ['agent'] }, token: 't' }),
}));

// L'invitation monte un client de requêtes : hors sujet ici, son lien profond est testé à part.
vi.mock('@/components/service-providers/InviteServiceProviderSheet', () => ({
  InviteServiceProviderSheet: () => null,
}));

const NO_ABILITIES: MaintenanceAbilities = {
  can_manage_quotes: false,
  can_request_quote: false,
  can_decide_quote: false,
  can_view_quote_pdf: false,
  can_submit_quote: false,
  can_accept: false,
  can_decline: false,
  can_assign: false,
  can_complete: false,
  can_upload_before_photos: false,
  can_confirm_resolution: false,
  can_contest_resolution: false,
  transitions: [],
};

/**
 * ⚠ TCK-292 (lot I) — ce test montait un jeu de messages STUB de six clés. Tout l'écran étant
 * passé au dictionnaire, un stub rendrait désormais des CLÉS et non des libellés : le harnais
 * `withIntl` charge le VRAI `fr.json`, donc les assertions françaises ci-dessous portent sur ce
 * que l'utilisateur lit. Aucune d'elles n'a été modifiée.
 */
function wrap(ui: React.ReactElement) {
  return withIntl(ui);
}

function makeRequest(overrides: Partial<MaintenanceRequest> = {}): MaintenanceRequest {
  return {
    id: 7,
    property_id: 44,
    lease_id: null,
    requester_id: 12,
    assigned_to: 13,
    title: 'Fuite sous évier',
    description: 'Une fuite est visible dans la cuisine.',
    category: 'plumbing',
    priority: 'high',
    status: 'quote_submitted',
    estimated_cost: null,
    actual_cost: null,
    quote_amount: 125000,
    quote_currency: 'XOF',
    quote_submitted_at: '2026-05-06T10:00:00.000Z',
    quote_decision_at: null,
    quote_decision_by_id: null,
    quote_rejection_reason: null,
    scheduled_at: '2026-05-08T09:00:00.000Z',
    started_at: null,
    completed_at: null,
    resolution_notes: null,
    created_at: '2026-05-06T08:00:00.000Z',
    property: {
      id: 44,
      title: 'Villa Ngor',
      slug: 'villa-ngor',
      location: { full: 'Ngor, Dakar, Sénégal' },
    },
    requester: { id: 12, name: 'Mamadou Fall', email: 'mamadou@example.test' },
    assignee: { id: 13, name: 'Awa Diop', email: 'awa@example.test' },
    // Le donneur d'ordre par défaut : les tests antérieurs à TCK-592 lisaient la fiche comme lui.
    abilities: { ...NO_ABILITIES, can_manage_quotes: true, can_decide_quote: true, transitions: ['cancelled'] },
    ...overrides,
  };
}

describe('<MaintenanceDetail>', () => {
  beforeEach(() => {
    maintenanceQuery.isLoading = false;
    maintenanceQuery.isError = false;
    maintenanceQuery.error = null;
    maintenanceQuery.data = { data: makeRequest() };
    mutation.mutate.mockClear();
    mutation.mutateAsync.mockClear();
    transitionMutation.mutate.mockClear();
    transitionMutation.mutateAsync.mockClear();
    updateMutation.mutateAsync.mockClear();
  });

  it('P328.07 (TCK-3856) — le coût réel se dit dans la devise de l’agence', () => {
    maintenanceQuery.data = { data: makeRequest({ actual_cost: 120, property: { id: 44, title: 'Villa Ngor', slug: null, agency: { id: 1, name: 'Dakar Immo', currency: 'EUR' } } }) };
    render(wrap(<MaintenanceDetail id={7} />));
    expect(screen.getByText(/^120,00\s€$/)).toBeInTheDocument();
  });

  it('renders property and people with readable labels instead of raw ids', () => {
    render(wrap(<MaintenanceDetail id={7} />));

    expect(screen.getByRole('heading', { name: 'Fuite sous évier' })).toBeInTheDocument();
    const propertyLink = screen.getByRole('link', { name: /Villa Ngor/i });
    expect(propertyLink).toHaveAttribute('href', '/app/properties/44');
    expect(screen.getByText('Ngor, Dakar, Sénégal')).toBeInTheDocument();
    expect(screen.getByText('Mamadou Fall')).toBeInTheDocument();
    expect(screen.getByText('Awa Diop')).toBeInTheDocument();
    expect(screen.queryByText(/Bien #/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Utilisateur #/i)).not.toBeInTheDocument();
  });

  it('localizes status, priority and quote decision labels', () => {
    render(wrap(<MaintenanceDetail id={7} />));

    expect(screen.getByText('Élevée')).toBeInTheDocument();
    expect(screen.getAllByText('Devis soumis').length).toBeGreaterThan(0);

    const quoteSection = screen.getByRole('heading', { name: 'Devis' }).closest('div');
    expect(quoteSection).not.toBeNull();
    expect(within(quoteSection!).getByText('En attente de décision')).toBeInTheDocument();
    expect(within(quoteSection!).getByText('Montant')).toBeInTheDocument();
    expect(within(quoteSection!).getByText('Soumis le')).toBeInTheDocument();
  });

  it('hides status actions when the request is terminal', () => {
    maintenanceQuery.data = { data: makeRequest({ status: 'closed', priority: 'normal' }) };

    render(wrap(<MaintenanceDetail id={7} />));

    expect(screen.getByText(/état terminal/i)).toHaveTextContent('Clôturée');
    expect(screen.queryByRole('button', { name: 'Devis approuvé' })).not.toBeInTheDocument();
  });

  describe('TCK-592 — AC19 : chaque action naît des abilities', () => {
    it("prestataire, devis soumis : ni « Approuver » ni « Annuler »", () => {
      maintenanceQuery.data = {
        data: makeRequest({ status: 'quote_submitted', abilities: { ...NO_ABILITIES, can_view_quote_pdf: true } }),
      };

      render(wrap(<MaintenanceDetail id={7} />));

      expect(screen.queryByRole('button', { name: /approuver/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Annulée' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /refuser le devis/i })).not.toBeInTheDocument();
    });

    it('prestataire, devis refusé : le formulaire est là, et aucun bouton ne part en PUT …/status', () => {
      maintenanceQuery.data = {
        data: makeRequest({ status: 'rejected', abilities: { ...NO_ABILITIES, can_submit_quote: true } }),
      };

      render(wrap(<MaintenanceDetail id={7} />));

      expect(screen.getByRole('heading', { name: 'Soumettre un nouveau devis' })).toBeInTheDocument();
      for (const button of screen.getAllByRole('button')) {
        fireEvent.click(button);
      }
      expect(transitionMutation.mutate).not.toHaveBeenCalled();
      expect(transitionMutation.mutateAsync).not.toHaveBeenCalled();
    });

    it("agence : pas de formulaire de devis, et un bloc d'assignation qui PATCH le champ changé, lui seul (TCK-3961)", async () => {
      maintenanceQuery.data = {
        data: makeRequest({
          status: 'open',
          abilities: { ...NO_ABILITIES, can_manage_quotes: true, can_assign: true, transitions: ['acknowledged', 'cancelled'] },
        }),
      };

      render(wrap(<MaintenanceDetail id={7} />));

      expect(screen.queryByRole('heading', { name: /soumettre un/i })).not.toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Prestataire et créneau' })).toBeInTheDocument();

      const user = userEvent.setup();
      await user.click(screen.getByRole('combobox', { name: 'Prestataire' }));
      await user.click(await screen.findByRole('option', { name: 'Aucun prestataire' }));
      await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

      expect(updateMutation.mutateAsync).toHaveBeenCalledTimes(1);
      expect(updateMutation.mutateAsync).toHaveBeenCalledWith({ assigned_to: null });
    });

    // verif-592, mineur 9 (F1) — sans `can_assign`, pas de bloc d'assignation : seul un test de
    // libellés rougissait par effet de bord quand on le forçait.
    it("prestataire : aucun bloc d'assignation, aucun « Enregistrer »", () => {
      maintenanceQuery.data = {
        data: makeRequest({
          status: 'in_progress',
          accepted_at: '2026-05-07T09:00:00Z',
          abilities: { ...NO_ABILITIES, can_complete: true, transitions: ['completed'] },
        }),
      };

      render(wrap(<MaintenanceDetail id={7} />));

      expect(screen.queryByRole('heading', { name: 'Prestataire et créneau' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Enregistrer' })).not.toBeInTheDocument();
      expect(updateMutation.mutateAsync).not.toHaveBeenCalled();
    });

    it('prestataire : aucun lien vers la fiche du bien', () => {
      maintenanceQuery.data = {
        data: makeRequest({ status: 'in_progress', abilities: { ...NO_ABILITIES, can_complete: true } }),
      };

      const { container } = render(wrap(<MaintenanceDetail id={7} />));

      expect(screen.getByText('Villa Ngor')).toBeInTheDocument();
      expect(container.querySelector('a[href^="/app/properties/"]')).toBeNull();
    });

    it('locataire, travaux rendus : « C\'est réparé » et « Le problème persiste », sans transition générique', () => {
      maintenanceQuery.data = {
        data: makeRequest({
          status: 'completed',
          abilities: { ...NO_ABILITIES, can_confirm_resolution: true, can_contest_resolution: true },
        }),
      };

      render(wrap(<MaintenanceDetail id={7} />));

      fireEvent.click(screen.getByRole('button', { name: "C'est réparé" }));
      expect(mutation.mutate).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('button', { name: 'Le problème persiste' })).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Changer le statut' })).not.toBeInTheDocument();
    });
  });

  // TCK-2918 — la fiche des autres rôles (le bailleur compris) annule avec un motif : l'API rend 422
  // sans lui (ADR-0118 § 1), et le motif est relu par qui lit une demande annulée.
  describe('annuler avec un motif (TCK-2918)', () => {
    it('« Annulée » ouvre la saisie du motif ; confirmer sans motif est impossible ; le motif part avec le statut', async () => {
      maintenanceQuery.data = {
        data: makeRequest({ status: 'open', abilities: { ...NO_ABILITIES, can_manage_quotes: true, transitions: ['acknowledged', 'cancelled'] } }),
      };

      render(wrap(<MaintenanceDetail id={7} />));
      fireEvent.click(screen.getByRole('button', { name: 'Annulée' }));
      expect(transitionMutation.mutate).not.toHaveBeenCalled();

      const dialogue = await screen.findByRole('dialog', { name: 'Annuler la demande ?' });
      const confirmer = within(dialogue).getByRole('button', { name: 'Annuler la demande' });
      expect(confirmer).toBeDisabled();
      fireEvent.change(within(dialogue).getByLabelText('Motif de l’annulation'), { target: { value: '  Le bailleur fait intervenir son artisan ' } });
      fireEvent.click(confirmer);

      expect(transitionMutation.mutate).toHaveBeenCalledTimes(1);
      expect(transitionMutation.mutate.mock.calls[0][0]).toEqual({ status: 'cancelled', reason: 'Le bailleur fait intervenir son artisan' });
    });

    it('une demande annulée rend le motif de qui l’a annulée', () => {
      maintenanceQuery.data = {
        data: makeRequest({ status: 'cancelled', cancellation_reason: 'Le bailleur fait intervenir son artisan', abilities: NO_ABILITIES }),
      };

      render(wrap(<MaintenanceDetail id={7} />));
      expect(screen.getByText('Motif : Le bailleur fait intervenir son artisan')).toBeInTheDocument();
    });
  });
});

// TCK-2902 — la fiche du locataire (et du bailleur, du prestataire) lit la note quand l'API la sert.
describe('<MaintenanceDetail> — le message vocal (TCK-2902)', () => {
  beforeEach(() => {
    vi.stubGlobal('Audio', class { pause() {} play() { return Promise.resolve(); } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('`media.voice_note` servi : « Message vocal · 0:18 », jouable ; sans description, pas de paragraphe vide', async () => {
    const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
    maintenanceQuery.data = {
      data: makeRequest({
        description: null as unknown as string,
        media: { photos: [], before_photos: [], completion_photos: [], voice_note: { id: 3, url: 'https://api.test/voix', duration: 18, mime_type: 'audio/webm' } } as unknown as MaintenanceRequest['media'],
      }),
    };
    render(wrap(<QueryClientProvider client={new QueryClient()}><MaintenanceDetail id={7} /></QueryClientProvider>));
    expect(screen.getByRole('button', { name: 'Écouter le message vocal' })).toHaveTextContent('Message vocal · 0:18');
  });

  it('sans `voice_note` : aucun lecteur', () => {
    maintenanceQuery.data = { data: makeRequest() };
    render(wrap(<MaintenanceDetail id={7} />));
    expect(screen.queryByRole('button', { name: 'Écouter le message vocal' })).toBeNull();
  });
});

describe('<MaintenanceDetail> — le créneau, lu et proposé (TCK-4052)', () => {
  const CRENEAUX = { id: 3, proposed_slots: ['2026-12-01T09:00:00Z', '2099-01-05T09:30:00Z', '2099-01-06T15:00:00Z'], note: 'Je travaille le matin.', requested_at: '2026-11-30T10:00:00Z' };
  const bloc = () => document.querySelector<HTMLElement>('[data-slot="le-locataire-propose"]');

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-27T10:00:00Z'));
    updateMutation.mutate.mockClear();
    mutation.mutate.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const monter = (abilities: Partial<MaintenanceAbilities>, extra: Partial<MaintenanceRequest> = {}) => {
    maintenanceQuery.data = { data: makeRequest({ status: 'assigned', pending_reschedule_request: CRENEAUX, abilities: { ...NO_ABILITIES, ...abilities }, ...extra }) };
    render(wrap(<MaintenanceDetail id={7} />));
  };

  it('qui peut poser l’heure lit les dates et le mot, et fixe un créneau à venir', () => {
    monter({ can_set_schedule: true });
    const b = within(bloc()!);
    expect(b.getByText(/Je travaille le matin\./)).toBeInTheDocument();
    expect(b.getByText(/lundi 5 janvier 2099.*09:30/)).toBeInTheDocument();
    expect(b.getByText(/mardi 6 janvier 2099.*15:00/)).toBeInTheDocument();
    expect(b.getByText(/1 décembre 2026.*\(déjà passé\)/)).toBeInTheDocument();
    const boutons = b.getAllByRole('button', { name: /^Fixer ce créneau/ });
    expect(boutons).toHaveLength(2);
    fireEvent.click(boutons[1]!);
    expect(updateMutation.mutate).toHaveBeenCalledExactlyOnceWith({ scheduled_at: '2099-01-06T15:00:00Z' });
  });

  it('le prestataire qui n’a pas accepté lit les dates sans bouton', () => {
    monter({ can_accept: true, can_decline: true });
    expect(within(bloc()!).getByText(/lundi 5 janvier 2099/)).toBeInTheDocument();
    expect(within(bloc()!).queryByRole('button')).toBeNull();
  });

  it('sans demande, ou pour le locataire qui l’a faite : aucun bloc', () => {
    monter({ can_set_schedule: true }, { pending_reschedule_request: null });
    expect(bloc()).toBeNull();
    monter({ can_request_reschedule: true }, { requester_id: 99 });
    expect(bloc()).toBeNull();
  });

  it('la fiche propose un créneau avec l’acceptation, et « J’accepte » dit la date lue', () => {
    monter({ can_accept: true, can_decline: true }, { pending_reschedule_request: null });
    fireEvent.click(screen.getByRole('button', { name: /^J.accepte$/ }));
    expect(mutation.mutate).toHaveBeenLastCalledWith({ expected_scheduled_at: '2026-05-08T09:00:00.000Z' });
    fireEvent.click(screen.getByRole('button', { name: 'Proposer un créneau' }));
    fireEvent.change(screen.getByLabelText('Date et heure de passage'), { target: { value: '2026-12-29T09:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Accepter avec ce créneau' }));
    expect(mutation.mutate).toHaveBeenLastCalledWith({ scheduled_at: '2026-12-29T09:00:00Z', expected_scheduled_at: '2026-05-08T09:00:00.000Z' });
  });
});
