import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import fr from '@/messages/fr.json';
import { withIntl } from '@/test/intl';
import { styleCompile } from '@/test/__tests__/style-compile';
import { navigationDeTest } from '@/test/navigation-url';
import { AuditTrail } from '../AuditTrail';
import type { ActivityLogEntry } from '@/lib/queries/audit-logs';

/**
 * TCK-376 — le journal d'audit : recherche temporisée, objet cliquable, menu d'export accessible.
 *
 * Les trois défauts, mesurés le 2026-08-27 sur `origin/dev` :
 * chaque frappe changeait la clé de requête sur des pages de 50 lignes (dix caractères = dix
 * requêtes) ; la colonne « Objet » affichait `Property #12` en texte mort ; et le menu d'export
 * était un `<div>` piloté par un `useState`, sans `Escape`, sans clic extérieur, sans
 * `aria-expanded`.
 */

// TCK-1738 — les filtres et la page se lisent et s'écrivent dans l'URL.
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const mockFetchLogs = vi.fn();
/** Le VRAI `fetchAuditLogs`, gardé pour AC18b : il faut voir la requête qui part, pas l'objet. */
const vrai = vi.hoisted(() => ({
  fetchAuditLogs: null as null | ((...args: unknown[]) => Promise<unknown>),
}));

vi.mock('@/lib/queries/audit-logs', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/queries/audit-logs')>();
  vrai.fetchAuditLogs = reel.fetchAuditLogs as (...args: unknown[]) => Promise<unknown>;
  return { ...reel, fetchAuditLogs: (...args: unknown[]) => mockFetchLogs(...args) };
});

/**
 * TCK-601 — `apiRequest` simulé : la liste des membres (`GET /api/agencies/{id}/members`) et,
 * pour AC18b, le journal lui-même quand le test rend la main au vrai `fetchAuditLogs`.
 */
const apiRequestMock = vi.fn();
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiRequest: (...args: unknown[]) => apiRequestMock(...args),
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 1, agency_id: 7, roles: ['agency_admin'] },
    token: 'fake-token',
    isLoading: false,
  }),
}));

const MEMBRES = {
  data: [
    { id: 42, first_name: 'Moussa', last_name: 'Ndiaye', email: 'moussa@example.test' },
    { id: 43, first_name: 'Awa', last_name: 'Diop', email: 'awa@example.test' },
  ],
  meta: { total: 2, current_page: 1, last_page: 1, per_page: 100 },
  links: { first: null, last: null, prev: null, next: null },
};

const toastAdd = vi.fn();
vi.mock('@/components/ui/toast', () => ({
  useToast: () => ({ add: toastAdd }),
}));

