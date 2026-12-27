/**
 * TCK-2624 (lot 2) — « À faire maintenant » du bailleur et de l'hôte, « En cours sur vos biens »,
 * « Loyers du mois » et la ligne du jour. Le réseau est doublé au niveau de `fetch` (`doublerLApi`, TCK-3010) : les hooks
 * de requête et de mutation tournent pour de vrai sur un `QueryClient` de test, et l'on lit les
 * requêtes émises (filtres compris) et les gestes envoyés, comme au relevé réseau.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { usePendingVisitsCount } from '@/lib/queries/visits';
import { lireLoyersDuMois } from '@/lib/accueil/loyers-du-mois';

import { AFaireBailleur, type FilesDeLHote } from '../AFaireBailleur';
import { EnCoursSurVosBiens } from '../EnCoursSurVosBiens';
import { LoyersDuMois } from '../LoyersDuMois';
import { ResumeDuBailleur } from '../ResumeDuBailleur';

const etat = vi.hoisted(() => ({
  visites: 2,
  devis: 1,
  loyers: 4,
  enCours: 1,
  peutDecider: true,
  plafond: null as number | null,
  /** TCK-2869 — `can_confirm` de chaque visite servie (ADR-0112). */
  peutConfirmer: false,
  /** Les notifications émises (titre). */
  toasts: [] as string[],
  aConfirmer: [] as object[],
}));

const COMPTE = { utilisateur: { id: 21, roles: ['owner'] }, jeton: 'jeton' } as const;
vi.mock('@/hooks/useMatchesMedia', () => ({ useMatchesMedia: () => false }));
vi.mock('@/components/ui/toast', async (original) => ({
  ...(await original<typeof import('@/components/ui/toast')>()),
  useToast: () => ({ add: ({ title }: { title: string }) => etat.toasts.push(title) }),
}));

const VISITE = {
  id: 601,
  property_id: 3,
  agent_id: 5,
  status: 'scheduled',
  type: 'in_person',
  scheduled_at: '2026-11-14T11:00:00Z',
  preferred_window: null,
  duration_minutes: 30,
  property: { id: 3, title: 'Maison familiale avec jardin', slug: 'm', address: { neighborhood: 'Ouakam' } },
  visitor_display: { name: 'Pape Gueye', phone: null, kind: 'customer', visits_on_property: 1 },
  agent: { id: 5, first_name: 'Sokhna', last_name: 'Sène' },
};
const DEVIS = {
  id: 71,
  property_id: 3,
  title: 'Remplacement d’un chauffe-eau',
  status: 'awaiting_owner',
  quote_amount: 85_000,
  quote_currency: 'XOF',
  scheduled_at: null,
  assigned_to: 9,
  property: { id: 3, title: 'Appartement F3, Liberté 6', slug: 'f3' },
  assignee: { id: 9, name: 'Astou Sy' },
};
const EN_COURS = {
  id: 72,
  property_id: 4,
  title: 'Fuite sous évier',
  status: 'scheduled',
  scheduled_at: '2026-11-10T09:30:00Z',
  accepted_at: '2026-11-06T08:00:00Z',
  assigned_to: 9,
  quote_amount: null,
  property: { id: 4, title: 'F2, Grand Yoff', slug: 'f2' },
  assignee: { id: 9, name: 'Astou Sy' },
};
const LOYER = {
  id: 88,
  source: 'lease',
  payment_type: 'rent',
  status: 'late',
  days_late: 5,
  due_date: '2026-11-05',
  amount_due: 1_400_000,
  remaining_amount: 1_400_000,
  currency: 'XOF',
  lease_id: 31,
  payer: { id: 8, name: 'Seydou Camara' },
  property: { id: 4, title: 'Villa blanche, Yoff' },
};

const page = (data: unknown[], total: number) => ({ data: total > 0 ? data : [], meta: { total, per_page: 20, current_page: 1, last_page: 1 } });

