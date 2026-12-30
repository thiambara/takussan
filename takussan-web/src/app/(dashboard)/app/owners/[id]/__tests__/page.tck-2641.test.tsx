/**
 * TCK-2641 (3a) — la fiche d'un bailleur est celle de l'admin de l'agence et (TCK-3505) de l'agent qui tient
 * `owners.update` : le LAYOUT du segment rend `notFound()` aux autres agents sans que l'API soit lue, et à un bailleur que l'API ne rend pas (404) ; une
 * autre panne passe à la page. La page lit le mois de `?period=`, borné au mois en cours, et les
 * droits du profil actif.
 */
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { redirect } from 'next/navigation';

import { getMeAction } from '@/app/actions/auth';
import { capacitesDuProfilActif } from '@/lib/access/pages-admin-server';
import { ApiError } from '@/lib/api';
import { exigerRessource } from '@/lib/detail/ressource-de-detail';
import { lireBailleurDuRendu } from '@/lib/owners/fiche-du-rendu';
import { fetchDashboardProperties } from '@/lib/queries/properties-server';

const NOT_FOUND = new Error('NEXT_NOT_FOUND');
vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => { throw NOT_FOUND; }),
  redirect: vi.fn(() => { throw new Error('NEXT_REDIRECT'); }),
}));
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/app/actions/auth', () => ({ getMeAction: vi.fn() }));
vi.mock('@/lib/session', () => ({ getToken: vi.fn(async () => 'jeton') }));
vi.mock('@/lib/access/pages-admin-server', () => ({ capacitesDuProfilActif: vi.fn(async () => []) }));
vi.mock('@/lib/owners/fiche-du-rendu', () => ({ lireBailleurDuRendu: vi.fn() }));
vi.mock('@/lib/detail/ressource-de-detail', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/detail/ressource-de-detail')>()),
  exigerRessource: vi.fn(async () => 5),
}));
vi.mock('@/lib/queries/properties-server', () => ({ fetchDashboardProperties: vi.fn(async () => ({ data: [] })) }));
vi.mock('@/components/owners/fiche/FicheDuBailleur', () => ({
  FicheDuBailleur: ({ period, droits, biens }: { period: string; droits: Record<string, boolean>; biens: readonly unknown[] | null }) => (
    <p data-biens={biens === null ? 'illisibles' : String(biens.length)}>
      {period} · {Object.entries(droits).filter(([, v]) => v).map(([k]) => k).join(',')}
    </p>
  ),
}));

vi.mock('@/components/layout/RetenirLaFiche', () => ({
  RetenirLaFiche: () => null,
  OublierLaFiche: ({ chemin }: { chemin: string }) => <i data-testid="oubliee">{chemin}</i>,
}));

import Layout from '../layout';
import Page from '../page';

const agent = { id: 3, agency_id: 7, roles: ['agent', 'customer'] };
const admin = { id: 2, agency_id: 7, roles: ['agency_admin', 'customer'] };
const owner = { id: 5, user_id: 9, agency_id: 7, status: 'active' };

const params = () => Promise.resolve({ id: '5' });
const avec = (period?: string) => Promise.resolve(period ? { period } : {});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(lireBailleurDuRendu).mockResolvedValue({ data: owner } as never);
  vi.mocked(capacitesDuProfilActif).mockResolvedValue(['owners.update', 'payouts.create', 'team.suspend']);
  vi.useFakeTimers({ now: new Date('2026-11-12T10:00:00Z'), toFake: ['Date'] });
});
afterEach(() => vi.useRealTimers());

describe('owners/[id]/layout — le refus et l’introuvable, là où ils rendent 404', () => {
  it('un agent sans `owners.update` reçoit notFound(), sans sonder l’API', async () => {
    vi.mocked(getMeAction).mockResolvedValue(agent as never);
    vi.mocked(capacitesDuProfilActif).mockResolvedValue(['payouts.create']);
    await expect(Layout({ params: params(), children: null })).rejects.toBe(NOT_FOUND);
    expect(exigerRessource).not.toHaveBeenCalled();
  });

  // TCK-3505 (P291.04)
  it('un agent qui tient `owners.update` passe ; ses capacités illisibles mènent à la vérification, pas à un refus', async () => {
    vi.mocked(getMeAction).mockResolvedValue(agent as never);
    vi.mocked(capacitesDuProfilActif).mockResolvedValue(['owners.update']);
    render(await Layout({ params: params(), children: <p>fiche</p> }));
    expect(screen.getByText('fiche')).toBeInTheDocument();

    vi.mocked(capacitesDuProfilActif).mockResolvedValue(null);
    await expect(Layout({ params: params(), children: null })).rejects.toThrow('NEXT_REDIRECT');
    expect(redirect).toHaveBeenCalledWith('/verification-indisponible');
  });

  it('la capacité ne vaut que pour un agent : un bailleur qui la tiendrait est refusé', async () => {
    vi.mocked(getMeAction).mockResolvedValue({ ...agent, roles: ['owner'] } as never);
    vi.mocked(capacitesDuProfilActif).mockResolvedValue(['owners.update']);
    await expect(Layout({ params: params(), children: null })).rejects.toBe(NOT_FOUND);
  });

  it('l’admin passe, et l’existence se juge par la sonde du segment `owners` (404 → introuvable, TCK-442)', async () => {
    vi.mocked(getMeAction).mockResolvedValue(admin as never);
    render(await Layout({ params: params(), children: <p>fiche</p> }));
    expect(screen.getByText('fiche')).toBeInTheDocument();
    expect(exigerRessource).toHaveBeenCalledWith('owners', '5');
  });
});

