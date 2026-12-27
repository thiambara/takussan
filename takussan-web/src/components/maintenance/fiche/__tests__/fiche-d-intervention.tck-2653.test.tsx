/**
 * TCK-2653 — la fiche d'une intervention pour l'agence : UN geste principal selon la file, « Autre
 * action » pour le reste.
 *
 * Le réseau est un faux serveur derrière `apiRequest` : il rend la demande, ses suggestions, le carnet,
 * et applique le `PATCH` d'assignation comme le ferait l'API (la demande passe « En cours »). Les
 * requêtes sont relevées comme on les lirait dans l'onglet Réseau (AC4).
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import fr from '@/messages/fr.json';
import { withIntl } from '@/test/intl';
import type { InterventionEnFile } from '@/lib/maintenance/files';
import type { MaintenanceAbilities } from '@/types/maintenance';

const FI = fr.maintenance.fiche;
const ANNULATION = fr.maintenance.annulation;
const reseau = vi.hoisted(() => ({
  appels: [] as { chemin: string; methode: string; corps: unknown }[],
  demande: null as unknown as InterventionEnFile,
  suggestions: [] as unknown[] | null, // `null` : leur lecture échoue.
  carnet: [] as unknown[] | null, // `null` : sa lecture échoue.
  recherche: '',
}));

const relire = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(reseau.recherche),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: relire }),
  usePathname: () => '/app/maintenance/8',
}));
vi.mock('@/context/AuthContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/context/AuthContext')>()),
  useAuth: () => ({ token: 'jeton', user: { id: 1, agency_id: 1, roles: ['agency_admin'] } }),
}));
// L'invitation monte sa propre mutation : hors sujet ici.
vi.mock('@/components/service-providers/InviteServiceProviderSheet', () => ({ InviteServiceProviderSheet: () => null }));

vi.mock('@/lib/api', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...reel,
    apiRequest: async (chemin: string, options: { method?: string; body?: unknown } = {}) => {
      const methode = options.method ?? 'GET';
      reseau.appels.push({ chemin, methode, corps: options.body });
      const url = new URL(chemin, 'http://api.test');
      const d = reseau.demande;
      if (url.pathname === `/api/maintenance-requests/${d.id}` && methode === 'GET') return { data: d };
      if (url.pathname === `/api/maintenance-requests/${d.id}` && methode === 'PATCH') {
        const corps = options.body as { assigned_to: number; scheduled_at: string | null };
        // Le créneau posé clôt la demande du locataire (ADR-0118 § 3).
        if (corps.assigned_to === undefined) {
          reseau.demande = { ...d, ...corps, pending_reschedule_request: null };
          return { data: reseau.demande };
        }
        // Ce que fait l'API (`MaintenanceRequestService::assign()`) : la demande quitte « À dispatcher ».
        reseau.demande = {
          ...d,
          ...corps,
          status: 'assigned',
          file: 'en_cours',
          waiting_on: 'provider',
          assignee: { id: corps.assigned_to, name: 'Cheikh Gueye' },
          abilities: { ...d.abilities!, transitions: ['in_progress', 'cancelled'] },
        };
        return { data: reseau.demande };
      }
      if (url.pathname === `/api/maintenance-requests/${d.id}/status` && methode === 'PUT') return { data: d };
      if (url.pathname === `/api/maintenance-requests/${d.id}/suggested-providers` && reseau.suggestions === null) throw new reel.ApiError(500, {});
      if (url.pathname === `/api/maintenance-requests/${d.id}/suggested-providers`) return { data: reseau.suggestions };
      if (url.pathname === '/api/agencies/1/service-providers' && reseau.carnet === null) throw new reel.ApiError(500, {});
      if (url.pathname === '/api/agencies/1/service-providers' && reseau.carnet) return { data: reseau.carnet, meta: { current_page: 1, last_page: 1, per_page: 100, total: reseau.carnet.length } };
      if (url.pathname === '/api/agencies/1/members') return { data: [] };
      throw new Error(`requête inattendue : ${methode} ${chemin}`);
    },
  };
});

const { FicheDIntervention } = await import('@/components/maintenance/fiche/FicheDIntervention');
const { FournisseurDEnTete, useDeclarationDEnTete } = await import('@/components/layout/en-tete-de-la-coque');
const { FeuilleDuBas } = await import('@/components/ui/feuille-du-bas');

/** La coque du téléphone, réduite à « ⋯ » : la feuille rend ce que la page déclare (`actions`), comme `EnTeteMobile`. */
function PlusDActions() {
  const { actions } = useDeclarationDEnTete();
  return actions ? (
    <FeuilleDuBas titre="Intervention" declencheur={<button type="button" aria-label="Plus d’actions" />}>
      {actions}
    </FeuilleDuBas>
  ) : null;
}

