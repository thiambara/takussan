import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { updatePropertyStatusAction } from '@/app/actions/dashboard-properties';
import { changePropertyStatusAction } from '@/app/actions/publish-property';
import fr from '@/messages/fr.json';
import { doublerLApi } from '@/test/api-simulee';
import { TOUS_LES_GESTES_DU_BIEN } from '@/test/gestes-du-bien';
import { rendre } from '@/test/rendu';
import type { PropertyListItem } from '@/types/property';

import { CarteAnnonce } from '../CarteAnnonce';
import { CarteGestion } from '../GestionDuBien';
import { SignalementLoueEncoreEnLigne } from '../LoueEncoreEnLigne';
import { PasserLeBienDialog } from '../PasserLeBienDialog';
import { PropertyRowActions } from '../PropertyRowActions';

/** TCK-3536 (P300.01) — un bien loué et encore en ligne se signale, avec le geste ; rien ne change sans lui. */
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/app/actions/dashboard-properties', () => ({
  deletePropertyAction: vi.fn(),
  duplicatePropertyAction: vi.fn(),
  updatePropertyStatusAction: vi.fn(async () => ({ ok: true })),
  updatePropertyVisibilityAction: vi.fn(),
}));
vi.mock('@/app/actions/publish-property', () => ({ publishPropertyAction: vi.fn(), changePropertyStatusAction: vi.fn() }));
vi.mock('@/components/ui/toast', async (original) => ({
  ...(await original<typeof import('@/components/ui/toast')>()),
  useToast: () => ({ add: vi.fn() }),
}));

const api = doublerLApi();
api.sur('GET', '/api/me/capabilities', { data: { agency_id: 1, capabilities: [] } });
/** TCK-3542 — ce que le dialogue montre encore ouvert ; vide sauf dans les tests qui en parlent. */
let ouvertes: { bookings: unknown[]; visits: unknown[] };

const T = fr.bienLoue;
const OCCUPATION = { state: 'occupied', vacant_since: null, lease: null, tenant: null, rent: null, current_month: null, to_mark_rented: true };
const bien = (surcharge: Record<string, unknown> = {}) =>
  ({ id: 47, title: 'Studio à Ouakam', status: 'available', visibility: 'public', abilities: TOUS_LES_GESTES_DU_BIEN, occupancy: OCCUPATION, ...surcharge }) as unknown as PropertyListItem;

const communs = { selectionne: false, onBasculer: () => {}, libelleCase: 'Choisir' };
const AUJOURDHUI = new Date('2026-12-24T12:00:00Z');

beforeEach(() => {
  ouvertes = { bookings: [], visits: [] };
  api.sur('GET', '/api/properties/47/open-requests', () => ({ data: ouvertes }));
  vi.mocked(changePropertyStatusAction).mockReset().mockResolvedValue({ ok: true, data: { id: 47 } } as never);
  vi.mocked(updatePropertyStatusAction).mockClear().mockResolvedValue({ ok: true } as never);
});

