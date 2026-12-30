/**
 * TCK-2968 — la pastille de « Messagerie » compte les GESTES attendus (`meta.gestes`) : « à traiter », plus « non lus ».
 * TCK-377 — La barre latérale de `/app`, éprouvée sur les quatre défauts que le ticket nomme ;
 * TCK-2478 — et sur le menu PAR PERSONA qui a remplacé le menu par rôle (ADR-0089).
 *
 * Chaque bloc ci-dessous est écrit pour ROUGIR sur la régression qu'il prétend garder, et chacun a
 * été rejoué par ablation (le détail est dans le rapport du ticket). En particulier :
 *
 *  - « surlignage sur une page fille » rougit si `pathname === item.href` revient ;
 *  - « une seule entrée active » rougit sur un préfixe NAÏF (sans départage par longueur) ;
 *  - « la barre montée suit la disposition du persona » rougit si deux groupes d'une disposition
 *    sont inversés (TCK-2478, ablation 3) ;
 *  - l'entrée active placée sous « Plus » rougit si un groupe replié ne s'ouvre plus sur elle
 *    (TCK-2478, ablation 1) ; l'espace suspendu, si la barre ignore `agencySuspended` (ablation 2) ;
 *  - l'AC6 rougit si les compteurs sont armés en dur, **sur le composant monté** et pas seulement
 *    sur la fonction pure.
 *
 * TCK-2478 — ce fichier ne porte plus `HREFS_PAR_ROLE`, ni les blocs « AC4 — le regroupement ne
 * change AUCUN droit » et « TCK-646 — six entrées en tête », ni l'ordre des en-têtes de section :
 * ils figeaient le menu PAR RÔLE, que ce ticket change exprès. Leurs remplaçants sont
 * `src/lib/navigation/__tests__/dispositions-validees.test.ts` (fonction pure) et le bloc
 * « la barre montée suit la disposition du persona » ci-dessous (composant monté) ; l'écart, rôle
 * par rôle, est écrit dans les notes de TCK-2478.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import type { User, UserRole } from '@/types/user';
import type { ProfileType } from '@/types/profile';
import { withIntl } from '@/test/intl';
import { AccesAdminProvider } from '@/lib/access/acces-admin-contexte';
import { accesDepuis } from '@/lib/access/pages-admin';
import { composerMenu, entreesDuMenu } from '@/lib/navigation/composer-menu';
import type { Persona } from '@/lib/navigation/personas';
import { AppSidebar, countersToPoll, type NavCounterKey } from '../AppSidebar';
import { resolveActiveHref, APP_EXACT_ROOTS } from '@/lib/navigation/active-path';

let pathname = '/app';
// P152.03 — les rôles système portent `properties.create` : « Publier un bien » se juge par elle.
const capacitesLues = vi.hoisted(() => ({ liste: ['properties.create'] as string[], boost: false }));
vi.mock('@/hooks/useCan', () => ({
  useMyCapabilities: () => ({
    data: { data: { agency_id: 1, capabilities: capacitesLues.boost ? [...capacitesLues.liste, 'boost.spend'] : capacitesLues.liste } },
  }),
}));
vi.mock('next/navigation', () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(''),
}));
// TCK-2478 — l'en-tête d'espace monte le sélecteur de profil (`useMyProfiles`,
// `useSwitchActiveProfile` → routeur, toasts). Ce fichier éprouve le MENU : le sélecteur a ses
// propres tests (`EnTeteDEspace.test.tsx`), on le réduit ici à sa carte statique.
vi.mock('@/hooks/useProfiles', () => ({
  useMyProfiles: () => ({ data: undefined, isLoading: false }),
  useSwitchActiveProfile: () => ({ mutate: vi.fn(), isPending: false }),
}));

type OptionsDeSondage = { enabled?: boolean };
// TCK-2479 — `isError` : une relecture en échec garde l'ancien `data` dans le cache de react-query.
type ReponseCompteur = { data?: { meta: { total: number } }; isError?: boolean };

// Les trois compteurs sont MOQUÉS : ce fichier éprouve la barre latérale, pas le réseau. Les
// arguments sont capturés parce que l'AC6 porte précisément sur eux (`{ enabled }`).
const unreadMock = vi.fn<(options: OptionsDeSondage) => number>(() => 0);
vi.mock('@/components/chat-widget/useUnreadCount', () => ({
  useUnreadCount: (options: OptionsDeSondage = {}) => unreadMock(options),
}));

const pendingVisitsMock = vi.fn<(options: OptionsDeSondage) => ReponseCompteur>(() => ({}));
vi.mock('@/lib/queries/visits', () => ({
  usePendingVisitsCount: (options: OptionsDeSondage = {}) => pendingVisitsMock(options),
}));

// TCK-590 — le troisième compteur : les demandes de contact non traitées.
const unhandledLeadsMock = vi.fn<(options: OptionsDeSondage) => ReponseCompteur>(() => ({}));
vi.mock('@/lib/queries/contact-leads', () => ({
  useUnhandledLeadsCount: (options: OptionsDeSondage = {}) => unhandledLeadsMock(options),
}));

// TCK-2479 — « Démarrer » lit `GET /api/me/espace/demarrage` : moqué, ses arguments capturés (qui le
// lit, et si la lecture est armée). Muet par défaut : aucun groupe.
const demarrageMock = vi.fn<(options: { enabled: boolean }) => { data?: unknown; isError?: boolean }>(() => ({}));
vi.mock('@/lib/queries/demarrage-espace', () => ({
  useDemarrageDeLEspace: (options: { enabled: boolean }) => demarrageMock(options),
}));

// TCK-642 — le solde de crédits, montré en bout de l'entrée « Crédits » dans le tiroir.
const soldeMock = vi.fn<(options: { enabled: boolean }) => number | null>(() => null);
vi.mock('@/lib/queries/credits-solde', () => ({
  useSoldeCredits: (options: { enabled: boolean }) => soldeMock(options),
}));

// Les pages d'agence sondent deux files de modération (vrai react-query, lecteurs moqués). TCK-2479 —
// réglables : l'AC2 les charge aussi (revue M5), et le compteur des avis se lit dans `total` (I3).
// ⚠ Sans jeton, ces deux lectures ne sont jamais armées (`enabled: Boolean(token) && …`) : avant la
// revue, ce fichier ne moquait pas `useAuth` et aucun de ses tests n'a jamais chargé une file.
vi.mock('@/context/AuthContext', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/context/AuthContext')>();
  return { ...reel, useAuth: () => ({ ...reel.useAuth(), token: 'jeton' }) };
});
type MetaDeFile = { meta: { total?: number; pending_count?: number } };
const fileAvisMock = vi.hoisted(() => vi.fn<(token: string, params?: unknown) => Promise<MetaDeFile>>());
const fileBiensMock = vi.hoisted(() => vi.fn<(token: string, params?: unknown) => Promise<MetaDeFile>>());
vi.mock('@/lib/queries/reviews-moderation', () => ({
  fetchModerationQueue: (token: string, params?: unknown) => fileAvisMock(token, params),
}));
vi.mock('@/lib/queries/property-moderation', () => ({
  fetchPropertyModerationQueue: (token: string, params?: unknown) => fileBiensMock(token, params),
}));

/**
 * Les huit comptes de `dispositions-validees.test.ts`, RECOPIÉS (pas importés : les deux fichiers
 * ne doivent pas se valider l'un l'autre), sous la forme que le layout de `/app` fournit à la barre :
 * rôles de l'espace, type du profil actif, drapeau `standard`, et l'accès aux pages d'agence calculé
 * par la VRAIE table (`accesDepuis`), comme le layout le calcule.
 */
interface Compte {
  readonly roles: UserRole[];
  readonly typeProfilActif?: ProfileType;
  readonly agencyIsStandard?: boolean;
  readonly agence: 'standard' | 'individual' | null;
}

// TCK-1412 — les capacités du rôle système d'admin qui ouvrent les pages d'agence.
const CAPACITES_ADMIN = ['agency.update_billing', 'agency.update_kyc', 'team.assign_role', 'payments.reconcile', 'reports.view_agency'];

const COMPTES: Record<Persona, Compte> = {
  client: { roles: ['customer'], agence: null },
  locataire: { roles: ['customer', 'tenant'], agence: null },
  bailleur: { roles: ['customer', 'owner'], agence: null },
  agent: { roles: ['customer', 'agent'], agence: 'standard', agencyIsStandard: true },
  'admin-agence': { roles: ['customer', 'agency_admin'], agence: 'standard', agencyIsStandard: true },
  hote: {
    roles: ['customer', 'agency_admin', 'owner'],
    typeProfilActif: 'agency_admin',
    agence: 'individual',
    agencyIsStandard: false,
  },
  prestataire: { roles: ['customer', 'service_provider'], agence: null },
};

const PERSONAS = Object.keys(COMPTES) as Persona[];

function userWith(roles: UserRole[]): User {
  return {
    id: 1,
    first_name: 'Astou',
    last_name: 'Dieng',
    full_name: 'Astou Dieng',
    email: 'astou@example.com',
    phone: null,
    bio: null,
    avatar_url: null,
    email_verified_at: null,
    phone_verified_at: null,
    two_factor_enabled: false,
    agency_id: 7,
    roles,
    status: 'active',
    created_at: '2026-05-08T10:00:00.000000Z',
  };
}

interface OptionsDeBarre {
  readonly agencySuspended?: boolean;
  /** TCK-2483 — les modules que l'agence masque (codes), tels que le layout les passe. */
  readonly modulesMasques?: readonly string[];
  /** TCK-2490 — la coque sait ouvrir la palette : la ligne « Aller à » est rendue. */
  readonly onOuvrirPalette?: (depuis: HTMLElement) => void;
  /** TCK-610 — le compte détient `platform.console.access`, tel que le layout le lit. */
  readonly accesConsole?: boolean;
}

