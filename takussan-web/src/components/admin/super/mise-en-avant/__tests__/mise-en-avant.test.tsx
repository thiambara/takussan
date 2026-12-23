/**
 * TCK-3048 — « Mise en avant » de la console (audit 10, chantier F) : quatre onglets renommés, chiffres et geste en
 * tête, « Offrir une Vedette » par recherche du bien, reste en jours, retrait d'une offre confirmé, jours à zéro gardés.
 *
 * Remplace, au harnais (ADR-0140), `AdminBoosts.test`, `AdminAgencySpotlights.test`, `AdminBoostStats.bornes.p230-05`
 * et `AdminBoostStats.mise-en-avant.tck-2525` : annulation avec remboursement et motif, origine et libération d'une
 * place (TCK-2525), période inclusive convertie en fin exclue, refus d'un chevauchement tel que l'API le dit, bornes
 * de la fenêtre (P230.05), places d'annuaire même sans impression.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GardeDePageDeConsole } from '@/components/admin/super/briques';
import { GardeDoubleFacteur } from '@/components/auth/GardeDoubleFacteur';
import type { AgencySpotlight, BoostDeLaConsole, BoostProductDuMois, BoostStatsResponse } from '@/components/boost/admin/api';
import { ApiError } from '@/lib/api';
import { decalerJour, jourDeLApi } from '@/lib/jour-de-l-api';
import { PLATFORM_ABILITIES, type PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { AgencesDansLAnnuaire } from '../AgencesDansLAnnuaire';
import { Annonces } from '../Annonces';
import { bornesDeLaFenetre, Mesure } from '../Mesure';
import { OffresEtPrix } from '../OffresEtPrix';

const nav = vi.hoisted(() => ({ chemin: '/super-admin/boosts' }));
vi.mock('next/navigation', async () => {
  const { moduleNavigation } = await import('@/test/navigation-url');
  return { ...moduleNavigation, usePathname: () => nav.chemin };
});
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/app/actions/security', () => ({ twoFactorEnableAction: vi.fn(), twoFactorConfirmAction: vi.fn() }));
const garde = vi.hoisted(() => ({ reponse: null as unknown, motifs: [] as string[] }));
vi.mock('@/lib/navigation/garde-de-page-de-console-server', () => ({
  garderPageDeConsole: async (motif: string) => {
    garde.motifs.push(motif);
    return garde.reponse;
  },
}));

// Le calendrier est une primitive éprouvée ailleurs : ici, seule la valeur qu'il rend compte.
vi.mock('@/components/ui/date-picker', () => ({
  DatePicker: ({ id, value, onValueChange, ...reste }: { id?: string; value?: string; onValueChange: (v: string) => void; 'aria-label'?: string; 'data-testid'?: string }) => (
    <input id={id} aria-label={reste['aria-label']} data-testid={reste['data-testid']} value={value ?? ''} onChange={(e) => onValueChange(e.target.value)} />
  ),
}));

const SUPER: PlatformAbilities = { level: 'super_admin', abilities: [...PLATFORM_ABILITIES] };
const SUPPORT: PlatformAbilities = { level: 'support', abilities: ['platform.console.access', 'platform.agencies.view', 'platform.users.view'] };
const VIEWER: PlatformAbilities = { level: 'viewer', abilities: ['platform.console.access', 'platform.agencies.view'] };
const JOUR = 86_400_000;

function boost(id: number, surcharge: Partial<BoostDeLaConsole> = {}): BoostDeLaConsole {
  return {
    id,
    property_id: 100 + id,
    agency_id: 5,
    kind: 'featured',
    variant: null,
    status: 'active',
    price_credits: 35,
    duration_days: 15,
    starts_at: '2026-11-20T10:00:00Z',
    ends_at: new Date(Date.now() + 6 * JOUR + 3 * 3_600_000).toISOString(),
    ended_at: null,
    remaining_seconds: null,
    offered: false,
    offer_reason: null,
    refunded_credits: null,
    cancel_reason: null,
    paused_at: null,
    property: { id: 100 + id, title: 'Villa F4 Saly Portudal', slug: 'villa-f4' },
    agency: { id: 5, name: 'Keur Immo Mbour' },
    refundable_days: 6,
    refundable_credits: 14,
    ...surcharge,
  };
}

const VILLA = boost(1);
const MERMOZ = boost(2, {
  status: 'paused',
  ends_at: null,
  remaining_seconds: 30 * 86_400,
  offered: true,
  price_credits: 0,
  duration_days: 30,
  paused_at: '2026-11-25T10:00:00Z',
  property: { id: 102, title: 'Appartement Mermoz', slug: 'mermoz' },
  agency: { id: 3, name: 'Dakar Immo' },
  refundable_days: 30,
  refundable_credits: 0,
});
const BADGE = boost(3, { kind: 'badge', variant: 'urgent', duration_days: 7, price_credits: 10, property: { id: 103, title: 'Studio Point E', slug: 'point-e' } });

const liste = (lignes: BoostDeLaConsole[]) => ({
  data: lignes,
  meta: { total: lignes.length, current_page: 1, last_page: 1, per_page: 25, counts: { active: 12, paused: 137 }, credits_spent_this_month: 1300 },
});

const produit = (id: number, kind: BoostProductDuMois['kind'], duree: number, prix: number, vendues: number, surcharge: Partial<BoostProductDuMois> = {}): BoostProductDuMois => ({
  id,
  kind,
  variant: null,
  duration_days: duree,
  price_credits: prix,
  is_active: true,
  sort_order: id,
  sold_this_month: vendues,
  credits_this_month: prix * vendues,
  ...surcharge,
});
const CATALOGUE = [
  produit(1, 'bump', 0, 5, 41),
  produit(2, 'featured', 7, 20, 18),
  produit(3, 'featured', 15, 35, 9),
  produit(4, 'featured', 30, 60, 4),
  produit(5, 'badge', 7, 10, 12, { variant: 'urgent' }),
];

function place(id: number, surcharge: Partial<AgencySpotlight> = {}): AgencySpotlight {
  return {
    id,
    agency_id: 7,
    agency: { id: 7, name: 'Thiès Properties', slug: 'thies', status: 'active' },
    geo_city_id: 4,
    city: { id: 4, name: 'Thiès' },
    starts_at: new Date(Date.now() - 9 * JOUR).toISOString(),
    ends_at: new Date(Date.now() + 21 * JOUR).toISOString(),
    note: null,
    granted_by: null,
    origin: 'purchased',
    price_credits: 40,
    purchased_by: { id: 31, name: 'Abdou Karim Sy' },
    cancelled_at: null,
    refunded_credits: null,
    refundable_credits: 28,
    ...surcharge,
  };
}
const THIES = place(9);
const DAKAR = place(10, {
  agency_id: 3,
  agency: { id: 3, name: 'Dakar Immo', slug: 'dakar-immo', status: 'active' },
  city: { id: 1, name: 'Dakar' },
  starts_at: new Date(Date.now() + 5 * JOUR).toISOString(),
  ends_at: new Date(Date.now() + 36 * JOUR).toISOString(),
  origin: 'offered',
  price_credits: null,
  purchased_by: null,
  granted_by: { id: 2, name: 'Mariama Diallo' },
  note: 'Geste commercial après un incident de paiement',
  refundable_credits: null,
});
const LIBEREE = place(11, { cancelled_at: '2026-11-20T10:00:00Z', refunded_credits: 57, refundable_credits: null, purchased_by: { id: 32, name: 'Moussa Sow' }, price_credits: 100 });

/** Dix jours, dont trois avec des données : la forme que l'API rend depuis TCK-3048 (zéros compris). */
function dixJours(): BoostStatsResponse {
  const aujourdhui = jourDeLApi();
  const avecDonnees: Record<number, [number, number]> = { 1: [100, 4], 4: [50, 1], 9: [30, 0] };
  return {
    data: Array.from({ length: 10 }, (_, i) => {
      const [impressions, clicks] = avecDonnees[i] ?? [0, 0];
      return { date: decalerJour(aujourdhui, i - 9), impressions, clicks, ctr: impressions ? clicks / impressions : 0 };
    }),
    totals: { impressions: 180, clicks: 5, ctr: 5 / 180, credits_spent: 1300, credits_refunded: 14 },
    spotlights: { purchased: 3, offered: 1, credits_spent: 40, credits_refunded: 0 },
  };
}