describe('le signalement', () => {
  it.each([
    ['la carte Gestion', (p: PropertyListItem) => <CarteGestion property={p} aujourdhui={AUJOURDHUI} {...communs} />],
    ['la carte Annonces', (p: PropertyListItem) => <CarteAnnonce property={p} maintenant={AUJOURDHUI} {...communs} />],
    ['la fiche', (p: PropertyListItem) => <SignalementLoueEncoreEnLigne property={p} forme="carte" />],
  ])('paraît sur %s, et seulement quand l’API le dit', async (_nom, vue) => {
    const { unmount } = rendre(vue(bien()));
    expect(screen.getByText(T.signalement)).toBeInTheDocument();
    unmount();
    rendre(vue(bien({ occupancy: { ...OCCUPATION, to_mark_rented: false } })));
    expect(screen.queryByText(T.signalement)).toBeNull();
  });

  it('sans le droit de changer le statut, il reste, sans geste', () => {
    rendre(<SignalementLoueEncoreEnLigne property={bien({ abilities: { ...TOUS_LES_GESTES_DU_BIEN, change_status: false } })} forme="carte" />);
    expect(screen.getByText(T.signalement)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('le geste', () => {
  const ouvrir = async () => {
    const user = userEvent.setup();
    rendre(<SignalementLoueEncoreEnLigne property={bien()} forme="carte" />);
    await user.click(screen.getByRole('button', { name: T.passer }));
    return { user, dialogue: await screen.findByRole('dialog', { name: T.rented.titre }) };
  };

  it('dit ce qu’il entraîne, et n’écrit qu’à la confirmation', async () => {
    const { user, dialogue } = await ouvrir();
    expect(dialogue).toHaveTextContent('ne sera plus visible sur le site');
    expect(dialogue).toHaveTextContent('en favori seront prévenues');
    expect(dialogue).toHaveTextContent('les jours pleins restants vous sont rendus');
    expect(updatePropertyStatusAction).not.toHaveBeenCalled();

    await user.click(within(dialogue).getByRole('button', { name: T.passer }));
    await waitFor(() => expect(updatePropertyStatusAction).toHaveBeenCalledWith(47, 'rented', null));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('un refus se dit dans le dialogue, qui reste ouvert', async () => {
    vi.mocked(updatePropertyStatusAction).mockResolvedValue({ ok: false, message: 'Refusé par l’API' } as never);
    const { user, dialogue } = await ouvrir();
    await user.click(within(dialogue).getByRole('button', { name: T.passer }));
    expect(await within(dialogue).findByText('Refusé par l’API')).toBeInTheDocument();
  });
});

/** TCK-3542 (P300.08, validé sur délégation) — ce qui reste ouvert se montre ; seules les cochées se closent, avant le statut. */
describe('les demandes encore ouvertes', () => {
  const CANDIDATURE = { id: 31, kind: 'application', name: 'Awa Ndiaye', status: 'pending', gesture: 'reject' };
  const OFFRE = { id: 32, kind: 'offer', name: 'Ibou Sarr', status: 'confirmed', gesture: 'cancel' };
  const VISITE = { id: 11, name: 'Fatou Ba', status: 'confirmed', scheduled_at: '2027-01-08T10:00:00+00:00', preferred_window: null };

  const ouvrirVendu = async () => {
    ouvertes = { bookings: [CANDIDATURE, OFFRE], visits: [VISITE] };
    const user = userEvent.setup();
    rendre(<PasserLeBienDialog propertyId={47} title="Studio à Ouakam" statut="sold" open onOpenChange={() => {}} />);
    const dialogue = await screen.findByRole('dialog', { name: T.sold.titre });
    await within(dialogue).findByText('Candidature de Awa Ndiaye');
    return { user, dialogue };
  };
  const clotures = () => api.appels().filter((a) => a.methode === 'POST').map((a) => a.chemin);

  it('aucune n’est cochée d’avance ; les cochées partent chacune par son geste, puis le statut', async () => {
    api.sur('POST', '/api/bookings/31/reject', { data: {} });
    api.sur('POST', '/api/property-visits/11/cancel', { data: {} });
    const { user, dialogue } = await ouvrirVendu();
    const cases = within(dialogue).getAllByRole('checkbox');
    expect(cases).toHaveLength(3);
    cases.forEach((c) => expect(c).not.toBeChecked());
    expect(within(dialogue).getByText('Acceptée')).toBeInTheDocument();

    await user.click(within(dialogue).getByRole('checkbox', { name: /Awa Ndiaye/ }));
    await user.click(within(dialogue).getByRole('checkbox', { name: /Fatou Ba/ }));
    let closesAvantLeStatut = 0;
    vi.mocked(updatePropertyStatusAction).mockImplementation(async () => {
      closesAvantLeStatut = clotures().length;
      return { ok: true } as never;
    });
    await user.click(within(dialogue).getByRole('button', { name: T.sold.passer }));
    await waitFor(() => expect(updatePropertyStatusAction).toHaveBeenCalledWith(47, 'sold', null));
    await api.auRepos();
    expect(closesAvantLeStatut).toBe(2);
    expect(clotures()).toEqual(['/api/bookings/31/reject', '/api/property-visits/11/cancel']);
    // TCK-4091 (P391.04) — chacun part avec son motif, celui que le statut choisi dit déjà, et l'agent l'a lu.
    expect(within(dialogue).getByText('Motif transmis : Bien déjà vendu.')).toBeInTheDocument();
    expect(api.appels('/api/bookings/31/reject')[0]!.corps).toEqual({ reason_code: 'property_sold', reason: 'Bien déjà vendu' });
    expect(api.appels('/api/property-visits/11/cancel')[0]!.corps).toEqual({ reason: 'Bien déjà vendu' });
  });

  it('sans rien cocher, seul le statut change', async () => {
    const { user, dialogue } = await ouvrirVendu();
    await user.click(within(dialogue).getByRole('button', { name: T.sold.passer }));
    await waitFor(() => expect(updatePropertyStatusAction).toHaveBeenCalledWith(47, 'sold', null));
    await api.auRepos();
    expect(clotures()).toEqual([]);
  });

  /** P350.08 (TCK-4042) — le statut refusé après les clôtures : le dialogue dit les deux moitiés. */
  it('le statut refusé, des demandes closes : la raison, et qu’elles le sont ; au nouvel essai aussi', async () => {
    api.sur('POST', '/api/bookings/31/reject', { data: {} });
    vi.mocked(updatePropertyStatusAction).mockResolvedValue({ ok: false, message: 'Refusé par l’API' } as never);
    const { user, dialogue } = await ouvrirVendu();
    await user.click(within(dialogue).getByRole('checkbox', { name: /Awa Ndiaye/ }));
    for (const essai of [1, 2]) {
      await user.click(within(dialogue).getByRole('button', { name: T.sold.passer }));
      await waitFor(() => expect(updatePropertyStatusAction).toHaveBeenCalledTimes(essai));
      expect(await within(dialogue).findByText('Refusé par l’API')).toBeInTheDocument();
      expect(within(dialogue).getByText('Les demandes cochées sont closes ; le statut du bien n’a pas changé.')).toBeInTheDocument();
    }
  });

  it('le statut refusé, rien de coché : la raison seule', async () => {
    vi.mocked(updatePropertyStatusAction).mockResolvedValue({ ok: false, message: 'Refusé par l’API' } as never);
    const { user, dialogue } = await ouvrirVendu();
    await user.click(within(dialogue).getByRole('button', { name: T.sold.passer }));
    expect(await within(dialogue).findByText('Refusé par l’API')).toBeInTheDocument();
    expect(within(dialogue).queryByText(/sont closes/)).toBeNull();
  });

  it('une clôture refusée se dit sous sa ligne, et le bien ne bouge pas', async () => {
    api.refuser('POST', '/api/bookings/32/cancel', 422, { message: 'Déjà annulée.' });
    const { user, dialogue } = await ouvrirVendu();
    await user.click(within(dialogue).getByRole('checkbox', { name: /Ibou Sarr/ }));
    await user.click(within(dialogue).getByRole('button', { name: T.sold.passer }));
    expect(await within(dialogue).findByText('Déjà annulée.')).toBeInTheDocument();
    expect(within(dialogue).getByText(T.demandes.echec)).toBeInTheDocument();
    expect(api.appels('/api/bookings/32/cancel')[0]!.corps).toEqual({ reason: 'Bien déjà vendu' });
    expect(updatePropertyStatusAction).not.toHaveBeenCalled();
  });

  // TCK-3775 (P327.04) — les séjours : en attente, une case ; confirmé, un lien vers sa fiche.
  const SEJOUR = { id: 41, kind: 'stay', name: 'Moussa Fall', status: 'pending', gesture: 'reject', start_date: '2027-01-10', end_date: '2027-01-12' };
  const SEJOUR_CONFIRME = { ...SEJOUR, id: 42, name: 'Aïda Sy', status: 'confirmed', gesture: null };

  it('un séjour en attente se refuse d’ici ; un séjour confirmé se lit, avec le lien de sa fiche et sans case', async () => {
    ouvertes = { bookings: [SEJOUR, SEJOUR_CONFIRME], visits: [] };
    api.sur('POST', '/api/bookings/41/reject', { data: {} });
    const user = userEvent.setup();
    rendre(<PasserLeBienDialog propertyId={47} title="Studio à Ouakam" statut="archived" open onOpenChange={() => {}} />);
    const dialogue = await screen.findByRole('dialog', { name: T.archived.titre });
    expect(await within(dialogue).findByText('Séjour de Aïda Sy')).toBeInTheDocument();
    expect(within(dialogue).getAllByText(/du 10 janv\.? au 12 janv\.?/)).toHaveLength(2);
    expect(within(dialogue).getAllByRole('checkbox')).toHaveLength(1);
    expect(within(dialogue).getByRole('link', { name: fr.demandesOuvertes.voir })).toHaveAttribute('href', '/app/bookings/42');
    expect(within(dialogue).getByText(T.demandes.aideSejours)).toBeInTheDocument();

    await user.click(within(dialogue).getByRole('checkbox', { name: /Moussa Fall/ }));
    await user.click(within(dialogue).getByRole('button', { name: T.archived.passer }));
    await waitFor(() => expect(updatePropertyStatusAction).toHaveBeenCalledWith(47, 'archived', null));
    expect(clotures()).toEqual(['/api/bookings/41/reject']);
    expect(api.appels('/api/bookings/41/reject')[0]!.corps).toEqual({ reason_code: 'property_unavailable', reason: 'Bien indisponible' });
  });

  it('seul un séjour confirmé reste : rien à cocher, et l’aide ne propose pas de cocher', async () => {
    ouvertes = { bookings: [SEJOUR_CONFIRME], visits: [] };
    rendre(<PasserLeBienDialog propertyId={47} title="Studio à Ouakam" statut="sold" open onOpenChange={() => {}} />);
    const dialogue = await screen.findByRole('dialog', { name: T.sold.titre });
    expect(await within(dialogue).findByText('Séjour de Aïda Sy')).toBeInTheDocument();
    expect(within(dialogue).queryByRole('checkbox')).toBeNull();
    expect(within(dialogue).queryByText(T.demandes.aide)).toBeNull();
  });

  // TCK-3777 (P327.10) — « Vendu » annule les engagements des conversations, « Loué » non : seul le premier le dit.
  it.each([
    ['sold', true],
    ['rented', false],
  ] as const)('dialogue « %s » : la phrase sur les engagements y est (%s)', async (statut, dite) => {
    ouvertes = { bookings: [{ ...SEJOUR, kind: 'offer' }], visits: [] };
    rendre(<PasserLeBienDialog propertyId={47} title="Studio à Ouakam" statut={statut} open onOpenChange={() => {}} />);
    const dialogue = await screen.findByRole('dialog', { name: T[statut].titre });
    const phrase = within(dialogue).queryByText(/S’il reste des engagements en cours sur ce bien dans vos conversations, ils seront annulés\./);
    expect(phrase !== null).toBe(dite);
    expect(await within(dialogue).findByText(/^Rien de cette liste n’est refusé ni annulé d’office\./)).toBeInTheDocument();
  });

  describe.each([
    ['En maintenance', 'under_maintenance'],
    ['Indisponible', 'unavailable'],
  ] as const)('« %s » depuis le menu', (nom, statut) => {
    const choisir = async () => {
      const user = userEvent.setup();
      rendre(<PropertyRowActions property={bien()} />);
      await user.click(screen.getByRole('button', { name: /Plus d’actions/ }));
      await user.click(await screen.findByRole('menuitem', { name: nom }));
    };

    it('rien d’ouvert : le geste part directement', async () => {
      await choisir();
      await waitFor(() => expect(changePropertyStatusAction).toHaveBeenCalledWith(47, statut, { acceptTerms: false }, null));
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('un séjour à venir : le dialogue le montre d’abord, et rien ne part', async () => {
      ouvertes = { bookings: [SEJOUR_CONFIRME], visits: [] };
      await choisir();
      const dialogue = await screen.findByRole('dialog', { name: T[statut].titre });
      expect(await within(dialogue).findByText('Séjour de Aïda Sy')).toBeInTheDocument();
      await api.auRepos();
      expect(changePropertyStatusAction).not.toHaveBeenCalled();
      expect(updatePropertyStatusAction).not.toHaveBeenCalled();
    });

    it('la lecture échoue : le dialogue le dit, et rien ne part', async () => {
      api.refuser('GET', '/api/properties/47/open-requests', 500, { message: 'x' });
      await choisir();
      expect(await screen.findByRole('dialog', { name: T[statut].titre })).toBeInTheDocument();
      expect(changePropertyStatusAction).not.toHaveBeenCalled();
    });
  });
});
