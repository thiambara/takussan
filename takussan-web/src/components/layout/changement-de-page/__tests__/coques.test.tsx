/**
 * ADR-0156 (P337.02, P337.03, P337.05) — le changement de page dans les deux coques RÉELLES : la page choisie prend le focus
 * d'où qu'elle vienne (colonne, palette, tiroir ou Menu), elle s'annonce une fois, et sa position revient au retour, jamais
 * par un lien. Le détail de la brique : `ChangementDePage.test.tsx`.
 */
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import { marquerUneEcriture, prendreLaMarque } from '@/lib/marque-d-ecriture';
import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { moduleNavigation, navigationDeTest } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';
import type { User } from '@/types/user';
import { AppShell } from '../../AppShell';
import { AnnonceDeLaPage } from '../AnnonceDeLaPage';
import { SuperAdminShell } from '../../SuperAdminShell';

const nav = vi.hoisted(() => ({ chemin: '/app' }));
vi.mock('next/navigation', async () => ({
  ...(await import('@/test/navigation-url')).moduleNavigation,
  usePathname: () => nav.chemin,
}));
// Les assistants d'accueil ouvrent leur propre fenêtre : ce fichier éprouve la coque.
vi.mock('@/components/customer/CustomerWelcomeWizard', () => ({ CustomerWelcomeWizard: () => null }));
vi.mock('@/components/tenant/TenantWelcomeWizard', () => ({ TenantWelcomeWizard: () => null }));

const api = doublerLApi();
const compte = { id: 1, first_name: 'Awa', last_name: 'Diop', full_name: 'Awa Diop', email: 'awa@example.test', roles: ['customer', 'tenant'] } as unknown as User;

interface CoqueDeTest {
  readonly nom: string;
  readonly depart: string;
  /** La page choisie dans le menu, et le mot qui la trouve dans la palette. */
  readonly cible: string;
  readonly mot: string;
  readonly ui: (page: ReactNode) => ReactNode;
}
const COQUES: readonly CoqueDeTest[] = [
  {
    nom: '/app',
    depart: '/app',
    cible: '/app/visits',
    mot: 'visites',
    ui: (page) => (
      <ToastProvider>
        <AppShell user={compte} agencyIsStandard>{page}</AppShell>
      </ToastProvider>
    ),
  },
  {
    nom: '/super-admin',
    depart: '/super-admin/agencies',
    cible: '/super-admin/kyc',
    mot: 'kyc',
    ui: (page) => <SuperAdminShell user={compte} abilities={SUPER_ADMIN}>{page}</SuperAdminShell>,
  },
];

const main = () => screen.getByRole('main', { hidden: true });
const annonce = () => document.querySelector('[data-slot="annonce-de-la-page"]')?.textContent;

function monter({ depart, ui }: CoqueDeTest) {
  window.history.pushState(null, '', depart);
  nav.chemin = depart;
  api
    .sur('GET', '/api/admin/health', { data: { status: 'ok', generated_at: '2026-12-26T10:00:00Z' } })
    .sur('GET', '/api/me/profiles', { data: [], meta: { active_profile_id: null } })
    .parDefaut({ data: [], meta: { total: 0 } });
  // L'annonce est montée par le layout racine, au-dessus des coques (TCK-4079) : comme lui, une fois, après la coque.
  const page = (chemin: string) => (
    <>
      {ui(<div key={chemin}><title>{`Titre de ${chemin}`}</title><p>page {chemin}</p></div>)}
      <AnnonceDeLaPage />
    </>
  );
  const vue = rendre(page(depart), { compte: { utilisateur: compte as never }, gestes: SUPER_ADMIN });
  const rendrePage = (chemin: string) => {
    nav.chemin = chemin;
    vue.rerender(page(chemin));
  };
  return {
    rendrePage: (chemin: string) =>
      act(async () => {
        if (window.location.pathname !== chemin) window.history.pushState(null, '', chemin);
        rendrePage(chemin);
      }),
    /** Le bouton Retour ou Avance du navigateur : `popstate`, puis la page. */
    historique: (delta: number) =>
      act(async () => {
        const fait = new Promise((r) => window.addEventListener('popstate', r, { once: true }));
        window.history.go(delta);
        await fait;
        rendrePage(window.location.pathname);
      }),
  };
}