const ABILITIES: MaintenanceAbilities = {
  can_manage_quotes: true,
  can_request_quote: true,
  can_decide_quote: false,
  can_view_quote_pdf: false,
  can_submit_quote: false,
  can_accept: false,
  can_decline: false,
  can_assign: true,
  can_complete: true,
  can_upload_before_photos: false,
  can_confirm_resolution: false,
  can_contest_resolution: false,
  // Les abilities de #8 dans la démo, relevées le 2026-11-13.
  transitions: ['acknowledged', 'assigned', 'in_progress', 'cancelled'],
};

// 10 h 30 à Dakar (UTC+0) : « Demain 9 h » est le 14 à 09:00 Z.
const MAINTENANT = new Date('2026-11-13T10:30:00Z');

function demande(extra: Partial<InterventionEnFile> = {}): InterventionEnFile {
  return {
    id: 8,
    property_id: 78,
    lease_id: null,
    requester_id: 10,
    assigned_to: null,
    title: 'Nettoyage de la cage d’escalier',
    description: 'La cage d’escalier n’a pas été nettoyée depuis un mois.',
    category: 'cleaning',
    priority: 'normal',
    status: 'open',
    estimated_cost: null,
    actual_cost: null,
    quote_amount: null,
    quote_currency: null,
    quote_submitted_at: null,
    quote_decision_at: null,
    quote_decision_by_id: null,
    quote_rejection_reason: null,
    scheduled_at: null,
    started_at: null,
    completed_at: null,
    resolution_notes: null,
    created_at: '2026-09-14T20:56:29Z',
    property: { id: 78, title: 'Immeuble Mermoz', slug: null, agency: { id: 1, name: 'Dakar Immo' }, location: { quarter: 'Mermoz' } },
    requester: { id: 10, name: 'Astou Seck' },
    assignee: null,
    file: 'a_dispatcher',
    waiting_on: 'agency',
    waiting_since: '2026-09-14T20:56:29Z',
    slot_overdue_days: null,
    auto_close_at: null,
    abilities: ABILITIES,
    ...extra,
  } as InterventionEnFile;
}

const SUGGESTION = {
  id: 7,
  user_id: 181,
  name: 'Cheikh Gueye',
  phone: null,
  matching_trade: 'cleaning',
  matching_zone: 'Mermoz',
  service_areas: ['Mermoz'],
  average_rating: 4.6,
  reviews_count: 12,
  completed_interventions_count: 23,
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: MAINTENANT });
  reseau.appels = [];
  reseau.demande = demande();
  reseau.suggestions = [SUGGESTION];
  reseau.carnet = [];
  reseau.recherche = '';
  // jsdom ne sait pas défiler.
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  vi.useRealTimers();
});

function rendre({ coque = false }: { coque?: boolean } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const utilisateur = userEvent.setup();
  const fiche = <FicheDIntervention id={8} />;
  render(
    withIntl(
      <QueryClientProvider client={client}>
        {coque ? (
          <FournisseurDEnTete>
            <PlusDActions />
            {fiche}
          </FournisseurDEnTete>
        ) : (
          fiche
        )}
      </QueryClientProvider>,
    ),
  );
  return utilisateur;
}

const fiche = () => document.querySelector<HTMLElement>('[data-slot="fiche-d-intervention"]');
const geste = () => {
  const g = document.querySelector<HTMLElement>('[data-slot="geste-principal"]');
  if (!g) throw new Error('la fiche n’est pas encore rendue');
  return g;
};
/** Attend la carte de la suggestion (le nom figure deux fois : en clair et dans le bouton, pour les lecteurs d'écran). */
const suggestion = () => waitFor(() => {
  const s = geste().querySelector<HTMLElement>('[data-slot="suggestion"]');
  if (!s) throw new Error('pas encore de suggestion');
  return s;
});
const ecritures = () => reseau.appels.filter((a) => a.methode !== 'GET');

