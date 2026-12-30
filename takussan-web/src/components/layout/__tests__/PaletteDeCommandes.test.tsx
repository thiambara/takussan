/**
 * TCK-2968 — la pastille de « Messagerie » compte les GESTES attendus (`meta.gestes`) : « à traiter », plus « non lus ».
 * TCK-2482 — la palette montée seule, ouverte : rôles ARIA, clavier, AC2 (« loyer » chez le locataire),
 * AC3 (« Plus » trouvé, l'inaccessible jamais), AC4 (« Basculer vers … » bascule, puis la palette suit le
 * persona que la coque rend), AC5 (axe). L'ouverture par ⌘K / Ctrl K et le retour du focus sont éprouvés
 * dans la coque (`AppShell.palette.test.tsx`).
 */
import axe from 'axe-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider, useMutation } from '@tanstack/react-query';
import { useEffect } from 'react';
import { CLE_DE_BASCULE_D_ESPACE } from '@/lib/cache-d-espace';
import { withIntl } from '@/test/intl';
import { cheminLocalise } from '@/i18n/routing';
import { retenirPage } from '@/lib/navigation/pages-recentes';
import type { MyProfilesResponse, Profile, ProfileType } from '@/types/profile';
import type { User, UserRole } from '@/types/user';
import {
  JETONS_CLAIR,
  JETONS_SOMBRE,
  SEUIL_AA_TEXTE,
  SEUIL_NON_TEXTUEL,
  contraste,
  fondHerite,
  litUtilitaireDeCouleur,
  resoudreCouleur,
} from '@/test/contraste-wcag';
import { NAVIGATION_VIDE } from '@/lib/navigation/preferences';
import type { Persona } from '@/lib/navigation/personas';
import { Contexte as ContexteDesPreferences, type PreferencesDuMenu } from '../contexte-preferences-du-menu';
import { PaletteDeCommandes } from '../PaletteDeCommandes';