beforeEach(() => {
  window.sessionStorage.clear();
  navigationDeTest.reinitialiser();
  window.addEventListener('click', sansNaviguer);
});
afterEach(() => window.removeEventListener('click', sansNaviguer));
/** jsdom ne sait pas suivre un lien : la page suivante est rendue par le test. */
const sansNaviguer = (e: Event) => e.preventDefault();

describe.each(COQUES)('la coque $nom', (coque) => {
  const lienDe = (racine: HTMLElement) => racine.querySelector<HTMLAnchorElement>(`a[href="${coque.cible}"]`)!;

  it('une page choisie dans la colonne, au clavier, prend le focus et s’annonce une fois', async () => {
    const { rendrePage } = monter(coque);
    // La console montre la famille de la page de départ : la cible en est.
    const lien = [...document.querySelectorAll<HTMLAnchorElement>(`a[href="${coque.cible}"]`)].find((a) => a.closest('aside, [data-slot="colonne-de-la-console"], nav') && !main().contains(a))!;
    lien.focus();
    await userEvent.setup().keyboard('{Enter}');
    expect(main()).not.toHaveFocus();
    await rendrePage(coque.cible);
    expect(main()).toHaveFocus();
    await waitFor(() => expect(annonce()).toBe(`Titre de ${coque.cible}`));
    expect(document.querySelectorAll('[data-slot="annonce-de-la-page"]')).toHaveLength(1);
  });

  // TCK-3948 (ADR-0149) — le détail de la règle : `RelectureAuRetour.test.tsx`.
  it(`un retour après une écriture réussie ${coque.nom === '/app' ? 'relit la page une fois' : 'ne relit rien : la règle est celle de /app'}`, async () => {
    const { refresh } = moduleNavigation.useRouter();
    refresh.mockClear();
    prendreLaMarque();
    const { rendrePage, historique } = monter(coque);
    await rendrePage(coque.cible);
    marquerUneEcriture();
    await historique(-1);
    expect(refresh).toHaveBeenCalledTimes(coque.nom === '/app' ? 1 : 0);
  });

  it('une page choisie dans la palette prend le focus', async () => {
    const { rendrePage } = monter(coque);
    const utilisateur = userEvent.setup();
    await utilisateur.keyboard('{Control>}k{/Control}');
    await utilisateur.type(await screen.findByRole('combobox'), coque.mot);
    await utilisateur.keyboard('{Enter}');
    expect(navigationDeTest.push).toHaveBeenCalledTimes(1);
    expect(navigationDeTest.push.mock.calls[0]![0]).toBe(coque.cible);
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
    await rendrePage(coque.cible);
    expect(main()).toHaveFocus();
  });

  it('une page choisie dans le Menu du téléphone prend le focus, et le bouton « Menu » ne le reprend pas en attendant', async () => {
    const { rendrePage } = monter(coque);
    const menu = screen.getByRole('button', { name: 'Menu' });
    menu.focus();
    fireEvent.click(menu);
    const tiroir = await screen.findByRole('dialog');
    await waitFor(() => expect(lienDe(tiroir)).not.toBeNull());
    lienDe(tiroir).focus();
    fireEvent.click(lienDe(tiroir));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
    expect(menu).not.toHaveFocus();
    await rendrePage(coque.cible);
    expect(main()).toHaveFocus();
  });

  it('un lien de la page ne déplace pas le focus ; la page s’annonce quand même', async () => {
    const { rendrePage } = monter(coque);
    await rendrePage(coque.cible);
    expect(main()).not.toHaveFocus();
    await waitFor(() => expect(annonce()).toBe(`Titre de ${coque.cible}`));
  });

  it('le retour rend au contenu sa position ; la même adresse ouverte par un lien commence en haut', async () => {
    const { rendrePage, historique } = monter(coque);
    Object.defineProperty(main(), 'scrollHeight', { configurable: true, value: 4000 });
    Object.defineProperty(main(), 'clientHeight', { configurable: true, value: 800 });
    const defiler = (y: number) => {
      main().scrollTop = y;
      fireEvent.scroll(main());
    };
    defiler(1200);
    await rendrePage(coque.cible);
    defiler(0); // Next ramène en haut la page ouverte par un lien.
    await historique(-1);
    expect(main().scrollTop).toBe(1200);

    defiler(1200);
    await rendrePage(coque.cible);
    defiler(0);
    await rendrePage(coque.depart);
    expect(main().scrollTop).toBe(0);
  });
});