describe('P328.07 (TCK-3856) — le coût réel se dit dans la devise de l’agence', () => {
  it.each([
    ['EUR', /120,00\s€/],
    ['XOF', /120\sF/],
  ])('agence en %s', async (currency, attendu) => {
    reseau.demande = demande({ actual_cost: 120, property: { id: 78, title: 'Immeuble Mermoz', slug: null, agency: { id: 1, name: 'Dakar Immo', currency } } });
    rendre();
    await waitFor(() => expect(document.querySelector('[data-slot="details"]')).toHaveTextContent(attendu));
  });
});

describe('Fiche — à dispatcher (AC3)', () => {
  it('le geste principal est « Prestataire et créneau », avec la suggestion de l’API', async () => {
    rendre();
    await waitFor(() => expect(fiche()).toHaveAttribute('data-geste', 'choisir'));
    expect(within(geste()).getByRole('heading', { name: new RegExp(FI.choix.titre) })).toBeInTheDocument();
    expect(await suggestion()).toHaveTextContent('Cheikh Gueye');
    // Aucun envoi tant que rien n'est choisi.
    for (const b of screen.getAllByRole('button', { name: FI.choix.choisirDAbord })) expect(b).toBeDisabled();
  });

  it('« Autre action » ne propose que les transitions permises, sans « Assignée » ni « Terminée »', async () => {
    const u = rendre();
    await waitFor(() => expect(fiche()).not.toBeNull());
    // Le menu du bureau (le premier « Autre action » ; le second est la feuille du téléphone).
    await u.click(screen.getAllByRole('button', { name: new RegExp(FI.autre.bouton) })[0]);
    const menu = await screen.findByRole('menu');
    const actions = [...menu.querySelectorAll('[data-action]')].map((e) => e.getAttribute('data-action'));
    expect(actions).toEqual(['devis', 'transition-acknowledged', 'transition-in_progress', 'priorite', 'annuler']);
    expect(within(menu).queryByText(fr.maintenance.status.completed)).toBeNull();
    expect(within(menu).queryByText(fr.maintenance.status.assigned)).toBeNull();
    expect(within(menu).getByText(FI.autre.transitions.acknowledged.titre)).toBeInTheDocument();
  });

  it('annuler demande un motif avant d’écrire, et l’envoie (TCK-2918, AC5)', async () => {
    relire.mockClear();
    const u = rendre();
    await waitFor(() => expect(fiche()).not.toBeNull());
    await u.click(screen.getAllByRole('button', { name: new RegExp(FI.autre.bouton) })[0]);
    await u.click(await screen.findByText(FI.autre.annuler.texte));
    expect(ecritures()).toEqual([]);
    const dialogue = await screen.findByRole('dialog', { name: ANNULATION.titre });
    const confirmer = within(dialogue).getByRole('button', { name: ANNULATION.confirmer });
    // Sans motif (espaces seuls compris), confirmer est impossible : l'API rendrait 422.
    expect(confirmer).toBeDisabled();
    await u.type(within(dialogue).getByLabelText(ANNULATION.motif), '   ');
    expect(confirmer).toBeDisabled();
    await u.type(within(dialogue).getByLabelText(ANNULATION.motif), 'Le bailleur fait intervenir son artisan');
    await u.click(confirmer);
    await waitFor(() =>
      expect(ecritures()).toEqual([{ chemin: '/api/maintenance-requests/8/status', methode: 'PUT', corps: { status: 'cancelled', reason: 'Le bailleur fait intervenir son artisan' } }]),
    );
    // P322.07 — la fiche du bien gardée par Next compterait encore l'intervention « en cours ».
    await waitFor(() => expect(relire).toHaveBeenCalledTimes(1));
  });
});