function barre(compte: Compte, options: OptionsDeBarre = {}) {
  // TCK-3441 — « Crédits » se juge par `boost.spend`, que porte le rôle système d'admin et pas celui d'agent.
  capacitesLues.boost = compte.roles.includes('agency_admin');
  const acces = accesDepuis({
    roles: compte.roles,
    agence: compte.agence ? { kind: compte.agence } : null,
    capacites: compte.roles.includes('agency_admin') ? CAPACITES_ADMIN : [],
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return withIntl(
    <QueryClientProvider client={client}>
      <AccesAdminProvider acces={acces}>
        <AppSidebar
          user={userWith(compte.roles)}
          agencyIsStandard={compte.agencyIsStandard}
          typeProfilActif={compte.typeProfilActif ?? null}
          agencySuspended={options.agencySuspended}
          modulesMasques={options.modulesMasques ?? []}
          onOuvrirPalette={options.onOuvrirPalette}
          accesConsole={options.accesConsole}
        />
      </AccesAdminProvider>
    </QueryClientProvider>,
  );
}

function renderSidebar(persona: Persona, at: string, options: OptionsDeBarre = {}) {
  pathname = at;
  return render(barre(COMPTES[persona], options));
}

/** Les entrées portant `aria-current="page"`, par leur libellé visible. */
function activeLabels(): string[] {
  return screen
    .getAllByRole('link')
    .filter((el) => el.getAttribute('aria-current') === 'page')
    .map((el) => el.textContent?.trim() ?? '');
}

/** Le libellé d'une entrée, sans le compteur ni le texte réservé au lecteur d'écran. */
function libelle(entree: Element): string {
  return entree.querySelector('span.truncate')?.textContent?.trim() ?? '';
}

/** Un groupe lu sur le DOM : `[titre, replié, libellés…]` (titre `null` : groupe sans titre). */
type GroupeLu = [string | null, boolean, ...string[]];

function groupesRendus(container: HTMLElement): GroupeLu[] {
  return Array.from(container.querySelectorAll('[data-slot="menu"] [data-groupe]')).map((groupe) => {
    const bouton = groupe.querySelector(':scope > button');
    const titre = groupe.querySelector(':scope > button, :scope > p')?.textContent?.trim() ?? null;
    const replie = bouton?.getAttribute('aria-expanded') === 'false';
    const entrees = Array.from(groupe.querySelectorAll('a, [role="link"]')).map(libelle);
    return [titre, replie, ...entrees] as GroupeLu;
  });
}

beforeEach(() => {
  unreadMock.mockReset();
  unreadMock.mockReturnValue(0);
  pendingVisitsMock.mockReset();
  pendingVisitsMock.mockReturnValue({ data: undefined });
  unhandledLeadsMock.mockReset();
  unhandledLeadsMock.mockReturnValue({ data: undefined });
  soldeMock.mockReset();
  soldeMock.mockReturnValue(null);
  demarrageMock.mockReset();
  demarrageMock.mockReturnValue({});
  capacitesLues.liste = ['properties.create'];
  fileAvisMock.mockReset();
  fileAvisMock.mockResolvedValue({ meta: { total: 0, pending_count: 0 } });
  fileBiensMock.mockReset();
  fileBiensMock.mockResolvedValue({ meta: { total: 0, pending_count: 0 } });
});

/**
 * TCK-2478 (AC1) — le menu de chaque persona, ÉCRIT À LA MAIN d'après la table du ticket (validée
 * par le porteur le 2026-11-05) et le catalogue, lu en français sur le composant monté.
 *
 * - `action` : le libellé du bouton principal, `null` s'il n'y en a pas.
 * - `groupes` : `[titre, replié, libellés…]`, dans l'ordre. Le titre est celui que l'œil lit — un
 *   groupe sans titre de la table vaut `null` ; « Plus » et « Aussi … » sont des divulgations, qui
 *   ont toujours leur bouton (décision de la session du 2026-11-05).
 * - Les entrées sous « Plus » sont celles que la table y cite, puis celles que le catalogue ouvre
 *   au persona sans que la disposition les place, dans l'ordre du catalogue.
 * - « Propriétaires » de l'hôte est cadenassée (`isProRouteLocked`) : elle reste au menu, lue ici par
 *   son libellé. TCK-2628 — « Vue agence », l'autre, est devenue l'onglet « Vue d'ensemble » de « Rapports ».
 * - TCK-2628 — « Statistiques », « Vue agence », « KPIs », « Alertes » et « Exports » sont UNE entrée,
 *   « Rapports » (ses onglets) ; le groupe « Pilotage » de l'admin a disparu.
 *
 * ⚠ Les compteurs de l'AC6 se DÉDUISENT de cette table ({@link COMPTEUR_PAR_LIBELLE}) : éditer une
 * ligne ici change aussi ce que la barre doit sonder pour ce persona.
 */
const MENU_ATTENDU: Record<Persona, { action: string | null; enTete?: string; groupes: GroupeLu[] }> = {
  client: {
    action: 'Chercher un bien',
    groupes: [
      [null, false, 'Messagerie'],
      ['Mes recherches', false, 'Mes favoris', 'Recherches sauvegardées'],
      ['Mes démarches', false, 'Mes visites', 'Mes réservations'],
      // TCK-2489 (ADR-0090 §4) — le tableau de bord, groupe sans titre après le deuxième groupe titré.
      [null, false, 'Tableau de bord'],
      // Arbitrage 1 : Baux, Paiements, Interventions (« Maintenance »), États des lieux restent au
      // client pur — sous « Plus ».
      // TCK-2625 — sans « Statistiques » : « Ma situation » est absorbée par l'accueil.
      ['Plus', true, 'Documents', 'Mes avis', 'Maintenance', 'Mes baux', 'Paiements', 'États des lieux'],
    ],
  },
  locataire: {
    action: 'Payer mon loyer',
    groupes: [
      [null, false, 'Messagerie'],
      ['Mon logement', false, 'Mon bail', 'Paiements', 'Interventions', 'États des lieux', 'Documents'],
      // Arbitrage 2 : « Chercher un bien » ouvre son groupe « Mes recherches ».
      ['Mes recherches', true, 'Chercher un bien', 'Mes favoris', 'Recherches sauvegardées', 'Mes visites', 'Mes réservations'],
      // TCK-2489 (ADR-0090 §4) — le tableau de bord, groupe sans titre après le deuxième groupe titré.
      [null, false, 'Tableau de bord'],
      // TCK-2625 — sans « Statistiques », comme le client.
      ['Plus', true, 'Mes avis'],
    ],
  },
  bailleur: {
    action: 'Proposer un bien à mon agence',
    groupes: [
      [null, false, 'Messagerie'],
      // TCK-2618 — « Loyers », le mot du porteur (ADR-0100 § 3).
      ['Mon patrimoine', false, 'Mes biens', 'Baux', 'Loyers', 'États des lieux'],
      ['Activité', false, 'Demandes de contact', 'Visites', 'Réservations', 'Calendrier', 'Interventions'],
      // TCK-2489 (ADR-0090 §4) — le tableau de bord, groupe sans titre après le deuxième groupe titré.
      [null, false, 'Tableau de bord', 'Rapports'],
      ['Plus', true, 'Clients', 'Avis reçus', 'Documents', 'Mes favoris', 'Recherches sauvegardées', 'Mes tâches'],
    ],
  },
  // Relevé de TCK-2478 : aucun parcours de création de visite sous `/app` — l'action de l'agent
  // est le repli du ticket, « Publier un bien ».
  agent: {
    action: 'Publier un bien',
    groupes: [
      // TCK-2618 (décision 10 (a)) — « Aujourd'hui » (le tableau de bord) ouvre la tête, qui y RESTE :
      // seul le tableau de bord de l'admin d'agence est hissé. « Mes tâches » devient « Tâches ».
      [null, false, 'Aujourd’hui', 'Messagerie', 'Tâches'],
      ['Prospection', false, 'Demandes de contact', 'Clients', 'Visites', 'Calendrier'],
      ['Catalogue', false, 'Mes biens', 'Réservations'],
      ['Gestion', false, 'Baux', 'États des lieux', 'Interventions', 'Commissions', 'Rapports'],
      ['Plus', true, 'Avis reçus', 'Documents', 'Mes favoris', 'Recherches sauvegardées'],
    ],
  },
  'admin-agence': {
    action: 'Publier un bien',
    // Revue adverse de TCK-2490 (3) — le tableau de bord, qui ouvre ce menu (ADR-0090 §4), est rendu EN
    // TÊTE, juste après l'action et « Aller à » : hors du groupe de tête.
    enTete: 'Tableau de bord',
    groupes: [
      [null, false, 'Rapports', 'Messagerie'],
      ['Activité', false, 'Demandes de contact', 'Visites', 'Réservations', 'Calendrier'],
      ['Portefeuille', false, 'Biens', 'Propriétaires', 'Clients', 'Baux'],
      ['Finances', false, "Finances de l'agence", 'Commissions', 'Crédits', 'Abonnement'],
      ['Agence', true, 'Équipe', 'Rôles', 'Agence', 'KYC agence', 'Modération avis', 'Modération biens', "Journal d'audit", 'Intégrations'],
      ['Plus', true, 'Maintenance', 'Carnet prestataires', 'États des lieux', 'Documents', 'Avis reçus', 'Mes tâches', 'Mes favoris', 'Recherches sauvegardées'],
    ],
  },
  hote: {
    action: 'Publier un bien',
    groupes: [
      [null, false, 'Messagerie'],
      ['Mes biens', false, 'Mes biens', 'Réservations', 'Visites', 'Calendrier', 'Demandes de contact'],
      // Arbitrage 4 : « Finances » = les finances de l'agence ; les paiements du bailleur vont sous
      // « Plus », libellés « Paiements ».
      ['Mes locations', false, 'Baux', "Finances de l'agence", 'États des lieux', 'Interventions', 'Carnet prestataires'],
      // TCK-2489 (ADR-0090 §4) — le tableau de bord, groupe sans titre après le deuxième groupe titré.
      [null, false, 'Tableau de bord', 'Rapports'],
      ['Mon espace', false, 'Agence', 'KYC agence', 'Reversements', 'Crédits', 'Intégrations'],
      [
        'Plus', true, 'Clients', 'Avis reçus', 'Documents',
        'Mes tâches', 'Mes favoris', 'Recherches sauvegardées', 'Paiements', 'Commissions',
        'Propriétaires',
      ],
    ],
  },
  // AC5 — ni action ni titre de section. Sept destinations sous « Plus », replié, qui n'est pas un
  // titre : cinq que le plancher `customer` lui ouvre (`occupeUnLogement`, TCK-379), ses avis reçus (TCK-3883)
  // et le calendrier.
  prestataire: {
    action: null,
    groupes: [
      // TCK-2489 — le tableau de bord, quatrième ligne de la tête.
      [null, false, 'Interventions', 'Messagerie', 'Documents', 'Tableau de bord'],
      // Revue de TCK-2478 — « Statistiques » sort (M2 : sa page le renvoie sur `/app`), « Calendrier »
      // entre (M3 : `assertCanReachCalendar` le laisse entrer, TCK-591).
      ['Plus', true, 'Réservations', 'Visites', 'Mes favoris', 'Recherches sauvegardées', 'Baux', 'Avis reçus', 'Calendrier'],
    ],
  },

};

/**
 * Revue adverse de TCK-2490 (3, arbitrage de la session) — le porteur veut le tableau de bord de l'admin
 * d'agence EN TÊTE : juste après « Publier » et « Aller à », donc AVANT « Aujourd'hui » et « Démarrer ».
 * Les autres personas ne changent pas (ADR-0090 §4 : leur tableau de bord descend dans le menu).
 */
describe('revue adverse (3) — le tableau de bord de l’admin d’agence vient juste après « Publier » et « Aller à »', () => {
  const avant = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  it('admin d’agence : Publier → Aller à → Tableau de bord → Aujourd’hui → Démarrer → menu', () => {
    unreadMock.mockReturnValue(3);
    demarrageMock.mockReturnValue({ data: { data: { etapes: [{ code: 'kyc', faite: false }] } } });
    const { container } = renderSidebar('admin-agence', '/app', { onOuvrirPalette: () => {} });
    const aside = container.querySelector('aside')!;
    const tableau = aside.querySelector('a[href="/app"]:not([data-slot="marque"])')!;
    expect(tableau).toHaveAccessibleName('Tableau de bord');
    const chaine = [
      aside.querySelector('[data-slot="action-principale"]')!,
      aside.querySelector('[data-slot="aller-a"]')!,
      tableau,
      aside.querySelector('[data-slot="aujourdhui"]')!,
      aside.querySelector('[data-slot="demarrer"]')!,
      aside.querySelector('[data-slot="menu"] [data-groupe]')!,
    ];
    chaine.forEach((el, i) => expect(el, `maillon ${i}`).not.toBeNull());
    for (let i = 1; i < chaine.length; i++) expect(avant(chaine[i - 1]!, chaine[i]!), `maillon ${i}`).toBe(true);
    // Une seule fois : il a quitté le groupe de tête, qui garde le reste dans son ordre.
    expect(aside.querySelectorAll('a[href="/app"]:not([data-slot="marque"])')).toHaveLength(1);
    expect(groupesRendus(container)[0]).toEqual([null, false, 'Rapports', 'Messagerie']);
  });

  // Suite de la revue adverse (a) — hissé, il reste une entrée de NAVIGATION : un seul repère pour la
  // colonne, et le tableau de bord dedans, avec l'action et « Aller à ». Hors du repère, le lecteur
  // d'écran qui saute au menu par les repères le manquait.
  it('admin d’agence : un seul repère de navigation dans la colonne, le tableau de bord dedans', () => {
    unreadMock.mockReturnValue(3);
    const { container } = renderSidebar('admin-agence', '/app', { onOuvrirPalette: () => {} });
    const aside = container.querySelector('aside')!;
    const reperes = within(aside as HTMLElement).getAllByRole('navigation');
    expect(reperes).toHaveLength(1);
    const [repere] = reperes;
    expect(repere).toHaveAccessibleName('Navigation du tableau de bord');
    for (const el of [
      aside.querySelector('a[href="/app"]:not([data-slot="marque"])')!,
      aside.querySelector('[data-slot="action-principale"]')!,
      aside.querySelector('[data-slot="aller-a"]')!,
      aside.querySelector('[data-slot="aujourdhui"]')!,
      aside.querySelector('[data-groupe]')!,
    ]) expect(repere!.contains(el), el.outerHTML.slice(0, 80)).toBe(true);
  });

  it.each(PERSONAS.filter((p) => p !== 'admin-agence'))('%s : le tableau de bord reste dans le menu, après « Aujourd’hui » — l’agent compris (TCK-2618)', (persona) => {
    unreadMock.mockReturnValue(3);
    const { container } = renderSidebar(persona, '/app', { onOuvrirPalette: () => {} });
    const tableau = container.querySelector('aside a[href="/app"]:not([data-slot="marque"])');
    expect(tableau, 'le tableau de bord').not.toBeNull();
    expect(container.querySelector<HTMLElement>('[data-slot="menu"]')!.contains(tableau)).toBe(true);
  });

  it('TCK-2618 (AC2) — agent : le menu s’ouvre sur « Aujourd’hui » (soleil, `/app`), « Messagerie », « Tâches », sans « Tableau de bord »', () => {
    unreadMock.mockReturnValue(3);
    const { container } = renderSidebar('agent', '/app/leads', { onOuvrirPalette: () => {} });
    const liens = Array.from(container.querySelectorAll<HTMLAnchorElement>('[data-slot="menu"] a'));
    expect(liens.slice(0, 3).map((a) => [libelle(a), a.getAttribute('href')])).toEqual([
      ['Aujourd’hui', '/app'],
      ['Messagerie', '/app/messages'],
      ['Tâches', '/app/tasks'],
    ]);
    expect(liens[0].querySelector('svg')!.getAttribute('class')).toContain('lucide-sun');
    expect(within(container.querySelector('aside')!).queryByRole('link', { name: 'Tableau de bord' })).toBeNull();
    expect(container.querySelectorAll('aside a[href="/app"]:not([data-slot="marque"])')).toHaveLength(1);
  });
});

describe('TCK-2478 — la barre montée suit la disposition du persona (AC1)', () => {
  it.each(PERSONAS)('%s : l’action principale, puis le premier lien du menu', (persona) => {
    const { container } = renderSidebar(persona, '/app');
    const action = container.querySelector('[data-slot="action-principale"]');
    const attendue = MENU_ATTENDU[persona].action;
    if (attendue === null) {
      expect(action).toBeNull();
      return;
    }
    expect(action?.textContent?.trim()).toBe(attendue);
    // Au clavier : l'action vient avant le menu, et le menu s'ouvre sur sa première entrée. La marque
    // la précède seule (TCK-2490 : l'en-tête d'espace a quitté le haut de la barre). TCK-2489 —
    // la première entrée est celle de la disposition (le tableau de bord n'ouvre plus tous les menus).
    // TCK-2619 — la marque mène à `/app`, comme « Aujourd'hui » de l'agent : écartée par son `data-slot`.
    const liens = Array.from(container.querySelectorAll('aside a')).filter((a) => a.getAttribute('data-slot') !== 'marque');
    expect(liens[0]).toBe(action);
    // Revue adverse (3) — l'entrée hissée en tête (le tableau de bord de l'admin d'agence) vient avant le
    // menu ; sinon, le menu s'ouvre sur sa première entrée.
    const enTete = MENU_ATTENDU[persona].enTete;
    if (enTete) {
      expect(libelle(liens[1])).toBe(enTete);
      expect(container.querySelector<HTMLElement>('[data-slot="menu"]')!.contains(liens[1]!)).toBe(false);
      expect(liens[2]).toBe(container.querySelector('[data-slot="menu"] a'));
      expect(libelle(liens[2])).toBe(MENU_ATTENDU[persona].groupes[0][2]);
    } else {
      expect(liens[1]).toBe(container.querySelector('[data-slot="menu"] a'));
      expect(libelle(liens[1])).toBe(MENU_ATTENDU[persona].groupes[0][2]);
    }
  });

  it.each(PERSONAS)('%s : les groupes, leurs titres et leurs entrées, dans l’ordre', (persona) => {
    const { container } = renderSidebar(persona, '/app');
    expect(groupesRendus(container)).toEqual(MENU_ATTENDU[persona].groupes);
  });

  // TCK-2490 — le repli est animé : la liste repliée reste au DOM, `inert` (ni focus ni clic) et
  // `aria-hidden` (ni lue ni trouvée), au lieu de `hidden`.
  it.each(PERSONAS)('%s : chaque groupe replié a `aria-expanded="false"` et sa liste inerte et cachée', (persona) => {
    const { container } = renderSidebar(persona, '/app');
    const replies = MENU_ATTENDU[persona].groupes.filter((g) => g[1]).map((g) => g[0]);
    const boutons = Array.from(container.querySelectorAll('[data-slot="menu"] [data-groupe] > button[aria-expanded]'));
    expect(boutons.filter((b) => b.getAttribute('aria-expanded') === 'false').map((b) => b.textContent?.trim())).toEqual(replies);
    for (const bouton of boutons) {
      const liste = document.getElementById(bouton.getAttribute('aria-controls') ?? '');
      expect(liste, bouton.textContent ?? '').not.toBeNull();
      const replie = bouton.getAttribute('aria-expanded') === 'false';
      expect(liste!.hasAttribute('inert'), bouton.textContent ?? '').toBe(replie);
      expect(liste!.getAttribute('aria-hidden') === 'true', bouton.textContent ?? '').toBe(replie);
    }
  });

  it.each(PERSONAS)('%s : aucune entrée n’apparaît deux fois (TCK-646 AC2)', (persona) => {
    const { container } = renderSidebar(persona, '/app');
    const rendus = Array.from(container.querySelectorAll('[data-slot="menu"] a, [data-slot="menu"] [role="link"]')).map(libelle);
    expect(new Set(rendus).size, rendus.join(' · ')).toBe(rendus.length);
  });

  it('un groupe replié s’ouvre et se referme au clic, au clavier aussi', async () => {
    const user = userEvent.setup();
    renderSidebar('admin-agence', '/app');
    const bouton = screen.getByRole('button', { name: 'Agence' });
    expect(screen.queryByRole('link', { name: 'Équipe' })).toBeNull();
    await user.click(bouton);
    expect(bouton).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'Équipe' })).toHaveAttribute('href', '/app/agency/team');
    bouton.focus();
    await user.keyboard('{Enter}');
    expect(bouton).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link', { name: 'Équipe' })).toBeNull();
  });
});