const api = doublerLApi()
  .sur('POST', /^\/api\//, ({ chemin }) => {
    if (chemin === '/api/maintenance-requests/71/quote/approve') etat.devis = 0;
    if (chemin === '/api/property-visits/601/confirm') etat.visites -= 1;
    return { data: {} };
  })
  // TCK-2797 — les visites servies comme l'API : les seules clés de `fields[property_visits]`.
  .servir(
    'visites',
    () => [VISITE, { ...VISITE, id: 602, scheduled_at: '2026-11-16T17:00:00Z' }].map((v) => ({ ...v, can_confirm: etat.peutConfirmer })).slice(0, etat.visites),
    // TCK-3010 — la doublure ne filtre pas : ces filter[…] ne se jugent ici que sur la requête envoyée.
    { meta: () => ({ total: etat.visites, per_page: 20 }), filtres: ['status', 'scheduled_at_min', 'as_landlord'] },
  )
  .sur('GET', '/api/maintenance-requests', ({ requete }) =>
    requete.get('filter[status]') === 'awaiting_owner'
      ? page([DEVIS], etat.devis)
      : page([EN_COURS, { ...EN_COURS, id: 73, title: 'Peinture du salon', scheduled_at: null }, { ...EN_COURS, id: 74, title: 'Peinture écaillée', scheduled_at: '2026-11-07T14:25:00Z' }, { ...EN_COURS, id: 75, title: 'Serrure', scheduled_at: '2026-11-09T09:00:00Z' }, ...etat.aConfirmer], etat.enCours),
  )
  .sur('GET', '/api/maintenance-requests/71', () => ({
    data: { ...DEVIS, quote_lines: [{ label: 'Chauffe-eau 100 L', total: 70_000 }, { label: 'Main-d’œuvre', total: 15_000 }], owner_approval_threshold: etat.plafond, abilities: { can_decide_quote: etat.peutDecider } },
  }))
  .sur('GET', '/api/payments/history', () => page([LOYER, { ...LOYER, id: 89, payer: { id: 9, name: 'Ndeye Wade' } }], etat.loyers))
  .parDefaut(page([], 0));

function monter(contenu: React.ReactNode) {
  return rendre(contenu, { compte: COMPTE });
}

/** La pastille « Visites à confirmer » de la colonne : sa VRAIE lecture. */
function Pastille() {
  return <span>{usePendingVisitsCount().data?.meta.total ?? '…'}</span>;
}

const lectures = (route: string) => api.appels(route).filter((a) => a.methode === 'GET').map((a) => a.requete);
const gestes = () => api.appels().filter((a) => a.methode !== 'GET');
const telephone = () => document.querySelector<HTMLElement>('[data-slot="a-faire-telephone"]')!;
const bureau = () => document.querySelector<HTMLElement>('[data-slot="a-faire-bureau"]')!;
const groupe = (nom: string) => within(bureau()).getByRole('region', { name: nom });