function wrap(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return withIntl(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

function makeLog(overrides: Partial<{
  id: number;
  event: string;
  subject_type: string | null;
  subject_id: number | null;
  description: string;
}> = {}) {
  return {
    id: overrides.id ?? 1,
    log_name: 'default',
    event: overrides.event ?? 'updated',
    description: overrides.description ?? 'Mise à jour',
    causer_id: 3,
    causer_type: 'App\\Models\\User',
    causer: { id: 3, name: 'Awa Diop', email: 'awa@example.test' },
    subject_type: overrides.subject_type === undefined ? 'App\\Models\\Property' : overrides.subject_type,
    subject_id: overrides.subject_id === undefined ? 12 : overrides.subject_id,
    properties: null,
    created_at: '2026-08-01T10:00:00Z',
  };
}

function reponse(data: ActivityLogEntry[] = [makeLog()]) {
  return {
    data,
    meta: { total: data.length, current_page: 1, last_page: 1, per_page: 50 },
    links: { first: null, last: null, prev: null, next: null },
  };
}

/** Les filtres du dernier appel réellement parti au serveur. */
function derniersFiltres() {
  const appel = mockFetchLogs.mock.calls.at(-1);
  if (!appel) throw new Error('fetchAuditLogs n’a pas été appelé');
  return appel[1] as Record<string, unknown>;
}

/** Les appels dont le `search` n'est pas vide — les seuls que la frappe produit. */
function requetesDeRecherche() {
  return mockFetchLogs.mock.calls.filter(([, filtres]) => (filtres as { search?: string }).search);
}

/**
 * La cellule « Objet » de la première ligne du tableau.
 *
 * ⚠ Asynchrone : `DataState` rend un squelette tant que la requête est en vol, et il ne contient
 * aucun `role="row"`. Attendre le seul `fetchAuditLogs` ne suffit donc pas — c'est le rendu qui
 * suit qu'il faut attendre.
 */
async function celluleObjet() {
  const lignes = await screen.findAllByRole('row');
  // `row[0]` est l'en-tête ; les colonnes sont Date, Utilisateur, Action, Objet.
  return within(lignes[1]).getAllByRole('cell')[3];
}

describe('<AuditTrail> (TCK-376)', () => {
  beforeEach(() => {
    navigationDeTest.reinitialiser();
    mockFetchLogs.mockReset();
    toastAdd.mockReset();
    mockFetchLogs.mockResolvedValue(reponse());
    apiRequestMock.mockReset();
    apiRequestMock.mockResolvedValue(MEMBRES);
  });

  // ─── AC3 — dix caractères, au plus deux requêtes ───────────────────────────────────────────
  it('AC3 — dix caractères saisis déclenchent au plus 2 requêtes de recherche', async () => {
    render(wrap(<AuditTrail />));
    await waitFor(() => expect(mockFetchLogs).toHaveBeenCalled());

    const user = userEvent.setup();
    await user.type(screen.getByRole('searchbox', { name: 'Rechercher dans le journal' }), 'Ziguinchor');

    // Pendant la frappe, RIEN n'est parti — et l'attente se voit. Les deux ensemble : la
    // pastille seule serait verte avec une temporisation de 0 ms.
    expect(requetesDeRecherche()).toHaveLength(0);
    expect(screen.getByTestId('console-search-pending')).toBeInTheDocument();

    await waitFor(() => expect(requetesDeRecherche().length).toBeGreaterThanOrEqual(1));
    expect(requetesDeRecherche().length).toBeLessThanOrEqual(2);
    expect(derniersFiltres().search).toBe('Ziguinchor');
  });

  it('AC3 — le résultat pour une même saisie est identique : la temporisation ne change QUE le quand', async () => {
    render(wrap(<AuditTrail />));
    await waitFor(() => expect(mockFetchLogs).toHaveBeenCalled());

    const user = userEvent.setup();
    await user.type(screen.getByRole('searchbox', { name: 'Rechercher dans le journal' }), 'Ziguinchor');
    await waitFor(() => expect(requetesDeRecherche().length).toBeGreaterThanOrEqual(1));

    const filtres = derniersFiltres();
    expect(filtres.search).toBe('Ziguinchor');
    expect(filtres.per_page).toBe(50);
    expect(filtres.page).toBe(1);
  });

  it('AC3 — chercher depuis la page 3 ramène à la page 1', async () => {
    mockFetchLogs.mockResolvedValue({
      data: [makeLog()],
      meta: { total: 200, current_page: 1, last_page: 4, per_page: 50 },
      links: { first: null, last: null, prev: null, next: null },
    });
    render(wrap(<AuditTrail />));
    await screen.findAllByRole('row');

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /suivant/i }));
    await waitFor(() => expect(derniersFiltres().page).toBe(2));

    await user.type(screen.getByRole('searchbox', { name: 'Rechercher dans le journal' }), 'Saly');
    await waitFor(() => expect(requetesDeRecherche().length).toBeGreaterThanOrEqual(1));
    expect(derniersFiltres().page).toBe(1);
  });

  // ─── AC4 — la colonne « Objet » mène quelque part, ou ne promet rien ───────────────────────
  it('AC4 — un objet doté d’un écran devient un lien vers cet écran', async () => {
    mockFetchLogs.mockResolvedValue(reponse([
      makeLog({ subject_type: 'App\\Models\\Property', subject_id: 12 }),
    ]));
    render(wrap(<AuditTrail />));
    await waitFor(() => expect(mockFetchLogs).toHaveBeenCalled());

    const lien = await within(await celluleObjet()).findByRole('link');
    expect(lien).toHaveAttribute('href', '/app/properties/12');
    // TCK-2676 — le libellé, plus « Property #12 » ; le nom du modèle au survol.
    expect(lien).toHaveTextContent(/^Bien immobilier n° 12$/);
    expect(lien).toHaveAttribute('title', 'Property #12');
  });

  it.each([
    ['App\\Models\\Booking', 7, '/app/bookings/7'],
    ['App\\Models\\Lease', 3, '/app/leases/3'],
    ['App\\Models\\Customer', 88, '/app/customers/88'],
  ])('AC4 — %s #%i mène à %s', async (subject_type, subject_id, href) => {
    mockFetchLogs.mockResolvedValue(reponse([makeLog({ subject_type, subject_id })]));
    render(wrap(<AuditTrail />));
    await waitFor(() => expect(mockFetchLogs).toHaveBeenCalled());

    expect(await within(await celluleObjet()).findByRole('link')).toHaveAttribute('href', href);
  });

  // Les deux types SANS écran sont dans le sélecteur de filtre du journal lui-même : c'est
  // exactement le cas qu'une résolution par convention (`Property` → `/properties`) aurait
  // envoyé sur un 404.
  it.each([
    ['App\\Models\\Invoice', 9, 'Facture'],
    ['App\\Models\\User', 4, 'Utilisateur'],
  ])('AC4 — %s n’a pas d’écran : la cellule reste du texte', async (subject_type, subject_id, libelle) => {
    mockFetchLogs.mockResolvedValue(reponse([makeLog({ subject_type, subject_id })]));
    render(wrap(<AuditTrail />));
    await waitFor(() => expect(mockFetchLogs).toHaveBeenCalled());

    const cellule = await celluleObjet();
    expect(within(cellule).queryByRole('link')).not.toBeInTheDocument();
    // Le libellé, lui, ne disparaît PAS : le journal continue de dire de quoi il parle.
    expect(cellule).toHaveTextContent(`${libelle} n° ${subject_id}`);
  });

  it('AC4 — une ligne sans objet rend un tiret, jamais un lien', async () => {
    mockFetchLogs.mockResolvedValue(reponse([
      makeLog({ subject_type: null, subject_id: null }),
    ]));
    render(wrap(<AuditTrail />));
    await waitFor(() => expect(mockFetchLogs).toHaveBeenCalled());

    const cellule = await celluleObjet();
    expect(within(cellule).queryByRole('link')).not.toBeInTheDocument();
    expect(cellule).toHaveTextContent('—');
  });

  it('AC4 — un type connu SANS identifiant ne rend pas de lien', async () => {
    mockFetchLogs.mockResolvedValue(reponse([
      makeLog({ subject_type: 'App\\Models\\Property', subject_id: null }),
    ]));
    render(wrap(<AuditTrail />));
    await waitFor(() => expect(mockFetchLogs).toHaveBeenCalled());

    const cellule = await celluleObjet();
    expect(within(cellule).queryByRole('link')).not.toBeInTheDocument();
    expect(cellule).toHaveTextContent(/^Bien immobilier$/);
  });

  // ─── AC5 — le menu d'export passe par la primitive du dépôt ────────────────────────────────
  describe('AC5 — menu d’export', () => {
    async function ouvre() {
      const user = userEvent.setup();
      render(wrap(<AuditTrail />));
      await waitFor(() => expect(mockFetchLogs).toHaveBeenCalled());
      const declencheur = screen.getByRole('button', { name: 'Exporter' });
      await user.click(declencheur);
      await screen.findByRole('menu');
      return { user, declencheur };
    }

    it('porte un nom accessible et annonce son état', async () => {
      const { declencheur } = await ouvre();
      // `aria-expanded` : ce que le `<div>` piloté par `useState` ne pouvait pas dire.
      expect(declencheur).toHaveAttribute('aria-expanded', 'true');
      expect(declencheur).toHaveAttribute('aria-haspopup');
    });

    it('propose CSV et XLSX, et rien d’autre', async () => {
      await ouvre();
      const items = within(screen.getByRole('menu')).getAllByRole('menuitem');
      expect(items.map((i) => i.textContent)).toEqual(['CSV', 'Excel (XLSX)']);
    });

    it('se ferme à Escape', async () => {
      const { user, declencheur } = await ouvre();
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
      expect(declencheur).toHaveAttribute('aria-expanded', 'false');
    });

    it('se ferme au clic extérieur', async () => {
      const { user, declencheur } = await ouvre();
      await user.click(document.body);
      await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
      expect(declencheur).toHaveAttribute('aria-expanded', 'false');
    });

    it('déclenche l’export au clic sur un élément', async () => {
      const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
        void input;
        return new Response('col1,col2', {
          status: 200,
          headers: { 'Content-Disposition': 'attachment; filename="audit.csv"' },
        });
      });
      vi.stubGlobal('fetch', fetchSpy);
      // jsdom ne fournit pas `createObjectURL`.
      vi.stubGlobal('URL', Object.assign(URL, {
        createObjectURL: () => 'blob:fake',
        revokeObjectURL: () => {},
      }));

      const { user } = await ouvre();
      await user.click(screen.getByRole('menuitem', { name: 'CSV' }));

      await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
      expect(String(fetchSpy.mock.calls[0][0])).toContain('format=csv');
      vi.unstubAllGlobals();
    });
  });

  /**
   * Ce fichier ne doit plus contenir de `useState` d'ouverture écrit à la main — c'est la
   * seconde moitié de l'AC5, et elle ne se lit pas depuis le DOM : un menu conforme rendu par
   * un état maison cocherait tous les tests ci-dessus.
   */
  it('AC5 — le fichier ne réimplémente plus l’ouverture du menu', async () => {
    const { readFile } = await import('node:fs/promises');
    const { resolve } = await import('node:path');
    const source = await readFile(
      resolve(process.cwd(), 'src/components/admin/AuditTrail.tsx'),
      'utf8',
    );
    // ⚠ On ne cherche PAS le nom `showExportMenu` : le renommer suffirait à recocher.
    // On énumère les `useState` du fichier et on refuse tout NOM d'état d'ouverture, quel
    // qu'il soit — c'est la propriété que l'AC nomme, pas l'identifiant qu'elle portait.
    const etats = [...source.matchAll(/const\s+\[\s*(\w+)\s*,/g)].map((m) => m[1]);
    expect(etats).not.toHaveLength(0); // le fichier a bien des états : l'extraction marche
    expect(etats.filter((n) => /open|ouvert|show|menu|visible|expanded/i.test(n))).toEqual([]);
    expect(source).toContain('DropdownMenuTrigger');
  });
});

