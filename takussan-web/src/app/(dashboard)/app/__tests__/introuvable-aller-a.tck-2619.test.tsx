/**
 * TCK-2619 — la page introuvable propose d'aller ailleurs : « Aller à… » ouvert dans la page, les récents
 * et quatre entrées du menu, deux retours. Monté DANS le contexte du menu de la coque (`AppShell` le
 * fournit) ; les lectures réseau du menu sont doublées comme dans `AppSidebar.personnalisation.test.tsx`.
 *
 * ⚠ Le H1 et le champ ne sont PAS dans le HTML que Next sert pour le 404 (corps vide, document d'erreur :
 * mesuré le 2026-11-14, TCK-2740) ; ils arrivent à l'hydratation, et c'est ce rendu-là que ce test lit. `introuvable.test.tsx` garde la CAUSE (le module du champ
 * et du retour n'est pas client).
 *
 * `not-found.tsx` est rendu tel quel : un composant serveur asynchrone qu'on attend, le compte et le
 * profil actif doublés (`getMeAction`, `getActiveProfileId`).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { withIntl } from '@/test/intl';
import { ContexteDuMenuDeLaCoque } from '@/components/layout/contexte-du-menu-de-la-coque';
import { clePagesRecentes } from '@/lib/navigation/pages-recentes';
import type { User, UserRole } from '@/types/user';
import type { ProfileType } from '@/types/profile';

const chemin = vi.hoisted(() => ({ courant: '/app/zzz' }));
const pousser = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  usePathname: () => chemin.courant,
  useRouter: () => ({ push: pousser, replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(''),
}));
vi.mock('@/hooks/useCan', () => ({
  useMyCapabilities: () => ({ data: { data: { agency_id: 1, capabilities: ['properties.create'] } } }),
}));
vi.mock('@/hooks/useProfiles', () => ({
  useMyProfiles: () => ({ data: undefined, isLoading: false }),
  useSwitchActiveProfile: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock('@/components/chat-widget/useUnreadCount', () => ({ useUnreadCount: () => 0 }));
vi.mock('@/lib/queries/visits', () => ({ usePendingVisitsCount: () => ({}) }));
// TCK-2846 — les demandes non traitées, réglables : la ligne « À traiter » et sa pastille.
const etat = vi.hoisted(() => ({ demandes: 0 }));
vi.mock('@/lib/queries/contact-leads', () => ({
  useUnhandledLeadsCount: (o: { enabled?: boolean } = {}) => (o.enabled ? { data: { meta: { total: etat.demandes } } } : {}),
}));
vi.mock('@/lib/queries/reviews-moderation', () => ({ fetchModerationQueue: () => Promise.resolve({ meta: { total: 0 } }) }));
vi.mock('@/lib/queries/property-moderation', () => ({
  fetchPropertyModerationQueue: () => Promise.resolve({ meta: { total: 0 } }),
}));
const compte = vi.hoisted(() => ({ roles: [] as string[], profil: undefined as string | undefined }));
vi.mock('@/app/actions/auth', () => ({ getMeAction: () => Promise.resolve({ id: 41, roles: compte.roles }) }));
vi.mock('@/lib/session', () => ({ getActiveProfileId: () => Promise.resolve(compte.profil) }));

const { default: AppNotFound } = await import('../not-found');

async function monter(roles: UserRole[], typeProfilActif: ProfileType | null = null) {
  const user = { id: 41, first_name: 'Awa', last_name: 'Diop', roles, agency_id: 7, preferences: {} } as unknown as User;
  compte.roles = roles;
  // Le cookie `active_profile_id` porte « <type>:<id> » (`typeDuProfilActif`).
  compte.profil = typeProfilActif ? `${typeProfilActif}:9` : undefined;
  const page = await AppNotFound();
  const rendu = render(
    withIntl(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ContexteDuMenuDeLaCoque.Provider value={{ user, agencyIsStandard: true, typeProfilActif, modulesMasques: [], espaceActif: ESPACE }}>
          {page}
        </ContexteDuMenuDeLaCoque.Provider>
      </QueryClientProvider>,
    ),
  );
  // TCK-4105 — la liste de secours se charge à la demande.
  await act(async () => {
    await vi.dynamicImportSettled();
  });
  return rendu;
}

/** TCK-2846 — l'espace de la coque : les récents y sont rangés. */
const ESPACE = 'agency_admin:9';
const magasin = (pages: readonly object[]) => JSON.stringify({ v: 2, espaces: { [ESPACE]: pages } });

const champ = () => screen.getByRole('searchbox', { name: 'Rechercher une page, une action ou un espace' });
const secours = () => within(document.querySelector<HTMLElement>('[data-slot="secours-de-l-introuvable"]')!);

beforeEach(() => {
  chemin.courant = '/app/zzz';
  pousser.mockReset();
  window.localStorage.clear();
  etat.demandes = 0;
});

