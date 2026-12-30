/**
 * P286.09 (TCK-3396) — le bandeau « Suppression programmée » survit à une lecture en échec du layout : le navigateur
 * relit la demande à l'arrivée, puis à chaque changement de page tant qu'aucune lecture n'a réussi. Un état inconnu
 * ne montre rien. Le vrai layout et le vrai bandeau ; seules les actions serveur et la navigation sont doublées.
 */
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

const nav = vi.hoisted(() => ({ chemin: '/app', abonnes: new Set<() => void>(), refresh: vi.fn() }));
const lire = vi.hoisted(() => vi.fn());
const annuler = vi.hoisted(() => vi.fn());

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined, has: () => false }),
  headers: async () => new Headers(),
}));
// Le chemin est un vrai abonnement, comme chez Next : le layout, lui, n'est pas rendu de nouveau.
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react');
  const abonner = (f: () => void) => {
    nav.abonnes.add(f);
    return () => nav.abonnes.delete(f);
  };
  return {
    redirect: vi.fn(),
    useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: nav.refresh, prefetch: vi.fn() }),
    usePathname: () => useSyncExternalStore(abonner, () => nav.chemin, () => nav.chemin),
    useSearchParams: () => new URLSearchParams(),
  };
});
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/i18n/messages', async () => ({ messagesPour: async () => (await import('@/messages/fr.json')).default }));
vi.mock('@/app/actions/auth', () => ({
  getMeAction: async () => ({ id: 7, first_name: 'Moussa', roles: ['agent'], two_factor_enabled: false }),
}));
vi.mock('@/app/actions/account-deletion', () => ({
  getAccountDeletionRequestAction: () => lire(),
  cancelAccountDeletionAction: () => annuler(),
}));

const { default: DashboardGroupLayout } = await import('../layout');

const api = doublerLApi();
api.parDefaut({ data: [] });

const ECHEC = { ok: false, message: 'Impossible de charger la demande.' };
const DEMANDE = { ok: true, data: { id: 1, requested_at: null, scheduled_for: null, days_remaining: 3, executed_at: null } };
const TITRE = 'Suppression programmée';

const calme = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

/** Rend la coque, puis donne la navigation douce : seul le chemin change. */
async function ouvrir() {
  rendre(await DashboardGroupLayout({ children: <p>Contenu</p> }));
  await calme();
  return async (chemin: string) => {
    act(() => {
      nav.chemin = chemin;
      nav.abonnes.forEach((f) => f());
    });
    await calme();
  };
}

beforeEach(() => {
  nav.chemin = '/app';
  nav.refresh.mockReset();
  lire.mockReset();
  annuler.mockReset();
});

describe('le bandeau de suppression, lecture du layout en échec (P286.09)', () => {
  it('relu par le navigateur à l’arrivée : le compte à rebours et l’annulation', async () => {
    lire.mockResolvedValueOnce(ECHEC).mockResolvedValue(DEMANDE);
    await ouvrir();
    expect(await screen.findByText(TITRE)).toBeInTheDocument();
    expect(screen.getByText(/dans 3 jours/)).toBeInTheDocument();
    expect(screen.getByText('Contenu')).toBeInTheDocument();
  });

  it('état inconnu : rien ne s’affiche ; relu au changement de page, puis plus jamais', async () => {
    lire.mockResolvedValueOnce(ECHEC).mockResolvedValueOnce(ECHEC).mockRejectedValueOnce(new Error('réseau')).mockResolvedValue(DEMANDE);
    const allerA = await ouvrir();
    expect(lire).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await allerA('/app/leases');
    expect(lire).toHaveBeenCalledTimes(3);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await allerA('/app/visits');
    expect(await screen.findByText(TITRE)).toBeInTheDocument();
    expect(lire).toHaveBeenCalledTimes(4);

    await allerA('/app/customers');
    expect(lire).toHaveBeenCalledTimes(4);
    expect(screen.getByText(TITRE)).toBeInTheDocument();
  });

  it.each([
    ['aucune demande', { ok: true, data: null }],
    ['une demande déjà exécutée', { ok: true, data: { ...DEMANDE.data, executed_at: '2026-12-01T00:00:00Z' } }],
  ])('%s, relue : rien, et plus de relecture', async (_cas, reponse) => {
    lire.mockResolvedValueOnce(ECHEC).mockResolvedValue(reponse);
    const allerA = await ouvrir();
    await allerA('/app/leases');
    expect(lire).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('l’annulation réussie retire le bandeau, même si le layout reste illisible', async () => {
    lire.mockResolvedValueOnce(ECHEC).mockResolvedValue(DEMANDE);
    annuler.mockResolvedValue({ ok: true });
    await ouvrir();
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Annuler la suppression' }));
    await waitFor(() => expect(screen.queryByText(TITRE)).not.toBeInTheDocument());
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });

  it('lecture du layout réussie : le bandeau d’aujourd’hui, et aucune relecture', async () => {
    lire.mockResolvedValue(DEMANDE);
    const allerA = await ouvrir();
    await allerA('/app/leases');
    expect(screen.getByText(TITRE)).toBeInTheDocument();
    expect(lire).toHaveBeenCalledTimes(1);
  });

  it('décidée par la plateforme : elle le dit, avec la date et la façon de la contester (TCK-3908)', async () => {
    lire.mockResolvedValue({ ok: true, data: { ...DEMANDE.data, scheduled_for: '2027-01-25T10:00:00+00:00', origin: 'platform' } });
    await ouvrir();
    expect(screen.getByText('Suppression décidée par Takussan')).toBeInTheDocument();
    expect(screen.getByText(/décidé de supprimer votre compte le 25 janv\. 2027/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Contester et annuler la suppression' })).toBeInTheDocument();
    expect(screen.queryByText(TITRE)).not.toBeInTheDocument();
  });
});