const api = doublerLApi();
api.sur('GET', '/api/admin/boosts', liste([VILLA, MERMOZ, BADGE]));
api.sur('GET', '/api/admin/boost-products', { data: CATALOGUE });
api.sur('GET', '/api/admin/agency-spotlights', { data: [THIES, DAKAR, LIBEREE], meta: { total: 3, current_page: 1, last_page: 1, per_page: 25 } });
api.sur('GET', '/api/admin/boost-stats', dixJours());
api.sur('GET', '/api/public/geo/cities', { data: [{ id: 1, name: 'Dakar' }, { id: 4, name: 'Thiès' }, { id: 6, name: 'Saint-Louis' }] });

function monter(composant: React.ReactNode, chemin: string, url = '', gestes: PlatformAbilities = SUPER) {
  nav.chemin = chemin;
  return rendre(<GardeDoubleFacteur>{composant}</GardeDoubleFacteur>, { compte: { utilisateur: { id: 1, roles: ['super_admin'] } }, gestes, url });
}

function auTelephone() {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: query.includes('767px'),
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList,
  );
}

const recap = () => screen.findByTestId('recapitulatif-du-geste');

beforeEach(() => {
  garde.reponse = null;
  garde.motifs = [];
});
afterEach(() => {
  vi.restoreAllMocks();
});