describe('TCK-2619 — la page introuvable propose d’aller ailleurs', () => {
  it('AC5 — H1 « Page introuvable » et le champ « Aller à… » ; taper « baux » propose « Baux » du menu', async () => {
    await monter(['customer', 'agency_admin']);
    expect(screen.getByRole('heading', { level: 1, name: 'Page introuvable' })).toBeInTheDocument();
    expect(champ()).toHaveAttribute('placeholder', 'Une page, une action, un espace…');
    await userEvent.setup().type(champ(), 'baux');
    expect(secours().getByRole('link', { name: 'Baux' })).toHaveAttribute('href', '/app/leases');
    // Entrée dans le champ ouvre la première page proposée.
    await userEvent.setup().keyboard('{Enter}');
    expect(pousser).toHaveBeenCalledWith('/app/leases');
  });

  it('à vide : les récents de l’appareil (« Récent »), puis quatre entrées du menu, sans l’accueil', async () => {
    window.localStorage.setItem(clePagesRecentes(41), magasin([{ chemin: '/app/leases' }, { chemin: '/app/customers/12' }]));
    await monter(['customer', 'agency_admin']);
    const liens = secours().getAllByRole('link');
    const recents = liens.filter((l) => l.textContent?.endsWith('Récent'));
    expect(recents.map((l) => l.getAttribute('href'))).toEqual(['/app/leases', '/app/customers']);
    const entrees = liens.filter((l) => !l.textContent?.endsWith('Récent'));
    expect(entrees).toHaveLength(4);
    expect(entrees.map((l) => l.getAttribute('href'))).not.toContain('/app');
    // Aucune entrée n'est proposée deux fois.
    expect(new Set(liens.map((l) => l.getAttribute('href'))).size).toBe(liens.length);
  });

  it('une saisie sans page le dit, sans liste', async () => {
    await monter(['customer', 'agency_admin']);
    await userEvent.setup().type(champ(), 'zzqqx');
    expect(screen.getByText('Aucune page pour « zzqqx »')).toBeInTheDocument();
    expect(document.querySelector('[data-slot="secours-de-l-introuvable"]')).toBeNull();
  });

  it('les deux retours : la liste quand l’URL en a une, puis l’accueil ; « Retour à Aujourd’hui » chez l’agent', async () => {
    chemin.courant = '/app/leases/abc';
    const { unmount } = await monter(['customer', 'agency_admin']);
    expect(screen.getByRole('link', { name: 'Revenir à la liste' })).toHaveAttribute('href', '/app/leases');
    expect(screen.getByRole('link', { name: 'Retour à l’accueil' })).toHaveAttribute('href', '/app');
    unmount();
    chemin.courant = '/app/zzz';
    const agent = await monter(['customer', 'agent'], 'agent');
    expect(screen.queryByRole('link', { name: 'Revenir à la liste' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Retour à Aujourd’hui' })).toHaveAttribute('href', '/app');
    agent.unmount();
  });

  it('le retour se nomme sur le PROFIL ACTIF lu au serveur : l’admin qui est aussi agent, sous chacun', async () => {
    const sousAgent = await monter(['customer', 'agency_admin', 'agent'], 'agent');
    expect(screen.getByRole('link', { name: 'Retour à Aujourd’hui' })).toBeInTheDocument();
    sousAgent.unmount();
    await monter(['customer', 'agency_admin', 'agent'], 'agency_admin');
    expect(screen.getByRole('link', { name: 'Retour à l’accueil' })).toBeInTheDocument();
  });
});

describe('TCK-2846 — les récents de la page introuvable sont ceux de la palette', () => {
  it('AC2 — une fiche ouverte y paraît par son nom, sous le champ, avant les entrées du menu', async () => {
    window.localStorage.setItem(
      clePagesRecentes(41),
      magasin([
        { chemin: '/app/leads?ouverte=9', type: 'demande', id: '9', titre: 'Moussa Diallo' },
        { chemin: '/app/properties/42', type: 'bien', id: '42', titre: 'Villa 4 chambres à Ngor' },
      ]),
    );
    await monter(['customer', 'agency_admin']);
    const recents = secours().getAllByRole('link').filter((l) => l.textContent?.endsWith('Récent'));
    expect(recents.map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Moussa DialloRécent', '/app/leads?ouverte=9'],
      ['Villa 4 chambres à NgorRécent', '/app/properties/42'],
    ]);
  });

  it('une fiche devenue introuvable n’est pas proposée, et sort des récents de l’appareil', async () => {
    chemin.courant = '/app/properties/42';
    window.localStorage.setItem(
      clePagesRecentes(41),
      magasin([
        { chemin: '/app/properties/42', type: 'bien', id: '42', titre: 'Villa disparue' },
        { chemin: '/app/leases/3', type: 'bail', id: '3', titre: 'Bail de Awa' },
      ]),
    );
    await monter(['customer', 'agency_admin']);
    expect(secours().queryByRole('link', { name: /Villa disparue/ })).toBeNull();
    expect(secours().getByRole('link', { name: /Bail de Awa/ })).toHaveAttribute('href', '/app/leases/3');
    const garde = JSON.parse(window.localStorage.getItem(clePagesRecentes(41)) ?? 'null');
    expect(garde.espaces[ESPACE].map((p: { chemin: string }) => p.chemin)).toEqual(['/app/leases/3']);
  });

  it('une ligne « À traiter » montre son nombre en pastille, comme la palette (TCK-2845)', async () => {
    etat.demandes = 3;
    await monter(['customer', 'agency_admin']);
    await userEvent.setup().type(champ(), 'demandes');
    const ligne = secours()
      .getAllByRole('link')
      .find((l) => l.querySelector('[data-slot="pastille"]'));
    expect(ligne).toBeDefined();
    expect(ligne!.querySelector('[data-slot="pastille"]')?.textContent).toBe('3');
    expect(ligne!.textContent).toBe('Demandes non traitées3');
  });
});
