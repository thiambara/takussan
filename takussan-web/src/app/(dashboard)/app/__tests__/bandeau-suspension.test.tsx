import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { rendre } from '@/test/rendu';

import { AgencySuspendedBanner } from '@/components/agency/AgencySuspendedBanner';
import { ApiError } from '@/lib/api';
import { withIntl } from '@/test/intl';
import type { User } from '@/types/user';

/**
 * TCK-600 (ADR-0048) — l'équipe d'une agence suspendue voit un bandeau « lecture seule » sur
 * toutes les pages de l'espace, avant tout clic. Le layout est EXÉCUTÉ ; la coque est remplacée
 * par une sonde qui retient ses props.
 */
const getMeAction = vi.fn();
const resolveAgencyOrNull = vi.fn();
const coque = vi.fn();
const demandes = vi.fn();

vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@/app/actions/auth', () => ({ getMeAction: () => getMeAction() }));
// TCK-2621 — l'écran « Choisir un espace » n'est pas l'objet de ce fichier : jamais montré ici.
vi.mock('@/lib/espaces-serveur', () => ({ espacesAChoisir: async () => null, espacesAmorces: async () => [] }));
vi.mock('@/lib/session', () => ({
  getToken: async () => 'jeton',
  // TCK-610 — le layout demande si la session est une impersonation (entrée « console » du menu).
  estEnImpersonation: async () => false,
  getActiveProfileId: async () => undefined,
  getModeIconesDuMenu: async () => 'auto' as const,
}));
vi.mock('@/lib/access/server-guards', () => ({
  resolveAgencyOrNull: (...args: unknown[]) => resolveAgencyOrNull(...args),
}));
// TCK-633 (lot B) — le layout calcule aussi les pages admin accessibles ; sans objet ici.
vi.mock('@/lib/access/pages-admin-server', () => ({
  accesAdmin: async () => ({ chemins: [], espaceIndividuel: false }),
  // TCK-1278 — rien à amorcer : `AmorceCapacites` rend alors ses enfants tels quels.
  capacitesAmorcees: async () => null,
}));
vi.mock('@/lib/queries/agency-upgrade', () => ({ fetchAgencyUpgradeRequests: () => demandes() }));
vi.mock('@/i18n/messages', () => ({ messagesPour: async () => ({}) }));
vi.mock('@/i18n/IntlProvider', () => ({ IntlProvider: ({ children }: { children: React.ReactNode }) => children }));
// TCK-3210 — l'espace n'est jamais perdu ici : `EspaceAccessible` (toasts, cache, compte) a son propre fichier de test.
vi.mock('@/components/layout/EspaceAccessible', () => ({
  EspaceAccessible: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('@/components/layout/AppShell', () => ({
  AppShell: (props: Record<string, unknown>) => {
    coque(props);
    return null;
  },
}));

const { default: AppLayout } = await import('../layout');

async function bandeau(roles: string[], statut: string | null): Promise<unknown> {
  getMeAction.mockResolvedValue({ id: 1, roles, agency_id: 7 } as unknown as User);
  resolveAgencyOrNull.mockResolvedValue(statut === null ? null : { id: 7, kind: 'standard', status: statut });
  const element = await AppLayout({ children: null });
  rendre(element);
  return coque.mock.lastCall?.[0]?.agencySuspended;
}

describe('espace applicatif — bandeau de suspension (TCK-600)', () => {
  beforeEach(() => {
    coque.mockClear();
    demandes.mockReset();
    demandes.mockResolvedValue({ data: [] });
  });

  it.each([
    [['agency_admin', 'customer'], 'suspended', true],
    [['agent', 'customer'], 'suspended', true],
    [['agency_admin', 'customer'], 'active', false],
    [['agent', 'customer'], 'inactive', false],
    // TCK-3510 (P286.12) — agence illisible : ni suspendue, ni active.
    [['agent', 'customer'], null, undefined],
    [['agency_admin', 'customer'], null, undefined],
    [['customer'], 'suspended', false],
    // Revue de TCK-2478 (I3) — le bailleur d'une agence suspendue : l'API refuse ses écritures (423),
    // la barre retire donc son action « Proposer un bien » (`agencySuspended`).
    [['owner', 'customer'], 'suspended', true],
    [['owner', 'customer'], 'active', false],
  ])('rôles %j, agence %s → bandeau %s', async (roles, statut, attendu) => {
    expect(await bandeau(roles, statut)).toBe(attendu);
  });

  // TCK-3510 (P286.12) — « aucune demande » ne se dit que si la liste a été lue.
  it.each([
    ['une demande en attente', async () => ({ data: [{ status: 'pending' }] }), true],
    ['aucune demande en attente', async () => ({ data: [{ status: 'rejected' }] }), false],
    ['la liste en 500', async () => Promise.reject(new ApiError(500, 'Server Error')), undefined],
  ])('demandes de passage : %s', async (_cas, lecture, attendu) => {
    demandes.mockImplementation(lecture);
    await bandeau(['agency_admin', 'customer'], 'active');
    expect(coque.mock.lastCall?.[0]).toHaveProperty('hasPendingUpgrade', attendu);
  });

  it('un bailleur sans agence (`agency_id` nul) ne paie aucune lecture d’agence', async () => {
    resolveAgencyOrNull.mockClear();
    getMeAction.mockResolvedValue({ id: 1, roles: ['owner', 'customer'], agency_id: null } as unknown as User);
    resolveAgencyOrNull.mockResolvedValue({ id: 7, kind: 'standard', status: 'suspended' });
    rendre(await AppLayout({ children: null }));
    expect(coque.mock.lastCall?.[0]?.agencySuspended).toBe(false);
    expect(resolveAgencyOrNull).not.toHaveBeenCalled();
  });

  it('le bandeau dit « lecture seule » et ne se masque pas', () => {
    render(withIntl(<AgencySuspendedBanner />));
    expect(screen.getByRole('status')).toHaveTextContent('lecture seule');
    expect(screen.queryByRole('button')).toBeNull();
  });
});