const ROUTES = [
  ['/super-admin/boosts', <Annonces key="a" />],
  ['/super-admin/boosts/agences', <AgencesDansLAnnuaire key="b" />],
  ['/super-admin/boosts/catalogue', <OffresEtPrix key="c" />],
  ['/super-admin/boosts/stats', <Mesure key="d" />],
] as const;

describe('Mise en avant — le niveau (AC1)', () => {
  it.each(ROUTES.flatMap(([chemin, composant]) => [['support', SUPPORT, chemin, composant] as const, ['viewer', VIEWER, chemin, composant] as const]))(
    '%s sur %s : « Réservé », aucun champ ni bouton d’offre, aucune lecture',
    async (_, gestes, chemin, composant) => {
      nav.chemin = chemin;
      rendre(<GardeDePageDeConsole>{composant}</GardeDePageDeConsole>, { compte: { utilisateur: { id: 1, roles: [] } }, gestes });
      expect(screen.getByText('Cette page est réservée aux super-administrateurs.')).toBeInTheDocument();
      expect(screen.queryByText(/Numéro du bien/)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Offrir/ })).not.toBeInTheDocument();
      await api.auRepos();
      expect(api.appels().filter((a) => /^\/api\/admin\/(boost|agency-spotlights)/.test(a.chemin))).toHaveLength(0);
    },
  );

  it('rendu hors garde sans le geste `super_admin` : ni « Offrir », ni « Annuler… », ni dialogue d’offre', async () => {
    monter(<Annonces />, '/super-admin/boosts', '', SUPPORT);
    await screen.findByTestId('mise-en-avant-table');
    expect(screen.queryByTestId('mise-en-avant-offrir')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Annuler…' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('offrir-recherche')).not.toBeInTheDocument();
  });

  it.each([
    ['@/app/(super-admin)/super-admin/boosts/page', '/super-admin/boosts', Annonces, 'Mise en avant · Console Takussan'],
    ['@/app/(super-admin)/super-admin/boosts/agences/page', '/super-admin/boosts/agences', AgencesDansLAnnuaire, 'Agences dans l’annuaire · Mise en avant · Console Takussan'],
    ['@/app/(super-admin)/super-admin/boosts/catalogue/page', '/super-admin/boosts/catalogue', OffresEtPrix, 'Offres et prix · Mise en avant · Console Takussan'],
    ['@/app/(super-admin)/super-admin/boosts/stats/page', '/super-admin/boosts/stats', Mesure, 'Mesure · Mise en avant · Console Takussan'],
  ] as const)('page serveur %s : la garde passe AVANT toute lecture, avec son motif', async (module, motif, Composant, titre) => {
    const pageServeur = (await import(/* @vite-ignore */ module)) as { default: () => Promise<{ type: unknown }>; generateMetadata: () => Promise<{ title: string }> };
    garde.reponse = <p>Réservé</p>;
    expect((await pageServeur.default()).type).toBe('p');
    expect(garde.motifs).toEqual([motif]);
    garde.reponse = null;
    expect((await pageServeur.default()).type).toBe(Composant);
    // Le double serveur de next-intl ne remplit pas `{onglet}` : le suffixe se juge ici, le nom de l'onglet par la sous-navigation.
    expect((await pageServeur.generateMetadata()).title).toMatch(titre.includes(' · Mise en avant') ? /^\{onglet\} · Mise en avant · Console Takussan$/ : /^Mise en avant · Console Takussan$/);
  });
});

describe('Mise en avant — les onglets et le vocabulaire (AC6)', () => {
  it.each(ROUTES)('%s : Annonces · Agences dans l’annuaire · Offres et prix · Mesure ; ni « Boosts », ni « Genre », ni « Espace »', async (chemin, composant) => {
    monter(composant, chemin);
    const onglets = await screen.findByTestId('sous-navigation');
    expect(within(onglets).getAllByRole('link').map((l) => l.textContent)).toEqual(['Annonces', 'Agences dans l’annuaire', 'Offres et prix', 'Mesure']);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Mise en avant');
    await api.auRepos();
    expect(document.body.textContent).not.toMatch(/Boosts?\b|Genre|Espace/);
    expect(screen.getByTestId('mise-en-avant-credits')).toHaveAttribute('href', '/super-admin/credits');
  });
});