/**
 * TCK-601 · AC18b — le journal de l'agence se filtre par membre, et une ligne sans acteur se lit.
 *
 * Mesuré sur le code d'avant (2026-10-08) : aucun choix de membre — l'API acceptait
 * `filter[causer_id]` et `fetchAuditLogs` savait l'envoyer, mais rien à l'écran ne le posait —, et
 * une ligne au `causer` nul rendait le littéral anglais `system`, dans les trois langues.
 */
describe('<AuditTrail> — membre et acteur système (TCK-601 · AC18b)', () => {
  beforeEach(() => {
    navigationDeTest.reinitialiser();
    mockFetchLogs.mockReset();
    toastAdd.mockReset();
    apiRequestMock.mockReset();
  });

  /** Les URL réellement demandées à l'API par le journal (pas la liste des membres). */
  function urlsDuJournal(): URL[] {
    return apiRequestMock.mock.calls
      .map(([chemin]) => String(chemin))
      .filter((chemin) => chemin.startsWith('/api/activity-log'))
      .map((chemin) => new URL(chemin, 'http://api.test'));
  }

  it('le choix d’un membre part au serveur en filter[causer_id], et revient à la page 1', async () => {
    // Le vrai `fetchAuditLogs` : c'est la requête qui part qu'on juge, pas l'objet de filtres.
    mockFetchLogs.mockImplementation((...args: unknown[]) => vrai.fetchAuditLogs!(...args));
    apiRequestMock.mockImplementation(async (chemin: string) => (
      chemin.startsWith('/api/agencies/7/members') ? MEMBRES : reponse()
    ));

    render(wrap(<AuditTrail />));
    await waitFor(() => expect(urlsDuJournal().length).toBeGreaterThan(0));
    expect(urlsDuJournal().at(-1)!.searchParams.has('filter[causer_id]')).toBe(false);

    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: 'Filtrer par membre' }));
    const options = await screen.findAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual([
      'Tous les membres', 'Moussa Ndiaye', 'Awa Diop',
    ]);
    await user.click(screen.getByRole('option', { name: 'Moussa Ndiaye' }));

    await waitFor(() => expect(urlsDuJournal().at(-1)!.searchParams.get('filter[causer_id]')).toBe('42'));
    expect(urlsDuJournal().at(-1)!.searchParams.get('page')).toBe('1');

    // La liste des membres est lue en sparse fieldsets, sur l'agence de l'utilisateur.
    const appelMembres = apiRequestMock.mock.calls
      .map(([chemin]) => String(chemin))
      .find((chemin) => chemin.startsWith('/api/agencies/7/members'));
    expect(appelMembres).toBeDefined();
    expect(new URL(appelMembres!, 'http://api.test').searchParams.get('fields[users]'))
      .toBe('id,first_name,last_name,email');
  });

  it('« Tous les membres » retire le filtre', async () => {
    mockFetchLogs.mockResolvedValue(reponse());
    apiRequestMock.mockResolvedValue(MEMBRES);
    render(wrap(<AuditTrail />));
    await waitFor(() => expect(mockFetchLogs).toHaveBeenCalled());

    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: 'Filtrer par membre' }));
    await user.click(await screen.findByRole('option', { name: 'Awa Diop' }));
    await waitFor(() => expect(derniersFiltres().causer_id).toBe(43));

    await user.click(screen.getByRole('combobox', { name: 'Filtrer par membre' }));
    await user.click(await screen.findByRole('option', { name: 'Tous les membres' }));
    await waitFor(() => expect(derniersFiltres().causer_id).toBeUndefined());
  });

  it.each([
    ['fr', 'Système'],
    ['en', 'System'],
    ['wo', 'Sistem'],
  ] as const)('une ligne sans acteur se lit « %s » → %s', async (locale, attendu) => {
    mockFetchLogs.mockResolvedValue(reponse([
      { ...makeLog(), causer: null, causer_id: null, causer_type: null },
    ]));
    apiRequestMock.mockResolvedValue(MEMBRES);
    render(withIntl(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AuditTrail />
      </QueryClientProvider>,
      locale,
    ));

    const lignes = await screen.findAllByRole('row');
    // Colonnes : Date, Utilisateur, Action, Objet.
    const acteur = within(lignes[1]).getAllByRole('cell')[1];
    expect(acteur).toHaveTextContent(attendu);
    expect(acteur.textContent).not.toBe('system');
  });

  // P06.09 (TCK-2336) — l'inconnu se lit par sa DESCRIPTION, plus par son code. TCK-2676 : sans
  // description qui soit une phrase, « Autre action », le code au survol — jamais brut à l'écran.
  it('un événement métier porte son libellé, un événement inconnu se lit par sa description', async () => {
    mockFetchLogs.mockResolvedValue(reponse([
      makeLog({ id: 1, event: 'agent_suspended', description: 'agent_suspended' }),
      makeLog({ id: 2, event: 'evenement_de_demain', description: 'Agent invité' }),
      { ...makeLog({ id: 3, event: 'evenement_sans_description' }), description: null },
    ]));
    apiRequestMock.mockResolvedValue(MEMBRES);
    render(wrap(<AuditTrail />));

    const lignes = await screen.findAllByRole('row');
    expect(within(lignes[1]).getAllByRole('cell')[2]).toHaveTextContent(/^Agent suspendu$/);
    expect(within(lignes[2]).getAllByRole('cell')[2]).toHaveTextContent(/^Agent invité$/);
    expect(within(lignes[3]).getAllByRole('cell')[2]).toHaveTextContent(/^Autre action$/);
    expect(within(lignes[3]).getByTitle('evenement_sans_description')).toBeInTheDocument();
  });

  it('TCK-3301 — les bailleurs passés au repreneur se lisent par leur libellé', async () => {
    mockFetchLogs.mockResolvedValue(reponse([
      makeLog({ event: 'owner_referents', description: 'agent_handover.owner_referents', subject_type: 'App\\Models\\User', subject_id: 7 }),
    ]));
    apiRequestMock.mockResolvedValue(MEMBRES);
    render(wrap(<AuditTrail />));

    const lignes = await screen.findAllByRole('row');
    expect(within(lignes[1]).getAllByRole('cell')[2]).toHaveTextContent(/^Bailleurs transmis à un autre agent$/);
  });

  it('P06.09 — la description brute quitte l’écran : plus de colonne « Description »', async () => {
    mockFetchLogs.mockResolvedValue(reponse([
      makeLog({ id: 1, event: 'exported', description: 'Exported audit trail' }),
    ]));
    apiRequestMock.mockResolvedValue(MEMBRES);
    render(wrap(<AuditTrail />));

    const lignes = await screen.findAllByRole('row');
    expect(within(lignes[1]).getAllByRole('cell')[2]).toHaveTextContent(/^Export$/);
    expect(screen.queryByRole('columnheader', { name: 'Description' })).not.toBeInTheDocument();
    expect(screen.queryByText('Exported audit trail')).not.toBeInTheDocument();
  });
  // ─── TCK-2676 — des mots et non des codes ──────────────────────────────────────────────────
  it('TCK-2676 AC4 — une réservation expirée ne montre ni `booking_expired` ni `Booking #276`', async () => {
    mockFetchLogs.mockResolvedValue(reponse([
      makeLog({ event: 'booking_expired', description: 'booking_expired', subject_type: 'App\\Models\\Booking', subject_id: 276 }),
    ]));
    render(wrap(<AuditTrail />));

    const lignes = await screen.findAllByRole('row');
    const ligne = lignes[1];
    expect(ligne.textContent).not.toContain('booking_expired');
    expect(ligne.textContent).not.toContain('Booking');
    expect(within(ligne).getAllByRole('cell')[2]).toHaveTextContent(/^Réservation expirée$/);
    expect(within(ligne).getAllByRole('cell')[3]).toHaveTextContent(/^Réservation n° 276$/);
    // Les codes restent au survol, pour le support.
    expect(within(ligne).getByTitle('booking_expired')).toBeInTheDocument();
    expect(within(ligne).getByRole('link')).toHaveAttribute('title', 'Booking #276');
  });

  it('TCK-2676 — aucune valeur d’API rendue brute : événements, types d’objet, inconnus compris', async () => {
    // Les couples relevés sur le journal de démo d'une agence (`activity_log` où `agency_id` est
    // posé, 2026-11-11), plus un événement et un type d'objet que le front ne connaît pas.
    const RELEVES: [string, string, string][] = [
      ['created', 'created', 'App\\Models\\LeasePayment'],
      ['updated', 'updated', 'App\\Models\\CustomerNote'],
      ['paid', 'marked as paid', 'App\\Models\\LeasePayment'],
      ['booking_expired', 'booking_expired', 'App\\Models\\Booking'],
      ['super_admin_subscription_assigned', 'Agency subscription assigned', 'App\\Models\\AgencySubscription'],
      ['property.report_resolved', 'property.report_resolved', 'App\\Models\\Property'],
      ['kyc_submitted', 'Dossier KYC soumis', 'App\\Models\\KycDossier'],
      ['invitation_accepted', 'invitation_accepted', 'App\\Models\\Invitation'],
      ['agent_invited', 'agent_invited', 'App\\Models\\Invitation'],
      ['owner_onboarding_completed', 'owner_onboarding_completed', 'App\\Models\\Profiles\\OwnerProfile'],
      ['sp_collaboration_added', 'sp_collaboration_added', 'App\\Models\\Profiles\\ServiceProviderAgencyCollaboration'],
      ['host_individual_onboarded', 'host_individual_onboarded', 'App\\Models\\Agency'],
      ['created', 'created', 'App\\Models\\Profiles\\AgentProfile'],
      ['created', 'created', 'App\\Models\\BookingPayment'],
      ['updated', 'updated', 'App\\Models\\CommissionEntry'],
      ['evenement_de_demain', 'evenement_de_demain', 'App\\Models\\Gadget'],
    ];
    mockFetchLogs.mockResolvedValue(reponse(RELEVES.map(([event, description, subject_type], i) =>
      makeLog({ id: i + 1, event, description, subject_type, subject_id: 100 + i }))));
    render(wrap(<AuditTrail />));

    const lignes = (await screen.findAllByRole('row')).slice(1);
    expect(lignes).toHaveLength(RELEVES.length);
    lignes.forEach((ligne, i) => {
      const [event, description, fqcn] = RELEVES[i];
      const court = fqcn.split('\\').pop() as string;
      const [, , action, objet] = within(ligne).getAllByRole('cell');
      expect(action.textContent, `ligne ${event}`).not.toContain(event);
      // Ni le code, ni une description qui en a la forme (`created`, `marked as paid` en anglais).
      expect(action.textContent, `ligne ${event}`).not.toMatch(/^[a-z0-9_. -]+$/);
      if (description !== 'Dossier KYC soumis') expect(action.textContent).not.toBe(description);
      // Un événement relevé a sa phrase : « Autre action » est réservé à l'inconnu.
      if (event !== 'evenement_de_demain') expect(action.textContent, `ligne ${event}`).not.toBe('Autre action');
      expect(objet.textContent, `objet ${fqcn}`).not.toContain('#');
      expect(objet.textContent, `objet ${fqcn}`).toMatch(/^\D+ n° \d+$/);
      // Un nom de modèle composé (`LeasePayment`, `AgentProfile`) n'est jamais un mot français.
      if (/[a-z][A-Z]/.test(court)) expect(objet.textContent, `objet ${fqcn}`).not.toContain(court);
    });
    expect(within(lignes.at(-1) as HTMLElement).getAllByRole('cell')[2]).toHaveTextContent(/^Autre action$/);
    expect(within(lignes.at(-1) as HTMLElement).getAllByRole('cell')[3]).toHaveTextContent(/^Autre objet n° 115$/);
  });

  it('TCK-2676 — un identifiant long se lit tel quel, sans séparateur de milliers', async () => {
    mockFetchLogs.mockResolvedValue(reponse([
      makeLog({ subject_type: 'App\\Models\\LeasePayment', subject_id: 12345 }),
    ]));
    render(wrap(<AuditTrail />));
    expect(await celluleObjet()).toHaveTextContent(/^Paiement de loyer n° 12345$/);
  });

  it('TCK-2869 — la visite confirmée par le bailleur se nomme et mène à la fiche de la visite', async () => {
    mockFetchLogs.mockResolvedValue(reponse([
      makeLog({ event: 'visit.confirmed_by_owner', description: 'visit.confirmed_by_owner', subject_type: 'App\\Models\\PropertyVisit', subject_id: 41 }),
    ]));
    render(wrap(<AuditTrail />));
    const lignes = await screen.findAllByRole('row');
    const ligne = lignes[1];
    expect(within(ligne).getAllByRole('cell')[2]).toHaveTextContent(/^Visite confirmée par le bailleur$/);
    const lien = within(within(ligne).getAllByRole('cell')[3]).getByRole('link');
    expect(lien).toHaveTextContent(/^Visite n° 41$/);
    expect(lien).toHaveAttribute('href', '/app/visits/41');
  });

  it('TCK-2676 — la date au format commun, plus « 01/08/2026 10:00 »', async () => {
    mockFetchLogs.mockResolvedValue(reponse());
    render(wrap(<AuditTrail />));
    const lignes = await screen.findAllByRole('row');
    const date = within(lignes[1]).getAllByRole('cell')[0];
    expect(date).toHaveTextContent('1 août 2026, 10:00');
    expect(date.textContent).not.toMatch(/\d{2}\/\d{2}\/\d{4}/);
  });

  /**
   * Chaque événement qu'écrit l'API a son libellé, sauf ceux de la console de la plateforme
   * (`super_admin_*`, `radar_*`, `ops_*`, `search_alias_*`), qu'une agence ne lit pas. Sans
   * libellé, la ligne se lirait « Autre action » : pas brute, mais muette.
   *
   * ⚠ CE QU'IL VOIT : `->event('x')`, `->event($c ? 'x' : 'y')` et les constantes `…EVENT = 'x'`.
   * Il ne voit PAS un nom passé par variable (`->event($category)` de la passation d'un agent,
   * `$this->log($collaboration, $actor, 'x')`…) : ceux-là ont leur libellé, posé à la main.
   */
  it('TCK-2676 — chaque événement d’agence écrit par l’API a son libellé', () => {
    const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..', 'takussan-api', 'app');
    const evenements = new Set<string>();
    for (const f of readdirSync(racine, { recursive: true }) as string[]) {
      if (!f.endsWith('.php')) continue;
      const php = readFileSync(join(racine, f), 'utf8');
      for (const m of php.matchAll(/->event\('([a-z_.]+)'\)/g)) evenements.add(m[1]);
      for (const m of php.matchAll(/->event\(\$\w+ \? '([a-z_.]+)' : '([a-z_.]+)'\)/g)) evenements.add(m[1]).add(m[2]);
      if (/->event\((?:self|static|\w+)::\w*EVENT\)/.test(php)) {
        for (const m of php.matchAll(/const \w*EVENT = '([a-z_.]+)';/g)) evenements.add(m[1]);
      }
    }
    expect(evenements.size, 'aucun événement relevé — la garde n’aurait rien vérifié').toBeGreaterThan(50);
    const libelles = fr.admin.audit.events as Record<string, string>;
    const sansLibelle = [...evenements]
      .filter((e) => !/^(super_admin_|radar_|ops_|search_alias_)/.test(e))
      .filter((e) => !libelles[e.replace(/\./g, '_')]);
    expect(sansLibelle).toEqual([]);
  });
});