describe('Fiche — « Autre action » au téléphone, dans « ⋯ »', () => {
  it('la page déclare ses entrées à l’en-tête ; « Prendre en compte » écrit la transition', async () => {
    relire.mockClear();
    const u = rendre({ coque: true });
    await waitFor(() => expect(fiche()).not.toBeNull());
    await u.click(await screen.findByRole('button', { name: 'Plus d’actions' }));
    const liste = await waitFor(() => document.querySelector<HTMLElement>('[data-slot="autre-action-liste"]')!);
    expect([...liste.querySelectorAll('[data-action]')].map((e) => e.getAttribute('data-action'))).toEqual(['devis', 'transition-acknowledged', 'transition-in_progress', 'priorite', 'annuler']);
    await u.click(within(liste).getByText(FI.autre.transitions.acknowledged.titre));
    await waitFor(() => expect(ecritures()).toEqual([{ chemin: '/api/maintenance-requests/8/status', methode: 'PUT', corps: { status: 'acknowledged' } }]));
    await waitFor(() => expect(relire).toHaveBeenCalledTimes(1));
  });

  it('« Annuler la demande » ferme « ⋯ » et ouvre la confirmation, qui reste montée', async () => {
    const u = rendre({ coque: true });
    await waitFor(() => expect(fiche()).not.toBeNull());
    await u.click(await screen.findByRole('button', { name: 'Plus d’actions' }));
    const liste = await waitFor(() => document.querySelector<HTMLElement>('[data-slot="autre-action-liste"]')!);
    await u.click(within(liste).getByText(FI.autre.annuler.texte));
    const dialogue = await screen.findByRole('dialog', { name: ANNULATION.titre });
    expect(ecritures()).toEqual([]);
    await u.type(within(dialogue).getByLabelText(ANNULATION.motif), 'Doublon de la demande 7');
    await u.click(within(dialogue).getByRole('button', { name: ANNULATION.confirmer }));
    await waitFor(() => expect(ecritures()).toEqual([{ chemin: '/api/maintenance-requests/8/status', methode: 'PUT', corps: { status: 'cancelled', reason: 'Doublon de la demande 7' } }]));
  });
});

describe('Fiche — envoyer au prestataire (AC4)', () => {
  it('choisir Cheikh Gueye et « Demain 9 h » envoie le compte et le créneau, puis la fiche passe au suivi', async () => {
    const u = rendre();
    await suggestion();
    await u.click(within(geste()).getByRole('button', { name: /Cheikh Gueye/ }));
    await u.click(within(geste()).getByRole('button', { name: FI.choix.creneaux.demain9 }));
    const envoyer = within(geste()).getByRole('button', { name: 'Envoyer à Cheikh Gueye' });
    expect(envoyer).toBeEnabled();
    await u.click(envoyer);

    await waitFor(() =>
      expect(ecritures()).toEqual([{ chemin: '/api/maintenance-requests/8', methode: 'PATCH', corps: { assigned_to: 181, scheduled_at: '2026-11-14T09:00:00Z' } }]),
    );
    // La fiche relue : la demande est confiée, le geste devient le suivi.
    await waitFor(() => expect(fiche()).toHaveAttribute('data-geste', 'suivi'));
    expect(within(geste()).getByText('Confiée à Cheikh Gueye')).toBeInTheDocument();
  });

  it('sans créneau choisi, l’assignation part sans `scheduled_at`', async () => {
    const u = rendre();
    await suggestion();
    await u.click(within(geste()).getByRole('button', { name: /Cheikh Gueye/ }));
    await u.click(within(geste()).getByRole('button', { name: 'Envoyer à Cheikh Gueye' }));
    await waitFor(() => expect(ecritures()[0]?.corps).toEqual({ assigned_to: 181, scheduled_at: null }));
  });

  it('sans créneau choisi, un passage à venir déjà fixé reste : la clé ne part pas (TCK-3995)', async () => {
    reseau.demande = demande({ scheduled_at: '2026-11-16T09:00:00Z' });
    const u = rendre();
    await suggestion();
    await u.click(within(geste()).getByRole('button', { name: /Cheikh Gueye/ }));
    await u.click(within(geste()).getByRole('button', { name: 'Envoyer à Cheikh Gueye' }));
    await waitFor(() => expect(ecritures()).toHaveLength(1));
    expect(ecritures()[0].corps).toEqual({ assigned_to: 181 });
  });

  it('sans suggestion, le carnet s’ouvre de lui-même', async () => {
    reseau.suggestions = [];
    reseau.carnet = [{ id: 3, user_id: 103, status: 'active', specialties: null, service_areas: ['Ouakam'], metadata: null, created_at: null, phone: null, user: { id: 103, first_name: 'Fatou', last_name: 'Sarr', email: 'f@example.test' } }];
    rendre();
    expect(await waitFor(() => within(geste()).getByRole('button', { name: /Fatou Sarr/ }))).toBeInTheDocument();
    expect(within(geste()).getByText(new RegExp('Aucun prestataire du carnet'))).toBeInTheDocument();
  });
});