describe('Mise en avant — Annonces', () => {
  it('chiffres lus sur `meta`, actives et en pause par défaut, reste en jours (AC3), payé en crédits ou « offerte »', async () => {
    monter(<Annonces />, '/super-admin/boosts');
    const villa = await screen.findByTestId('mise-en-avant-ligne-1');
    expect(screen.getByTestId('mise-en-avant-chiffre-actives')).toHaveTextContent('12');
    expect(screen.getByTestId('mise-en-avant-chiffre-en-pause')).toHaveTextContent('137');
    expect(screen.getByTestId('mise-en-avant-chiffre-credits')).toHaveTextContent('1 300');
    expect(api.appels('/api/admin/boosts').at(-1)!.requete.get('filter[status]')).toBe('live');

    expect(within(villa).getByText('6 j')).toBeInTheDocument();
    expect(within(villa).getByText('35 crédits')).toBeInTheDocument();
    expect(within(villa).getByText('Vedette 15 j')).toBeInTheDocument();
    const mermoz = screen.getByTestId('mise-en-avant-ligne-2');
    expect(within(mermoz).getByText('30 j')).toBeInTheDocument();
    expect(within(mermoz).getByText('offerte')).toBeInTheDocument();
    expect(within(screen.getByTestId('mise-en-avant-pause-2'))).toBeTruthy();
    expect(screen.getByTestId('mise-en-avant-pause-2')).toHaveTextContent('En pause');
    expect(screen.getByTestId('mise-en-avant-pause-2')).toHaveTextContent('le bien n’est plus publié');
    expect(within(screen.getByTestId('mise-en-avant-ligne-3')).getByText('Badge Urgent 7 j')).toBeInTheDocument();
  });

  it('la recherche et les filtres partent côté serveur', async () => {
    const user = userEvent.setup();
    monter(<Annonces />, '/super-admin/boosts', 'statut=ended&offre=badge');
    await screen.findByTestId('mise-en-avant-table');
    const derniere = () => api.appels('/api/admin/boosts').at(-1)!.requete;
    expect(derniere().get('filter[status]')).toBe('ended');
    expect(derniere().get('filter[kind]')).toBe('badge');
    await user.type(screen.getByTestId('mise-en-avant-recherche'), 'saly');
    await waitFor(() => expect(derniere().get('filter[search]')).toBe('saly'));
  });

  it('aucune annonce : l’état vide et son geste ; une panne : « momentanément indisponible »', async () => {
    api.sur('GET', '/api/admin/boosts', liste([]));
    monter(<Annonces />, '/super-admin/boosts');
    const vide = await screen.findByTestId('mise-en-avant-vide');
    expect(vide).toHaveTextContent('Aucune annonce mise en avant en ce moment.');
    expect(within(vide).getByRole('button', { name: 'Offrir une Vedette…' })).toBeInTheDocument();
  });

  it('une lecture en 500 : « momentanément indisponible », jamais « Aucune annonce »', async () => {
    api.refuser('GET', '/api/admin/boosts', 500, { message: 'Server Error' });
    monter(<Annonces />, '/super-admin/boosts');
    expect(await screen.findByTestId('lecture-indisponible')).toHaveTextContent('momentanément indisponible');
    expect(document.body.textContent).not.toMatch(/Aucune annonce/);
  });

  it('AC2 — Offrir une Vedette : sans bien choisi, l’envoi est inactif ; la carte nomme le bien, et le POST porte l’id DU RÉSULTAT', async () => {
    api
      .sur('GET', '/api/admin/search', ({ requete }) => {
        expect(requete.get('type')).toBe('property');
        return {
          data: [
            { type: 'property', id: 42, label: 'Villa F4 Saly Portudal', sublabel: 'PR-K3M8SA', agency: { id: 5, name: 'Keur Immo Mbour' }, city: 'Saly', status: 'available', url: null },
            { type: 'property', id: 43, label: 'Villa Saly Bambara', sublabel: 'PR-B7', agency: { id: 5, name: 'Keur Immo Mbour' }, city: 'Saly', status: 'available', url: null },
          ],
        };
      })
      .sur('GET', '/api/admin/credit-wallets/5', { data: { agency: { id: 5, name: 'Keur Immo Mbour', status: 'active' }, balance: 24, lots: [] }, movements: [], meta: { total: 0, current_page: 1, last_page: 1, per_page: 25 } })
      .sur('POST', '/api/admin/properties/42/offered-boost', { data: VILLA });
    const user = userEvent.setup();
    monter(<Annonces />, '/super-admin/boosts');
    await user.click(await screen.findByTestId('mise-en-avant-offrir'));
    const dialogue = await recap();
    const verbe = within(dialogue).getByTestId('recapitulatif-confirmer');
    expect(verbe).toBeDisabled();
    expect(dialogue).toHaveTextContent('une Vedette ne s’offre jamais à un numéro tapé');
    expect(within(dialogue).queryByRole('spinbutton')).not.toBeInTheDocument();

    await user.click(within(dialogue).getByRole('radio', { name: '15 jours' }));
    await user.type(within(dialogue).getByTestId('offrir-motif'), 'Geste commercial');
    expect(verbe).toBeDisabled();

    await user.type(within(dialogue).getByTestId('offrir-recherche'), 'villa saly');
    await user.click(await within(dialogue).findByTestId('offrir-resultat-42'));
    const carte = within(dialogue).getByTestId('offrir-carte');
    expect(carte).toHaveTextContent('Villa F4 Saly Portudal');
    expect(carte).toHaveTextContent('Keur Immo Mbour');
    expect(carte).toHaveTextContent('Saly');
    expect(await within(dialogue).findByText(/Solde de Keur Immo Mbour : 24 crédits/)).toBeInTheDocument();
    expect(verbe).toBeEnabled();
    expect(verbe).toHaveTextContent('Offrir 15 jours de Vedette à Villa F4 Saly Portudal');
    await user.click(verbe);
    await waitFor(() => expect(api.appels('/api/admin/properties/42/offered-boost')).toHaveLength(1));
    expect(api.appels('/api/admin/properties/42/offered-boost')[0].corps).toEqual({ product_id: 3, reason: 'Geste commercial' });
  });

  it('Annuler : le remboursement CHIFFRÉ, motif de 5 caractères, puis l’envoi ; le second facteur rejoue une fois', async () => {
    let n = 0;
    api
      .sur('POST', '/api/admin/boosts/1/cancel', () => {
        n += 1;
        if (n === 1) throw new ApiError(403, { code: 'two_factor_step_up_required', message: 'Second facteur requis.' });
        return { data: { ...VILLA, status: 'refunded' } };
      })
      .sur('POST', '/api/auth/two-factor/step-up', { data: { valid_until: '2026-12-03T10:10:00Z' } });
    const user = userEvent.setup();
    monter(<Annonces />, '/super-admin/boosts');
    await user.click(await screen.findByTestId('mise-en-avant-annuler-1'));
    const dialogue = await recap();
    expect(dialogue).toHaveTextContent('Annuler la Vedette de Villa F4 Saly Portudal ?');
    expect(within(dialogue).getByTestId('annuler-remboursement')).toHaveTextContent('6 jours sur 15 : 14 crédits rendus à Keur Immo Mbour.');
    const verbe = within(dialogue).getByRole('button', { name: 'Confirmer l’annulation' });
    expect(within(dialogue).getByRole('button', { name: 'Garder la Vedette' })).toBeInTheDocument();
    await user.click(within(dialogue).getByTestId('annuler-rembourser'));
    await user.type(within(dialogue).getByTestId('annuler-motif'), 'Bien');
    expect(verbe).toBeDisabled();
    await user.type(within(dialogue).getByTestId('annuler-motif'), ' loué');
    await user.click(verbe);
    await user.type(await screen.findByLabelText(/code/i), '123456');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(api.appels('/api/admin/boosts/1/cancel')).toHaveLength(2));
    expect(api.appels('/api/admin/boosts/1/cancel')[1].corps).toEqual({ refund: true, reason: 'Bien loué' });
  });

  it('AC7 — au téléphone : chiffres et lignes en lecture, aucun geste rendu', async () => {
    auTelephone();
    monter(<Annonces />, '/super-admin/boosts');
    const liste = await screen.findByTestId('mise-en-avant-telephone');
    expect(liste).toHaveTextContent('Villa F4 Saly Portudal');
    expect(liste).toHaveTextContent('Keur Immo Mbour · Vedette 15 j · reste 6 j');
    expect(screen.queryByRole('button', { name: /Offrir|Annuler/ })).not.toBeInTheDocument();
    expect(screen.queryByTestId('mise-en-avant-chiffre-credits')).not.toBeInTheDocument();
    expect(screen.getByText('Offrir, annuler et changer un prix se font depuis un ordinateur.')).toBeInTheDocument();
  });
});

