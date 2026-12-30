/**
 * P269.10 (TCK-3283) — une liste qui n'a pas pu être lue le dit et se relance : jamais son état vide.
 *
 * Un seul test, paramétré : chaque composant est rendu avec toutes ses lectures en 500. Une liste neuve qui dit
 * « Aucun… » s'ajoute ici.
 */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { DossierDImpaye } from '@/components/admin/finances/impayes/DossierDImpaye';
import { AdminAgencySubscriptionPanel } from '@/components/billing/AdminAgencySubscriptionPanel';
import { AgencyPayoutsClient } from '@/components/billing/AgencyPayoutsClient';
import { FilDeLaCandidature } from '@/components/bookings/detail/candidature-et-bail';
import { EngagementsDeLaMessagerie } from '@/components/messages/engagements/EngagementsDeLaMessagerie';
import { DataExportsPanel } from '@/components/privacy/DataExportsPanel';
import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import type { Booking } from '@/types/booking';
import type { PaymentHistoryRow } from '@/types/invoice';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ add: vi.fn() }) }));

const api = doublerLApi();

const RESERVATION = { id: 4, customer_id: 12, status: 'pending' } as unknown as Booking;
const IMPAYE = {
  source: 'lease', id: 29, status: 'late', currency: 'XOF', amount: 250_000, amount_due: 250_000, remaining_amount: 250_000, late_fee_amount: null,
  due_date: '2026-10-07', period_start: '2026-10-01', days_late: 12, lease_id: 63, payer: { id: 300, name: 'Fatou Wade', phone: null }, property: { id: 9, title: 'Studio Plateau' },
} as unknown as PaymentHistoryRow;

const LISTES: readonly (readonly [string, ReactElement, string | RegExp, RegExp])[] = [
  ['reversements de la plateforme', <AgencyPayoutsClient key="a" />, 'Aucun reversement plateforme reçu pour le moment.', /payouts/],
  ['abonnement d’une agence', <AdminAgencySubscriptionPanel key="b" agencyId={7} />, 'Aucun abonnement actif.', /subscription$/],
  ['relances d’un impayé', <DossierDImpaye key="c" row={IMPAYE} url={null} />, 'Aucune relance', /reminders|relances/],
  ['engagements', <EngagementsDeLaMessagerie key="d" onOuvrir={() => undefined} />, 'Aucun engagement', /commitments/],
  ['fil d’une candidature', <FilDeLaCandidature key="e" booking={RESERVATION} prenom="Fatou" forme="carte" />, /^Rien dans le fil/, /timeline/],
  ['exports de données', <DataExportsPanel key="f" />, 'Aucun export demandé.', /exports/],
];

describe('une liste en échec n’est pas une liste vide (P269.10, TCK-3283)', () => {
  it.each(LISTES)('%s : l’échec et « Réessayer », sans l’état vide', async (_nom, ui, vide, route) => {
    api.refuser('GET', /./, 500, { message: 'panne' });
    rendre(ui, { gestes: SUPER_ADMIN });

    const reessayer = await screen.findAllByRole('button', { name: 'Réessayer' });
    await api.auRepos();
    expect(screen.queryByText(vide)).toBeNull();

    api.oublierLesAppels();
    reessayer.forEach((b) => fireEvent.click(b));
    await waitFor(() => expect(api.appels().some((a) => route.test(a.chemin))).toBe(true));
  });

  it('abonnement non lu : « Changer de plan… » n’est pas offert ; une agence sans abonnement le garde', async () => {
    api.refuser('GET', /subscription$/, 500, { message: 'panne' });
    const { unmount } = rendre(<AdminAgencySubscriptionPanel agencyId={7} />, { gestes: SUPER_ADMIN });
    await screen.findByRole('alert');
    expect(screen.queryByRole('button', { name: /Changer de plan/ })).toBeNull();
    unmount();

    api.sur('GET', /subscription$/, { data: null });
    rendre(<AdminAgencySubscriptionPanel agencyId={7} />, { gestes: SUPER_ADMIN });
    expect(await screen.findByRole('button', { name: /Changer de plan/ })).toBeInTheDocument();
    expect(screen.getByText('Aucun abonnement actif.')).toBeInTheDocument();
  });

  it('dossier d’un impayé : la ligne ouverte reste, et les échéances comme la caution se disent non lues', async () => {
    api.parDefaut({ data: [], meta: {} });
    api.refuser('GET', /deposit-refund$/, 500, { message: 'panne' });
    rendre(<DossierDImpaye row={IMPAYE} url={null} />);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Aucune relance')).toBeInTheDocument();
  });
});
