/**
 * TCK-2581 — « Créer sa fiche » depuis « Et maintenant ? » : le visiteur sans fiche arrive sur
 * `/app/customers/new?visite=<id>`, la page RELIT la visite au serveur, et le formulaire part du nom
 * et du numéro qu'elle porte (création seulement ; un champ vide ne masque pas le défaut).
 *
 * L'URL ne porte que l'identifiant de la visite (vérification du 2026-11-11) : `?telephone=` mettait
 * le numéro du visiteur dans l'historique, les journaux et l'en-tête `Referer`. La page ne lit plus
 * aucun nom ni numéro dans l'URL.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api';
import { withIntl } from '@/test/intl';
import { avecRequetes } from '@/test/requetes';
import { CustomerForm } from '../CustomerForm';

const routeur = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: routeur.refresh, back: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/app/customers/new',
  useSearchParams: () => new URLSearchParams(),
  notFound: vi.fn(),
  redirect: vi.fn(),
}));
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());

const serveur = vi.hoisted(() => ({ lire: vi.fn(), jeton: 'jeton' as string | undefined }));
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiRequest: serveur.lire,
}));
vi.mock('@/lib/session', () => ({ getToken: async () => serveur.jeton }));

const createCustomerAction = vi.fn();
vi.mock('@/app/actions/dashboard-customers', () => ({
  createCustomerAction: (...args: unknown[]) => createCustomerAction(...args),
  updateCustomerAction: vi.fn(),
}));

const { default: NouveauClient } = await import('@/app/(dashboard)/app/customers/new/page');

/**
 * La visite telle que l'API la rend au personnel de l'agence du bien (`PropertyVisitResource`). La
 * carte (`visitor_display`) et les champs saisis DIFFÈRENT exprès : seule la carte doit préremplir,
 * et une fixture où les deux coïncident ne départagerait pas les deux sources.
 */
const VISITE_SANS_FICHE = {
  id: 228,
  property_id: 40,
  customer: null,
  visitor_name: 'Saisi PARLEVISITEUR',
  visitor_phone: '+221779999999',
  visitor_display: { name: 'Mouhamed Fall', phone: '+221770001122', kind: 'anonymous', visits_on_property: 1 },
  // TCK-2716 — le droit, que l'API calcule par le prédicat de `POST /api/customers`.
  abilities: { manage: true, create_customer: true },
};

// TCK-2590 — la page ouvre la création en deux temps (`CreationDuClient`), dont la sonde de doublon
// lit l'API par React Query.
async function page(recherche: Record<string, string>) {
  const client = new QueryClient();
  const arbre = async () =>
    avecRequetes(withIntl(<QueryClientProvider client={client}>{await NouveauClient({ searchParams: Promise.resolve(recherche) })}</QueryClientProvider>));
  const { rerender } = render(await arbre());
  /** Ce que fait `router.refresh()` : la page relue, l'état des composants gardé. */
  return { relire: async () => rerender(await arbre()) };
}

/** La création en deux temps : « Continuer », puis « Créer la fiche de … ». */
async function creerEnDeuxTemps(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Continuer' }));
  await user.click(await screen.findByRole('button', { name: /^Créer la fiche/ }));
}