describe('Mise en avant — Offres et prix (AC4)', () => {
  it('AC7 — au téléphone : pas de colonne « Actions » vide, et un seul défilement (celui de la table)', async () => {
    auTelephone();
    monter(<OffresEtPrix />, '/super-admin/boosts/catalogue');
    const table = await screen.findByTestId('offres-table');
    await screen.findByTestId('offre-2');
    expect(within(table).queryByRole('columnheader', { name: 'Actions' })).toBeNull();
    expect(within(table).getAllByRole('columnheader')).toHaveLength(6);
    expect(screen.queryByTestId('offre-prix-2')).toBeNull();
    // Un seul conteneur qui défile entre la page et la table : celui de `DataTable`.
    const defilants: HTMLElement[] = [];
    for (let n = within(table).getByRole('table').parentElement; n && n !== document.body; n = n.parentElement) {
      if (/\boverflow-x-auto\b/.test(n.className)) defilants.push(n);
    }
    expect(defilants).toHaveLength(1);
  });

  it('au bureau : la colonne des gestes est là (« Changer le prix »)', async () => {
    monter(<OffresEtPrix />, '/super-admin/boosts/catalogue');
    const table = await screen.findByTestId('offres-table');
    await screen.findByTestId('offre-prix-2');
    expect(within(table).getAllByRole('columnheader')).toHaveLength(7);
  });

  it('ventes et crédits du mois par offre, total en pied', async () => {
    monter(<OffresEtPrix />, '/super-admin/boosts/catalogue');
    const vedette7 = await screen.findByTestId('offre-2');
    expect(vedette7).toHaveTextContent('Vedette');
    expect(vedette7).toHaveTextContent('7 jours');
    expect(vedette7).toHaveTextContent('20 crédits');
    expect(vedette7).toHaveTextContent('360');
    expect(screen.getByTestId('offre-1')).toHaveTextContent('Instantanée');
    expect(screen.getByTestId('offres-total-ventes')).toHaveTextContent('84');
    expect(screen.getByTestId('offres-total-credits')).toHaveTextContent('1 240');
  });

  it('décocher « En vente » n’envoie le PATCH qu’après la confirmation qui nomme l’offre et l’effet', async () => {
    api.sur('PATCH', '/api/admin/boost-products/4', { data: { ...CATALOGUE[3], is_active: false } });
    const user = userEvent.setup();
    monter(<OffresEtPrix />, '/super-admin/boosts/catalogue');
    await user.click(await screen.findByTestId('offre-en-vente-4'));
    const dialogue = await recap();
    expect(dialogue).toHaveTextContent('Retirer Vedette 30 jours de la vente ?');
    expect(dialogue).toHaveTextContent('Les mises en avant en cours la gardent jusqu’à leur fin.');
    await api.auRepos();
    expect(api.appels('/api/admin/boost-products/4')).toHaveLength(0);
    await user.click(within(dialogue).getByRole('button', { name: 'Retirer de la vente' }));
    await waitFor(() => expect(api.appels('/api/admin/boost-products/4')).toHaveLength(1));
    expect(api.appels('/api/admin/boost-products/4')[0].corps).toEqual({ is_active: false });
  });

  it('changer un prix : avant → après pour toutes les agences, puis le PATCH du seul prix', async () => {
    api.sur('PATCH', '/api/admin/boost-products/3', { data: { ...CATALOGUE[2], price_credits: 40 } });
    const user = userEvent.setup();
    monter(<OffresEtPrix />, '/super-admin/boosts/catalogue');
    await user.click(await screen.findByTestId('offre-prix-3'));
    const dialogue = await recap();
    const verbe = within(dialogue).getByRole('button', { name: 'Changer le prix' });
    expect(verbe).toBeDisabled();
    await user.clear(within(dialogue).getByTestId('offre-nouveau-prix'));
    await user.type(within(dialogue).getByTestId('offre-nouveau-prix'), '40');
    expect(dialogue).toHaveTextContent('Le prix passe de 35 crédits à 40 crédits pour toutes les agences');
    await user.click(verbe);
    await waitFor(() => expect(api.appels('/api/admin/boost-products/3')).toHaveLength(1));
    expect(api.appels('/api/admin/boost-products/3')[0].corps).toEqual({ price_credits: 40 });
  });

  it('nouvelle offre : un badge porte sa variante et sa durée ; une remontée n’a pas de durée', async () => {
    api.sur('POST', '/api/admin/boost-products', { data: produit(9, 'bump', 0, 6, 0) });
    const user = userEvent.setup();
    monter(<OffresEtPrix />, '/super-admin/boosts/catalogue');
    await user.click(await screen.findByTestId('mise-en-avant-nouvelle-offre'));
    const dialogue = await recap();
    await user.click(within(dialogue).getByRole('radio', { name: 'Remontée' }));
    expect(within(dialogue).queryByTestId('nouvelle-offre-duree')).not.toBeInTheDocument();
    await user.type(within(dialogue).getByTestId('nouvelle-offre-prix'), '6');
    await user.click(within(dialogue).getByRole('button', { name: 'Créer l’offre' }));
    await waitFor(() => expect(api.appels('/api/admin/boost-products').filter((a) => a.methode === 'POST')).toHaveLength(1));
    expect(api.appels('/api/admin/boost-products').find((a) => a.methode === 'POST')!.corps).toEqual({ kind: 'bump', variant: null, duration_days: 0, price_credits: 6 });
  });
});