describe('/app/owners/[id] — la page', () => {
  it('le mois de ?period= est lu ; absent, mal formé ou à venir, c’est le mois en cours, lu sans period', async () => {
    vi.mocked(getMeAction).mockResolvedValue(admin as never);
    for (const [demande, attendu, envoye] of [
      ['2026-09', '2026-09', '2026-09'],
      [undefined, '2026-11', undefined],
      ['2026-13', '2026-11', undefined],
      ['2026-12', '2026-11', undefined],
      ['2026-11', '2026-11', undefined],
    ] as const) {
      vi.mocked(lireBailleurDuRendu).mockClear();
      render((await Page({ params: params(), searchParams: avec(demande) }))!);
      // Le mois en cours : DEUX arguments, ceux de la sonde du layout, pour partager la promesse.
      expect(vi.mocked(lireBailleurDuRendu).mock.calls[0]).toEqual(envoye ? ['jeton', 5, envoye] : ['jeton', 5]);
      expect(screen.getByText(new RegExp(`^${attendu} ·`))).toBeInTheDocument();
      document.body.innerHTML = '';
    }
  });

  it('les droits suivent les capacités du profil actif ; les biens sont ceux du bailleur', async () => {
    vi.mocked(getMeAction).mockResolvedValue(admin as never);
    vi.mocked(capacitesDuProfilActif).mockResolvedValue(['payouts.create']);
    render((await Page({ params: params(), searchParams: avec() }))!);
    // TCK-2753 — `depart` : l'admin actif de l'agence, celui que le layout laisse passer.
    expect(screen.getByText('2026-11 · reversement,depart,sensible')).toBeInTheDocument();
    expect(fetchDashboardProperties).toHaveBeenCalledWith('jeton', expect.objectContaining({ filters: { user_id: '9' }, inclusions: ['occupancy'] }));
  });

  // TCK-3505 (P291.04) — le RIB en clair et le départ restent à l'administrateur.
  it('l’agent qui tient `owners.update` règle le mandat, sans les identifiants en clair ni le départ', async () => {
    vi.mocked(getMeAction).mockResolvedValue(agent as never);
    vi.mocked(capacitesDuProfilActif).mockResolvedValue(['owners.update']);
    render((await Page({ params: params(), searchParams: avec() }))!);
    expect(screen.getByText('2026-11 · plafond')).toBeInTheDocument();
  });

  // TCK-3386 (P286.04)
  it('les biens en échec partent « illisibles » à la fiche, jamais comme une liste vide', async () => {
    vi.mocked(getMeAction).mockResolvedValue(admin as never);
    vi.mocked(fetchDashboardProperties).mockRejectedValueOnce(new ApiError(500, {}));
    render((await Page({ params: params(), searchParams: avec() }))!);
    expect(screen.getByText(/^2026-11 ·/)).toHaveAttribute('data-biens', 'illisibles');
  });

  it('un bailleur invité sans compte : ses biens se lisent par son profil (TCK-2905), la règle de son compte de biens', async () => {
    vi.mocked(getMeAction).mockResolvedValue(admin as never);
    vi.mocked(lireBailleurDuRendu).mockResolvedValue({ data: { ...owner, user_id: null } } as never);
    vi.mocked(fetchDashboardProperties).mockResolvedValueOnce({ data: [{ id: 41 }] } as never);
    render((await Page({ params: params(), searchParams: avec() }))!);
    expect(fetchDashboardProperties).toHaveBeenCalledWith('jeton', expect.objectContaining({ filters: { owner_profile_id: '5' } }));
    expect(screen.getByText(/^2026-11 ·/)).toHaveAttribute('data-biens', '1');
  });

  it.each([401, 403])('TCK-3166 — %i de l’API : l’écran de refus de la fiche client, au nom du bailleur, sans la fiche', async (statut) => {
    vi.mocked(getMeAction).mockResolvedValue(admin as never);
    vi.mocked(lireBailleurDuRendu).mockRejectedValue(new ApiError(statut, {}));
    render((await Page({ params: params(), searchParams: avec() }))!);
    expect(screen.getByRole('heading', { level: 1, name: 'Accès au bailleur refusé' })).toBeInTheDocument();
    expect(screen.getByText('Votre profil actif ne permet pas d’ouvrir la fiche de ce bailleur.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Revenir aux bailleurs' })).toHaveAttribute('href', '/app/owners');
    expect(screen.getByTestId('oubliee')).toHaveTextContent('/app/owners/5');
    expect(screen.queryByText(/2026-11 ·/)).toBeNull();
  });

  it('TCK-3166 — une panne remonte toujours à la frontière d’erreur', async () => {
    vi.mocked(getMeAction).mockResolvedValue(admin as never);
    const panne = new ApiError(503, {});
    vi.mocked(lireBailleurDuRendu).mockRejectedValue(panne);
    await expect(Page({ params: params(), searchParams: avec() })).rejects.toBe(panne);
  });
});
