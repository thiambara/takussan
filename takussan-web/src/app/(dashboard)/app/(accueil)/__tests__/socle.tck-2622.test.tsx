import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';

/**
 * TCK-2622 — le socle de l'accueil, rendu avec ses VRAIS composants (« Ce mois », en-tête, salut) :
 *
 *  - AC2 : « Impayés » est un lien vers la liste des impayés et porte ses deux unités ;
 *  - chaque chiffre de « Ce mois » est un lien ;
 *  - AC4 : un client avec une fiche mais sans bail (vue `tenant` de `/dashboard/me`) n'a aucun lien
 *    vers `/app/leases` ni `/app/payments` — c'était le cas des raccourcis (`isCustomerOnly`) ;
 *  - un bloc en échec n'éteint pas les autres : `/dashboard/me` en panne, le salut et les bandeaux
 *    rendent, « Ce mois » dit son erreur et propose « Réessayer » ;
 *  - plus de « Raccourcis », plus de « Vue d'ensemble de votre activité ».
 */
const { ETAT, rafraichir } = vi.hoisted(() => ({
  ETAT: {
    user: { id: 1, roles: ['agency_admin'] as string[], agency_id: 7 as number | null, first_name: 'Awa' },
    agence: { ok: true, data: { id: 7, kind: 'standard', logo_url: 'x.png' } } as unknown,
    lecture: null as unknown,
    // TCK-2854 — une lecture de `/dashboard/me` retardée : la promesse que le test résout à la main.
    retard: null as Promise<void> | null,
    kpis: [] as unknown[],
    // TCK-2853 — les biens de la recherche publique que l'invitation à chercher montre.
    biensPublics: [] as unknown[],
  },
  rafraichir: vi.fn(),
}));

vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: rafraichir }), usePathname: () => '/app' }));
vi.mock('@/app/actions/auth', () => ({ getMeAction: async () => ETAT.user }));
vi.mock('@/app/actions/admin-agency', () => ({ fetchAgencyAction: async () => ETAT.agence }));
vi.mock('@/lib/session', () => ({ getActiveProfileId: async () => null }));
vi.mock('@/lib/queries/kpis', () => ({ fetchKpisActifs: async () => ETAT.kpis }));
vi.mock('@/lib/queries/dashboard-me', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/queries/dashboard-me')>()),
  fetchDashboardMe: async () => {
    if (ETAT.retard) await ETAT.retard;
    if (ETAT.lecture instanceof Error) throw ETAT.lecture;
    return ETAT.lecture;
  },
}));
vi.mock('@/components/accueil/BandeauMiseEnService', () => ({ BandeauMiseEnService: () => <div data-testid="mise-en-service" /> }));
vi.mock('@/components/agency/BrandingBanner', () => ({ BrandingBanner: () => null }));
vi.mock('@/components/wizard/WizardDraftsBanner', () => ({ WizardDraftsBanner: () => <div data-testid="brouillons" /> }));
vi.mock('@/components/tenant/TenantOnboardingChecklistWidget', () => ({ TenantOnboardingChecklistWidget: () => <div data-testid="bandeau-check-list" /> }));
vi.mock('@/components/dashboard/DashboardEmpty', () => ({ DashboardEmpty: () => <div data-testid="etat-vide" /> }));
vi.mock('@/components/journee/MaJournee', () => ({ MaJournee: () => <div data-testid="ma-journee" /> }));

