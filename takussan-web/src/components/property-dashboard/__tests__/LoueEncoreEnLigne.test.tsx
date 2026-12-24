import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { updatePropertyStatusAction } from '@/app/actions/dashboard-properties';
import fr from '@/messages/fr.json';
import { doublerLApi } from '@/test/api-simulee';
import { TOUS_LES_GESTES_DU_BIEN } from '@/test/gestes-du-bien';
import { rendre } from '@/test/rendu';
import type { PropertyListItem } from '@/types/property';

import { CarteAnnonce } from '../CarteAnnonce';
import { CarteGestion } from '../GestionDuBien';
import { SignalementLoueEncoreEnLigne } from '../LoueEncoreEnLigne';

/** TCK-3536 (P300.01) — un bien loué et encore en ligne se signale, avec le geste ; rien ne change sans lui. */
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/app/actions/dashboard-properties', () => ({
  deletePropertyAction: vi.fn(),
  duplicatePropertyAction: vi.fn(),
  updatePropertyStatusAction: vi.fn(async () => ({ ok: true })),
  updatePropertyVisibilityAction: vi.fn(),
}));
vi.mock('@/components/ui/toast', async (original) => ({
  ...(await original<typeof import('@/components/ui/toast')>()),
  useToast: () => ({ add: vi.fn() }),
}));

const api = doublerLApi();
api.sur('GET', '/api/me/capabilities', { data: { agency_id: 1, capabilities: [] } });

const T = fr.bienLoue;
const OCCUPATION = { state: 'occupied', vacant_since: null, lease: null, tenant: null, rent: null, current_month: null, to_mark_rented: true };
const bien = (surcharge: Record<string, unknown> = {}) =>
  ({ id: 47, title: 'Studio à Ouakam', status: 'available', visibility: 'public', abilities: TOUS_LES_GESTES_DU_BIEN, occupancy: OCCUPATION, ...surcharge }) as unknown as PropertyListItem;

const communs = { selectionne: false, onBasculer: () => {}, libelleCase: 'Choisir' };
const AUJOURDHUI = new Date('2026-12-24T12:00:00Z');

beforeEach(() => vi.mocked(updatePropertyStatusAction).mockClear().mockResolvedValue({ ok: true } as never));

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
    return { user, dialogue: await screen.findByRole('dialog', { name: T.titre }) };
  };

  it('dit ce qu’il entraîne, et n’écrit qu’à la confirmation', async () => {
    const { user, dialogue } = await ouvrir();
    expect(dialogue).toHaveTextContent('ne sera plus visible sur le site');
    expect(dialogue).toHaveTextContent('en favori seront prévenues');
    expect(dialogue).toHaveTextContent('les jours pleins restants vous sont rendus');
    expect(updatePropertyStatusAction).not.toHaveBeenCalled();

    await user.click(within(dialogue).getByRole('button', { name: T.passer }));
    await waitFor(() => expect(updatePropertyStatusAction).toHaveBeenCalledWith(47, 'rented'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('un refus se dit dans le dialogue, qui reste ouvert', async () => {
    vi.mocked(updatePropertyStatusAction).mockResolvedValue({ ok: false, message: 'Refusé par l’API' } as never);
    const { user, dialogue } = await ouvrir();
    await user.click(within(dialogue).getByRole('button', { name: T.passer }));
    expect(await within(dialogue).findByText('Refusé par l’API')).toBeInTheDocument();
  });
});