const etat = vi.hoisted(() => ({
  push: vi.fn(),
  mutate: vi.fn(),
  nonLus: 0,
  /** Chaque appel de `useUnreadCount` : la règle de sondage se lit sur `enabled` (A13). */
  appelsNonLus: [] as { enabled?: boolean }[],
  profils: undefined as MyProfilesResponse | undefined,
  /** TCK-2845 — les demandes non traitées (`meta.total`). */
  demandes: 0,
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/app',
  useRouter: () => ({ push: etat.push, replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(''),
}));
vi.mock('@/hooks/useCan', () => ({
  useMyCapabilities: () => ({ data: { data: { agency_id: 3, capabilities: ['properties.create'] } } }),
}));
vi.mock('@/components/chat-widget/useUnreadCount', () => ({
  useUnreadCount: (o: { enabled?: boolean } = {}) => {
    etat.appelsNonLus.push(o);
    return o.enabled ? etat.nonLus : 0;
  },
}));
vi.mock('@/lib/queries/visits', () => ({ usePendingVisitsCount: () => ({}) }));
vi.mock('@/lib/queries/contact-leads', () => ({
  useUnhandledLeadsCount: (o: { enabled?: boolean } = {}) => (o.enabled ? { data: { meta: { total: etat.demandes } } } : {}),
}));
vi.mock('@/hooks/useProfiles', () => ({
  useMyProfiles: () => ({ data: etat.profils, isLoading: false }),
  useSwitchActiveProfile: () => ({ mutate: etat.mutate, isPending: false }),
}));

const AGENCE = { id: 3, name: 'Agence Teranga', slug: 'agence-teranga', kind: 'standard' as const };
const profil = (type: ProfileType, n: number): Profile => ({
  id: `${type}:${n}`, type, numeric_id: n, agency_id: 3, agency: AGENCE, status: 'active', created_at: null,
});
const utilisateur = (roles: UserRole[]): User =>
  ({ id: 1, first_name: 'Awa', last_name: 'Diop', full_name: 'Awa Diop', email: 'awa@example.test', roles, agency_id: 3 }) as unknown as User;

const fermer = vi.fn();
/** TCK-2846 — les récents sont rangés par espace : celui de la coque de ces épreuves. */
const ESPACE = 'agent:5';
function ui(roles: UserRole[], typeProfilActif: ProfileType | null = null, ouverte = true, modulesMasques: readonly string[] = []) {
  return withIntl(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PaletteDeCommandes
        ouverte={ouverte}
        onOuverteChange={fermer}
        contexteDuMenu={{ user: utilisateur(roles), agencyIsStandard: true, typeProfilActif, modulesMasques, espaceActif: ESPACE }}
      />
    </QueryClientProvider>,
  );
}
const LOCATAIRE: UserRole[] = ['customer', 'tenant'];
const noms = (racine: HTMLElement) => within(racine).queryAllByRole('option').map((o) => o.textContent ?? '');
/** TCK-2489 — les options trouvées dans le menu, sans la recherche d'annonces qui suit toute saisie. */
const pagesDe = (racine: HTMLElement) => noms(racine).filter((n) => !n.startsWith('Chercher « '));

beforeEach(() => {
  etat.push.mockReset();
  etat.mutate.mockReset();
  fermer.mockReset();
  etat.nonLus = 0;
  etat.appelsNonLus = [];
  etat.profils = undefined;
  etat.demandes = 0;
  window.localStorage.clear();
});

describe('<PaletteDeCommandes> — TCK-2482', () => {
  it('rôles ARIA : un dialogue nommé, un combobox focalisé qui contrôle une listbox de groupes nommés', async () => {
    render(ui(LOCATAIRE));
    const dialogue = await screen.findByRole('dialog', { name: 'Aller à une page ou changer d’espace' });
    const champ = within(dialogue).getByRole('combobox', { name: 'Rechercher une page, une action ou un espace' });
    await waitFor(() => expect(champ).toHaveFocus());
    const liste = within(dialogue).getByRole('listbox');
    expect(champ).toHaveAttribute('aria-controls', liste.id);
    expect(champ).toHaveAttribute('aria-expanded', 'true');
    expect(champ).toHaveAttribute('aria-autocomplete', 'list');
    const groupes = within(liste).getAllByRole('group').map((g) => g.getAttribute('aria-labelledby') && document.getElementById(g.getAttribute('aria-labelledby')!)?.textContent);
    expect(groupes).toEqual(['Actions', 'Aller à']);
    const premiere = within(liste).getAllByRole('option')[0]!;
    expect(premiere).toHaveAttribute('aria-selected', 'true');
    expect(champ).toHaveAttribute('aria-activedescendant', premiere.id);
  });

  // ADR-0133, amendement (TCK-2997) — sous `md`, en saisie, la palette se cale sur la fenêtre visible, et s'abonne à la
  // mesure tant qu'elle est ouverte.
  it('en saisie, sous md : calée sur la fenêtre visible, abonnée à la mesure', async () => {
    render(ui(LOCATAIRE));
    const dialogue = await screen.findByRole('dialog', { name: 'Aller à une page ou changer d’espace' });
    expect(dialogue).toHaveClass('max-md:saisie:top-[var(--vue-top,0px)]', 'max-md:saisie:bottom-auto', 'max-md:saisie:h-[var(--vue-h,100dvh)]');
    expect(dialogue).toHaveClass('h-dvh');
    expect(document.documentElement.style.getPropertyValue('--vue-h')).not.toBe('');
  });

  it('AC2 — chez un locataire, « loyer » propose Paiements en premier ; Entrée y mène', async () => {
    const u = userEvent.setup();
    render(ui(LOCATAIRE));
    await u.type(await screen.findByRole('combobox'), 'loyer');
    const liste = screen.getByRole('listbox');
    expect(noms(liste)[0]).toBe('Payer mon loyer');
    expect(noms(within(liste).getByRole('group', { name: 'Aller à' }))[0]).toBe('Paiements');
    await u.keyboard('{Enter}');
    expect(etat.push).toHaveBeenCalledWith('/app/payments');
    expect(fermer).toHaveBeenCalledWith(false);
  });

  it('AC3 — « Mes avis », rangé sous « Plus », est trouvé ; « Équipe », fermée au locataire, jamais', async () => {
    const u = userEvent.setup();
    render(ui(LOCATAIRE));
    const champ = await screen.findByRole('combobox');
    await u.type(champ, 'avis');
    expect(noms(screen.getByRole('listbox'))).toContain('Mes avis');
    await u.clear(champ);
    await u.type(champ, 'equipe');
    // TCK-2489 — aucune PAGE : l'état vide le dit, et seule la recherche d'annonces reste proposée.
    expect(noms(screen.getByRole('listbox'))).toEqual(['Chercher « equipe » parmi les annonces']);
    expect(screen.getByText('Aucune page pour « equipe »')).toBeInTheDocument();
  });

  it('sans les accents : « etats » trouve « États des lieux »', async () => {
    const u = userEvent.setup();
    render(ui(LOCATAIRE));
    await u.type(await screen.findByRole('combobox'), 'etats');
    expect(noms(screen.getByRole('listbox'))).toEqual(['États des lieux', 'Chercher « etats » parmi les annonces']);
  });

  it('clavier : les flèches déplacent l’option active (et bouclent), Entrée ouvre celle-là', async () => {
    const u = userEvent.setup();
    render(ui(LOCATAIRE));
    const champ = await screen.findByRole('combobox');
    // Base UI pose le focus initial après le montage : le clavier vise le champ, pas `body`.
    await waitFor(() => expect(champ).toHaveFocus());
    const options = screen.getAllByRole('option');
    await u.keyboard('{ArrowDown}');
    expect(champ).toHaveAttribute('aria-activedescendant', options[1]!.id);
    await u.keyboard('{ArrowUp}{ArrowUp}');
    expect(champ).toHaveAttribute('aria-activedescendant', options.at(-1)!.id);
    await u.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    expect(etat.push).toHaveBeenCalledTimes(1);
    // TCK-2489 — la deuxième option du locataire est la messagerie : le tableau de bord a quitté sa tête.
    expect(etat.push.mock.calls[0]![0]).toBe('/app/messages');
  });

  it('clavier : Fin va à la dernière option, Début à la première', async () => {
    const u = userEvent.setup();
    render(ui(LOCATAIRE));
    const champ = await screen.findByRole('combobox');
    // Base UI pose le focus initial après le montage : le clavier vise le champ, pas `body`.
    await waitFor(() => expect(champ).toHaveFocus());
    const options = screen.getAllByRole('option');
    await u.keyboard('{End}');
    expect(champ).toHaveAttribute('aria-activedescendant', options.at(-1)!.id);
    expect(options.at(-1)).toHaveAttribute('aria-selected', 'true');
    await u.keyboard('{Home}');
    expect(champ).toHaveAttribute('aria-activedescendant', options[0]!.id);
  });

  it('revue M1 — l’option active est retenue par sa clé : une pastille qui arrive palette ouverte ne déplace pas la cible d’Entrée', async () => {
    const u = userEvent.setup();
    const { rerender } = render(ui(LOCATAIRE));
    const champ = await screen.findByRole('combobox');
    await waitFor(() => expect(champ).toHaveFocus());
    const active = () => document.getElementById(champ.getAttribute('aria-activedescendant') ?? '')?.textContent;
    await u.keyboard('{ArrowDown}{ArrowDown}');
    // TCK-2489 — la troisième option du locataire : « Baux » (la tête n'a plus que la messagerie).
    expect(active()).toBe('Mon bail');
    // Le sondage des non-lus rend 3 pendant que la palette est ouverte : « À traiter » s'insère AVANT.
    etat.nonLus = 3;
    rerender(ui(LOCATAIRE));
    expect(screen.getByRole('option', { name: /^Conversations à traiter/ })).toBeInTheDocument();
    expect(active()).toBe('Mon bail');
    await u.keyboard('{Enter}');
    expect(etat.push).toHaveBeenCalledTimes(1);
    expect(etat.push).toHaveBeenCalledWith('/app/leases');
  });

  it('revue M1 — l’option active qui disparaît (compteur retombé à 0) rend la main à la première', async () => {
    etat.nonLus = 3;
    const u = userEvent.setup();
    const { rerender } = render(ui(LOCATAIRE));
    const champ = await screen.findByRole('combobox');
    await waitFor(() => expect(champ).toHaveFocus());
    const options = screen.getAllByRole('option');
    const pastille = screen.getByRole('option', { name: /^Conversations à traiter/ });
    const rang = options.indexOf(pastille);
    for (let i = 0; i < rang; i++) await u.keyboard('{ArrowDown}');
    expect(champ).toHaveAttribute('aria-activedescendant', pastille.id);
    etat.nonLus = 0;
    rerender(ui(LOCATAIRE));
    expect(screen.queryByRole('option', { name: /^Conversations à traiter/ })).toBeNull();
    const premiere = screen.getAllByRole('option')[0]!;
    expect(champ).toHaveAttribute('aria-activedescendant', premiere.id);
    expect(premiere).toHaveAttribute('aria-selected', 'true');
  });

  it('Échap ferme la palette (sans rien ouvrir)', async () => {
    const u = userEvent.setup();
    render(ui(LOCATAIRE));
    await screen.findByRole('combobox');
    await u.keyboard('{Escape}');
    expect(fermer).toHaveBeenCalledWith(false);
    expect(etat.push).not.toHaveBeenCalled();
  });

  it('« À traiter » : 3 messages non lus chez le locataire → la messagerie', async () => {
    etat.nonLus = 3;
    const u = userEvent.setup();
    render(ui(LOCATAIRE));
    const groupe = within(await screen.findByRole('listbox')).getByRole('group', { name: 'À traiter' });
    await u.click(within(groupe).getByRole('option', { name: /^Conversations à traiter/ }));
    expect(etat.push).toHaveBeenCalledWith('/app/messages');
  });

  it('A13 — palette fermée : rien n’est monté, aucun compteur n’est sondé', () => {
    etat.nonLus = 3;
    render(ui(LOCATAIRE, null, false));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(etat.appelsNonLus.some((o) => o.enabled)).toBe(false);
  });

  it('« Récents » sur un champ vide : résolus sur le menu, l’inaccessible et la page courante absents ; disparaissent à la frappe', async () => {
    for (const chemin of ['/app/agency/team', '/app', '/app/leases/4', '/app/payments']) retenirPage(1, ESPACE, chemin);
    const u = userEvent.setup();
    render(ui(LOCATAIRE));
    const groupe = within(await screen.findByRole('listbox')).getByRole('group', { name: 'Récents' });
    expect(noms(groupe)).toEqual(['Paiements', 'Mon bail']);
    await u.type(screen.getByRole('combobox'), 'pai');
    expect(within(screen.getByRole('listbox')).queryByRole('group', { name: 'Récents' })).toBeNull();
  });

  it('une destination du site public s’ouvre dans la langue courante (« Chercher un bien » du client)', async () => {
    const u = userEvent.setup();
    render(ui(['customer']));
    await u.type(await screen.findByRole('combobox'), 'chercher');
    await u.keyboard('{Enter}');
    expect(etat.push).toHaveBeenCalledWith(cheminLocalise('/properties', 'fr'));
  });

  it('AC4 — « Basculer vers … » bascule le profil actif ; la coque rendue sous le nouveau profil, la palette suit', async () => {
    etat.profils = { data: [profil('agent', 5), profil('owner', 7)], meta: { active_profile_id: 'agent:5', count: 2 } };
    const roles: UserRole[] = ['customer', 'agent', 'owner'];
    const u = userEvent.setup();
    const { rerender } = render(ui(roles, 'agent'));
    const champ = await screen.findByRole('combobox');

    // Persona agent : « Commissions » est à lui, sans précision ; son propre espace n'est pas proposé.
    await u.type(champ, 'commissions');
    expect(pagesDe(screen.getByRole('listbox'))).toEqual(['Commissions']);
    await u.clear(champ);
    await u.type(champ, 'passer');
    expect(pagesDe(screen.getByRole('listbox'))).toEqual(['Basculer vers Agence TerangaPropriétaire']);

    await u.keyboard('{Enter}');
    expect(etat.mutate).toHaveBeenCalledWith('owner:7');
    expect(fermer).toHaveBeenCalledWith(false);

    // `router.refresh()` rend la coque avec le cookie neuf (R3) : on la rend telle quelle.
    etat.profils = { ...etat.profils, meta: { active_profile_id: 'owner:7', count: 2 } };
    rerender(ui(roles, 'owner'));
    await u.clear(champ);
    await u.type(champ, 'commissions');
    expect(pagesDe(screen.getByRole('listbox'))).toEqual(['CommissionsAussi agent']);
    await u.clear(champ);
    await u.type(champ, 'passer');
    expect(pagesDe(screen.getByRole('listbox'))).toEqual(['Basculer vers Agence TerangaAgent']);
  });

  it('revue I4 — « profil » (ce qu’on tape pour « Mon profil », hors palette par A5) ne propose aucune bascule', async () => {
    etat.profils = { data: [profil('agent', 5), profil('owner', 7)], meta: { active_profile_id: 'agent:5', count: 2 } };
    const u = userEvent.setup();
    render(ui(['customer', 'agent', 'owner'], 'agent'));
    const champ = await screen.findByRole('combobox');
    await u.type(champ, 'profil');
    const liste = screen.queryByRole('listbox');
    expect(liste ? noms(liste).filter((n) => n.startsWith('Basculer vers')) : []).toEqual([]);
    await u.keyboard('{Enter}');
    expect(etat.mutate).not.toHaveBeenCalled();
  });

  it('revue M3 — une bascule déjà en cours (lancée au sélecteur) : « Basculer vers » désactivé, Entrée ne fait rien', async () => {
    etat.profils = { data: [profil('agent', 5), profil('owner', 7)], meta: { active_profile_id: 'agent:5', count: 2 } };
    /** Le sélecteur d'espace, ailleurs dans la coque, dont le `PATCH` n'a pas encore répondu. */
    function BasculeEnCours() {
      const { mutate } = useMutation({ mutationKey: CLE_DE_BASCULE_D_ESPACE, mutationFn: () => new Promise<never>(() => {}) });
      useEffect(() => mutate(), [mutate]);
      return null;
    }
    const u = userEvent.setup();
    render(
      withIntl(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <BasculeEnCours />
          <PaletteDeCommandes
            ouverte
            onOuverteChange={fermer}
            contexteDuMenu={{ user: utilisateur(['customer', 'agent', 'owner']), agencyIsStandard: true, typeProfilActif: 'agent', modulesMasques: [], espaceActif: ESPACE }}
          />
        </QueryClientProvider>,
      ),
    );
    const champ = await screen.findByRole('combobox');
    await u.type(champ, 'passer');
    const option = screen.getByRole('option', { name: /^Basculer vers Agence Teranga/ });
    await waitFor(() => expect(option).toHaveAttribute('aria-disabled', 'true'));
    await u.keyboard('{Enter}');
    await u.click(option);
    expect(etat.mutate).not.toHaveBeenCalled();
    expect(fermer).not.toHaveBeenCalled();
    // Une page reste ouvrable pendant la bascule.
    await u.clear(champ);
    await u.type(champ, 'commissions');
    await u.keyboard('{Enter}');
    expect(etat.push).toHaveBeenCalledWith('/app/commissions');
  });

  it('revue M3 — sans bascule en cours, « Basculer vers » n’est pas désactivé', async () => {
    etat.profils = { data: [profil('agent', 5), profil('owner', 7)], meta: { active_profile_id: 'agent:5', count: 2 } };
    const u = userEvent.setup();
    render(ui(['customer', 'agent', 'owner'], 'agent'));
    await u.type(await screen.findByRole('combobox'), 'passer');
    expect(screen.getByRole('option', { name: /^Basculer vers Agence Teranga/ })).not.toHaveAttribute('aria-disabled');
  });

  it('AC5 — axe : aucune violation, champ vide (cinq groupes possibles) et sans résultat', async () => {
    etat.nonLus = 2;
    etat.profils = { data: [profil('agent', 5), profil('owner', 7)], meta: { active_profile_id: 'agent:5', count: 2 } };
    retenirPage(1, ESPACE, '/app/messages');
    const u = userEvent.setup();
    render(ui(['customer', 'agent', 'owner'], 'agent'));
    const dialogue = await screen.findByRole('dialog');
    expect((await axe.run(dialogue)).violations).toEqual([]);
    await u.type(screen.getByRole('combobox'), 'zzzz');
    expect((await axe.run(dialogue)).violations).toEqual([]);
  });
});

/**
 * TCK-2489 (ADR-0090 §2) — la recherche d'annonces du site public entre dans la palette : la barre du
 * haut, qui portait `SearchAutocomplete`, quitte la coque de `/app`. Le modèle est éprouvé dans
 * `lib/navigation/__tests__/palette.test.ts` ; ici, le geste et la navigation localisée.
 */
describe('TCK-2489 — AC3 : « Chercher un bien » dans la palette, le texte tapé transmis', () => {
  const BAILLEUR: UserRole[] = ['customer', 'owner'];

  it('champ vide : « Chercher un bien sur Takussan » parmi les actions, ouvre la liste publique dans la langue courante', async () => {
    const u = userEvent.setup();
    render(ui(BAILLEUR, 'owner'));
    const actions = within(await screen.findByRole('listbox')).getByRole('group', { name: 'Actions' });
    const option = within(actions).getByRole('option', { name: /^Chercher un bien sur Takussan/ });
    await u.pointer({ keys: '[MouseLeft>]', target: option });
    expect(etat.push).toHaveBeenCalledWith('/fr/properties');
    expect(fermer).toHaveBeenCalledWith(false);
  });

  it('avec du texte : « Chercher « … » parmi les annonces » en dernier (groupe « Annonces »), Entrée transmet `q`', async () => {
    const u = userEvent.setup();
    render(ui(BAILLEUR, 'owner'));
    const champ = await screen.findByRole('combobox');
    await waitFor(() => expect(champ).toHaveFocus());
    await u.type(champ, 'villa à Ngor');
    const liste = screen.getByRole('listbox');
    const annonces = within(liste).getByRole('group', { name: 'Annonces' });
    expect(noms(annonces)).toEqual(['Chercher « villa à Ngor » parmi les annonces']);
    expect(noms(liste).at(-1)).toBe('Chercher « villa à Ngor » parmi les annonces');
    await u.keyboard('{End}{Enter}');
    expect(etat.push).toHaveBeenCalledTimes(1);
    const href = etat.push.mock.calls[0]![0] as string;
    const url = new URL(href, 'https://takussan.test');
    expect(url.pathname).toBe('/fr/properties');
    expect(url.searchParams.get('q')).toBe('villa à Ngor');
  });

  it('une page du menu passe avant : « mess » puis Entrée ouvre la messagerie, pas la liste', async () => {
    const u = userEvent.setup();
    render(ui(BAILLEUR, 'owner'));
    const champ = await screen.findByRole('combobox');
    await waitFor(() => expect(champ).toHaveFocus());
    await u.type(champ, 'mess');
    await u.keyboard('{Enter}');
    expect(etat.push).toHaveBeenCalledWith('/app/messages');
  });
});

/**
 * Revue I2, amendée par TCK-2845 — l'option active est le SEUL repère de ce qu'Entrée va ouvrir (le focus
 * DOM reste au champ, `aria-activedescendant` désigne l'option). La revue I2 l'avait peinte d'un aplat
 * `bg-accent` (≥ 3:1 contre la surface) ; la maquette (app-coque e4) veut un fond gris léger ET l'icône ↵.
 * Le repère non textuel (WCAG 1.4.11) est désormais ↵ : il se lit à 3:1 au moins sur le fond de la ligne,
 * et tout ce que la ligne porte s'y lit (4,5:1 le texte), en clair comme en sombre. Mesuré sur les
 * classes RENDUES, résolues par les jetons du design system (`src/test/contraste-wcag.ts`).
 */
describe('<PaletteDeCommandes> — l’option active se voit (revue I2, TCK-2845)', () => {
  /** Le fond propre (sans variante) d'un élément ; `null` s'il n'en pose pas. */
  const fondPropre = (el: Element, jetons: Readonly<Record<string, string>>) => {
    const u = Array.from(el.classList)
      .map((c) => litUtilitaireDeCouleur(c, 'bg'))
      .find((x) => x !== null && x.variante === '' && x.jeton !== 'transparent');
    return u ? resoudreCouleur(u.jeton, jetons) : null;
  };
  /** L'encre effective : la première classe `text-<jeton>` sans variante, de l'élément vers ses ancêtres. */
  const encre = (el: Element | null, jetons: Readonly<Record<string, string>>): string => {
    if (!el) return resoudreCouleur('foreground', jetons);
    const u = Array.from(el.classList)
      .map((c) => litUtilitaireDeCouleur(c, 'text'))
      .find((x) => x !== null && x.variante === '');
    return u ? resoudreCouleur(u.jeton, jetons) : encre(el.parentElement, jetons);
  };

  it.each([
    ['clair', JETONS_CLAIR],
    ['sombre', JETONS_SOMBRE],
  ] as const)('%s : ni aplat d’accent, ↵ ≥ 3:1 sur le fond de la ligne, libellé et précision ≥ 4,5:1', async (_theme, jetons) => {
    etat.profils = { data: [profil('agent', 5), profil('owner', 7)], meta: { active_profile_id: 'owner:7', count: 2 } };
    const u = userEvent.setup();
    render(ui(['customer', 'agent', 'owner'], 'owner'));
    const champ = await screen.findByRole('combobox');
    await u.type(champ, 'commissions');
    const active = document.getElementById(champ.getAttribute('aria-activedescendant') ?? '');
    expect(active).not.toBeNull();
    // L'option porte une précision (« Aussi agent ») : elle se mesure aussi.
    expect(active!.textContent).toBe('CommissionsAussi agent');
    expect(active!.className).not.toMatch(/\bbg-accent\b/);

    // La ligne peint SON fond (gris léger) : ↵ et le texte se mesurent dessus.
    const fond = fondPropre(active!, jetons);
    expect(fond, 'l’option active ne peint aucun fond').not.toBeNull();
    expect(fond).not.toBe(fondHerite(active!, jetons).hex);
    const entree = active!.querySelector('[data-slot="entree"]');
    expect(entree, 'la ligne active ne porte pas ↵').not.toBeNull();
    expect(contraste(encre(entree, jetons), fond!)).toBeGreaterThanOrEqual(SEUIL_NON_TEXTUEL);

    const textes = Array.from(active!.querySelectorAll('span'));
    expect(textes).toHaveLength(2);
    for (const t of textes) expect(contraste(encre(t, jetons), fond!)).toBeGreaterThanOrEqual(SEUIL_AA_TEXTE);
  });

  it('↵ ne marque QUE la ligne active', async () => {
    const u = userEvent.setup();
    render(ui(LOCATAIRE));
    const champ = await screen.findByRole('combobox');
    await waitFor(() => expect(champ).toHaveFocus());
    const marquees = () => screen.getAllByRole('option').filter((o) => o.querySelector('[data-slot="entree"]'));
    expect(marquees().map((o) => o.id)).toEqual([champ.getAttribute('aria-activedescendant')]);
    await u.keyboard('{ArrowDown}');
    expect(marquees().map((o) => o.id)).toEqual([champ.getAttribute('aria-activedescendant')]);
  });
});

/**
 * TCK-2483 (ADR-0089, amendement « modules par agence », AC10) — la palette MONTÉE liste le menu de la
 * coque, jugé avec les modules que l'agence masque : une destination masquée n'y est pas proposée au
 * personnel ; le bailleur de la même agence garde ce que sa disposition ouvre.
 */
describe('TCK-2483 — AC10 : la palette ne propose pas une destination masquée', () => {
  const AGENT: UserRole[] = ['customer', 'agent'];
  const BAILLEUR: UserRole[] = ['customer', 'owner'];

  async function chercher(roles: UserRole[], typeProfilActif: ProfileType | null, modulesMasques: readonly string[], texte: string) {
    const u = userEvent.setup();
    render(ui(roles, typeProfilActif, true, modulesMasques));
    await u.type(await screen.findByRole('combobox'), texte);
    const liste = screen.queryByRole('listbox');
    return liste ? noms(liste) : [];
  }

  it('témoin : sans module masqué, l’agent trouve « Commissions » et « États des lieux »', async () => {
    expect(await chercher(AGENT, 'agent', [], 'commissions')).toContain('Commissions');
    cleanup();
    expect(await chercher(AGENT, 'agent', [], 'etats')).toContain('États des lieux');
  });

  it('l’agence masque `commissions` et `inventories` : l’agent ne les trouve plus', async () => {
    expect(await chercher(AGENT, 'agent', ['commissions', 'inventories'], 'commissions')).not.toContain('Commissions');
    expect(screen.getByText('Aucune page pour « commissions »')).toBeInTheDocument();
    cleanup();
    expect(await chercher(AGENT, 'agent', ['commissions', 'inventories'], 'etats')).not.toContain('États des lieux');
  });

  it('le bailleur de la même agence garde « États des lieux » (AC4)', async () => {
    expect(await chercher(BAILLEUR, 'owner', ['inventories'], 'etats')).toContain('États des lieux');
  });
});

/**
 * TCK-2845 — « Aller à… » comme la maquette (app-coque e4, téléphone et bureau). jsdom ne calcule aucune
 * mise en page : les deux formes (plein écran sous `md`, fenêtre de 520 px au-dessus) se lisent sur les
 * classes RENDUES ; leurs mesures au pixel sont l'affaire de la fiche de fidélité.
 */
describe('TCK-2845 — « Aller à… » comme la maquette', () => {
  const ADMIN: UserRole[] = ['customer', 'agency_admin'];
  const rien = () => {};
  /** Les préférences du compte, avec des épingles sous `persona`. */
  const preferences = (persona: Persona, epingles: readonly string[]): PreferencesDuMenu => ({
    actif: true,
    persona,
    navigation: { ...NAVIGATION_VIDE, personas: { [persona]: { epingles } } },
    modeIcones: 'complet',
    basculerEpingle: rien,
    deplacerEpingle: rien,
    basculerRepli: rien,
    masquerDemarrer: rien,
    reinitialiser: rien,
    choisirModeIcones: rien,
  });
  function uiAdmin(epingles: readonly string[] = []) {
    return withIntl(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ContexteDesPreferences.Provider value={preferences('admin-agence', epingles)}>
          <PaletteDeCommandes
            ouverte
            onOuverteChange={fermer}
            contexteDuMenu={{ user: utilisateur(ADMIN), agencyIsStandard: true, typeProfilActif: 'agency_admin', modulesMasques: [], espaceActif: ESPACE }}
          />
        </ContexteDesPreferences.Provider>
      </QueryClientProvider>,
    );
  }
  const titres = (liste: HTMLElement) =>
    within(liste)
      .getAllByRole('group')
      .map((g) => document.getElementById(g.getAttribute('aria-labelledby') ?? '')?.textContent);
  const autreEspace = () => {
    etat.profils = {
      data: [profil('agency_admin', 5), profil('owner', 7)],
      meta: { active_profile_id: 'agency_admin:5', count: 2 },
    };
  };

  it('AC1 — téléphone : plein écran (ni fenêtre ni coins), un « Fermer » de 44 px qui ferme, le champ a le focus', async () => {
    const u = userEvent.setup();
    render(ui(LOCATAIRE));
    const dialogue = await screen.findByRole('dialog');
    for (const c of ['inset-0', 'h-dvh', 'w-full', 'max-w-none', 'rounded-none', 'bg-background', 'p-0']) {
      expect(dialogue).toHaveClass(c);
    }
    // Les classes de centrage de `DialogContent` sont neutralisées (tailwind-merge), pas seulement couvertes.
    expect(dialogue).not.toHaveClass('top-1/2');
    expect(dialogue).not.toHaveClass('sm:max-w-sm');
    const champ = within(dialogue).getByRole('combobox');
    await waitFor(() => expect(champ).toHaveFocus());
    const fermerBouton = within(dialogue).getByRole('button', { name: 'Fermer' });
    expect(fermerBouton).toHaveClass('size-11', 'md:hidden');
    // Un seul « Fermer » : celui du `Dialog` est retiré.
    expect(within(dialogue).getAllByRole('button', { name: 'Fermer' })).toHaveLength(1);
    await u.click(fermerBouton);
    expect(fermer).toHaveBeenCalledWith(false);
  });

  it('AC2 — bureau : une fenêtre de 520 px à 112 px du haut, « Échap » à droite du champ, le pied des touches ; Échap ferme', async () => {
    const u = userEvent.setup();
    render(ui(LOCATAIRE));
    const dialogue = await screen.findByRole('dialog');
    expect(dialogue).toHaveClass('md:w-130', 'md:top-28', 'md:rounded-2xl', 'md:bg-popover');
    const echap = within(dialogue).getByText('Échap');
    expect(echap.tagName).toBe('KBD');
    expect(echap).toHaveClass('hidden', 'md:inline-block');
    // À droite du champ : dans le même en-tête, après lui.
    const champ = within(dialogue).getByRole('combobox');
    expect(champ.compareDocumentPosition(echap) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const pied = dialogue.querySelector('[data-slot="pied-de-la-palette"]');
    expect(pied).toHaveClass('hidden', 'md:flex');
    expect(pied?.textContent).toMatch(/naviguer.*ouvrir.*partout dans l’application/);
    await u.keyboard('{Escape}');
    expect(fermer).toHaveBeenCalledWith(false);
  });

  // TCK-3418 (P288.03) — sous une fenêtre basse (téléphone couché), la palette est bornée à l'écran et rogne ce qui dépasse :
  // sa liste doit pouvoir rétrécir, sinon la dernière page n'est atteignable ni au doigt ni en bout de défilement.
  it('dès md, la liste défile et rétrécit sous la borne de la fenêtre', async () => {
    render(ui(LOCATAIRE));
    const dialogue = await screen.findByRole('dialog');
    expect(dialogue).toHaveClass('overflow-hidden', 'md:max-h-[calc(100dvh-var(--spacing)*36)]');
    const liste = await within(dialogue).findByRole('listbox');
    expect(liste).toHaveClass('min-h-0', 'overflow-y-auto', 'md:flex-initial');
    expect(liste).not.toHaveClass('md:flex-none');
  });

  it('la loupe est dans le champ', async () => {
    render(ui(LOCATAIRE));
    const champ = await screen.findByRole('combobox');
    expect(champ.parentElement?.querySelector('svg.lucide-search')).not.toBeNull();
  });

  it('AC3 — admin, 3 demandes, 2 épingles, un second espace : l’ordre de la maquette, le nombre en pastille', async () => {
    etat.demandes = 3;
    autreEspace();
    retenirPage(1, ESPACE, '/app/messages');
    render(uiAdmin(['baux', 'rapports']));
    const liste = await screen.findByRole('listbox');
    await waitFor(() => expect(titres(liste)).toEqual(['Actions', 'À traiter', 'Aller à', 'Récents', 'Espaces']));
    const groupe = within(liste).getByRole('group', { name: 'À traiter' });
    const ligne = within(groupe).getAllByRole('option').find((o) => o.textContent?.startsWith('Demandes non traitées'));
    expect(ligne).toBeDefined();
    const pastille = ligne!.querySelector('[data-slot="pastille"]');
    expect(pastille?.textContent).toBe('3');
    // Le libellé exact, sans le nombre.
    expect(ligne!.querySelector('span')?.textContent).toBe('Demandes non traitées');
  });

  it('les flèches suivent l’ordre affiché : Aller à, puis Récents, puis Espaces', async () => {
    etat.demandes = 3;
    autreEspace();
    retenirPage(1, ESPACE, '/app/messages');
    const u = userEvent.setup();
    render(uiAdmin());
    const champ = await screen.findByRole('combobox');
    await waitFor(() => expect(champ).toHaveFocus());
    await waitFor(() => expect(screen.getByRole('group', { name: 'Espaces' })).toBeInTheDocument());
    const options = screen.getAllByRole('option');
    const parcours: string[] = [champ.getAttribute('aria-activedescendant')!];
    for (let i = 1; i < options.length; i++) {
      await u.keyboard('{ArrowDown}');
      parcours.push(champ.getAttribute('aria-activedescendant')!);
    }
    expect(parcours).toEqual(options.map((o) => o.id));
  });

  it('AC4 — « Site public », « Épinglé », « Agence » et le rôle de l’espace, à droite', async () => {
    autreEspace();
    render(uiAdmin(['baux']));
    const liste = await screen.findByRole('listbox');
    const precisionDe = (debut: string) =>
      within(liste)
        .getAllByRole('option')
        .find((o) => o.querySelector('span')?.textContent === debut)
        ?.querySelector('span.text-xs')?.textContent;
    expect(precisionDe('Chercher un bien sur Takussan')).toBe('Site public');
    expect(precisionDe('Baux')).toBe('Épinglé');
    expect(precisionDe('Équipe')).toBe('Agence');
    // La fiche « Agence » ne répète pas son groupe.
    expect(precisionDe('Agence')).toBeUndefined();
    await waitFor(() => expect(precisionDe('Basculer vers Agence Teranga')).toBe('Propriétaire'));
  });

  it('AC5 — la ligne active : ni aplat `bg-accent`, l’icône ↵ ; ↓ la déplace, Entrée navigue', async () => {
    const u = userEvent.setup();
    render(ui(LOCATAIRE));
    const champ = await screen.findByRole('combobox');
    await waitFor(() => expect(champ).toHaveFocus());
    const active = () => document.getElementById(champ.getAttribute('aria-activedescendant') ?? '')!;
    expect(active().className).not.toMatch(/\bbg-accent\b/);
    expect(active().querySelector('[data-slot="entree"]')).not.toBeNull();
    const premiere = active();
    await u.keyboard('{ArrowDown}');
    expect(active()).not.toBe(premiere);
    expect(premiere.querySelector('[data-slot="entree"]')).toBeNull();
    await u.keyboard('{Enter}');
    expect(etat.push).toHaveBeenCalledWith('/app/messages');
  });

  it('AC6 — sans compteur ni second espace : ni « À traiter » ni « Espaces »', async () => {
    render(uiAdmin());
    const liste = await screen.findByRole('listbox');
    expect(titres(liste)).not.toContain('À traiter');
    expect(titres(liste)).not.toContain('Espaces');
  });
});