// P281.04 (TCK-3369) — une lecture en échec n'est pas une liste vide.
describe('Fiche — suggestions non lues (TCK-3369)', () => {
  it('dit l’échec, jamais « aucun prestataire », laisse le carnet ouvert, et se relit', async () => {
    reseau.suggestions = null;
    reseau.carnet = [{ id: 3, user_id: 103, status: 'active', specialties: null, service_areas: null, metadata: null, phone: null, user: { id: 103, first_name: 'Fatou', last_name: 'Sarr' } }];
    const u = rendre();
    const relire = await waitFor(() => within(geste()).getByRole('button', { name: fr.maintenance.files.erreurCourte }));
    expect(geste().textContent).not.toMatch(/Aucun prestataire/);
    expect(await within(geste()).findByRole('button', { name: /Fatou Sarr/ })).toBeInTheDocument();
    reseau.suggestions = [SUGGESTION];
    await u.click(relire);
    expect(await suggestion()).toHaveTextContent('Cheikh Gueye');
    expect(within(geste()).queryByRole('button', { name: fr.maintenance.files.erreurCourte })).toBeNull();
  });
});

// P281.03 (TCK-3367) — le choix ne propose que ce que l'assignation accepte ; la relance, elle, lit le carnet entier.
describe('Fiche — le carnet où l’on choisit (TCK-3367)', () => {
  const carnetsLus = () =>
    reseau.appels
      .map((a) => new URL(a.chemin, 'http://api.test'))
      .filter((u) => u.pathname === '/api/agencies/1/service-providers')
      .map((u) => u.searchParams.get('filter[assignable]'));

  it('« Voir tout le carnet » demande les seuls prestataires assignables', async () => {
    const u = rendre();
    await suggestion();
    await u.click(within(geste()).getByRole('button', { name: FI.choix.voirLeCarnet }));
    await waitFor(() => expect(carnetsLus()).toEqual(['1']));
  });

  it('« Relancer » lit le carnet entier : un compte bloqué garde son numéro', async () => {
    reseau.demande = demande({ status: 'assigned', file: 'en_retard', assigned_to: 20, assignee: { id: 20, name: 'Oumy Samb' }, slot_overdue_days: 3 });
    rendre();
    await waitFor(() => expect(carnetsLus()).toEqual([null]));
  });
});

