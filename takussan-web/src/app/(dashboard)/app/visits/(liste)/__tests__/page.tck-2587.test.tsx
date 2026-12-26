/**
 * TCK-2587 (lot C) — `/app/visits` se partage selon le profil : le personnel et le bailleur lisent
 * les visites par le temps, le client lit « Mes visites » — il n'ouvre plus sur l'onglet
 * « Demandées 0 » (AC6). Les deux vues ont leurs propres tests ; elles sont doublées ici.
 */
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';

vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());

const getMeAction = vi.fn();
vi.mock('@/app/actions/auth', () => ({ getMeAction: () => getMeAction() }));
vi.mock('@/components/visits/par-le-temps/VisitesParLeTemps', () => ({
  VisitesParLeTemps: ({ titre }: { titre: string }) => <div data-testid="par-le-temps">{titre}</div>,
}));
vi.mock('@/components/visits/client/MesVisites', () => ({
  MesVisites: ({ titre }: { titre: string }) => <div data-testid="mes-visites">{titre}</div>,
}));

import Page, { generateMetadata } from '../page';

async function rendre(roles: string[]) {
  getMeAction.mockResolvedValue({ id: 1, roles, agency_id: 3 });
  render(withIntl(await Page()));
}

beforeEach(() => getMeAction.mockReset());

describe('/app/visits — la vue selon le profil', () => {
  it('le client lit « Mes visites »', async () => {
    await rendre(['customer']);
    expect(screen.getByTestId('mes-visites')).toHaveTextContent('Mes visites');
    expect(screen.queryByTestId('par-le-temps')).toBeNull();
  });

  // Vérification du lot C (constat b) — voulu : le prestataire ne tient aucune capacité d'agence
  // (`SystemRoleCapabilities::serviceProvider()` est vide, TCK-592) ; ses visites sont celles qu'il a
  // demandées, comme un client. « Planifier une visite » ouvre le formulaire du personnel, qui ne le
  // concerne pas.
  it.each([['service_provider'], ['service_provider', 'customer'], ['tenant']])('le profil « %s » lit « Mes visites », comme un client', async (...roles) => {
    await rendre(roles);
    expect(screen.getByTestId('mes-visites')).toBeInTheDocument();
    expect(screen.queryByTestId('par-le-temps')).toBeNull();
  });

  it.each([['owner'], ['agent'], ['agency_admin']])('le profil « %s » garde les visites par le temps', async (role) => {
    await rendre([role]);
    expect(screen.getByTestId('par-le-temps')).toBeInTheDocument();
    expect(screen.queryByTestId('mes-visites')).toBeNull();
  });
});

// P337.06 — l'onglet disait « Mes visites » à tout le monde.
describe('/app/visits — l’onglet dit le mot du H1', () => {
  it.each([['customer'], ['service_provider'], ['owner'], ['agent'], ['agency_admin']])('profil « %s »', async (role) => {
    await rendre([role]);
    const h1 = (screen.queryByTestId('par-le-temps') ?? screen.getByTestId('mes-visites')).textContent;
    expect((await generateMetadata()).title).toBe(h1);
  });
});