describe('Mise en avant — Mesure (AC5)', () => {
  it('dix jours dont trois avec données : les sept à zéro sont gardés et signalés (aujourd’hui ne l’est pas)', async () => {
    monter(<Mesure />, '/super-admin/boosts/stats');
    await screen.findByTestId('mesure-table');
    const aujourdhui = jourDeLApi();
    expect(screen.getByTestId('mesure-impressions')).toHaveTextContent('180');
    expect(screen.getByTestId('mesure-credits')).toHaveTextContent('1 340');
    expect(screen.getByTestId('mesure-credits')).toHaveTextContent('1 300 en annonces · 40 en annuaire');
    // La table garde ses dix lignes (douze au plus), zéros compris.
    expect(within(screen.getByTestId('mesure-table')).getAllByRole('row').filter((r) => r.getAttribute('data-testid')?.startsWith('mesure-jour-'))).toHaveLength(10);
    const zeros = [0, 2, 3, 5, 6, 7, 8].map((i) => decalerJour(aujourdhui, i - 9));
    for (const jour of zeros) expect(screen.getByTestId(`mesure-zero-${jour}`)).toHaveTextContent('aucune impression');
    expect(screen.queryByTestId(`mesure-zero-${aujourdhui}`)).not.toBeInTheDocument();
    expect(screen.getByTestId('mesure-jours-a-zero')).toHaveTextContent(/^7 jours sans impression/);
  });

  it('TCK-2525 — les places d’annuaire, même sans aucune impression', async () => {
    api.sur('GET', '/api/admin/boost-stats', { ...dixJours(), data: [], totals: { impressions: 0, clicks: 0, ctr: 0 } });
    monter(<Mesure />, '/super-admin/boosts/stats');
    const places = await screen.findByTestId('mesure-places');
    expect(places).toHaveTextContent('Achetées3');
    expect(places).toHaveTextContent('Offertes1');
    expect(places).toHaveTextContent('Crédits dépensés40');
  });

  it('les raccourcis de période partent côté serveur ; 30 jours par défaut', async () => {
    const user = userEvent.setup();
    monter(<Mesure />, '/super-admin/boosts/stats');
    await screen.findByTestId('mesure-table');
    const aujourdhui = jourDeLApi();
    expect(api.appels('/api/admin/boost-stats').at(-1)!.requete.get('from')).toBe(decalerJour(aujourdhui, -29));
    await user.click(screen.getByTestId('mesure-raccourci-7'));
    await waitFor(() => expect(api.appels('/api/admin/boost-stats').at(-1)!.requete.get('from')).toBe(decalerJour(aujourdhui, -6)));
  });

  it('P230.05 — « Au » va de « Du » à demain ; « Du » reste dans les 92 jours avant « Au »', () => {
    const b = bornesDeLaFenetre('2026-09-26', '2026-10-25', '2026-10-26');
    expect(b.au).toEqual({ min: '2026-09-26', max: '2026-10-26' });
    expect(b.du).toEqual({ min: '2026-07-25', max: '2026-10-25' });
    expect(bornesDeLaFenetre('2026-06-01', '2026-06-30', '2026-10-26').au.max).toBe('2026-09-01');
  });
});

