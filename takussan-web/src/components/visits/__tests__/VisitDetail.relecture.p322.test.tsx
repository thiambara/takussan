/**
 * P322.02 et P322.03 — Next garde en mémoire la page d'où l'on vient et la rend telle quelle au retour : la fiche du
 * client redisait l'ancienne heure, l'accueil une visite annulée « Confirmée ». Chaque geste RÉUSSI de la visite périme
 * ces pages (`router.refresh()`), quel que soit son auteur ; un geste refusé ne relit rien.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api';
import { withIntl } from '@/test/intl';
import type { PropertyVisit } from '@/types/visit';

import { VisitDetail } from '../VisitDetail';
import { avecLesGestesDeLApi } from './fixtures/gestes-comme-l-api';

const etat = vi.hoisted(() => ({ visit: null as PropertyVisit | null, telephone: false }));
const envoi = vi.hoisted(() => vi.fn());
const lot = vi.hoisted(() => vi.fn());
const routeur = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 7, roles: ['agent'] } }) }));
vi.mock('next/navigation', () => ({
  useRouter: () => routeur,
  usePathname: () => '/app/visits/1',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/hooks/usePersonnelActif', () => ({ usePersonnelActif: () => true, useAgenceDuPersonnelActif: () => 5 }));
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ add: vi.fn() }) }));
vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  // TCK-3855 — les créneaux se lisent par la visite ; toute autre lecture reste en attente.
  apiRequest: (chemin: string) =>
    chemin.startsWith('/api/property-visits/1/slots')
      ? Promise.resolve({ data: { slots: [{ start: '2026-11-12T10:00:00Z', label: '10:00', available: true }] } })
      : new Promise(() => {}),
}));
vi.mock('@/components/visits/par-le-temps/TableDesVisites', () => ({
  AttribuerA: ({ onChoisir }: { onChoisir: (id: number) => void }) => <button type="button" onClick={() => onChoisir(9)}>collègue 9</button>,
}));
vi.mock('@/lib/queries/visits', () => {
  const mutation = { mutateAsync: envoi, isPending: false };
  return {
    useVisit: () => ({ data: { data: avecLesGestesDeLApi(etat.visit) }, isLoading: false, isError: false }),
    useCancelVisit: () => mutation,
    useCompleteVisit: () => mutation,
    useConfirmVisit: () => mutation,
    useUpdateVisit: () => mutation,
    useClaimVisit: () => mutation,
    useProposeVisitSlot: () => mutation,
    useMarkVisitNoShow: () => mutation,
    useCreneauxDeVisite: () => ({ data: undefined, isError: false, dataUpdatedAt: 0 }),
    useAttribuerEnLot: () => ({ mutateAsync: lot, isPending: false }),
  };
});

const MAINTENANT = new Date('2026-11-10T12:00:00Z');
const A_VENIR = '2026-11-14T10:00:00Z';
const PASSEE = '2026-11-10T10:00:00Z';

function monter(partiel: Partial<PropertyVisit>) {
  etat.visit = {
    id: 1, property_id: 10, visitor_id: null, customer_id: null, agent_id: 7, type: 'in_person', status: 'confirmed',
    scheduled_at: A_VENIR, duration_minutes: 30, property: { id: 10, title: 'Villa à Almadies', slug: 'villa-almadies' },
    abilities: { manage: true }, ...partiel,
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(withIntl(<QueryClientProvider client={client}><VisitDetail id={1} /></QueryClientProvider>));
}

const cliquer = (user: UserEvent, name: string | RegExp) => user.click(screen.getByRole('button', { name }));
async function autreAction(user: UserEvent, name: RegExp) {
  await cliquer(user, 'Plus d’actions');
  await user.click(await screen.findByRole('button', { name }));
}
async function annuler(user: UserEvent) {
  await autreAction(user, /^Annuler la visite/);
  const dialogue = await screen.findByRole('dialog');
  await user.type(within(dialogue).getByRole('textbox'), 'Empêchement');
  await user.click(within(dialogue).getByRole('button', { name: 'Annuler la visite' }));
}
async function proposer(user: UserEvent) {
  await cliquer(user, 'Proposer un autre créneau');
  fireEvent.change(await screen.findByLabelText('Date'), { target: { value: '2026-11-12' } });
  await user.click(await screen.findByRole('button', { name: '10:00' }));
  await cliquer(user, 'Proposer');
}

const CLIENT = { visitor_id: 7, abilities: { manage: false, feedback_customer: true } } as const;
const GESTES: readonly (readonly [string, Partial<PropertyVisit>, (user: UserEvent) => Promise<void>])[] = [
  ['confirmer', { status: 'scheduled' }, (u) => cliquer(u, 'Confirmer la visite')],
  ['terminer', { scheduled_at: PASSEE }, (u) => cliquer(u, 'Terminer la visite')],
  ['absent', { scheduled_at: PASSEE }, (u) => cliquer(u, 'Absent')],
  ['prendre en charge', { agent_id: null }, (u) => autreAction(u, /^Prendre en charge/)],
  ['replanifier', {}, async (u) => {
    await autreAction(u, /^Replanifier/);
    fireEvent.change(await screen.findByLabelText(/nouveau créneau/i), { target: { value: '2026-11-15T11:00' } });
    await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Enregistrer le créneau' }));
  }],
  ['annuler, par le personnel', {}, annuler],
  ['annuler, par le client', CLIENT, async (u) => {
    if (screen.queryByRole('button', { name: 'Plus d’actions' })) return annuler(u);
    await cliquer(u, /^Annuler la visite/);
    const dialogue = await screen.findByRole('dialog');
    await u.type(within(dialogue).getByRole('textbox'), 'Empêchement');
    await u.click(within(dialogue).getByRole('button', { name: 'Annuler la visite' }));
  }],
  ['proposer un autre créneau, par le client', CLIENT, proposer],
];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: MAINTENANT });
  for (const f of [envoi, lot, routeur.push, routeur.replace, routeur.refresh]) f.mockReset();
  envoi.mockImplementation(async () => ({ data: etat.visit }));
  lot.mockResolvedValue({ data: [{ id: 1, ok: true }] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('<VisitDetail> — un geste périme les pages gardées (P322.02, P322.03)', () => {
  it.each(GESTES)('%s : réussi, la page se relit une fois', async (_nom, visite, geste) => {
    monter(visite);
    await geste(userEvent.setup());

    await waitFor(() => expect(routeur.refresh).toHaveBeenCalledTimes(1));
    expect(envoi).toHaveBeenCalledTimes(1);
  });

  it.each(GESTES)('%s : refusé, rien ne se relit', async (_nom, visite, geste) => {
    envoi.mockRejectedValue(new ApiError(422, { message: 'Refusé.' }));
    monter(visite);
    await geste(userEvent.setup());

    await waitFor(() => expect(envoi).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(routeur.refresh).not.toHaveBeenCalled();
  });

  it('attribuer à un collègue : la page se relit, sauf si l’API écarte la ligne', async () => {
    monter({ abilities: { manage: true, assign: true } });
    const user = userEvent.setup();
    const attribuer = async () => {
      if (!screen.queryByRole('button', { name: 'collègue 9' })) await cliquer(user, 'Plus d’actions');
      await user.click((await screen.findAllByRole('button', { name: 'collègue 9' }))[0]!);
    };

    lot.mockResolvedValueOnce({ data: [{ id: 1, ok: false }] });
    await attribuer();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(routeur.refresh).not.toHaveBeenCalled();

    await attribuer();
    await waitFor(() => expect(routeur.refresh).toHaveBeenCalledTimes(1));
  });

  it('l’annulation part d’abord vers « Visites » : la relecture vient APRÈS le départ', async () => {
    monter({});
    await annuler(userEvent.setup());

    await waitFor(() => expect(routeur.refresh).toHaveBeenCalledTimes(1));
    expect(routeur.push).toHaveBeenCalledWith('/app/visits');
    expect(routeur.push.mock.invocationCallOrder[0]).toBeLessThan(routeur.refresh.mock.invocationCallOrder[0]!);
  });
});
