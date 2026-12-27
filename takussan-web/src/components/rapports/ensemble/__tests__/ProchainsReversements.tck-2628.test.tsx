import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';
import { fetchUpcomingOwnerPayouts } from '@/lib/rapports/reversements-a-venir';

/**
 * TCK-2628 (L2) — « Prochains reversements » de la vue d'ensemble du bailleur : les trois premiers, et « Tous »
 * vers la LISTE entière (`/app/payments?tab=payouts` : l'onglet « Reversements » de « Paiements » pour le
 * bailleur, « Argent › Reversements » pour l'hôte par `aiguillerVersLArgent`). Pas vers l'onglet Reversements
 * des rapports : il lit la même fonction, donc les trois mêmes.
 */
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  const fr = (await import('@/messages/fr.json')).default;
  return {
    getTranslations: async (namespace?: string) => createTranslator({ locale: 'fr', messages: fr, namespace: namespace as never, timeZone: 'Africa/Dakar' }),
  };
});
const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('@/i18n/locale-serveur', () => ({ localeDeLaRequete: async () => 'fr' }));
vi.mock('@/app/actions/auth', () => ({ getMeAction: async () => ({ id: 7, roles: ['owner'] }) }));
vi.mock('@/lib/rapports/reversements-a-venir', () => ({ fetchUpcomingOwnerPayouts: vi.fn() }));

const { ProchainsReversements } = await import('../ProchainsReversements');
const { OngletReversements } = await import('../../vues/OngletReversements');

const reversement = (id: number) => ({ id, reference_number: `REV-${id}`, net_amount: 100_000 * id, currency: 'XOF', scheduled_at: `2026-11-${10 + id}` });

beforeEach(() => {
  vi.mocked(fetchUpcomingOwnerPayouts).mockResolvedValue([1, 2, 3, 4].map(reversement) as never);
});

describe('ProchainsReversements', () => {
  it('« Tous » mène à la liste entière des reversements, pas à l’onglet qui relit les trois mêmes', async () => {
    render(await ProchainsReversements({}));
    expect(screen.getByRole('link', { name: 'Tous' }).getAttribute('href')).toBe('/app/payments?tab=payouts');
  });

  it('les trois premiers, lus pour le compte qui regarde', async () => {
    render(await ProchainsReversements({}));
    expect(fetchUpcomingOwnerPayouts).toHaveBeenCalledWith(7);
    expect(screen.getAllByRole('listitem').map((li) => li.textContent?.includes('REV-'))).toEqual([true, true, true]);
  });
});

// TCK-3388 (P286.05) — les deux lecteurs de `fetchUpcomingOwnerPayouts` : `null`, la panne, n'est pas « aucun ».
describe.each([
  ['la vue d’ensemble', () => ProchainsReversements({})],
  ['l’onglet', () => OngletReversements()],
])('les reversements à venir, dans %s', (_nom, monter) => {
  const AUCUN = /Aucun reversement programmé/;

  it('illisibles : l’échec et « Réessayer », jamais « Aucun reversement programmé »', async () => {
    vi.mocked(fetchUpcomingOwnerPayouts).mockResolvedValue(null as never);
    refresh.mockReset();
    render(withIntl(await monter()));
    expect(screen.queryByText(AUCUN)).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent('Une erreur est survenue');
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('lus et vides : l’état vide, sans alerte', async () => {
    vi.mocked(fetchUpcomingOwnerPayouts).mockResolvedValue([]);
    render(withIntl(await monter()));
    expect(screen.getByText(AUCUN)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