describe('Fiche — le locataire propose, et réassigner un passage à venir (TCK-4052)', () => {
  const confiee = { status: 'assigned', file: 'en_cours', assigned_to: 20, assignee: { id: 20, name: 'Oumy Samb' }, scheduled_at: '2026-11-15T09:00:00Z' } as const;

  it('les créneaux du locataire se lisent en tête ; « Fixer ce créneau » envoie l’instant choisi et le bloc disparaît', async () => {
    reseau.demande = demande({
      ...confiee,
      pending_reschedule_request: { id: 1, proposed_slots: ['2026-11-17T09:30:00Z', '2026-11-18T15:00:00Z'], note: null, requested_at: '2026-11-13T08:00:00Z' },
      abilities: { ...ABILITIES, can_set_schedule: true },
    });
    const u = rendre();
    const bloc = await waitFor(() => {
      const b = document.querySelector<HTMLElement>('[data-slot="le-locataire-propose"]');
      expect(b).not.toBeNull();
      return b!;
    });
    expect(within(bloc).getByText(/mardi 17 novembre 2026.*09:30/)).toBeInTheDocument();
    await u.click(within(bloc).getByRole('button', { name: /^Fixer ce créneau : mercredi 18 novembre 2026/ }));
    await waitFor(() => expect(document.querySelector('[data-slot="le-locataire-propose"]')).toBeNull());
    expect(ecritures().map((e) => e.corps)).toEqual([{ scheduled_at: '2026-11-18T15:00:00Z' }]);
  });

  it('`?geste=reassigner` ouvre le choix d’un autre prestataire sur un passage à venir, à qui peut assigner', async () => {
    reseau.recherche = 'geste=reassigner';
    reseau.demande = demande(confiee);
    rendre();
    await waitFor(() => expect(within(geste()).getByRole('heading', { name: new RegExp(FI.choix.titreReassigner) })).toBeInTheDocument());
    expect(await suggestion()).toHaveTextContent('Cheikh Gueye');
  });

  it('sans le droit d’assigner, `?geste=reassigner` n’ouvre rien', async () => {
    reseau.recherche = 'geste=reassigner';
    reseau.demande = demande({ ...confiee, abilities: { ...ABILITIES, can_assign: false } });
    rendre();
    await waitFor(() => expect(geste().querySelector('[data-slot="panneau-du-geste"]')).not.toBeNull());
  });
});

describe('Fiche — en retard : relancer', () => {
  const enRetard = (extra: Partial<InterventionEnFile> = {}) =>
    demande({
      id: 8,
      status: 'assigned',
      file: 'en_retard',
      assigned_to: 20,
      assignee: { id: 20, name: 'Oumy Samb' },
      scheduled_at: '2026-10-29T09:00:00Z',
      slot_overdue_days: 15,
      waiting_on: 'provider',
      abilities: { ...ABILITIES, transitions: ['in_progress', 'cancelled'] },
      ...extra,
    });

  it('WhatsApp au numéro du carnet, message prérempli', async () => {
    reseau.demande = enRetard();
    reseau.carnet = [{ id: 4, user_id: 20, status: 'active', specialties: null, service_areas: null, metadata: null, created_at: null, phone: '+221770000001', user: { id: 20, first_name: 'Oumy', last_name: 'Samb', email: 'o@example.test' } }];
    rendre();
    await waitFor(() => expect(fiche()).toHaveAttribute('data-geste', 'relancer'));
    const lien = await within(geste()).findByRole('link', { name: FI.geste.relancer });
    const href = new URL(lien.getAttribute('href')!);
    expect(href.host).toBe('wa.me');
    expect(href.pathname).toBe('/221770000001');
    expect(href.searchParams.get('text')).toContain('Nettoyage de la cage d’escalier');
    expect(within(geste()).getByRole('link', { name: FI.geste.appeler })).toHaveAttribute('href', expect.stringMatching(/^tel:/));
  });

  it('sans numéro joignable, la fiche dit pourquoi au lieu d’un lien mort', async () => {
    reseau.demande = enRetard();
    reseau.carnet = [];
    rendre();
    await waitFor(() => expect(fiche()).toHaveAttribute('data-geste', 'relancer'));
    expect(await within(geste()).findByText(/Oumy Samb n’est pas dans le carnet actif/)).toBeInTheDocument();
    expect(within(geste()).queryByRole('link', { name: FI.geste.relancer })).toBeNull();
  });

  it('P269.11 (TCK-3285) — carnet non lu : l’échec et « Réessayer », jamais « pas dans le carnet actif »', async () => {
    reseau.demande = enRetard();
    reseau.carnet = null;
    const u = rendre();
    await waitFor(() => expect(fiche()).toHaveAttribute('data-geste', 'relancer'));
    const reessayer = await within(geste()).findByRole('button', { name: 'Réessayer' });
    expect(within(geste()).queryByText(/carnet actif/)).toBeNull();
    reseau.carnet = [{ id: 4, user_id: 20, status: 'active', metadata: null, phone: '+221770000001', user: { id: 20, first_name: 'Oumy', last_name: 'Samb', email: 'o@example.test' } }];
    await u.click(reessayer);
    expect(await within(geste()).findByRole('link', { name: FI.geste.relancer })).toBeInTheDocument();
  });

  it('« Réassigner » ouvre le choix du prestataire', async () => {
    reseau.demande = enRetard();
    const u = rendre();
    await waitFor(() => expect(fiche()).toHaveAttribute('data-geste', 'relancer'));
    await u.click(within(geste()).getByRole('button', { name: FI.geste.reassigner }));
    expect(within(geste()).getByRole('heading', { name: new RegExp(FI.choix.titreReassigner) })).toBeInTheDocument();
  });
});