// TCK-2624 — les blocs de l'admin (client, react-query) sont éprouvés par leurs propres tests.
vi.mock('@/components/accueil/admin/AFaireAdmin', () => ({ AFaireAdmin: () => <div data-testid="a-faire-admin" /> }));
vi.mock('@/components/accueil/admin/PlaceDeLEquipe', () => ({ PlaceDeLEquipe: ({ place }: { place: string }) => (place === 'colonne' ? <div data-testid="equipe-du-jour" /> : null) }));
vi.mock('@/components/accueil/admin/ResumeDuJour', () => ({ ResumeDuJour: ({ jour }: { jour: string }) => jour }));
vi.mock('@/components/accueil/bailleur/AFaireBailleur', () => ({
  // TCK-2869 — plus de `confirmeLesVisites` : la capacité vient de chaque visite (`can_confirm`).
  AFaireBailleur: ({ hote }: { hote: unknown }) => (
    <div data-testid="a-faire-bailleur" data-hote={JSON.stringify(hote)} />
  ),
}));
vi.mock('@/components/accueil/bailleur/EnCoursSurVosBiens', () => ({ EnCoursSurVosBiens: () => <div data-testid="en-cours" /> }));
// TCK-2850 — « Démarrer » et la place des loyers lisent react-query : éprouvés par `accueil-bailleur.tck-2850`.
// La page les CHOISIT ; la carte de gauche reste la vraie (« Loyers de novembre »), la droite ne se rend pas.
vi.mock('@/components/accueil/bailleur/DemarrerDuBailleur', () => ({
  DemarrerDuBailleur: ({ large }: { large?: boolean }) => <div data-testid={large ? 'demarrer-bureau' : 'demarrer-telephone'} />,
}));
vi.mock('@/components/accueil/bailleur/PlaceDesLoyers', async () => {
  const { LoyersDuMois } = await import('@/components/accueil/bailleur/LoyersDuMois');
  return {
    PlaceDesLoyers: ({ place, ...props }: { place: string } & React.ComponentProps<typeof LoyersDuMois>) =>
      place === 'blocs' ? <LoyersDuMois {...props} /> : <div data-testid="loyers-a-droite" />,
  };
});
vi.mock('@/components/accueil/bailleur/ResumeDuBailleur', () => ({ ResumeDuBailleur: ({ jour }: { jour: string }) => jour }));
// TCK-2625 — les blocs du locataire, du client et du prestataire, doublés : la page les CHOISIT.
vi.mock('@/components/accueil/locataire/CarteDuLoyer', () => ({ CarteDuLoyer: () => <div data-testid="carte-du-loyer" /> }));
vi.mock('@/components/accueil/locataire/LoyerDuLocataireAussi', () => ({ LoyerDuLocataireAussi: () => <div data-testid="loyer-du-locataire-aussi" /> }));
vi.mock('@/components/accueil/locataire/MonLogement', () => ({ MonLogement: ({ className }: { className?: string }) => <div data-testid="mon-logement" className={className} /> }));
// TCK-2852 — les blocs du bureau et « À finir », éprouvés par leurs propres tests (`accueil-locataire.tck-2852`).
vi.mock('@/components/accueil/locataire/DerniersPaiements', () => ({ DerniersPaiements: ({ className }: { className?: string }) => <div data-testid="derniers-paiements" className={className} /> }));
vi.mock('@/components/accueil/locataire/CarteDuLogement', () => ({ CarteDuLogement: ({ className }: { className?: string }) => <div data-testid="carte-du-logement" className={className} /> }));
vi.mock('@/components/accueil/locataire/InterventionsEnCours', () => ({ InterventionsEnCours: ({ className }: { className?: string }) => <div data-testid="interventions-en-cours" className={className} /> }));
vi.mock('@/components/accueil/locataire/EntreeDansLesLieux', () => ({
  EntreeDansLesLieux: ({ forme, className }: { forme: string; className?: string }) => <div data-testid={`entree-${forme}`} className={className} />,
}));
vi.mock('@/components/accueil/locataire/EcheancesDes30Jours', () => ({ EcheancesDes30Jours: () => <div data-testid="echeances-30-jours" /> }));
vi.mock('@/components/accueil/locataire/ResumeDuLocataire', () => ({ ResumeDuLocataire: ({ jour }: { jour: string }) => jour }));
vi.mock('@/components/accueil/client/VosVisites', () => ({ VosVisites: ({ visites }: { visites: unknown[] }) => <div data-testid="vos-visites" data-n={visites.length} /> }));
vi.mock('@/components/accueil/client/VosRecherches', () => ({ VosRecherches: () => <div data-testid="vos-recherches" /> }));
vi.mock('@/components/accueil/client/FavorisQuiBougent', () => ({ FavorisQuiBougent: ({ bureau, className }: { bureau?: boolean; className?: string }) => (
    <div data-testid={bureau ? 'favoris-qui-bougent-bureau' : 'favoris-qui-bougent'} className={className} />
  ),
}));
// TCK-2853 — la rangée de réponse et le filtre « sans recherche » lisent react-query : doublés.
vi.mock('@/components/accueil/client/ReponseRecue', () => ({ ReponseRecue: ({ className }: { className?: string }) => <div data-testid="reponse-recue" className={className} /> }));
vi.mock('@/components/accueil/client/ChercherEtPublier', async (orig) => ({
  ...(await orig<typeof import('@/components/accueil/client/ChercherEtPublier')>()),
  SiAucuneRecherche: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@/components/accueil/prestataire/AccueilDuPrestataire', () => ({
  JourneeDuPrestataire: () => <div data-testid="journee-du-prestataire" />,
  AChiffrer: () => <div data-testid="a-chiffrer" />,
  ResumeDuPrestataire: ({ jour }: { jour: string }) => jour,
}));
vi.mock('@/lib/queries/public-search', () => ({ rechercherBiensPublics: async () => ({ data: ETAT.biensPublics }) }));
vi.mock('@/lib/access/tableau-du-bailleur', () => ({ vueBailleurOuverte: async () => true }));
vi.mock('@/lib/queries/dashboard', () => ({ fetchOwnerDashboard: async () => ({ data: { bookings: { pending: 2 }, reviews: { unanswered: 1 } } }) }));