describe('CustomerForm — prérempli depuis la visite (TCK-2581)', () => {
  beforeEach(() => {
    createCustomerAction.mockReset();
    serveur.lire.mockReset();
    serveur.jeton = 'jeton';
    routeur.refresh.mockReset();
  });

  it('part du prénom, du nom et du numéro du visiteur, et les envoie', async () => {
    createCustomerAction.mockResolvedValueOnce({ ok: true, data: { id: 9 } });
    const user = userEvent.setup();
    render(avecRequetes(withIntl(<CustomerForm mode="create" initial={{ first_name: 'Mouhamed', last_name: 'Fall', phone: '+221770001122' }} onSuccess={vi.fn()} />)));

    expect(screen.getByLabelText(/Prénom/)).toHaveValue('Mouhamed');
    expect(screen.getByLabelText(/^Nom/)).toHaveValue('Fall');
    await user.click(screen.getByRole('button', { name: 'Créer le client' }));
    await waitFor(() => expect(createCustomerAction).toHaveBeenCalledTimes(1));
    expect(createCustomerAction.mock.calls[0][0]).toMatchObject({ first_name: 'Mouhamed', last_name: 'Fall' });
    expect(String((createCustomerAction.mock.calls[0][0] as { phone?: string }).phone).replace(/\D/g, '')).toBe('221770001122');
  });

  it('un champ vide ne masque pas le défaut', () => {
    render(avecRequetes(withIntl(<CustomerForm mode="create" initial={{ first_name: 'Mouhamed', last_name: '' }} onSuccess={vi.fn()} />)));
    expect(screen.getByLabelText(/Prénom/)).toHaveValue('Mouhamed');
    expect(screen.getByLabelText(/^Nom/)).toHaveValue('');
  });

  it('`?visite=228` : la page relit la visite avec le jeton du lecteur, et le formulaire en part', async () => {
    serveur.lire.mockResolvedValueOnce({ data: VISITE_SANS_FICHE });
    createCustomerAction.mockResolvedValueOnce({ ok: true, data: { id: 9 } });
    await page({ visite: '228' });

    expect(serveur.lire).toHaveBeenCalledWith('/api/property-visits/228', expect.objectContaining({ token: 'jeton' }));
    expect(screen.getByLabelText(/Prénom/)).toHaveValue('Mouhamed');
    expect(screen.getByLabelText(/^Nom/)).toHaveValue('Fall');
    await creerEnDeuxTemps(userEvent.setup());
    await waitFor(() => expect(createCustomerAction).toHaveBeenCalledTimes(1));
    expect(String((createCustomerAction.mock.calls[0][0] as { phone?: string }).phone).replace(/\D/g, '')).toBe('221770001122');
    // TCK-2716 — la fiche part avec sa visite d'origine : l'API l'y rattache.
    expect(createCustomerAction.mock.calls[0][0]).toMatchObject({ property_visit_id: 228 });
  });

  it('TCK-2716 (AC5) — `abilities.create_customer` faux, la carte du visiteur servie : formulaire vierge, et la fiche part sans visite', async () => {
    // Le cas que TCK-2717 rendra réel pour le bailleur : la carte lui sera servie, le droit non.
    serveur.lire.mockResolvedValueOnce({ data: { ...VISITE_SANS_FICHE, abilities: { manage: false, create_customer: false } } });
    createCustomerAction.mockResolvedValueOnce({ ok: true, data: { id: 9 } });
    await page({ visite: '228' });

    expect(screen.getByLabelText(/Prénom/)).toHaveValue('');
    expect(screen.getByLabelText(/^Nom/)).toHaveValue('');
    expect(document.body.innerHTML).not.toMatch(/770001122|Mouhamed/);

    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/Prénom/), 'Awa');
    await user.type(screen.getByLabelText(/^Nom/), 'Ba');
    await user.type(screen.getByLabelText('Téléphone'), '77 123 45 67');
    await creerEnDeuxTemps(user);
    await waitFor(() => expect(createCustomerAction).toHaveBeenCalledTimes(1));
    expect(createCustomerAction.mock.calls[0][0]).not.toHaveProperty('property_visit_id');
  });

  it('TCK-2716 — une réponse sans `abilities` (lecture de liste, API d’avant) ne préremplit rien', async () => {
    const { abilities: _droit, ...sansDroit } = VISITE_SANS_FICHE;
    serveur.lire.mockResolvedValueOnce({ data: sansDroit });
    await page({ visite: '228' });
    expect(screen.getByLabelText(/Prénom/)).toHaveValue('');
  });

  it('un nom et un numéro posés dans l’URL ne préremplissent RIEN', async () => {
    await page({ prenom: 'Mouhamed', nom: 'Fall', telephone: '+221770001122' });
    expect(serveur.lire).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/Prénom/)).toHaveValue('');
    expect(screen.getByLabelText(/^Nom/)).toHaveValue('');
  });

  it.each([401, 403, 404])('une visite refusée ou introuvable (%i) : une fiche vierge, sans message', async (statut) => {
    serveur.lire.mockRejectedValueOnce(new ApiError(statut, { message: 'x' }));
    await page({ visite: '228' });
    expect(screen.getByLabelText(/Prénom/)).toHaveValue('');
    expect(screen.queryByText('Impossible de charger cette visite.')).not.toBeInTheDocument();
  });

  it('un identifiant invalide : une fiche vierge, sans lecture', async () => {
    await page({ visite: '1 OR 1' });
    expect(serveur.lire).not.toHaveBeenCalled();
    expect(screen.queryByText('Impossible de charger cette visite.')).not.toBeInTheDocument();
  });

  // P286.10 (TCK-3398) — la panne n'est pas un refus : la fiche naîtrait sans sa visite, que rien ne rattache après coup.
  it.each([
    ['500', () => new ApiError(500, { message: 'x' })],
    ['429', () => new ApiError(429, { message: 'x' })],
    ['réseau', () => new TypeError('fetch failed')],
  ])('P286.10 — visite en panne (%s) : dit dans le panneau, et la fiche se crée quand même, sans visite', async (_cas, erreur) => {
    serveur.lire.mockRejectedValueOnce(erreur()).mockResolvedValue({ data: [] });
    createCustomerAction.mockResolvedValueOnce({ ok: true, data: { id: 9 } });
    await page({ visite: '228' });
    expect(within(screen.getByRole('dialog')).getByText('Impossible de charger cette visite.')).toBeInTheDocument();

    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/Prénom/), 'Awa');
    await user.type(screen.getByLabelText(/^Nom/), 'Ba');
    await user.type(screen.getByLabelText('Téléphone'), '77 123 45 67');
    await creerEnDeuxTemps(user);
    await waitFor(() => expect(createCustomerAction).toHaveBeenCalledTimes(1));
    expect(createCustomerAction.mock.calls[0][0]).not.toHaveProperty('property_visit_id');
  });

  it('P286.10 — « Réessayer » relit la page : la visite se rattache, et seuls les champs vides se remplissent', async () => {
    serveur.lire.mockImplementation(async (chemin: string) => {
      if (!chemin.startsWith('/api/property-visits/')) return { data: [] };
      throw new ApiError(500, { message: 'x' });
    });
    createCustomerAction.mockResolvedValueOnce({ ok: true, data: { id: 9 } });
    const { relire } = await page({ visite: '228' });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/Prénom/), 'Modou');
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(routeur.refresh).toHaveBeenCalledTimes(1);

    serveur.lire.mockImplementation(async (chemin: string) =>
      chemin.startsWith('/api/property-visits/') ? { data: VISITE_SANS_FICHE } : { data: [] },
    );
    await relire();
    expect(screen.queryByText('Impossible de charger cette visite.')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Prénom/)).toHaveValue('Modou');
    expect(screen.getByLabelText(/^Nom/)).toHaveValue('Fall');

    // Un champ vidé ensuite le reste, même si la page est relue pour autre chose.
    await user.clear(screen.getByLabelText(/^Nom/));
    await relire();
    expect(screen.getByLabelText(/^Nom/)).toHaveValue('');
    await user.type(screen.getByLabelText(/^Nom/), 'Fall');

    await creerEnDeuxTemps(user);
    await waitFor(() => expect(createCustomerAction).toHaveBeenCalledTimes(1));
    const envoye = createCustomerAction.mock.calls[0][0] as { phone?: string };
    expect(envoye).toMatchObject({ first_name: 'Modou', last_name: 'Fall', property_visit_id: 228 });
    expect(String(envoye.phone).replace(/\D/g, '')).toBe('221770001122');
  });

  it('P286.10 — relue sans le droit `create_customer` : ni message, ni préremplissage, ni rattachement', async () => {
    serveur.lire.mockRejectedValueOnce(new ApiError(500, { message: 'x' }));
    const { relire } = await page({ visite: '228' });
    serveur.lire.mockResolvedValueOnce({ data: { ...VISITE_SANS_FICHE, abilities: { manage: false, create_customer: false } } });
    await relire();
    expect(screen.queryByText('Impossible de charger cette visite.')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^Nom/)).toHaveValue('');
  });

  it('sans la carte du visiteur (`visitor_display` nul : le lecteur n’est pas de la console du bien), rien — ni nom ni numéro saisis', async () => {
    // Le compte à double casquette : personnel d'une agence B, bailleur d'un bien de A. Sans carte, le
    // formulaire part vierge, même si la réponse portait encore les champs saisis.
    serveur.lire.mockResolvedValueOnce({ data: { ...VISITE_SANS_FICHE, visitor_display: null, visitor_name: 'Prospect Anonyme', visitor_phone: '+221770009999' } });
    await page({ visite: '228' });
    expect(screen.getByLabelText(/Prénom/)).toHaveValue('');
    expect(screen.getByLabelText(/^Nom/)).toHaveValue('');
    expect(document.body.innerHTML).not.toMatch(/770009999|Prospect|Anonyme/);
  });

  it('une visite qui a déjà sa fiche ne préremplit rien', async () => {
    serveur.lire.mockResolvedValueOnce({ data: { ...VISITE_SANS_FICHE, customer: { id: 37, first_name: 'Aliou', last_name: 'Sow' } } });
    await page({ visite: '228' });
    expect(screen.getByLabelText(/Prénom/)).toHaveValue('');
  });
});