// TCK-2918 (e1, AC4) — le téléphone du demandeur, servi au seul personnel de l'agence du bien
// (ADR-0118 § 2) : le numéro, « Appeler » (`tel:`) et « WhatsApp » ; sans lui, aucun des trois.
describe('Fiche — joindre le demandeur (TCK-2918)', () => {
  const zone = () => document.querySelector<HTMLElement>('[data-slot="bien-et-demandeur"]')!;

  it('avec `requester.phone` : le numéro, « Appeler » en tel: et « WhatsApp »', async () => {
    reseau.demande = demande({ requester: { id: 10, name: 'Astou Seck', phone: '+221772041563' } });
    rendre();
    await waitFor(() => expect(fiche()).not.toBeNull());
    expect(within(zone()).getByText('+221 77 204 15 63')).toBeInTheDocument();
    const appeler = within(zone()).getByRole('link', { name: FI.joindre.appeler.replace('{nom}', 'Astou Seck') });
    expect(appeler.getAttribute('href')).toBe('tel:+221772041563');
    const whatsapp = within(zone()).getByRole('link', { name: FI.joindre.whatsapp.replace('{nom}', 'Astou Seck') });
    expect(whatsapp.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/221772041563\?text=/);
  });

  it('sans `phone` (bailleur, prestataire, autre agence) : ni numéro, ni « Appeler », ni « WhatsApp »', async () => {
    rendre();
    await waitFor(() => expect(fiche()).not.toBeNull());
    expect(zone().querySelector('[data-slot="telephone-du-demandeur"]')).toBeNull();
    expect(within(zone()).queryByRole('link', { name: /Appeler|WhatsApp/ })).toBeNull();
  });
});

// TCK-2918 (e1) — la raison d'une suggestion dit les créneaux dépassés du prestataire (ADR-0118 § 4).
describe('Fiche — créneaux dépassés d’une suggestion (TCK-2918)', () => {
  it('« 1 créneau dépassé » quand l’API en compte un ; rien quand il n’y en a pas', async () => {
    reseau.suggestions = [{ ...SUGGESTION, overdue_slots_count: 1 }, { ...SUGGESTION, id: 8, user_id: 182, name: 'Moussa Ba', overdue_slots_count: 0 }];
    rendre();
    const suggestions = await waitFor(() => {
      const s = [...document.querySelectorAll<HTMLElement>('[data-slot="suggestion"]')];
      if (s.length < 2) throw new Error('suggestions pas encore rendues');
      return s;
    });
    expect(suggestions[0].textContent).toMatch(/· 1 créneau dépassé/);
    expect(suggestions[1].textContent).not.toMatch(/dépassé/);
  });
});

// P281.08 (TCK-3375) — la même ligne dit que le prestataire a refusé CETTE demande, et quand ; il reste au choix.
describe('Fiche — un refus dit sur la suggestion (TCK-3375)', () => {
  it('« A refusé le … » après les créneaux dépassés ; rien sans refus ; il se choisit encore', async () => {
    reseau.suggestions = [
      { ...SUGGESTION, id: 8, user_id: 182, name: 'Moussa Ba', declined_at: null },
      { ...SUGGESTION, overdue_slots_count: 1, declined_at: '2026-11-12T09:00:00+00:00' },
    ];
    const u = rendre();
    const refuse = await waitFor(() => {
      const s = geste().querySelector<HTMLElement>('[data-slot="suggestion"][data-user="181"]');
      if (!s) throw new Error('pas encore de suggestion');
      return s;
    });
    expect(refuse.textContent).toMatch(/1 créneau dépassé · A refusé le 12 nov\./);
    expect(geste().querySelector('[data-user="182"]')!.textContent).not.toMatch(/refusé/);
    await u.click(within(refuse).getByRole('button', { name: /Cheikh Gueye/ }));
    expect(within(geste()).getByRole('button', { name: 'Envoyer à Cheikh Gueye' })).toBeEnabled();
  });
});