describe('Mise en avant — Agences dans l’annuaire', () => {
  it('origine, période incluse, état, libération (TCK-2525) ; aucun « Retirer » sur une place libérée', async () => {
    monter(<AgencesDansLAnnuaire />, '/super-admin/boosts/agences');
    const thies = await screen.findByTestId('annuaire-place-9');
    expect(thies).toHaveTextContent('Achetée — 40 crédits par Abdou Karim Sy');
    expect(thies).toHaveTextContent('En cours');
    const dakar = screen.getByTestId('annuaire-place-10');
    expect(dakar).toHaveTextContent('Offerte par Mariama Diallo');
    expect(dakar).toHaveTextContent('Geste commercial après un incident de paiement');
    expect(dakar).toHaveTextContent('À venir');
    const liberee = screen.getByTestId('annuaire-place-11');
    expect(liberee).toHaveTextContent(/Libérée le .*, 57 crédits rendus/);
    expect(within(liberee).queryByRole('button', { name: 'Retirer…' })).not.toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Période (incluse)' })).toBeInTheDocument();
  });

  it('retirer une place achetée dit le prorata de l’API, puis la libère', async () => {
    api.sur('DELETE', '/api/admin/agency-spotlights/9', { data: { id: 9, deleted: false, cancelled: true } });
    const user = userEvent.setup();
    monter(<AgencesDansLAnnuaire />, '/super-admin/boosts/agences');
    await user.click(await screen.findByTestId('annuaire-retirer-9'));
    const dialogue = await recap();
    expect(dialogue).toHaveTextContent('Retirer la mise en avant de Thiès Properties ?');
    expect(dialogue).toHaveTextContent('28 crédits rendus à Thiès Properties');
    await user.click(within(dialogue).getByRole('button', { name: 'Retirer et rendre 28 crédits' }));
    await waitFor(() => expect(api.appels('/api/admin/agency-spotlights/9')).toHaveLength(1));
  });

  it('offrir une place : agence cherchée, tout l’annuaire, période inclusive convertie en fin exclue ; un chevauchement dit par l’API', async () => {
    let refus = true;
    api
      .sur('GET', '/api/admin/agencies', { data: [{ id: 6, name: 'Saint-Louis Habitat' }], meta: { total: 1, current_page: 1, last_page: 1, per_page: 10 } })
      .sur('GET', '/api/admin/credit-wallets/6', { data: { agency: { id: 6, name: 'Saint-Louis Habitat', status: 'active' }, balance: 24, lots: [] }, movements: [], meta: { total: 0, current_page: 1, last_page: 1, per_page: 25 } })
      .sur('POST', '/api/admin/agency-spotlights', () => {
        if (refus) {
          refus = false;
          throw new ApiError(422, { message: 'Une agence est déjà mise en avant sur cette période.', errors: { starts_at: ['Une agence est déjà mise en avant sur cette période.'] } });
        }
        return { data: THIES };
      });
    const user = userEvent.setup();
    monter(<AgencesDansLAnnuaire />, '/super-admin/boosts/agences', 'periode=current');
    await screen.findByTestId('annuaire-table');
    expect(api.appels('/api/admin/agency-spotlights').at(-1)!.requete.get('filter[when]')).toBe('current');
    await user.click(screen.getByTestId('annuaire-offrir'));
    const dialogue = await recap();
    await user.type(within(dialogue).getByTestId('offrir-place-recherche'), 'Saint');
    await user.click(await within(dialogue).findByRole('button', { name: 'Saint-Louis Habitat' }));
    expect(await within(dialogue).findByText('24 crédits')).toBeInTheDocument();
    await user.click(within(dialogue).getByRole('combobox'));
    await user.click(await screen.findByRole('option', { name: 'Tout l’annuaire' }));
    await user.type(within(dialogue).getByLabelText('Du'), '2026-12-10');
    await user.type(within(dialogue).getByLabelText('Au (inclus)'), '2026-12-16');
    const verbe = within(dialogue).getByTestId('recapitulatif-confirmer');
    expect(verbe).toBeDisabled();
    await user.type(within(dialogue).getByTestId('offrir-place-motif'), 'Lancement de l’agence');
    expect(dialogue).toHaveTextContent('Saint-Louis Habitat apparaîtra en tête de tout l’annuaire');
    await user.click(verbe);
    // Le refus de l'API se lit tel qu'elle le dit, dans le dialogue, qui reste ouvert.
    expect(await within(dialogue).findByRole('alert')).toHaveTextContent('déjà mise en avant');
    const envoi = () => api.appels('/api/admin/agency-spotlights').filter((a) => a.methode === 'POST');
    expect(envoi()[0].corps).toEqual({ agency_id: 6, geo_city_id: null, starts_at: '2026-12-10T00:00:00Z', ends_at: '2026-12-17T00:00:00Z', note: 'Lancement de l’agence' });
    await user.click(verbe);
    await waitFor(() => expect(envoi()).toHaveLength(2));
  });
});
