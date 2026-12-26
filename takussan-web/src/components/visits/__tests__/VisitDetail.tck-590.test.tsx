/**
 * TCK-590 — « Prendre en charge » (personnel, visite sans agent ; 409 = un collègue l'a prise) et
 * « Proposer un autre créneau » (visiteur, créneaux tirés de l'API, heure construite à Dakar).
 *
 * TCK-2587 (lot B) — au bureau, « Prendre en charge » vit sous « ⋯ » (« Plus d’actions ») : son nom
 * accessible porte aussi sa ligne d'aide (« Aucun agent n’accompagne cette visite »).
 */
process.env.TZ = 'Europe/Paris';

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { withIntl } from '@/test/intl';
import { VisitDetail } from '../VisitDetail';
import type { PropertyVisit } from '@/types/visit';
import { avecLesGestesDeLApi } from './fixtures/gestes-comme-l-api';

const etat = vi.hoisted(() => ({
  visit: null as PropertyVisit | null,
  user: { id: 7, roles: ['agent'] as string[] },
}));
const mutation = { mutateAsync: vi.fn().mockResolvedValue({}), isPending: false };
const claim = { mutateAsync: vi.fn().mockResolvedValue({}), isPending: false };
const propose = { mutateAsync: vi.fn().mockResolvedValue({}), isPending: false };
const toastAdd = vi.fn();
const apiRequest = vi.fn();

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: etat.user }) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/app/visits/1',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ add: toastAdd }) }));
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  apiRequest: (...args: unknown[]) => apiRequest(...args),
}));
vi.mock('@/lib/queries/visits', () => ({
  useVisit: () => ({ data: { data: avecLesGestesDeLApi(etat.visit) }, isLoading: false, isError: false }),
  useCancelVisit: () => mutation,
  useCompleteVisit: () => mutation,
  useConfirmVisit: () => mutation,
  useUpdateVisit: () => mutation,
  useClaimVisit: () => claim,
  useProposeVisitSlot: () => propose,
  useMarkVisitNoShow: () => mutation,
  useCreneauxDeVisite: () => ({ data: undefined, isError: false, dataUpdatedAt: 0 }),
  useAttribuerEnLot: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

function visite(overrides: Partial<PropertyVisit> = {}): PropertyVisit {
  return {
    id: 1,
    property_id: 10,
    visitor_id: null,
    customer_id: null,
    agent_id: null,
    type: 'in_person',
    status: 'scheduled',
    scheduled_at: '2026-11-10T10:00:00Z',
    duration_minutes: 30,
    visitor_name: 'Awa Diop',
    visitor_phone: '+221771234567',
    property: { id: 10, title: 'Villa à Almadies', slug: 'villa-almadies' },
    // P152.04 — le personnel de l'agence du bien : l'API le laisse gérer la visite.
    abilities: { manage: true },
    ...overrides,
  };
}

/** TCK-2587 (lot B) — la fiche lit le prix du bien et le profil actif : un client de requêtes. */
function rendreLeDetail() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(withIntl(<QueryClientProvider client={client}><VisitDetail id={1} /></QueryClientProvider>));
}

/** TCK-2587 (lot B) — au bureau, « Prendre en charge » d'une demande vit sous « ⋯ ». */
async function ouvrirLeMenu() {
  fireEvent.click(screen.getByRole('button', { name: 'Plus d’actions' }));
  await screen.findByRole('button', { name: /^Replanifier/ });
}

describe('<VisitDetail> — TCK-590', () => {
  // P230.01 — le jour proposé est borné à [jour de l'API, J+60] : l'horloge est figée avant le
  // 12 novembre saisi plus bas, pour que ce jour reste recevable.
  afterEach(() => {
    vi.useRealTimers();
  });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-24T12:00:00Z'));
    vi.clearAllMocks();
    etat.user = { id: 7, roles: ['agent'] };
    etat.visit = visite();
    claim.mutateAsync.mockResolvedValue({});
    apiRequest.mockImplementation((path: string) => {
      if (!path.startsWith('/api/property-visits/1/slots')) return new Promise(() => {});
      const jour = /date=(\d{4}-\d{2}-\d{2})/.exec(path)?.[1] ?? '';
      return Promise.resolve({
        data: {
          slots: ['09:30', '10:00', '10:30'].map((label) => ({
            start: `${jour}T${label}:00Z`,
            label,
            available: label !== '10:30',
          })),
        },
      });
    });
  });

  it('l’agent prend en charge une visite sans agent', async () => {
    const user = userEvent.setup();
    rendreLeDetail();

    await ouvrirLeMenu();
    await user.click(screen.getByRole('button', { name: /^Prendre en charge/ }));
    expect(claim.mutateAsync).toHaveBeenCalled();
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ title: 'Visite prise en charge.' }));
  });

  it('409 : un collègue l’a prise entre-temps, et on le dit', async () => {
    const { ApiError } = await import('@/lib/api');
    claim.mutateAsync.mockRejectedValueOnce(new ApiError(409, { message: 'déjà' }));
    const user = userEvent.setup();
    rendreLeDetail();

    await ouvrirLeMenu();
    await user.click(screen.getByRole('button', { name: /^Prendre en charge/ }));
    await waitFor(() =>
      expect(toastAdd).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Un collègue l’a déjà prise en charge.', type: 'error' }),
      ),
    );
  });

  it('pas de « Prendre en charge » sur une visite déjà attribuée, ni pour un bailleur', async () => {
    etat.visit = visite({ agent_id: 9 });
    const { unmount } = rendreLeDetail();
    await ouvrirLeMenu();
    expect(screen.queryByRole('button', { name: /^Prendre en charge/ })).not.toBeInTheDocument();
    unmount();

    // TCK-3005 — le bailleur d'un bien d'agence : l'API ne lui accorde aucun geste de l'agence.
    etat.visit = visite({ abilities: { manage: false } });
    etat.user = { id: 7, roles: ['owner'] };
    rendreLeDetail();
    // Aucun geste : pas même le menu « ⋯ ».
    expect(screen.queryByRole('button', { name: 'Plus d’actions' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Prendre en charge/ })).not.toBeInTheDocument();
  });

  it('le visiteur propose un autre créneau : grille de l’API, 10:00 à Dakar depuis Paris', async () => {
    etat.user = { id: 30, roles: ['customer'] };
    etat.visit = visite({ visitor_id: 30, agent_id: 7, status: 'confirmed', abilities: { manage: false, feedback_customer: true } });
    const user = userEvent.setup();
    rendreLeDetail();

    expect(screen.queryByRole('button', { name: /^Prendre en charge/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Proposer un autre créneau' }));
    fireEvent.change(await screen.findByLabelText('Date'), { target: { value: '2026-11-12' } });

    expect(await screen.findByRole('button', { name: '10:30' })).toBeDisabled();
    expect(apiRequest).toHaveBeenCalledWith('/api/property-visits/1/slots?date=2026-11-12', expect.anything());
    await user.click(screen.getByRole('button', { name: '10:00' }));
    await user.click(screen.getByRole('button', { name: 'Proposer' }));

    await waitFor(() => expect(propose.mutateAsync).toHaveBeenCalledWith({ scheduled_at: '2026-11-12T10:00:00Z' }));
  });

  it.each([['confirmed'], ['scheduled']] as const)('TCK-3855 — bien vendu ou archivé (%s) : la fiche le dit, sans « Proposer », et « Annuler » reste', (status) => {
    etat.user = { id: 30, roles: ['customer'] };
    etat.visit = visite({ visitor_id: 30, agent_id: 7, status, property_no_longer_available: true, abilities: { manage: false, feedback_customer: true } });
    rendreLeDetail();

    expect(screen.getByText(/^Ce bien n’est plus disponible\./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Proposer un autre créneau' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Annuler la visite' })).toBeInTheDocument();
  });

  it('TCK-3855 — rien à dire sur une visite close, au personnel, ni quand le bien est encore là', () => {
    const demandeur = { manage: false, feedback_customer: true };
    for (const v of [
      visite({ visitor_id: 30, status: 'cancelled', property_no_longer_available: true, abilities: demandeur }),
      visite({ visitor_id: 30, status: 'confirmed', property_no_longer_available: false, abilities: demandeur }),
      visite({ visitor_id: 31, status: 'confirmed', property_no_longer_available: true, abilities: { manage: true } }),
    ]) {
      etat.visit = v;
      const { unmount } = rendreLeDetail();
      expect(screen.queryByText(/^Ce bien n’est plus disponible/)).not.toBeInTheDocument();
      unmount();
    }
  });

  it('le personnel ne « propose » pas : il replanifie', async () => {
    rendreLeDetail();
    await ouvrirLeMenu();
    expect(screen.queryByRole('button', { name: /^Proposer un autre créneau/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Replanifier/ })).toBeInTheDocument();
  });
  it('passe 3 (R1) — un SMS retenu par une borne est dit à l’agent, un SMS parti ne l’est pas', async () => {
    const user = userEvent.setup();
    mutation.mutateAsync.mockResolvedValueOnce({
      data: visite({ status: 'confirmed' }),
      sms_sent: false,
      sms_code: 'visit_sms_capped',
      sms_message: 'Le SMS au visiteur n’est pas parti…',
    });
    const { unmount } = rendreLeDetail();
    await user.click(screen.getByRole('button', { name: 'Confirmer la visite' }));
    await waitFor(() =>
      expect(toastAdd).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Le SMS au visiteur n’est pas parti.', type: 'warning' }),
      ),
    );
    unmount();

    // SMS parti, puis aucun SMS prévu (visiteur sans numéro : pas de `sms_sent`) : rien à dire.
    for (const reponse of [{ sms_sent: true }, {}]) {
      toastAdd.mockClear();
      mutation.mutateAsync.mockResolvedValueOnce({ data: visite({ status: 'confirmed' }), ...reponse });
      const rendu = rendreLeDetail();
      await user.click(screen.getByRole('button', { name: 'Confirmer la visite' }));
      await waitFor(() => expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' })));
      expect(toastAdd).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'warning' }));
      rendu.unmount();
    }
  });

  it('P220.08 (TCK-2142) — un visiteur inscrit sans nom ni e-mail se nomme par son numéro', () => {
    etat.visit = visite({
      visitor_id: 30,
      visitor_name: null,
      visitor_phone: null,
      visitor: { id: 30, first_name: '', last_name: '', email: null, phone: '+221771234567' },
    });
    rendreLeDetail();

    expect(screen.getByText('+221 77 123 45 67')).toBeInTheDocument();
    expect(screen.queryByText('Utilisateur inscrit')).toBeNull();
  });
});