/** Mardi 10 novembre 2026, 10:12 à Dakar. */
const MAINTENANT = new Date('2026-11-10T10:12:00Z');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(MAINTENANT);
  Object.assign(etat, { visites: 2, devis: 1, loyers: 4, enCours: 1, peutDecider: true, plafond: null, peutConfirmer: false, toasts: [], aConfirmer: [] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('TCK-2854 — le chargement de « À faire » du bailleur', () => {
  it('au bureau, des groupes à rangées (titre + au moins deux rangées), pas des cartes ; au téléphone, des cartes', async () => {
    monter(<AFaireBailleur landlordId={21} />);
    const chargement = document.querySelector<HTMLElement>('[data-slot="a-faire-chargement"]')!;
    expect(chargement).not.toBeNull();
    expect(chargement).toHaveAttribute('aria-busy', 'true');
    const [aTelephone, auBureau] = [...chargement.children].filter((e) => !e.classList.contains('sr-only')) as HTMLElement[];
    expect(aTelephone!.className).toContain('md:hidden');
    expect(aTelephone!.querySelectorAll('[data-slot="squelette-de-carte"]')).toHaveLength(2);
    expect(auBureau!.className).toContain('max-md:hidden');
    expect(auBureau!.querySelector('[data-slot="squelette-de-carte"]')).toBeNull();
    const groupes = [...auBureau!.querySelectorAll<HTMLElement>('[data-slot="squelette-de-groupe"]')];
    expect(groupes.length).toBeGreaterThan(0);
    for (const g of groupes) {
      expect(g.firstElementChild!.className).toMatch(/border-b/);
      expect(g.querySelectorAll('[data-slot="squelette-de-rangee"]').length).toBeGreaterThanOrEqual(2);
    }
    await waitFor(() => expect(document.querySelector('[data-slot="a-faire-chargement"]')).toBeNull());
  });
});

describe('les files du bailleur', () => {
  it('« Loyers en retard » ne lit que les échéances DONT IL EST LE BAILLEUR, sans la relance de l’agence', async () => {
    monter(<AFaireBailleur landlordId={21} />);
    await waitFor(() => expect(groupe('Loyers en retard')).toBeTruthy());
    const p = lectures('/api/payments/history')[0]!;
    expect(p.get('filter[landlord_id]')).toBe('21');
    expect(p.get('filter[days_late_min]')).toBe('1');
    expect(p.get('sort')).toBe('-days_late');
    expect(p.get('include')).toBe('payer,property');
    // Les devis : la file `awaiting_owner` de l'écran « Interventions » du bailleur, filtrée par l'API.
    expect(lectures('/api/maintenance-requests').map((q) => q.get('filter[status]'))).toContain('awaiting_owner');
  });

  it('TCK-3952 — visites, devis et « en cours » : sur les seuls biens dont il est le bailleur, au résumé comme au bloc ; la pastille garde sa portée', async () => {
    etat.visites = 1; // la pastille demande une ligne
    monter(
      <>
        <Pastille />
        <ResumeDuBailleur jour="Mardi 10 novembre" landlordId={21} loyers={null} />
        <AFaireBailleur landlordId={21} />
        <EnCoursSurVosBiens landlordId={21} />
      </>,
    );
    await waitFor(() => expect(groupe('Visites à confirmer')).toBeTruthy());
    await api.auRepos();
    const deLaPastille = (q: URLSearchParams) => q.get('per_page') === '1';
    const visites = lectures('/api/property-visits');
    // Une lecture partagée par le résumé et le bloc, une autre pour la pastille.
    expect(visites.filter((q) => !deLaPastille(q)).map((q) => q.get('filter[as_landlord]'))).toEqual(['1']);
    expect(visites.filter(deLaPastille).map((q) => q.has('filter[as_landlord]'))).toEqual([false]);
    expect(lectures('/api/maintenance-requests').map((q) => q.get('filter[as_landlord]'))).toEqual(['1', '1']);
  });

  it('bureau : les trois groupes, leurs comptes, la rangée d’un loyer en retard et « Voir les N autres »', async () => {
    monter(<AFaireBailleur landlordId={21} />);
    const loyers = await waitFor(() => groupe('Loyers en retard'));
    expect(within(loyers).getByText('Seydou Camara · Villa blanche, Yoff')).toBeTruthy();
    expect(within(loyers).getAllByText('1 400 000 F · échu le 5 nov.')).toHaveLength(2);
    expect(within(loyers).getAllByText('5 jours')).toHaveLength(2);
    expect(within(loyers).getAllByRole('link', { name: 'Voir' })[0]!.getAttribute('href')).toBe('/app/leases/31');
    expect(within(loyers).getByRole('link', { name: 'Voir les 2 autres loyers en retard' })).toBeTruthy();
    const devis = groupe('Devis à valider');
    expect(within(devis).getByText('Appartement F3, Liberté 6 · Astou Sy')).toBeTruthy();
    expect(within(devis).getByText('85 000 F')).toBeTruthy();
  });

  it('AC1 (TCK-2869) — sans `can_confirm` (réglage de l’agence faux, décision 7) : « Voir » seul, sans « Confirmer » ni « Autre créneau »', async () => {
    monter(<AFaireBailleur landlordId={21} />);
    const visites = await waitFor(() => groupe('Visites à confirmer'));
    expect(within(visites).queryByRole('button', { name: 'Confirmer' })).toBeNull();
    expect(within(visites).getAllByRole('link', { name: 'Voir' })[0]!.getAttribute('href')).toBe('/app/visits/601');
    expect(within(telephone()).queryByRole('button', { name: 'Confirmer' })).toBeNull();
    expect(within(telephone()).queryByRole('link', { name: 'Autre créneau' })).toBeNull();
    expect(within(visites).queryByRole('link', { name: 'Autre créneau' })).toBeNull();
    expect(within(telephone()).getAllByRole('link', { name: 'Voir' })[0]!.getAttribute('href')).toBe('/app/visits/601');
  });

  it('l’hôte confirme (`can_confirm`) : « Confirmer » envoie la confirmation et la ligne quitte l’accueil', async () => {
    etat.peutConfirmer = true;
    monter(<AFaireBailleur landlordId={21} />);
    await waitFor(() => expect(within(telephone()).getAllByRole('button', { name: 'Confirmer' })).toHaveLength(2));
    fireEvent.click(within(telephone()).getAllByRole('button', { name: 'Confirmer' })[0]!);
    await waitFor(() => expect(gestes().map((g) => `${g.methode} ${g.chemin}`)).toEqual(['POST /api/property-visits/601/confirm']));
    await waitFor(() => expect(within(telephone()).getAllByRole('button', { name: 'Confirmer' })).toHaveLength(1));
  });

  // P336.01 (TCK-3914) — la carte part avec la relecture de la liste : ce qui se dit ne dépend pas d'elle.
  it('la liste relue avant la pastille retire la carte : « Visite confirmée » et le SMS retenu se disent quand même', async () => {
    Object.assign(etat, { visites: 1, peutConfirmer: true });
    let lirePastille: (() => void) | null = null;
    monter(
      <>
        <Pastille />
        <AFaireBailleur landlordId={21} />
      </>,
    );
    const bouton = await waitFor(() => within(telephone()).getByRole('button', { name: 'Confirmer' }));
    await api.auRepos();
    api.sur('POST', '/api/property-visits/601/confirm', () => {
      etat.visites = 0;
      return { data: {}, sms_sent: false };
    });
    const vide = page([], 0);
    api.sur('GET', '/api/property-visits', ({ requete }) => (requete.get('per_page') === '1' ? new Promise<typeof vide>((r) => (lirePastille = () => r(vide))) : vide));
    fireEvent.click(bouton);

    await waitFor(() => expect(screen.queryByText('Visite à confirmer')).toBeNull());
    await waitFor(() => expect(lirePastille).not.toBeNull());
    lirePastille!();
    await waitFor(() => expect(etat.toasts).toEqual([expect.stringMatching(/^Visite confirmée/), 'Le SMS au visiteur n’est pas parti.']));
  });

  it('téléphone : une carte par visite (« proposée par » l’agent) et par devis ; pas de loyers en retard (la maquette)', async () => {
    monter(<AFaireBailleur landlordId={21} />);
    await waitFor(() => expect(within(telephone()).getAllByText('Visite à confirmer')).toHaveLength(2));
    expect(within(telephone()).getAllByText('Maison familiale avec jardin · Ouakam · proposée par Sokhna Sène')).toHaveLength(2);
    expect(within(telephone()).getByText('Devis à valider')).toBeTruthy();
    expect(within(telephone()).queryByText(/Seydou Camara/)).toBeNull();
    // Tout tient sur l'écran : pas de « Voir les N autres ».
    expect(document.querySelector('[data-slot="autres-du-telephone"]')).toBeNull();
  });

  it('TCK-2867 — téléphone, seuls des loyers en retard : une carte « Loyers en retard » mène à la liste (jamais un titre sur le vide)', async () => {
    Object.assign(etat, { visites: 0, devis: 0 });
    monter(<AFaireBailleur landlordId={21} titre="Demandes en attente" />);
    await waitFor(() => expect(within(telephone()).getByText('Loyers en retard')).toBeTruthy());
    expect(within(telephone()).getByText('4 loyers en retard')).toBeTruthy();
    expect(within(telephone()).getByRole('link', { name: 'Voir' }).getAttribute('href')).toBe('/app/payments?tab=history');
    expect(screen.getAllByRole('heading', { name: 'Demandes en attente' }).length).toBeGreaterThan(0);
  });

  it('téléphone : la carte des loyers ne s’ajoute pas quand une visite ou un devis attend', async () => {
    monter(<AFaireBailleur landlordId={21} />);
    await waitFor(() => expect(within(telephone()).getAllByText('Visite à confirmer')).toHaveLength(2));
    expect(within(telephone()).queryByText('Loyers en retard')).toBeNull();
  });

  it('téléphone : ce que le plafond de la file ne montre pas se dit — « Voir les 6 autres visites à confirmer »', async () => {
    Object.assign(etat, { visites: 8, devis: 3 });
    monter(<AFaireBailleur landlordId={21} />);
    await waitFor(() => expect(within(telephone()).getAllByText('Visite à confirmer')).toHaveLength(2));
    const autres = document.querySelector<HTMLElement>('[data-slot="autres-du-telephone"]')!;
    expect(within(autres).getByRole('link', { name: 'Voir les 6 autres visites à confirmer' }).getAttribute('href')).toBe('/app/visits?vue=to_confirm');
    expect(within(autres).getByRole('link', { name: 'Voir les 2 autres devis à valider' }).getAttribute('href')).toBe('/app/maintenance');
  });
});

describe('TCK-2869 (ADR-0112) — le bailleur à qui l’agence confie ses visites', () => {
  it('la file demande `can_confirm` dans `fields[property_visits]` : l’API ne la sert en liste que nommée', async () => {
    monter(<AFaireBailleur landlordId={21} />);
    await waitFor(() => expect(lectures('/api/property-visits').length).toBeGreaterThan(0));
    expect(lectures('/api/property-visits')[0]!.get('fields[property_visits]')!.split(',')).toContain('can_confirm');
  });

  it('AC2 — téléphone : chaque carte porte « Autre créneau » (vers le choix de l’heure) et « Confirmer »', async () => {
    etat.peutConfirmer = true;
    monter(<AFaireBailleur landlordId={21} />);
    await waitFor(() => expect(within(telephone()).getAllByRole('button', { name: 'Confirmer' })).toHaveLength(2));
    const autres = within(telephone()).getAllByRole('link', { name: 'Autre créneau' });
    expect(autres.map((l) => l.getAttribute('href'))).toEqual(['/app/visits/601?heure=autre', '/app/visits/602?heure=autre']);
    expect(within(telephone()).queryByRole('link', { name: 'Voir' })).toBeNull();
  });

  it('AC2 — bureau : la rangée dit qui l’a proposée et le visiteur, porte les deux gestes, et « Confirmer » la retire du groupe', async () => {
    etat.peutConfirmer = true;
    monter(<AFaireBailleur landlordId={21} />);
    const visites = await waitFor(() => groupe('Visites à confirmer'));
    expect(within(visites).getAllByText('Proposée par Sokhna Sène · visiteur : Pape Gueye')).toHaveLength(2);
    expect(within(visites).getAllByRole('link', { name: 'Autre créneau' })[0]!.getAttribute('href')).toBe('/app/visits/601?heure=autre');
    expect(within(visites).getByText('2')).toBeTruthy();
    fireEvent.click(within(visites).getAllByRole('button', { name: 'Confirmer' })[0]!);
    await waitFor(() => expect(gestes().map((g) => `${g.methode} ${g.chemin}`)).toEqual(['POST /api/property-visits/601/confirm']));
    // Le corps n'invente pas d'heure : la visite à heure fixée se confirme à la sienne.
    expect(gestes()[0]!.corps).toEqual({ expected_scheduled_at: '2026-11-14T11:00:00Z' });
    await waitFor(() => expect(within(groupe('Visites à confirmer')).getAllByRole('button', { name: 'Confirmer' })).toHaveLength(1));
    expect(within(groupe('Visites à confirmer')).getByText('1')).toBeTruthy();
  });

  it('un refus de l’API (403) retire le geste et garde la ligne : la carte mène à la visite', async () => {
    etat.peutConfirmer = true;
    api.refuser('POST', '/api/property-visits/601/confirm', 403, { message: 'Refusé' });
    monter(<AFaireBailleur landlordId={21} />);
    await waitFor(() => expect(within(telephone()).getAllByRole('button', { name: 'Confirmer' })).toHaveLength(2));
    fireEvent.click(within(telephone()).getAllByRole('button', { name: 'Confirmer' })[0]!);
    await waitFor(() => expect(within(telephone()).getAllByRole('button', { name: 'Confirmer' })).toHaveLength(1));
    expect(within(telephone()).getAllByText('Visite à confirmer')).toHaveLength(2);
    expect(within(telephone()).getByRole('link', { name: 'Voir' }).getAttribute('href')).toBe('/app/visits/601');
  });
});

describe('AC5 — valider un devis sans quitter l’accueil', () => {
  it('« Valider » ouvre la feuille du devis ; « Approuver 85 000 F » envoie `quote/approve` et la ligne disparaît', async () => {
    monter(<AFaireBailleur landlordId={21} />);
    await waitFor(() => expect(within(telephone()).getByRole('button', { name: 'Valider' })).toBeTruthy());
    fireEvent.click(within(telephone()).getByRole('button', { name: 'Valider' }));
    const feuille = await screen.findByRole('dialog');
    expect(await within(feuille).findByText('Chauffe-eau 100 L')).toBeTruthy();
    fireEvent.click(await within(feuille).findByRole('button', { name: /^Approuver 85\s000\sF CFA$/u }));
    fireEvent.click(await screen.findByRole('button', { name: /^Confirmer : / }));

    await waitFor(() => expect(gestes().map((g) => `${g.methode} ${g.chemin}`)).toEqual(['POST /api/maintenance-requests/71/quote/approve']));
    await waitFor(() => expect(screen.queryByText('Remplacement d’un chauffe-eau', { exact: false })).toBeNull());
  });

  it('sans `can_decide_quote` sur la fiche, la feuille n’a pas de geste : « Voir le devis » seul', async () => {
    etat.peutDecider = false;
    monter(<AFaireBailleur landlordId={21} />);
    await waitFor(() => expect(within(telephone()).getByRole('button', { name: 'Valider' })).toBeTruthy());
    fireEvent.click(within(telephone()).getByRole('button', { name: 'Valider' }));
    const feuille = await screen.findByRole('dialog');
    expect(await within(feuille).findByText('Chauffe-eau 100 L')).toBeTruthy();
    expect(within(feuille).queryByRole('button', { name: /Approuver/ })).toBeNull();
    expect(within(feuille).queryByRole('button', { name: 'Refuser' })).toBeNull();
    expect(within(feuille).getByRole('link', { name: 'Voir le devis' }).getAttribute('href')).toBe('/app/maintenance/71');
  });

  it('la feuille monte la décision de l’écran « Interventions » (TCK-2654) : même rappel du plafond, même « Refuser »', async () => {
    etat.plafond = 50_000;
    monter(<AFaireBailleur landlordId={21} />);
    await waitFor(() => expect(within(telephone()).getByRole('button', { name: 'Valider' })).toBeTruthy());
    fireEvent.click(within(telephone()).getByRole('button', { name: 'Valider' }));
    const feuille = await screen.findByRole('dialog');
    expect(await within(feuille).findByText(/^Au-dessus de 50\s000\sF CFA, votre mandat prévoit votre accord\.$/u)).toBeTruthy();
    expect(feuille.querySelector('[data-slot="decision-du-devis"]')).not.toBeNull();
    expect(within(feuille).getByRole('button', { name: 'Refuser' })).toBeTruthy();
  });

  it('un refus de l’API (403) retire « Valider » : la carte mène au devis', async () => {
    api.refuser('POST', '/api/maintenance-requests/71/quote/approve', 403, { message: 'Refusé' });
    monter(<AFaireBailleur landlordId={21} />);
    await waitFor(() => expect(within(telephone()).getByRole('button', { name: 'Valider' })).toBeTruthy());
    fireEvent.click(within(telephone()).getByRole('button', { name: 'Valider' }));
    fireEvent.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: /^Approuver 85\s000\sF CFA$/u }));
    fireEvent.click(await screen.findByRole('button', { name: /^Confirmer : / }));
    await waitFor(() => expect(within(telephone()).queryByRole('button', { name: 'Valider' })).toBeNull());
    expect(within(telephone()).getAllByRole('link', { name: 'Voir le devis' })[0]!.getAttribute('href')).toBe('/app/maintenance/71');
  });
});