// TCK-2902 (e1, AC4) — le message vocal du locataire, sous sa description : rendu quand l'API le sert.
describe('Fiche — le message vocal du signalement (TCK-2902)', () => {
  const laDemande = () => document.querySelector<HTMLElement>('[data-slot="la-demande"]')!;
  const MEDIA = { photos: [], before_photos: [], completion_photos: [] };
  // La pastille joue par `new Audio()`, que jsdom ne sait pas jouer.
  beforeEach(() => vi.stubGlobal('Audio', class { pause() {} play() { return Promise.resolve(); } }));
  afterEach(() => vi.unstubAllGlobals());

  it('`voice_note.duration = 18` : « Message vocal · 0:18 » et un bouton de lecture', async () => {
    reseau.demande = demande({ media: { ...MEDIA, voice_note: { id: 3, url: 'https://api.test/voix?signature=x', duration: 18, mime_type: 'audio/webm' } } });
    rendre();
    await waitFor(() => expect(fiche()).not.toBeNull());
    const lecteur = within(laDemande()).getByRole('button', { name: 'Écouter le message vocal' });
    expect(lecteur).toHaveTextContent('Message vocal · 0:18');
  });

  it('sans `voice_note` (null, ou bloc `media` absent) : ni pastille ni lecture', async () => {
    reseau.demande = demande({ media: { ...MEDIA, voice_note: null } });
    rendre();
    await waitFor(() => expect(fiche()).not.toBeNull());
    expect(within(laDemande()).queryByRole('button', { name: 'Écouter le message vocal' })).toBeNull();
    expect(laDemande().textContent).not.toMatch(/Message vocal/);
  });

  it('une demande sans description, avec note : pas de paragraphe vide, la pastille seule', async () => {
    reseau.demande = demande({ description: null as unknown as string, media: { ...MEDIA, voice_note: { id: 3, url: 'https://api.test/voix', duration: 18, mime_type: 'audio/webm' } } });
    rendre();
    await waitFor(() => expect(fiche()).not.toBeNull());
    expect(laDemande().querySelector('p.whitespace-pre-wrap')).toBeNull();
    expect(within(laDemande()).getByRole('button', { name: 'Écouter le message vocal' })).toBeInTheDocument();
  });
});

// P305.05 (TCK-3593) — qui l'agence a invité pour CETTE demande, et s'il a rejoint sans répondre.
describe('Fiche — les invités de la demande (P305.05)', () => {
  const invites = () => document.querySelector<HTMLElement>('[data-slot="invites"]');

  it('« invitation envoyée le … », puis « a rejoint, n’a pas encore répondu », et l’échéance quand il y en a une', async () => {
    reseau.demande = demande({
      invited_providers: [
        { id: 5, name: 'Demba Sow', state: 'sent', invited_at: '2026-11-12T09:00:00+00:00', respond_by: '2026-11-14T09:00:00+00:00' },
        { id: 4, name: 'Awa Fall', state: 'accepted', invited_at: '2026-11-10T09:00:00+00:00', respond_by: null },
      ],
    });
    rendre();
    await waitFor(() => expect(invites()).not.toBeNull());
    const [envoyee, rejointe] = within(invites()!).getAllByRole('listitem');
    expect(envoyee).toHaveTextContent(/^Demba Sow · invitation envoyée le 12 nov\..*réponse attendue avant le 14 nov\./);
    expect(rejointe).toHaveTextContent(/^Awa Fall · a rejoint, n’a pas encore répondu$/);
    // L'agence garde la main : le choix d'un autre prestataire reste ouvert.
    expect(within(geste()).getByRole('button', { name: FI.choix.inviter })).toBeInTheDocument();
  });

  it('aucun invité, ou une API qui ne sert pas la clé : pas de liste', async () => {
    reseau.demande = demande({ invited_providers: [] });
    rendre();
    await waitFor(() => expect(fiche()).not.toBeNull());
    expect(invites()).toBeNull();
  });
});