describe('TCK-2478 — le complément « Aussi … » (AC2)', () => {
  /**
   * Un admin d'agence `standard` qui est AUSSI bailleur de la même agence, profil actif admin : la
   * disposition est celle de l'admin (jugée sur SES rôles), et ce que seul le profil bailleur ouvre
   * — « Finances » (`/app/payments`, ce que le bailleur paie et reçoit) — va dans « Aussi
   * bailleur », replié. Calculé sur l'union, le complément serait vide (ablation de la tâche 2).
   */
  const ADMIN_AUSSI_BAILLEUR: Compte = {
    roles: ['customer', 'agency_admin', 'owner'],
    typeProfilActif: 'agency_admin',
    agence: 'standard',
    agencyIsStandard: true,
  };

  it('« Aussi bailleur », replié, en bas, avec les seules destinations du profil bailleur', () => {
    pathname = '/app';
    const { container } = render(barre(ADMIN_AUSSI_BAILLEUR));
    const groupes = groupesRendus(container);
    expect(groupes.at(-1)).toEqual(['Aussi bailleur', true, 'Finances']);
    expect(within(container.querySelector('[data-groupe="aussi"]')!).getByRole('link', { hidden: true, name: 'Finances' }))
      .toHaveAttribute('href', '/app/payments');
    // Le reste est la disposition de l'admin, inchangée : l'action, et les groupes avant « Plus ».
    expect(container.querySelector('[data-slot="action-principale"]')).toHaveTextContent('Publier un bien');
    expect(groupes.slice(0, -1)).toEqual(MENU_ATTENDU['admin-agence'].groupes);
  });

  it('il s’ouvre sans changer de profil, et s’ouvre seul sur sa page active', () => {
    pathname = '/app/payments';
    render(barre(ADMIN_AUSSI_BAILLEUR));
    expect(screen.getByRole('button', { name: 'Aussi bailleur' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'Finances' })).toHaveAttribute('aria-current', 'page');
  });

  // Revue de TCK-2478 (I2) — même compte, profil actif BAILLEUR. La page `/app/properties/new` choisit
  // son mode sur l'union (`modeDeCreationDeBien`) : elle publie. L'action disait « Proposer un bien à
  // mon agence », et « Publier un bien » reparaissait sous « Aussi administrateur » vers la même URL.
  it('profil actif bailleur : l’action dit « Publier un bien », seul lien vers la page de création', () => {
    pathname = '/app/properties/new';
    const { container } = render(barre({ ...ADMIN_AUSSI_BAILLEUR, typeProfilActif: 'owner' }));
    expect(container.querySelector('[data-slot="action-principale"]')).toHaveTextContent('Publier un bien');
    expect(container.querySelectorAll('a[href="/app/properties/new"]')).toHaveLength(1);
    expect(screen.queryByRole('link', { name: /Proposer un bien/, hidden: true })).toBeNull();
  });

  // TCK-2479 — même compte, SANS profil actif lisible (la connexion ne pose pas le cookie) : l'API
  // lie `agency_admin:N` (auto-bascule, `ProfilesEndpointTest` ; le personnel d'abord, TCK-3692), le menu suit :
  // celui de l'admin, le bailleur sous « Aussi bailleur ».
  it('sans profil actif lisible : le menu du profil que l’API retient, l’administrateur', () => {
    pathname = '/app';
    const { container } = render(barre({ ...ADMIN_AUSSI_BAILLEUR, typeProfilActif: undefined }));
    expect(screen.getByRole('button', { name: 'Aussi bailleur' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aussi administrateur' })).toBeNull();
    expect(groupesRendus(container).slice(0, -1)).toEqual(MENU_ATTENDU['admin-agence'].groupes);
  });

  it('un compte sans autre profil n’a pas de complément', () => {
    for (const persona of PERSONAS) {
      const { container, unmount } = renderSidebar(persona, '/app');
      expect(container.querySelector('[data-groupe="aussi"]'), persona).toBeNull();
      unmount();
    }
  });
});

describe('TCK-2478 — l’espace suspendu (AC3)', () => {
  it('ni action principale ni entrée d’écriture ; la lecture reste', () => {
    const { container } = renderSidebar('admin-agence', '/app', { agencySuspended: true });
    expect(container.querySelector('[data-slot="action-principale"]')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Publier un bien' })).toBeNull();
    expect(container.querySelectorAll('a[href="/app/properties/new"], a[href="/publish"]')).toHaveLength(0);
    expect(screen.getByRole('link', { name: 'Biens' })).toHaveAttribute('href', '/app/properties');
    expect(screen.getByRole('link', { name: 'Tableau de bord' })).toHaveAttribute('href', '/app');
  });

  it('le même compte, espace actif : l’action est là (le test ci-dessus n’est pas vide)', () => {
    const { container } = renderSidebar('admin-agence', '/app', { agencySuspended: false });
    expect(container.querySelector('[data-slot="action-principale"]')).toHaveAttribute('href', '/app/properties/new');
  });
});

describe('TCK-2478 — l’entrée active n’est jamais cachée (AC4)', () => {
  it('une page placée sous « Plus » rend « Plus » déplié, l’entrée active portant aria-current', () => {
    renderSidebar('admin-agence', '/app/maintenance/9');
    const plus = screen.getByRole('button', { name: 'Plus' });
    expect(plus).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById(plus.getAttribute('aria-controls')!)).not.toHaveAttribute('inert');
    expect(screen.getByRole('link', { name: 'Maintenance' })).toHaveAttribute('aria-current', 'page');
    // Les autres groupes repliés restent repliés.
    expect(screen.getByRole('button', { name: 'Agence' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('à la navigation aussi : la barre survit au changement de page, le groupe s’ouvre', () => {
    // TCK-2628 — « Agence », le groupe replié qui reste à l'admin depuis que « Pilotage » est devenu « Rapports ».
    const { rerender } = renderSidebar('admin-agence', '/app');
    expect(screen.getByRole('button', { name: 'Agence' })).toHaveAttribute('aria-expanded', 'false');
    pathname = '/app/agency/roles';
    rerender(barre(COMPTES['admin-agence']));
    expect(screen.getByRole('button', { name: 'Agence' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'Rôles' })).toHaveAttribute('aria-current', 'page');
  });
});

describe('TCK-2478 — le prestataire (AC5)', () => {
  it('ni action, ni titre de section : sa seule bascule est « Plus »', () => {
    const { container } = renderSidebar('prestataire', '/app');
    expect(container.querySelector('[data-slot="action-principale"]')).toBeNull();
    expect(container.querySelectorAll('[data-slot="menu"] p')).toHaveLength(0);
    expect(Array.from(container.querySelectorAll('[data-slot="menu"] button')).map((b) => b.textContent?.trim())).toEqual(['Plus']);
    // …et sa tête porte son métier, visible sans rien ouvrir.
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(
      expect.arrayContaining(['/app', '/app/maintenance', '/app/messages', '/app/documents']),
    );
  });
});

describe('TCK-2478 — la carte du client et le lien « Console plateforme »', () => {
  it.each(['client', 'locataire'] as const)('%s : la carte « Mettre un bien en location » mène à /publish, aucune ligne de menu', (persona) => {
    const { container } = renderSidebar(persona, '/app');
    const carte = screen.getByRole('link', { name: /Mettre un bien en location/ });
    expect(carte).toHaveAttribute('href', '/publish');
    expect(container.querySelector<HTMLElement>('[data-slot="menu"]')?.querySelector('a[href="/publish"]')).toBeNull();
    expect(container.querySelectorAll('a[href="/publish"]')).toHaveLength(1);
  });

  it('l’action du client mène à la recherche publique, localisée (ADR-0026)', () => {
    const { container } = renderSidebar('client', '/app');
    expect(container.querySelector('[data-slot="action-principale"]')).toHaveAttribute('href', '/fr/properties');
  });

  it('les autres personas n’ont pas de carte', () => {
    for (const persona of PERSONAS.filter((p) => p !== 'client' && p !== 'locataire')) {
      const { container, unmount } = renderSidebar(persona, '/app');
      expect(container.querySelectorAll('a[href="/publish"]'), persona).toHaveLength(0);
      unmount();
    }
  });

  // ADR-0144 § 4 — sans profil d'agence, le super-admin est un client : la barre du client, et la ligne
  // « Console plateforme », seul chemin vers la vue de toutes les agences.
  it('un super-admin sans profil d’agence : la barre du client, et « Console plateforme » vers /super-admin, hors du menu', () => {
    pathname = '/app';
    const { container } = render(barre({ roles: ['customer', 'super_admin'], agence: null }));
    // TCK-2490 (ADR-0090 §6) — une ligne de statut : son nom est son texte visible, titre d'abord.
    expect(screen.getByRole('link', { name: /^Console plateforme/ })).toHaveAttribute('href', '/super-admin');
    expect(container.querySelector('[data-slot="menu"] a[href="/super-admin"]')).toBeNull();
    expect(screen.getByRole('link', { name: /Mettre un bien en location/ })).toHaveAttribute('href', '/publish');
    const hrefs = [...container.querySelectorAll('[data-slot="menu"] a')].map((a) => a.getAttribute('href'));
    expect(hrefs.filter((h) => /^\/app\/(agency|properties|customers|owners|reports|leads)/.test(h ?? ''))).toEqual([]);
  });

  // Revue de TCK-2478 — la console suit le rôle `super_admin`, pas le persona. ADR-0144 — et rien d'autre :
  // au profil actif d'admin d'agence, la barre est celle de l'admin, plus la seule ligne de la console.
  it('un super-admin au profil actif d’agence : le menu de l’admin d’agence, et « Console plateforme »', () => {
    pathname = '/app';
    const compte = { typeProfilActif: 'agency_admin' as const, agence: 'standard' as const, agencyIsStandard: true };
    const menuDe = (container: HTMLElement) =>
      [...container.querySelectorAll('[data-slot="menu"] a, [data-slot="action-principale"]')].map((a) => a.getAttribute('href'));
    const admin = render(barre({ roles: ['customer', 'agency_admin'], ...compte }));
    const attendu = menuDe(admin.container);
    admin.unmount();
    const { container } = render(barre({ roles: ['customer', 'super_admin', 'agency_admin'], ...compte }));
    expect(menuDe(container)).toEqual(attendu);
    expect(screen.getByRole('link', { name: /^Console plateforme/ })).toHaveAttribute('href', '/super-admin');
  });

  it('un admin d’agence n’a pas le lien de la console', () => {
    renderSidebar('admin-agence', '/app');
    expect(screen.queryByRole('link', { name: /^Console plateforme/ })).toBeNull();
  });

  // TCK-610 (AC6) — un opérateur `viewer` ou `support` n'a pas le rôle `super_admin` : l'entrée suit
  // le geste `platform.console.access`, lu par le layout (`accesALaConsole`).
  it('un opérateur `viewer` (client par ailleurs) voit « Console plateforme »', () => {
    renderSidebar('client', '/app', { accesConsole: true });
    expect(screen.getByRole('link', { name: /^Console plateforme/ })).toHaveAttribute('href', '/super-admin');
  });

  it('un opérateur `support` au profil actif d’agence la garde aussi', () => {
    renderSidebar('agent', '/app', { accesConsole: true });
    expect(screen.getByRole('link', { name: /^Console plateforme/ })).toHaveAttribute('href', '/super-admin');
  });

  it('sans le geste, un client n’a pas le lien de la console', () => {
    renderSidebar('client', '/app', { accesConsole: false });
    expect(screen.queryByRole('link', { name: /^Console plateforme/ })).toBeNull();
  });
});

describe('AC1 — surlignage sur une page fille', () => {
  it('allume « Biens » (libellé de l’admin d’agence, TCK-2478) sur /app/properties/42', () => {
    renderSidebar('admin-agence', '/app/properties/42');
    expect(activeLabels()).toEqual(['Biens']);
  });

  // « Maintenance », « Documents » et « États des lieux » sont sous « Plus » chez l'admin : la
  // page active les y rend visibles (AC4 de TCK-2478).
  it.each([
    ['/app/leases/7', 'Baux'],
    ['/app/bookings/12', 'Réservations'],
    ['/app/visits/3', 'Visites'],
    ['/app/maintenance/9', 'Maintenance'],
    ['/app/documents/4', 'Documents'],
    ['/app/inventories/5', 'États des lieux'],
    ['/app/customers/8', 'Clients'],
    ['/app/leases/new', 'Baux'],
    ['/app/customers/new', 'Clients'],
    ['/app/inventories/new', 'États des lieux'],
    ['/app/maintenance/new', 'Maintenance'],
  ])('allume la bonne entrée sur %s', (route, label) => {
    renderSidebar('admin-agence', route);
    expect(activeLabels()).toEqual([label]);
  });
});

describe('AC2 — jamais deux entrées allumées sur des routes imbriquées', () => {
  // Cinq couples, pas trois : le ticket n'en nommait que trois et manquait
  // `/app/maintenance` ⊃ `/app/maintenance/providers` et `/app/overview` ⊃ ses quatre filles.
  // TCK-2628 — `/app/overview` est devenu `/app/reports`, UNE entrée : ses onglets et la page des indicateurs
  // n'allument qu'elle.
  //
  // TCK-2478 — « Publier un bien » est désormais l'ACTION PRINCIPALE, hors du menu : sur sa
  // page, c'est elle qui est courante, et « Biens », son parent d'URL, ne s'allume pas.
  it.each([
    ['/app/properties/new', 'Publier un bien'],
    ['/app/maintenance/providers', 'Carnet prestataires'],
    ['/app/reports/indicators', 'Rapports'],
    ['/app/reports/exports', 'Rapports'],
  ])('%s n’allume que « %s »', (route, label) => {
    renderSidebar('admin-agence', route);
    expect(activeLabels()).toEqual([label]);
  });

  // Revue de TCK-2478 (M1) — l'action du locataire, « Payer mon loyer », mène à `/app/payments`, que
  // son groupe « Mon logement » porte aussi (« Paiements ») : les deux s'allumaient. L'entrée du menu
  // l'emporte ; l'action ne s'allume que sur une page qu'aucune entrée ne porte (ci-dessus).
  it('locataire sur /app/payments : « Paiements » seule, pas l’action', () => {
    const { container } = renderSidebar('locataire', '/app/payments');
    expect(activeLabels()).toEqual(['Paiements']);
    expect(container.querySelector('[data-slot="action-principale"]')).not.toHaveAttribute('aria-current');
  });

  it('la racine /app ne devient le parent de rien', () => {
    renderSidebar('admin-agence', '/app/profile');
    expect(activeLabels()).toEqual([]);
  });

  it('/app allume « Tableau de bord », et lui seul', () => {
    renderSidebar('admin-agence', '/app');
    expect(activeLabels()).toEqual(['Tableau de bord']);
  });

  it('un préfixe SANS départage par longueur allumerait deux entrées — la preuve', () => {
    const hrefs = ['/app/properties', '/app/properties/new'];
    const naif = hrefs.filter((h) => '/app/properties/new'.startsWith(h));
    expect(naif).toHaveLength(2);
    expect(resolveActiveHref('/app/properties/new', hrefs, APP_EXACT_ROOTS))
      .toBe('/app/properties/new');
  });
});

describe('AC3 — aria-current="page"', () => {
  it('AppSidebar le porte sur l’entrée active', () => {
    renderSidebar('admin-agence', '/app/leases/7');
    expect(screen.getByRole('link', { name: 'Baux' })).toHaveAttribute('aria-current', 'page');
  });

  // TCK-2891 — le pipeline est une page de « Clients » (`/app/crm/*`) : l'entrée s'allume, et aucune autre.
  it('TCK-2891 — « Clients » est la seule entrée active sur /app/crm/pipeline', () => {
    renderSidebar('agent', '/app/crm/pipeline');
    expect(activeLabels()).toEqual(['Clients']);
  });

  // TCK-649 — la barre de l'ancienne console est partie ; sa règle reste, sur les pages d'agence :
  // sur `/app/agency/moderation/properties`, « Modération avis » et « Modération biens » sont deux
  // préfixes valides, et une seule entrée s'allume (dans « Agence », ouvert par elle).
  it('les pages d’agence n’allument qu’UNE modération sur /app/agency/moderation/properties', () => {
    renderSidebar('admin-agence', '/app/agency/moderation/properties');
    expect(activeLabels()).toEqual(['Modération biens']);
  });
});

/**
 * Le compteur que porte chaque entrée comptée, par son LIBELLÉ — **écrit ici, à la main**.
 *
 * C'est la seconde moitié de l'indépendance de l'AC6. Le jeu sondé attendu se dérive de
 * {@link MENU_ATTENDU} et de cette correspondance ; il ne se dérive PAS de `counterKey`, qui est ce
 * que le composant produit. Un test qui recalculerait l'attendu avec le prédicat de
 * `countersToPoll` ne pourrait plus rougir sur une erreur de ce prédicat — c'est exactement ce
 * qu'il faisait avant TCK-377, et il a survécu à la mutation qui armait les deux compteurs en dur.
 *
 * TCK-2478 — la table est désormais par PERSONA (elle était par rôle) ; une entrée repliée est au
 * menu, son compteur est sondé.
 */
const COMPTEUR_PAR_LIBELLE: Record<string, NavCounterKey> = {
  Messagerie: 'unreadMessages',
  Visites: 'pendingVisits',
  'Mes visites': 'pendingVisits',
  'Demandes de contact': 'unhandledLeads',
};

/** Ce qu'un persona DOIT sonder, déduit de sa ligne de la table et de rien d'autre. */
function sondesAttendues(persona: Persona): Set<NavCounterKey> {
  const cles = new Set<NavCounterKey>();
  for (const [, , ...libelles] of MENU_ATTENDU[persona].groupes) {
    for (const l of libelles) {
      const cle = COMPTEUR_PAR_LIBELLE[l];
      if (cle) cles.add(cle);
    }
  }
  return cles;
}

describe('AC5 — un compteur ne s’affiche ni à zéro ni en échec', () => {
  it('rien à zéro', () => {
    unreadMock.mockReturnValue(0);
    pendingVisitsMock.mockReturnValue({ data: { meta: { total: 0 } } });
    renderSidebar('admin-agence', '/app');
    expect(screen.queryByLabelText(/message non lu|messages non lus|conversations? à traiter/)).toBeNull();
    expect(screen.queryByLabelText(/demande de visite|demandes de visite/)).toBeNull();
  });

  it('rien quand la requête échoue (data undefined)', () => {
    unreadMock.mockReturnValue(0);
    pendingVisitsMock.mockReturnValue({ data: undefined });
    renderSidebar('admin-agence', '/app');
    expect(screen.queryByLabelText(/demande de visite|demandes de visite/)).toBeNull();
    expect(screen.queryByText('—')).toBeNull();
    expect(screen.queryByText('0')).toBeNull();
  });

  // Ces cas visent le badge du MENU, lu dans le menu. Revue adverse (M3) — un compte qu'« Aujourd'hui »
  // porte déjà ne paraît plus sur son entrée : l'épreuve du badge visible se fait donc sur un compte
  // HORS des priorités du persona (les visites du client, qui attendent l'agence, pas lui).
  it('la pastille paraît, avec son libellé accessible, dès qu’il y a quelque chose', () => {
    pendingVisitsMock.mockReturnValue({ data: { meta: { total: 7 } } });
    const { container } = renderSidebar('client', '/app');
    const nav = within(container.querySelector<HTMLElement>('[data-slot="menu"]')!);
    expect(nav.getByLabelText('7 demandes de visite en attente')).toHaveTextContent('7');
  });

  it('au-delà de 99, la pastille dit 99+ sans mentir sur son libellé', () => {
    pendingVisitsMock.mockReturnValue({ data: { meta: { total: 140 } } });
    const { container } = renderSidebar('client', '/app');
    expect(within(container.querySelector<HTMLElement>('[data-slot="menu"]')!).getByLabelText('140 demandes de visite en attente')).toHaveTextContent('99+');
  });
});

/**
 * Revue adverse de TCK-2490 (M3) — chaque compte ne paraît qu'UNE fois. « Messages non lus 47 » ET
 * « Messagerie 47 » : le doublon que l'ADR-0090 citait parmi les griefs du porteur. Un compte qui est une
 * ligne d'« Aujourd'hui » quitte son entrée — il reste LU dans son nom (« Messagerie 3 messages non lus »,
 * le nom que Chrome calculait avant, relevé dans son arbre d'accessibilité) ; un compte absent
 * d'« Aujourd'hui » reste sur son entrée.
 */
describe('M3 — chaque compte ne paraît qu’une fois', () => {
  const lien = (nav: HTMLElement, href: string) => nav.querySelector<HTMLElement>(`a[href="${href}"]`)!;

  it('admin d’agence : messages et visites sont dans « Aujourd’hui » — leurs entrées n’affichent plus de nombre, leur nom le garde', () => {
    unreadMock.mockReturnValue(3);
    pendingVisitsMock.mockReturnValue({ data: { meta: { total: 7 } } });
    const { container } = renderSidebar('admin-agence', '/app');
    const aujourdhui = screen.getByRole('region', { name: 'Aujourd’hui' });
    expect(within(aujourdhui).getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(
      expect.arrayContaining(['/app/messages', '/app/visits?tab=requested']),
    );
    const nav = container.querySelector<HTMLElement>('[data-slot="menu"]')!;
    for (const [href, nom] of [
      ['/app/messages', /^Messagerie\s?3 conversations à traiter$/],
      ['/app/visits', /^Visites\s?7 demandes de visite en attente$/],
    ] as const) {
      const entree = lien(nav, href);
      expect(entree.querySelector('[data-slot="compteur-entree"]'), href).toBeNull();
      expect(entree.querySelector('[data-slot="compteur-lu"]')?.className, href).toBe('sr-only');
      expect(entree, href).toHaveAccessibleName(nom);
    }
  });

  it('client : les messages (sa priorité) quittent l’entrée ; ses visites (hors priorité) y restent, chiffrées', () => {
    unreadMock.mockReturnValue(3);
    pendingVisitsMock.mockReturnValue({ data: { meta: { total: 2 } } });
    const { container } = renderSidebar('client', '/app');
    const nav = container.querySelector<HTMLElement>('[data-slot="menu"]')!;
    expect(lien(nav, '/app/messages').querySelector('[data-slot="compteur-entree"]')).toBeNull();
    expect(lien(nav, '/app/messages')).toHaveAccessibleName(/^Messagerie\s?3 conversations à traiter$/);
    const visites = lien(nav, '/app/visits').querySelector('[data-slot="compteur-entree"]');
    expect(visites).toHaveTextContent('2');
    expect(visites).toHaveAttribute('aria-label', '2 demandes de visite en attente');
  });
});

describe('AC6 — aucun sondage pour un persona qui ne voit pas l’entrée comptée', () => {
  const contexteAdmin = {
    roles: COMPTES['admin-agence'].roles,
    capacites: ['properties.create'],
    cheminsAdmin: [] as string[],
  };

  it('les compteurs sont armés quand leurs entrées sont là', () => {
    renderSidebar('admin-agence', '/app');
    expect(unreadMock).toHaveBeenCalledWith({ enabled: true, mesure: 'gestes' });
    expect(pendingVisitsMock).toHaveBeenCalledWith({ enabled: true });
    expect(unhandledLeadsMock).toHaveBeenCalledWith({ enabled: true });
  });

  it('countersToPoll n’arme que ce que la liste contient', () => {
    const entrees = entreesDuMenu(composerMenu(contexteAdmin, 'admin-agence'));
    const sansVisites = entrees.filter((e) => e.href !== '/app/visits');
    expect(countersToPoll(sansVisites).has('pendingVisits')).toBe(false);
    expect(countersToPoll(sansVisites).has('unreadMessages')).toBe(true);
    expect(countersToPoll([]).size).toBe(0);
  });

  it('une entrée cadenassée n’est pas sondée', () => {
    const cadenasse = entreesDuMenu(composerMenu(contexteAdmin, 'admin-agence'))
      .map((e) => (e.counterKey ? { ...e, locked: true } : e));
    expect(countersToPoll(cadenasse).size).toBe(0);
  });

  /**
   * D2 — l'AC6 éprouvé **sur le composant monté**, et non sur la fonction pure.
   *
   * La fonction pouvait être juste et le composant l'ignorer : mutation mesurée le 2026-08-27 —
   * `useUnreadCount({ enabled: true })` et `usePendingVisitsCount({ enabled: true })` écrits en
   * dur, `countersToPoll` jamais appelée par le rendu → **88/88 verts**. Aucun test ne montait
   * alors la barre d'un rôle pour qui la bonne réponse est `false`.
   *
   * L'attendu est DÉRIVÉ de deux sources indépendantes du composant : {@link MENU_ATTENDU} (qui
   * voit quoi) et {@link COMPTEUR_PAR_LIBELLE} (quelle entrée porte quel compteur), toutes deux
   * écrites à la main. Le troisième compteur (`unhandledLeads`, TCK-590) est désormais lu aussi.
   */
  it.each(PERSONAS)('la barre montée pour %s n’arme que les compteurs de ses entrées', (persona) => {
    const sondes = sondesAttendues(persona);
    renderSidebar(persona, '/app');
    expect(unreadMock).toHaveBeenCalledWith({ enabled: sondes.has('unreadMessages'), mesure: 'gestes' });
    expect(pendingVisitsMock).toHaveBeenCalledWith({ enabled: sondes.has('pendingVisits') });
    expect(unhandledLeadsMock).toHaveBeenCalledWith({ enabled: sondes.has('unhandledLeads') });
  });

  it('la branche « pas de sondage » est atteinte par un persona RÉEL', () => {
    // Sans cette clause, l'`it.each` ci-dessus serait vert dans un monde où tous les personas
    // sondent tout. Avant TCK-2478, c'était le prestataire seul (`['service_provider']`) qui
    // perdait ses visites. Sous les jeux de rôles que l'API émet vraiment, le plancher `customer`
    // lui rend ses visites (sous « Plus », `occupeUnLogement`, TCK-379 inchangé) : la branche
    // `false` est désormais tenue par les demandes de contact, que ni le client, ni le locataire,
    // ni le prestataire ne voient.
    const sansDemandes = PERSONAS.filter((p) => !sondesAttendues(p).has('unhandledLeads'));
    expect(sansDemandes).toEqual(['client', 'locataire', 'prestataire']);
    expect(PERSONAS.filter((p) => !sondesAttendues(p).has('unreadMessages'))).toEqual([]);
  });
});

describe('accessibilité de la barre', () => {
  it('la navigation porte un nom accessible', () => {
    renderSidebar('client', '/app');
    expect(screen.getByRole('navigation', { name: 'Navigation du tableau de bord' }))
      .toBeInTheDocument();
  });

  it('chaque lien et chaque bascule de la barre porte un anneau de focus', () => {
    renderSidebar('admin-agence', '/app');
    for (const cible of [...screen.getAllByRole('link'), ...screen.getAllByRole('button')]) {
      expect(cible.className, cible.textContent ?? '').toContain('focus-visible:ring-2');
      expect(cible.className, cible.textContent ?? '').toContain('focus-visible:ring-ring');
    }
  });

  /**
   * TCK-2478 — axe sur la barre montée de chaque persona : groupes titrés (`role="group"` nommé
   * par son titre), bascules (`aria-expanded`, `aria-controls`), action principale, carte.
   * jsdom ne calcule aucune couleur : le contraste se mesure au navigateur (AC8), pas ici.
   */
  it.each(PERSONAS)('%s : aucune violation axe (WCAG A et AA)', async (persona) => {
    const { container } = renderSidebar(persona, '/app');
    const resultat = await axe.run(container, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      rules: { 'color-contrast': { enabled: false } },
      resultTypes: ['violations'],
    });
    expect(resultat.violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(' ')}`))).toEqual([]);
  });

  it('l’entrée cadenassée garde sa sémantique et perd son opacité illisible', () => {
    renderSidebar('hote', '/app');
    // UNE entrée est cadenassée pour l'hôte (agence `individual`) : « Propriétaires », sous « Plus »
    // (TCK-2478). TCK-2628 — « Vue agence », l'autre, est devenue un onglet de « Rapports », jamais cadenassé.
    const cadenasses = screen.getAllByTitle('Réservé aux comptes pro');
    expect(cadenasses).toHaveLength(1);
    for (const entree of cadenasses) {
      expect(entree).toHaveAttribute('aria-disabled', 'true');
      expect(entree.querySelector('svg')).not.toBeNull();
      // `opacity-60` composait `--muted-foreground` à 2,51:1 sur `--card`. Sans lui : 5,72:1.
      expect(entree.className).not.toContain('opacity-60');
    }
  });

  it('l’entrée cadenassée se joint au clavier et dit pourquoi (TCK-754)', () => {
    renderSidebar('hote', '/app');
    const cadenasses = screen.getAllByTitle('Réservé aux comptes pro');
    expect(cadenasses).toHaveLength(1);
    for (const entree of cadenasses) {
      expect(entree).toHaveAttribute('tabindex', '0');
      expect(entree.querySelector('.sr-only')).toHaveTextContent('Réservé aux comptes pro');
    }
  });

  /**
   * TCK-843 — un `sr-only` est `position: absolute`. Sans ancêtre positionné, son bloc conteneur
   * est la fenêtre : ni l'`overflow-y-auto` du `<nav>` ni l'`overflow-hidden` de la coque ne le
   * coupent, et, posé à sa place statique en bas de la liste, il allongeait le DOCUMENT — toute
   * la coque de `/app` défilait arrivée en bas de la page. jsdom ne mesure rien : on garde la
   * cause, le `<nav>` qui défile est positionné.
   */
  // TCK-2490 — la zone qui défile n'est plus le `<nav>` seul : elle porte aussi « Aujourd'hui » et
  // « Récents ». C'est ELLE qui doit être positionnée, et le menu est dedans. Suite de la revue adverse
  // (a) — le repère `<nav>` couvre désormais la colonne entière : il contient la zone, qui contient le menu.
  it('la zone qui défile contient les éléments absolus de la barre (TCK-843)', () => {
    const { container } = renderSidebar('hote', '/app');
    const nav = screen.getByRole('navigation', { name: 'Navigation du tableau de bord' });
    const zone = container.querySelector('[data-slot="defilement"]')!;
    expect(zone.className).toContain('overflow-y-auto');
    expect(zone.className.split(/\s+/)).toContain('relative');
    expect(nav.contains(zone)).toBe(true);
    expect(zone.contains(container.querySelector<HTMLElement>('[data-slot="menu"]'))).toBe(true);
    expect(zone.querySelectorAll('.sr-only').length).toBeGreaterThan(0);
  });
});

describe('TCK-642 — le solde dans l’entrée « Crédits » du tiroir', () => {
  it('lu seulement par qui voit l’entrée', () => {
    renderSidebar('agent', '/app');
    expect(soldeMock).toHaveBeenCalledWith({ enabled: false });
    soldeMock.mockClear();
    renderSidebar('admin-agence', '/app');
    expect(soldeMock).toHaveBeenCalledWith({ enabled: true });
  });

  // TCK-2491 — la barre haute et sa pastille sont parties : la valeur se lit à toutes les largeurs ; le
  // rail, lui, n'a pas la place (l'infobulle nomme l'entrée, le nom accessible dit le solde).
  it('affiché en bout de ligne, chiffres tabulaires, à toutes les largeurs (caché dans le rail seul)', () => {
    soldeMock.mockReturnValue(1250);
    renderSidebar('admin-agence', '/app');
    // `format.number` sépare les milliers d'une espace fine insécable : on la normalise.
    const lien = screen.getByRole('link', { name: (nom) => nom.replace(/\s/g, ' ') === 'Crédits : 1 250 crédits' });
    expect(lien).toHaveAttribute('href', '/app/credits');
    const valeur = lien.querySelector('[data-slot="valeur-entree"]');
    expect(valeur?.textContent?.replace(/\s/g, ' ')).toBe('1 250');
    expect(valeur?.className).toContain('tabular-nums');
    const classes = valeur?.className.split(/\s+/) ?? [];
    expect(classes).not.toContain('md:hidden');
    expect(classes).toContain('icones:hidden');
  });

  it('solde inconnu (chargement, refus, panne) : l’entrée reste nue, sans « 0 »', () => {
    soldeMock.mockReturnValue(null);
    renderSidebar('admin-agence', '/app');
    const lien = screen.getByRole('link', { name: 'Crédits' });
    expect(lien.querySelector('[data-slot="valeur-entree"]')).toBeNull();
  });
});

/**
 * TCK-2490 (ADR-0090 §3) — « Aujourd'hui » remplace la bande « À traiter » de TCK-2479 : les MÊMES règles
 * (entrées rendues, ordre et liste blanche du persona, zéro et échec ramenés à rien, menu immobile), en
 * lignes libellées par l'action (« Visites à confirmer, 2 ») au lieu de pastilles (« 2 visites »).
 */
describe('TCK-2490 — « Aujourd’hui » (ADR-0090 §3, reprend la bande de TCK-2479)', () => {
  const bande = () => screen.queryByRole('region', { name: 'Aujourd’hui' });
  const liensDeLaBande = () => within(bande()!).getAllByRole('link');
  /** Le nom accessible de chaque ligne : le texte visible, libellé puis nombre (WCAG 2.5.3). */
  const noms = () => liensDeLaBande().map((l) => l.textContent?.replace(/\s+/g, ' ').trim());
  const tousLesNoms = noms;
  /** Les `href` du MENU, dans l'ordre — la bande est hors du menu. */
  const menu = (c: HTMLElement) =>
    Array.from(c.querySelectorAll('[data-slot="menu"] [data-groupe] a, [data-slot="menu"] [data-groupe] [role="link"]')).map(
      (a) => a.getAttribute('href') ?? a.textContent,
    );
  const chargerLesCompteurs = () => {
    unreadMock.mockReturnValue(3);
    pendingVisitsMock.mockReturnValue({ data: { meta: { total: 2 } } });
    unhandledLeadsMock.mockReturnValue({ data: { meta: { total: 1 } } });
    // TCK-2479 (revue M5) — les deux files de modération aussi : une entrée qui remonterait selon
    // elles (admin d'agence) laissait l'AC2 verte.
    fileAvisMock.mockResolvedValue({ meta: { total: 5, pending_count: 5 } });
    fileBiensMock.mockResolvedValue({ meta: { total: 4, pending_count: 4 } });
  };
  /** Les deux files de modération sont de vraies requêtes : on attend leurs pastilles. */
  const PASTILLES_DE_MODERATION: Partial<Record<Persona, readonly string[]>> = {
    'admin-agence': ['Biens à valider, 4', 'Avis à modérer, 5'],
  };

  it('AC1 — agent, 3 messages et 2 visites : deux lignes, visites d’abord, vers la page filtrée', () => {
    unreadMock.mockReturnValue(3);
    pendingVisitsMock.mockReturnValue({ data: { meta: { total: 2 } } });
    const { container } = renderSidebar('agent', '/app');

    expect(noms()).toEqual(['Visites à confirmer, 2', 'Conversations à traiter, 3']);
    // La première (la plus prioritaire) porte son compte en puce primaire ; les autres en puce neutre.
    const puces = liensDeLaBande().map((l) => l.querySelector('[data-slot="compte-aujourdhui"]')!.className);
    expect(puces[0]).toContain('bg-primary');
    expect(puces[1]).not.toContain('bg-primary');
    expect(liensDeLaBande().map((l) => l.getAttribute('href'))).toEqual(['/app/visits?tab=requested', '/app/messages']);
    // Entre l'action principale et le menu, hors du menu.
    const action = container.querySelector('[data-slot="action-principale"]')!;
    const nav = container.querySelector<HTMLElement>('[data-slot="menu"]')!;
    expect(action).not.toBeNull();
    expect(action.compareDocumentPosition(bande()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(bande()!.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(nav.contains(bande())).toBe(false);
  });

  it('AC1 — l’ordre est celui du persona : le locataire ne voit que ses messages', () => {
    chargerLesCompteurs();
    renderSidebar('locataire', '/app');
    expect(noms()).toEqual(['Conversations à traiter, 3']);
  });

  it('AC1 — à zéro partout (ou au chargement) : aucun bloc, aucun nœud, pas même son titre', () => {
    const { container } = renderSidebar('agent', '/app');
    expect(bande()).toBeNull();
    expect(container.querySelector('[data-slot="aujourdhui"]')).toBeNull();
    // TCK-2618 — le tableau de bord de l'agent s'appelle aussi « Aujourd’hui » (son entrée de menu,
    // qui reste) : c'est le TITRE du bloc (`<p>`) qui ne doit pas se rendre.
    expect(screen.queryByText('Aujourd’hui', { selector: 'p' })).toBeNull();
    expect(within(container.querySelector('[data-slot="menu"]') as HTMLElement).getByRole('link', { name: 'Aujourd’hui' })).toHaveAttribute('href', '/app');
  });

  it.each(PERSONAS)('AC2 — %s : le menu garde les mêmes entrées, dans le même ordre, avec ou sans compteurs', async (persona) => {
    const { container, unmount } = renderSidebar(persona, '/app');
    const avant = menu(container);
    expect(avant.length).toBeGreaterThan(0);
    unmount();
    chargerLesCompteurs();
    const { container: apres } = renderSidebar(persona, '/app');
    const attendues = PASTILLES_DE_MODERATION[persona];
    if (attendues) {
      // Les compteurs de modération sont arrivés avant qu'on relise le menu.
      await waitFor(() => expect(tousLesNoms()).toEqual(expect.arrayContaining([...attendues])));
    }
    expect(menu(apres)).toEqual(avant);
  });

  it('AC2 — l’épreuve n’est pas vide : les files de modération chargées, l’admin d’agence a ses lignes', async () => {
    chargerLesCompteurs();
    renderSidebar('admin-agence', '/app');
    await waitFor(() =>
      // TCK-2490 — toutes les lignes non nulles : plus de coupe à quatre derrière « +N » (TCK-2489).
      expect(noms()).toEqual(['Demandes à traiter, 1', 'Visites à confirmer, 2', 'Conversations à traiter, 3', 'Biens à valider, 4', 'Avis à modérer, 5']),
    );
  });

  it('I3 — avis : le compteur est le TOTAL de la vue « En attente » où il mène, pas `pending_count`', async () => {
    // Admin d'agence : 0 en attente, 2 signalés. `pending_count` (en attente + signalés) vaut 2, la vue
    // `?filter[moderation_status]=pending` est vide : aucune pastille.
    fileAvisMock.mockImplementation(async (_token, params) =>
      (params as { status?: string } | undefined)?.status === 'pending'
        ? { meta: { total: 0, pending_count: 2 } }
        : { meta: { total: 2, pending_count: 2 } },
    );
    fileBiensMock.mockResolvedValue({ meta: { total: 1, pending_count: 1 } });
    const { container } = renderSidebar('admin-agence', '/app');
    // On attend la file des biens (même cadence) : celle des avis est alors revenue elle aussi.
    await waitFor(() => expect(noms()).toEqual(['Biens à valider, 1']));
    expect(fileAvisMock).toHaveBeenCalledWith(expect.anything(), { status: 'pending', perPage: 1 });
    expect(within(container.querySelector<HTMLElement>('[data-slot="menu"]')!).queryByLabelText(/avis à modérer/)).toBeNull();
  });

  it('AC2 — l’épreuve n’est pas vide : avec les compteurs chargés, l’agent a bien ses lignes', () => {
    chargerLesCompteurs();
    renderSidebar('agent', '/app');
    expect(noms()).toEqual(['Demandes à traiter, 1', 'Visites à confirmer, 2', 'Conversations à traiter, 3']);
  });

  it.each([
    [
      'pendingVisits',
      () => pendingVisitsMock.mockReturnValue({ data: { meta: { total: 2 } }, isError: true }),
      ['Demandes à traiter, 1', 'Conversations à traiter, 3'],
      '2 demandes de visite en attente',
    ],
    [
      'unhandledLeads',
      () => unhandledLeadsMock.mockReturnValue({ data: { meta: { total: 1 } }, isError: true }),
      ['Visites à confirmer, 2', 'Conversations à traiter, 3'],
      '1 demande non traitée',
    ],
  ] as const)('AC3 — %s en échec (relecture ratée, ancien `data` gardé) : ni ligne ni compteur ; les autres restent', (_cle, enEchec, restent, badge) => {
    chargerLesCompteurs();
    enEchec();
    const { container } = renderSidebar('agent', '/app');
    expect(noms()).toEqual(restent);
    // Ni badge visible ni compte lu (M3 : le compte d'« Aujourd'hui » vit en `sr-only` sur son entrée).
    expect(within(container.querySelector<HTMLElement>('[data-slot="menu"]')!).queryByLabelText(badge)).toBeNull();
    expect(container.querySelector<HTMLElement>('[data-slot="menu"]')!.textContent).not.toContain(badge);
  });

  it('R1 — le badge des demandes porte enfin son nom accessible (clé manquante depuis TCK-590)', () => {
    unhandledLeadsMock.mockReturnValue({ data: { meta: { total: 4 } } });
    const { container } = renderSidebar('agent', '/app');
    const nav = container.querySelector<HTMLElement>('[data-slot="menu"]')!;
    // M3 — les demandes sont une ligne d'« Aujourd'hui » : l'entrée n'affiche plus le nombre, son nom le dit.
    expect(nav.querySelector('a[href="/app/leads"]')).toHaveAccessibleName(/^Demandes de contact\s?4 demandes non traitées$/);
  });

  it('AC6 — prestataire : une ligne au plus, la messagerie', () => {
    chargerLesCompteurs();
    renderSidebar('prestataire', '/app');
    expect(liensDeLaBande().map((l) => l.getAttribute('href'))).toEqual(['/app/messages']);
  });

  it('a11y : la barre avec « Aujourd’hui », sans violation', async () => {
    chargerLesCompteurs();
    const { container } = renderSidebar('admin-agence', '/app');
    expect(bande()).not.toBeNull();
    const resultat = await axe.run(container, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      rules: { 'color-contrast': { enabled: false } },
      resultTypes: ['violations'],
    });
    expect(resultat.violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(' ')}`))).toEqual([]);
  });
});

describe('TCK-2479 — « Démarrer » dans la barre (AC5)', () => {
  const etapes = (...codes: string[]) => ({
    data: { data: { etapes: codes.map((code) => ({ code, faite: false })) } },
  });

  it('admin d’agence : le premier bloc du menu, avant le premier groupe, sans en déplacer aucun', () => {
    const { container, unmount } = renderSidebar('admin-agence', '/app');
    const groupesAvant = groupesRendus(container);
    unmount();

    demarrageMock.mockReturnValue(etapes('premier_bien', 'kyc', 'equipe'));
    const { container: avec } = renderSidebar('admin-agence', '/app');
    const nav = avec.querySelector<HTMLElement>('[data-slot="menu"]')!;
    expect(nav.firstElementChild).toHaveAttribute('data-slot', 'demarrer');
    expect(within(nav).getByRole('group', { name: 'Démarrer' })).toBeInTheDocument();
    expect(demarrageMock).toHaveBeenCalledWith({ enabled: true });
    // Il ne réordonne rien : les groupes du menu sont les mêmes, dans le même ordre.
    expect(groupesRendus(avec)).toEqual(groupesAvant);
    // Hors des groupes du menu, mais après la bande et l'action (ordre clavier : action → bande → Démarrer → menu).
    expect(nav.querySelector('[data-groupe] [data-slot="demarrer"]')).toBeNull();
  });

  it.each([
    ['hote', 'espace', ['/app/properties/new', '/app/agency/kyc']],
    ['bailleur', 'bailleur', ['/app/properties/new', '/app/pieces']],
  ] as const)('%s : ses étapes, dans son vocabulaire (mode %s)', (persona, mode, hrefs) => {
    // TCK-2947 — l'API rend `kyc` à l'agence (sa vérification), une étape par pièce au bailleur.
    demarrageMock.mockReturnValue(etapes('premier_bien', mode === 'espace' ? 'kyc' : 'piece:cni'));
    renderSidebar(persona, '/app');
    const groupe = screen.getByRole('group', { name: 'Démarrer' });
    expect(within(groupe).getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(hrefs);
  });

  it('revue M6 — un rôle d’admin personnalisé : seules les étapes dont la page s’ouvre (ni KYC ni création ici)', () => {
    // Le rôle porte `agency.update` (l'API rend les étapes) mais ni `agency.update_kyc` (garde de
    // `/app/agency/kyc`) ni `properties.create` (garde de `/app/properties/new`).
    capacitesLues.liste = ['agency.update'];
    const compte = COMPTES['admin-agence'];
    const acces = accesDepuis({ roles: compte.roles, agence: { kind: 'standard' }, capacites: ['agency.update'] });
    demarrageMock.mockReturnValue(etapes('premier_bien', 'kyc', 'equipe'));
    pathname = '/app';
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      withIntl(
        <QueryClientProvider client={client}>
          <AccesAdminProvider acces={acces}>
            <AppSidebar user={userWith(compte.roles)} agencyIsStandard typeProfilActif={null} modulesMasques={[]} />
          </AccesAdminProvider>
        </QueryClientProvider>,
      ),
    );
    const groupe = screen.getByRole('group', { name: 'Démarrer' });
    expect(within(groupe).getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(['/app/agency/team']);
    expect(within(groupe).getByText('0 sur 1')).toBeInTheDocument();
  });

  // TCK-2614 (AC1, 2a) — l'agent et le prestataire ont désormais « Démarrer » : l'étape « Pièces » (ci-dessous).
  it.each(['client', 'locataire'] as const)('%s : ni groupe ni lecture', (persona) => {
    demarrageMock.mockReturnValue(etapes('premier_bien', 'kyc', 'equipe'));
    renderSidebar(persona, '/app');
    expect(demarrageMock).not.toHaveBeenCalled();
    expect(screen.queryByRole('group', { name: 'Démarrer' })).toBeNull();
  });

  it.each(['agent', 'prestataire'] as const)('TCK-2614, TCK-2947 — %s : une étape par pièce, vers « Vos pièces »', (persona) => {
    demarrageMock.mockReturnValue(etapes('piece:cni', 'piece:photo'));
    renderSidebar(persona, '/app');
    const groupe = screen.getByRole('group', { name: 'Démarrer' });
    expect(within(groupe).getAllByRole('link').map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Envoyer votre pièce d’identitéÀ faire', '/app/pieces'],
      ['Envoyer votre photo de profilÀ faire', '/app/pieces'],
    ]);
  });

  it('espace suspendu : ni groupe ni lecture', () => {
    demarrageMock.mockReturnValue(etapes('premier_bien', 'kyc', 'equipe'));
    renderSidebar('admin-agence', '/app', { agencySuspended: true });
    expect(demarrageMock).not.toHaveBeenCalled();
    expect(screen.queryByRole('group', { name: 'Démarrer' })).toBeNull();
  });

  it('a11y : la barre avec la bande et « Démarrer », sans violation', async () => {
    unreadMock.mockReturnValue(3);
    demarrageMock.mockReturnValue(etapes('premier_bien', 'kyc', 'equipe'));
    const { container } = renderSidebar('admin-agence', '/app');
    expect(screen.getByRole('group', { name: 'Démarrer' })).toBeInTheDocument();
    const resultat = await axe.run(container, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      rules: { 'color-contrast': { enabled: false } },
      resultTypes: ['violations'],
    });
    expect(resultat.violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(' ')}`))).toEqual([]);
  });
});

/**
 * TCK-2483 (ADR-0089, amendement « modules par agence », AC3/AC4) — la barre MONTÉE, avec les modules
 * que le layout lui passe : elle les transmet au menu (`useMenuDeLEspace`), qui ne les applique qu'au
 * personnel. Lu sur le DOM, groupes, « Plus » et « Aussi … » compris (tous les liens de `nav`).
 */
describe('TCK-2483 — la barre montée retire les modules masqués par l’agence', () => {
  const libellesRendus = (container: HTMLElement) => Array.from(container.querySelectorAll('[data-slot="menu"] a')).map(libelle);

  it('sans module masqué, l’agent a « Commissions » et « États des lieux » (témoin)', () => {
    const { container } = renderSidebar('agent', '/app');
    expect(libellesRendus(container)).toEqual(expect.arrayContaining(['Commissions', 'États des lieux']));
  });

  it('l’agent les perd quand l’agence masque `commissions` et `inventories`', () => {
    const { container } = renderSidebar('agent', '/app', { modulesMasques: ['commissions', 'inventories'] });
    const rendus = libellesRendus(container);
    expect(rendus).not.toContain('Commissions');
    expect(rendus).not.toContain('États des lieux');
    // Le reste de son groupe « Gestion » est là : seul le module part.
    expect(rendus).toEqual(expect.arrayContaining(['Baux', 'Interventions']));
  });

  it('le bailleur garde « États des lieux » : sa disposition ne se masque pas (AC4)', () => {
    const { container } = renderSidebar('bailleur', '/app', { modulesMasques: ['inventories'] });
    expect(libellesRendus(container)).toContain('États des lieux');
  });
});