describe('« À faire » ne liste que l’inachevé', () => {
  it('bailleur sans rien en attente : « Tout est à jour », et « Proposer un bien à mon agence »', async () => {
    Object.assign(etat, { visites: 0, devis: 0, loyers: 0 });
    monter(<AFaireBailleur landlordId={21} />);
    expect(await screen.findByText('Tout est à jour')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Proposer un bien à mon agence' }).getAttribute('href')).toBe('/app/properties/new');
  });

  it('l’hôte garde ses réservations à traiter et ses avis sans réponse (la Vue bailleur) ; une file à zéro n’a pas de ligne', async () => {
    Object.assign(etat, { visites: 0, devis: 0, loyers: 0 });
    const hote: FilesDeLHote = { reservations: { etat: 'pret', total: 2 }, avis: { etat: 'pret', total: 0 } };
    monter(<AFaireBailleur landlordId={21} hote={hote} />);
    await waitFor(() => expect(groupe('Réservations à traiter')).toBeTruthy());
    expect(within(telephone()).getByText('2 réservations à traiter')).toBeTruthy();
    expect(within(telephone()).getByRole('link', { name: 'Voir' }).getAttribute('href')).toBe('/app/bookings?status=pending');
    expect(screen.queryByText(/avis sans réponse/)).toBeNull();
    expect(screen.queryByText('Tout est à jour')).toBeNull();
  });

  it('une file en panne n’est pas une file vide : pas de « Tout est à jour »', async () => {
    Object.assign(etat, { visites: 0, devis: 0 });
    api.refuser('GET', '/api/payments/history', 500, {});
    monter(<AFaireBailleur landlordId={21} />);
    expect(await screen.findByText(/Impossible de charger ce qui vous attend/)).toBeTruthy();
    expect(screen.queryByText('Tout est à jour')).toBeNull();
  });
});

describe('« En cours sur vos biens »', () => {
  it('l’intervention, son bien, et qui passe quand ; rien en cours : pas de bloc', async () => {
    const { unmount } = monter(<EnCoursSurVosBiens landlordId={21} />);
    expect(await screen.findByText('Fuite sous évier · F2, Grand Yoff')).toBeTruthy();
    expect(screen.getByText('Astou Sy intervient aujourd’hui à 09:30')).toBeTruthy();
    // Sans passage fixé : « passage à fixer », jamais un statut technique.
    expect(screen.getByText('Astou Sy · passage à fixer')).toBeTruthy();
    // Un passage daté du passé : l'intervention est toujours en cours, jamais « intervient le 7 nov. ».
    expect(screen.getByText('Astou Sy · passage prévu le 7 nov. à 14:25')).toBeTruthy();
    expect(screen.getByText('Astou Sy · passage prévu hier à 09:00')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Fuite sous évier · F2, Grand Yoff' }).getAttribute('href')).toBe('/app/maintenance/72');
    unmount();
    etat.enCours = 0;
    monter(<EnCoursSurVosBiens landlordId={21} />);
    await waitFor(() => expect(lectures('/api/maintenance-requests').length).toBeGreaterThan(1));
    expect(document.querySelector('[data-slot="en-cours-sur-vos-biens"]')).toBeNull();
  });

  /** TCK-4046 (P354.05) — le prestataire n'a pas accepté : le passage reste à confirmer. */
  it.each([
    ['2026-11-10T09:30:00Z', 'assigned', 'Passage prévu aujourd’hui à 09:30, à confirmer par Astou Sy'],
    ['2026-11-11T09:30:00Z', 'assigned', 'Passage prévu demain à 09:30, à confirmer par Astou Sy'],
    ['2026-11-20T09:30:00Z', 'assigned', 'Passage prévu le 20 nov. à 09:30, à confirmer par Astou Sy'],
    ['2026-11-09T09:30:00Z', 'assigned', 'Passage prévu hier à 09:30, à confirmer par Astou Sy'],
    ['2026-11-11T09:30:00Z', 'in_progress', 'Astou Sy intervient demain à 09:30'],
  ])('non acceptée, passage du %s, statut %s', async (scheduled_at, status, attendu) => {
    etat.aConfirmer = [{ ...EN_COURS, id: 76, title: 'Porte', accepted_at: null, scheduled_at, status }];
    monter(<EnCoursSurVosBiens landlordId={21} />);
    const porte = (await screen.findByText('Porte · F2, Grand Yoff')).closest('li')!;
    expect(porte.textContent).toContain(attendu);
    expect(lectures('/api/maintenance-requests')[0]!.get('fields[maintenance_requests]')?.split(',')).toContain('accepted_at');
  });
});

describe('AC4 — « Loyers de novembre : 8 reçus sur 14 »', () => {
  const loyers = lireLoyersDuMois({ rent_month: { received_count: 8, expected_count: 14, received_amount: 11_400_000 } })!;

  it('lu depuis `rent_month`, le lien mène à ses paiements filtrés sur le mois, sans segment inventé', () => {
    monter(<LoyersDuMois loyers={loyers} jour="2026-11-10" />);
    const bloc = screen.getByRole('region', { name: 'Loyers de novembre' });
    expect(bloc.textContent).toContain('8 reçus sur 14');
    expect(within(bloc).getByText('11,4 M F')).toBeTruthy();
    expect(within(bloc).getByRole('link', { name: 'Voir les loyers' }).getAttribute('href')).toBe('/app/payments?tab=history&date_from=2026-11-01&date_to=2026-11-30');
    expect(within(bloc).queryByText(/en retard/)).toBeNull();
    expect(within(bloc).queryByText(/à venir/)).toBeNull();
  });

  it('« Loyers d’octobre » : l’élision devant une voyelle', () => {
    monter(<LoyersDuMois loyers={loyers} jour="2026-10-02" />);
    expect(screen.getByRole('region', { name: 'Loyers d’octobre' })).toBeTruthy();
  });

  it('les segments servis par l’API (TCK-2774) sont rendus', () => {
    const servis = lireLoyersDuMois({
      rent_month: { received_count: 8, expected_count: 14, received_amount: 11_400_000, overdue_count: 3, overdue_amount: 4_100_000, upcoming_count: 3, upcoming_amount: 3_200_000 },
    })!;
    monter(<LoyersDuMois loyers={servis} jour="2026-11-10" />);
    expect(screen.getByText('3 en retard')).toBeTruthy();
    expect(screen.getByText('4,1 M F')).toBeTruthy();
    expect(screen.getByText('3 à venir')).toBeTruthy();
  });
});

describe('la ligne du jour', () => {
  it('« · 8 loyers reçus sur 14, 2 visites à confirmer »', async () => {
    const loyers = lireLoyersDuMois({ rent_month: { received_count: 8, expected_count: 14, received_amount: 0 } });
    const { container } = monter(<p>{<ResumeDuBailleur jour="Mardi 10 novembre" landlordId={21} loyers={loyers} />}</p>);
    await waitFor(() => expect(container.textContent).toContain('2 visites à confirmer'));
    expect(container.textContent).toContain('8 loyers reçus sur 14');
  });

  it('chaque file à zéro : « rien n’attend votre réponse »', async () => {
    Object.assign(etat, { visites: 0, devis: 0, loyers: 0 });
    const { container } = monter(<p>{<ResumeDuBailleur jour="Mardi 10 novembre" landlordId={21} loyers={null} />}</p>);
    await waitFor(() => expect(container.textContent).toBe('Mardi 10 novembre · rien n’attend votre réponse'));
  });
});