/** TCK-3426 (P288.08) — collé à toute taille, le bloc de filtres prenait 522 px sur 844 au téléphone debout. */
describe('<AuditTrail> — le bloc de filtres ne colle que s’il reste de quoi lire', () => {
  const styleDuBloc = async () => {
    navigationDeTest.reinitialiser();
    mockFetchLogs.mockResolvedValue(reponse());
    apiRequestMock.mockResolvedValue(MEMBRES);
    render(wrap(<AuditTrail />));
    const recherche = await screen.findByRole('searchbox', { name: 'Rechercher dans le journal' });
    const bloc = recherche.closest<HTMLElement>('.rounded-xl.shadow-sm')!;
    return styleCompile(bloc.className);
  };

  it.each([
    ['téléphone debout', 390, 844, undefined],
    ['juste sous `md`', 767, 1024, undefined],
    ['téléphone couché', 844, 390, undefined],
    ['30 rem de haut', 1440, 480, undefined],
    ['juste au-dessus', 768, 481, 'sticky'],
    ['tablette', 820, 1180, 'sticky'],
    ['bureau', 1440, 900, 'sticky'],
  ])('%s (%i × %i)', async (_cas, largeur, hauteur, position) => {
    expect((await styleDuBloc())({ largeur, hauteur }).position).toBe(position);
  });
});