import DashboardPage, { generateMetadata } from '../page';

const ADMIN = {
  data: {
    role: 'agency_admin',
    metrics: { properties_total: 82, properties_rented: 60, leases_active: 92, revenue_month: 95_200_000, overdue_count: 16, overdue_amount: 33_715_000, occupancy_rate_percent: 73, occupancy_occupied_count: 65, occupancy_eligible_count: 89 },
    sections: [],
  },
};

/** TCK-2854 — `act` asynchrone : « Ce mois » de l'admin se lit en flux (`use` sous `Suspense`). */
async function monter() {
  const page = await DashboardPage();
  let rendu!: ReturnType<typeof render>;
  await act(async () => {
    rendu = render(withIntl(page));
  });
  await act(async () => {
    await vi.dynamicImportSettled();
  });
  return rendu;
}

/** Les deux rendus de « Ce mois » : les puces du téléphone et les tuiles du bureau. */
function chiffres() {
  return Array.from(document.querySelectorAll<HTMLAnchorElement>('[data-slot="ce-mois"] [data-chiffre]'));
}

beforeEach(() => {
  ETAT.user = { id: 1, roles: ['agency_admin'], agency_id: 7, first_name: 'Awa' };
  ETAT.agence = { ok: true, data: { id: 7, kind: 'standard', logo_url: 'x.png' } };
  ETAT.lecture = ADMIN;
  ETAT.kpis = [];
  ETAT.retard = null;
  ETAT.biensPublics = [];
  rafraichir.mockReset();
});

describe('TCK-2622 — « Ce mois »', () => {
  it('chaque chiffre est un lien (téléphone et bureau) ; AC2 — « Impayés » mène aux impayés, avec « échéances » et « F »', async () => {
    await monter();

    const liens = chiffres();
    expect(liens).toHaveLength(8);
    for (const a of liens) {
      expect(a.tagName).toBe('A');
      expect(a.getAttribute('href')).toMatch(/^\/app\//);
    }
    const impayes = liens.filter((a) => a.dataset.chiffre === 'impayes');
    expect(impayes).toHaveLength(2);
    for (const a of impayes) {
      expect(a).toHaveAttribute('href', '/app/agency/finances?tab=impayes');
      expect(a.textContent).toMatch(/16 échéances/);
      expect(a.textContent).toMatch(/33,7\sM\sF/);
    }
  });

  it('les KPI personnalisés de l’agence prennent la place des chiffres par défaut, avec leur libellé', async () => {
    ETAT.lecture = { data: { ...ADMIN.data, metrics: { ...ADMIN.data.metrics, customers_count: 120 } } };
    ETAT.kpis = [{ metric: 'customers_count', label: 'Clients suivis', format: 'number' }];
    await monter();

    const tuile = chiffres().find((a) => a.closest('.max-md\\:hidden'))!;
    expect(tuile).toHaveAttribute('href', '/app/customers');
    expect(tuile).toHaveTextContent('Clients suivis');
  });
});

describe('TCK-2854 — « Ce mois » de l’admin, lu en flux', () => {
  it('AC2 — lecture retardée : un squelette `aria-busy` tient la place de « Ce mois » pendant que « À faire » est rendu, puis les chiffres', async () => {
    let liberer!: () => void;
    ETAT.retard = new Promise<void>((r) => {
      liberer = r;
    });
    const { container } = await monter();

    // La page n'a pas attendu `/dashboard/me` : « À faire » et l'équipe sont là, « Ce mois » est un squelette.
    expect(screen.getByTestId('a-faire-admin')).toBeInTheDocument();
    expect(screen.getByTestId('equipe-du-jour')).toBeInTheDocument();
    const squelette = container.querySelector('[data-slot="ce-mois-chargement"]');
    expect(squelette).not.toBeNull();
    expect(squelette).toHaveAttribute('aria-busy', 'true');
    expect(squelette!.querySelector('[data-slot="squelette-des-chiffres"]')).not.toBeNull();
    expect(chiffres()).toHaveLength(0);
    // À la place de « Ce mois » : la cellule de la colonne de droite, avant l'équipe.
    expect(squelette!.compareDocumentPosition(screen.getByTestId('equipe-du-jour')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await act(async () => {
      liberer();
    });
    expect(container.querySelector('[data-slot="ce-mois-chargement"]')).toBeNull();
    expect(chiffres()).toHaveLength(8);
  });

  it('lecture en échec : « Ce mois » garde son erreur et « Réessayer »', async () => {
    ETAT.lecture = new Error('500');
    const { container } = await monter();

    expect(container.querySelector('[data-slot="ce-mois-chargement"]')).toBeNull();
    const erreur = container.querySelector('[data-slot="ce-mois"] [role="alert"]');
    expect(erreur).toHaveTextContent('Impossible de charger les chiffres du mois.');
    expect(screen.getByTestId('a-faire-admin')).toBeInTheDocument();
  });
});

describe('TCK-2622 — AC4 : le client sans bail', () => {
  it('vue `tenant` avec une fiche, sans bail : aucun lien vers /app/leases ni /app/payments', async () => {
    ETAT.user = { id: 9, roles: ['customer'], agency_id: null, first_name: 'Fatou' };
    ETAT.lecture = { data: { role: 'tenant', metrics: { has_customer_profile: true, leases_active: 0, overdue_amount: 0, recent_documents: [] }, sections: [] } };
    const { container } = await monter();

    const hrefs = Array.from(container.querySelectorAll('a')).map((a) => a.getAttribute('href') ?? '');
    expect(hrefs.filter((h) => h.startsWith('/app/leases') || h.startsWith('/app/payments'))).toEqual([]);
    expect(container.querySelector('[data-slot="ce-mois"]')).toBeNull();
  });

  // TCK-2625 — le locataire n'a plus de « Ce mois » : ses chiffres (`overdue_amount`) contredisaient la carte
  // du loyer (« En retard 0 F » à côté de « 338 250 F à régler »). Son bail se rejoint par le menu (« Mon bail »).
  it('le locataire n’a pas de « Ce mois » : la carte du loyer porte seule le montant', async () => {
    ETAT.user = { id: 9, roles: ['customer', 'tenant'], agency_id: null, first_name: 'Ousmane' };
    ETAT.lecture = { data: { role: 'tenant', metrics: { has_customer_profile: true, leases_active: 1, overdue_amount: 50000, recent_documents: [] }, sections: [] } };
    const { container } = await monter();

    expect(screen.getByTestId('carte-du-loyer')).toBeInTheDocument();
    expect(container.querySelector('[data-slot="ce-mois"]')).toBeNull();
    expect(chiffres()).toHaveLength(0);
    // Pas de cellule vide à la place de « Ce mois » : la colonne commence à la hauteur de la carte.
    expect(container.querySelector('[class~="max-xl:order-last"]')).toBeNull();
  });
});

describe('TCK-2622 — un bloc en échec n’éteint pas les autres', () => {
  it('`/dashboard/me` en panne : le salut, la mise en service et les brouillons rendent ; « Ce mois » dit son erreur', async () => {
    ETAT.lecture = new Error('500');
    await monter();

    expect(screen.getAllByRole('heading', { level: 1 })[0]).toHaveTextContent('Bonjour');
    expect(screen.getAllByTestId('mise-en-service').length).toBeGreaterThan(0);
    expect(screen.getByTestId('brouillons')).toBeInTheDocument();
    const [erreur] = screen.getAllByRole('alert');
    expect(erreur).toHaveTextContent('Impossible de charger les chiffres du mois.');
    fireEvent.click(within(erreur!).getByRole('button', { name: /Réessayer/ }));
    expect(rafraichir).toHaveBeenCalledTimes(1);
  });

  it('l’agent, `/dashboard/me` en panne : sa journée quand même (le persona décide)', async () => {
    ETAT.user = { id: 3, roles: ['agent', 'customer'], agency_id: 7, first_name: 'Sokhna' };
    ETAT.lecture = new Error('500');
    await monter();

    expect(screen.getByTestId('ma-journee')).toBeInTheDocument();
  });
});

describe('TCK-2622 — le socle', () => {
  it('le salut au prénom et la date du jour en toutes lettres ; plus de « Raccourcis » ni de « Vue d’ensemble »', async () => {
    const { container } = await monter();

    const [h1] = screen.getAllByRole('heading', { level: 1 });
    expect(h1).toHaveTextContent('Bonjour');
    // « Mardi 10 novembre » : un jour de la semaine, un quantième, un mois, au calendrier de Dakar.
    expect(h1!.nextElementSibling?.textContent).toMatch(/^(Lundi|Mardi|Mercredi|Jeudi|Vendredi|Samedi|Dimanche) \d{1,2} \p{L}+$/u);
    expect(container.textContent).not.toMatch(/Raccourcis|Vue d'ensemble de votre activité/);
  });

  it('ADR-0144 § 4 — le super-admin sans profil d’agence a l’accueil du client, ni état vide ni « Ce mois »', async () => {
    ETAT.user = { id: 5, roles: ['super_admin', 'customer'], agency_id: null, first_name: 'Astou' };
    ETAT.lecture = { data: { role: 'tenant', metrics: { has_customer_profile: false }, sections: [] } };
    const { container } = await monter();

    expect(container.querySelector('[data-slot="chercher-un-bien"]')).not.toBeNull();
    expect(screen.queryByTestId('etat-vide')).toBeNull();
    expect(container.querySelector('[data-slot="ce-mois"]')).toBeNull();
  });
});

describe('TCK-2622 — le titre du document', () => {
  it('« Accueil » ; « Aujourd’hui » chez l’agent', async () => {
    expect((await generateMetadata()).title).toBe('Accueil');
    ETAT.user = { id: 3, roles: ['agent', 'customer'], agency_id: 7, first_name: 'Sokhna' };
    expect((await generateMetadata()).title).toBe('Aujourd’hui');
  });
});

describe('TCK-2624 — les blocs de l’admin d’agence', () => {
  it('l’admin d’une agence standard : « À faire maintenant » à gauche, « Équipe aujourd’hui » dans la colonne, « Ce mois » en tuiles de colonne', async () => {
    await monter();

    expect(screen.getByTestId('a-faire-admin')).toBeInTheDocument();
    expect(screen.getByTestId('equipe-du-jour')).toBeInTheDocument();
    // Avec une colonne de droite, les tuiles ne s'étalent plus sur quatre colonnes au large.
    expect(document.querySelector('[data-slot="ce-mois"] ul.grid')?.className).not.toMatch(/xl:grid-cols-4/);
  });

  it('ni l’hôte (agence individuelle), ni le bailleur, ni le client : pas les blocs de l’admin', async () => {
    ETAT.agence = { ok: true, data: { id: 7, kind: 'individual', logo_url: 'x.png' } };
    await monter();
    expect(screen.queryByTestId('a-faire-admin')).toBeNull();

    ETAT.user = { id: 4, roles: ['owner'], agency_id: null, first_name: 'Mouhamed' };
    ETAT.lecture = { data: { role: 'owner', metrics: {}, sections: [] } };
    await monter();
    expect(screen.queryByTestId('a-faire-admin')).toBeNull();
    expect(screen.queryByTestId('equipe-du-jour')).toBeNull();
  });
});

describe('TCK-2624 (lot 2) — les blocs du bailleur et de l’hôte', () => {
  it('AC4 — le bailleur : « Loyers de novembre : 8 reçus sur 14 » lu depuis `rent_month`, « À faire », « En cours » dans la colonne', async () => {
    ETAT.user = { id: 4, roles: ['owner'], agency_id: null, first_name: 'Mouhamed' };
    ETAT.lecture = { data: { role: 'owner', metrics: { rent_month: { received_count: 8, expected_count: 14, received_amount: 11_400_000 } }, sections: [] } };
    await monter();
    expect(screen.getByRole('region', { name: /^Loyers de / }).textContent).toContain('8 reçus sur 14');
    expect(screen.getByTestId('a-faire-bailleur').dataset.hote).toBe('null');
    expect(screen.getByTestId('en-cours')).toBeInTheDocument();
    expect(screen.queryByTestId('a-faire-admin')).toBeNull();
  });

  it('TCK-2850 — le bailleur : « Démarrer » au téléphone et au bureau, « Loyers du mois » posé aux deux places', async () => {
    ETAT.user = { id: 4, roles: ['owner'], agency_id: null, first_name: 'Mouhamed' };
    ETAT.lecture = { data: { role: 'owner', metrics: { rent_month: { received_count: 8, expected_count: 14, received_amount: 11_400_000 } }, sections: [] } };
    await monter();
    expect(screen.getByTestId('demarrer-telephone').closest('.md\\:hidden')).not.toBeNull();
    expect(screen.getByTestId('demarrer-bureau').closest('.max-md\\:hidden')).not.toBeNull();
    // e6 : la place de droite est montée (elle ne rend que si rien n'attend) ; e2 : celle de gauche.
    expect(screen.getByTestId('loyers-a-droite')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /^Loyers de / })).toBeInTheDocument();
  });

  it('TCK-2850 — l’hôte n’a pas « Démarrer » du bailleur (il a la mise en service de son agence)', async () => {
    ETAT.agence = { ok: true, data: { id: 7, kind: 'individual', logo_url: 'x.png' } };
    await monter();
    expect(screen.queryByTestId('demarrer-telephone')).toBeNull();
    expect(screen.queryByTestId('demarrer-bureau')).toBeNull();
    // Deux gardes : la page ne le donne qu'au persona `bailleur`, et le socle fait primer la mise en service.
    expect(screen.getAllByTestId('mise-en-service').length).toBeGreaterThan(0);
  });

  it('l’hôte (admin d’une agence individuelle) garde réservations et avis de la Vue bailleur', async () => {
    ETAT.agence = { ok: true, data: { id: 7, kind: 'individual', logo_url: 'x.png' } };
    await monter();
    const bloc = screen.getByTestId('a-faire-bailleur');
    expect(JSON.parse(bloc.dataset.hote!)).toEqual({ reservations: { etat: 'pret', total: 2 }, avis: { etat: 'pret', total: 1 } });
    // Sans `rent_month` (vue `agency_admin`), aucune carte de loyers n'est inventée.
    expect(screen.queryByRole('region', { name: /^Loyers d/ })).toBeNull();
  });
});

describe('TCK-2625 — les blocs du locataire, du client et du prestataire', () => {
  const SITUATION = {
    has_customer_profile: true,
    leases_active: 1,
    overdue_amount: 0,
    maintenance_open: 2,
    bookings_pending: 1,
    visits_upcoming: [{ id: 11, scheduled_at: '2026-11-12T10:00:00Z', status: 'confirmed', property: { id: 3, title: 'Studio Mermoz' } }],
    recent_documents: [{ id: 8, name: 'Bail signé.pdf', type: 'lease', created_at: '2026-11-01T10:00:00Z' }],
  };

  it('AC4 — le locataire : la carte « Loyer » en tête, « Mon logement », et ce que « Ma situation » montrait', async () => {
    ETAT.user = { id: 9, roles: ['customer', 'tenant'], agency_id: null, first_name: 'Ousmane' };
    ETAT.lecture = { data: { role: 'tenant', metrics: SITUATION, sections: [] } };
    await monter();

    expect(screen.getByTestId('carte-du-loyer')).toBeInTheDocument();
    expect(screen.getByTestId('mon-logement')).toBeInTheDocument();
    // Les échéances lisent les dus (décision 6), éprouvées par `EcheancesDes30Jours.tck-2625.test.tsx`.
    expect(screen.getByTestId('echeances-30-jours')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Documents récents' })).toBeInTheDocument();
    expect(screen.getByText('Bail signé.pdf')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Ce qui m\'attend' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Réservations en attente/ }).getAttribute('href')).toBe('/app/bookings');
    expect(screen.queryByTestId('etat-vide')).toBeNull();
    // TCK-2852 — l'ordre du document (celui du téléphone) : la carte, « Mon logement », « À finir », puis
    // les blocs du produit (échéances, ce qui m'attend, documents) — jamais avant ceux de la maquette.
    const ordre = [
      screen.getByTestId('carte-du-loyer'),
      screen.getByTestId('mon-logement'),
      screen.getByTestId('entree-telephone'),
      screen.getByTestId('carte-du-logement'),
      screen.getByTestId('interventions-en-cours'),
      screen.getByTestId('echeances-30-jours'),
      screen.getByRole('heading', { name: 'Ce qui m\'attend' }),
      screen.getByRole('heading', { name: 'Documents récents' }),
    ];
    for (let i = 1; i < ordre.length; i++) {
      expect(ordre[i - 1].compareDocumentPosition(ordre[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    // Au bureau, à gauche : la carte du loyer, « Derniers paiements », « Votre entrée dans les lieux » ; à
    // droite : la carte du logement et « Interventions en cours ».
    const gauche = screen.getByTestId('carte-du-loyer').closest('[class*="xl:row-span-2"]');
    expect(gauche).not.toBeNull();
    for (const id of ['derniers-paiements', 'entree-bureau']) {
      expect(screen.getByTestId(id).closest('[class*="xl:row-span-2"]')).toBe(gauche);
      expect(screen.getByTestId(id).className).toContain('max-md:hidden');
    }
    for (const id of ['mon-logement', 'entree-telephone', 'carte-du-logement', 'interventions-en-cours']) {
      expect(screen.getByTestId(id).closest('[class*="xl:row-span-2"]')).toBeNull();
    }
    // Chaque forme à sa largeur : le téléphone sous `md`, le bureau dès `md`.
    expect(screen.getByTestId('mon-logement').className).toContain('md:hidden');
    expect(screen.getByTestId('entree-telephone').className).toContain('md:hidden');
    expect(screen.getByTestId('carte-du-logement').className).toContain('max-md:hidden');
    expect(screen.getByTestId('interventions-en-cours').className).toContain('max-md:hidden');
    // AC1 — plus de bandeau de check-list en tête pour le locataire.
    expect(screen.queryByTestId('bandeau-check-list')).toBeNull();
  });

  it('TCK-2852 — un bailleur qui loue aussi un logement garde la check-list en bandeau (`isTenant`, pas le persona)', async () => {
    ETAT.user = { id: 9, roles: ['customer', 'owner', 'tenant'], agency_id: null, first_name: 'Ousmane' };
    ETAT.lecture = { data: { role: 'owner', metrics: {}, sections: [] } };
    await monter();

    expect(screen.getByTestId('bandeau-check-list')).toBeInTheDocument();
    // P376.02 (TCK-4076) — et son loyer dû.
    expect(screen.getByTestId('loyer-du-locataire-aussi')).toBeInTheDocument();
    expect(screen.queryByTestId('entree-telephone')).toBeNull();
  });

  it('le locataire, `/dashboard/me` en panne : la carte, « Mon logement » et les échéances rendent ; « Ce qui m’attend » dit son erreur', async () => {
    ETAT.user = { id: 9, roles: ['customer', 'tenant'], agency_id: null, first_name: 'Ousmane' };
    ETAT.lecture = new Error('500');
    await monter();

    expect(screen.getByTestId('carte-du-loyer')).toBeInTheDocument();
    expect(screen.getByTestId('mon-logement')).toBeInTheDocument();
    // Les échéances lisent les dus, pas `/dashboard/me`.
    expect(screen.getByTestId('echeances-30-jours')).toBeInTheDocument();
    const [erreur] = screen.getAllByRole('alert');
    expect(erreur).toHaveTextContent('Impossible de charger ce qui vous attend.');
    fireEvent.click(within(erreur!).getByRole('button', { name: /Réessayer/ }));
    expect(rafraichir).toHaveBeenCalledTimes(1);
  });

  it('TCK-2850 — ni le client ni le locataire n’ont « Démarrer » du bailleur', async () => {
    ETAT.user = { id: 9, roles: ['customer'], agency_id: null, first_name: 'Fatou' };
    ETAT.lecture = { data: { role: 'tenant', metrics: { ...SITUATION, leases_active: 0 }, sections: [] } };
    const { unmount } = await monter();
    expect(screen.queryByTestId('demarrer-telephone')).toBeNull();
    expect(screen.queryByTestId('demarrer-bureau')).toBeNull();
    unmount();
    ETAT.user = { id: 9, roles: ['tenant'], agency_id: null, first_name: 'Fatou' };
    ETAT.lecture = { data: { role: 'tenant', metrics: SITUATION, sections: [] } };
    await monter();
    expect(screen.queryByTestId('demarrer-telephone')).toBeNull();
    expect(screen.queryByTestId('demarrer-bureau')).toBeNull();
  });

  it('le client : ses visites, ses recherches et l’invitation à chercher, sans carte du loyer ni état vide', async () => {
    ETAT.user = { id: 9, roles: ['customer'], agency_id: null, first_name: 'Fatou' };
    ETAT.lecture = { data: { role: 'tenant', metrics: { ...SITUATION, leases_active: 0 }, sections: [] } };
    const { container } = await monter();

    expect(screen.getByTestId('vos-visites').getAttribute('data-n')).toBe('1');
    expect(screen.getByTestId('vos-recherches')).toBeInTheDocument();
    // Les favoris qui bougent, entre les visites et les recherches (l'ordre de la maquette au téléphone).
    const favoris = screen.getByTestId('favoris-qui-bougent');
    expect(screen.getByTestId('vos-visites').compareDocumentPosition(favoris) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(favoris.compareDocumentPosition(screen.getByTestId('vos-recherches')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // TCK-2853 — sans bien à montrer (la recherche doublée n'en rend aucun), l'invitation se tait :
    // « Chercher un bien » porte l'invitation à chercher.
    expect(container.querySelector('[data-slot="invitation-a-rechercher"]')).toBeNull();
    expect(container.querySelector('[data-slot="chercher-un-bien"]')).not.toBeNull();
    expect(screen.queryByTestId('carte-du-loyer')).toBeNull();
    expect(screen.queryByTestId('etat-vide')).toBeNull();
  });

  it('TCK-2853 — le client (maquette e5) : « Chercher un bien » au téléphone ET dans la tête du bureau, « Vous avez un bien à louer ? », la réponse au bureau, les favoris à droite au bureau', async () => {
    ETAT.user = { id: 9, roles: ['customer'], agency_id: null, first_name: 'Fatou', preferences: { city: 'Dakar', search_intent: 'rent' } } as typeof ETAT.user;
    ETAT.biensPublics = [{ id: 1, slug: 'studio-plateau', title: 'Studio Plateau', price: 150_000, currency: 'XOF' }];
    ETAT.lecture = { data: { role: 'tenant', metrics: { ...SITUATION, leases_active: 0 }, sections: [] } };
    const { container } = await monter();

    const chercher = [...container.querySelectorAll<HTMLAnchorElement>('[data-slot="chercher-un-bien"]')];
    expect(chercher).toHaveLength(2);
    for (const a of chercher) expect(a).toHaveAttribute('href', '/fr/properties?contract_type=rent&city=Dakar');
    // Au téléphone, sous « Vos recherches », pleine largeur ; au bureau, dans la tête de page.
    const telephone = chercher.find((a) => a.closest('.md\\:hidden'));
    const bureau = chercher.find((a) => a.closest('header'));
    expect(telephone).toBeDefined();
    expect(screen.getByTestId('vos-recherches').compareDocumentPosition(telephone!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(bureau).toBeDefined();
    expect(bureau!.closest('.md\\:hidden')).toBeNull();
    // L'invitation (client sans recherche, avec des biens à montrer) garde ses biens, plus son bouton :
    // « Chercher un bien » porte le même lien.
    expect(container.querySelector('[data-slot="invitation-a-rechercher"]')).not.toBeNull();
    expect(screen.getByRole('link', { name: /Studio Plateau/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Voir les annonces' })).toBeNull();

    expect(container.querySelector('[data-slot="publier-un-bien"]')).toHaveAttribute('href', '/publish');
    expect(screen.getByTestId('reponse-recue')).toHaveClass('max-md:hidden');
    // Les favoris : au téléphone dans les blocs, au bureau dans la colonne, APRÈS les blocs.
    expect(screen.getByTestId('favoris-qui-bougent')).toHaveClass('md:hidden');
    const aDroite = screen.getByTestId('favoris-qui-bougent-bureau');
    expect(aDroite).toHaveClass('max-md:hidden');
    expect(screen.getByTestId('vos-recherches').compareDocumentPosition(aDroite) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(aDroite.parentElement?.contains(screen.getByTestId('vos-recherches'))).toBe(false);
  });

  it('le client sans fiche : l’invitation à chercher, jamais l’état vide générique', async () => {
    ETAT.user = { id: 9, roles: ['customer'], agency_id: null, first_name: 'Fatou' };
    ETAT.lecture = { data: { role: 'tenant', metrics: { has_customer_profile: false }, sections: [] } };
    const { container } = await monter();

    expect(container.querySelector('[data-slot="chercher-un-bien"]')).not.toBeNull();
    expect(screen.queryByTestId('etat-vide')).toBeNull();
  });

  it('AC6 — le prestataire : sa journée et « À chiffrer », ni état vide ni « Explorez les biens » ni « Ce mois »', async () => {
    ETAT.user = { id: 5, roles: ['service_provider', 'customer'], agency_id: null, first_name: 'Astou' };
    ETAT.lecture = { data: { role: 'tenant', metrics: { has_customer_profile: false }, sections: [] } };
    const { container } = await monter();

    expect(screen.getByTestId('journee-du-prestataire')).toBeInTheDocument();
    expect(screen.getByTestId('a-chiffrer')).toBeInTheDocument();
    expect(screen.queryByTestId('etat-vide')).toBeNull();
    expect(container.textContent).not.toMatch(/Explorez les biens/);
    expect(container.querySelector('[data-slot="ce-mois"]')).toBeNull();
    expect(container.querySelector('[data-slot="invitation-a-rechercher"]')).toBeNull();
  });
});
