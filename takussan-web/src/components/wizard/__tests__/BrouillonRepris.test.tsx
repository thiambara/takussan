import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import { ApiError } from '@/lib/api';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

/**
 * TCK-3976 (P344.08) — l'assistant d'annonce connecté, avec le VRAI `useWizardDraft` et un serveur en mémoire : le
 * brouillon repris dit sa date, et « Effacer ce brouillon » rend un formulaire vierge que rien ne ramène. Le nouveau bail
 * a les siens dans `CreateLeaseForm.brouillon-repris.test.tsx`.
 */
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), prefetch: vi.fn() }) }));
vi.mock('@/components/property-form/useReferentielGeo', () => import('@/test/doublure-referentiel-geo'));
vi.mock('@/components/map/LocationPickerMapLoader', () => ({ LocationPickerMapLoader: () => null }));
const local = vi.hoisted(() => ({ ouvrir: vi.fn(), effacer: vi.fn(async () => undefined) }));
vi.mock('@/lib/publication/brouillon-local', () => ({ ouvrirBrouillonLocal: () => local }));

import { PropertyWizard } from '@/components/property-form/PropertyWizard';

const api = doublerLApi();
const ROUTE = /^\/api\/me\/wizard-drafts\//;
let garde: Record<string, unknown> | null;
let suppressionRefusee: boolean;

beforeEach(() => {
  suppressionRefusee = false;
  garde = { id: 1, key: 'k', step: 1, data: { type: 'villa', contract_type: 'sale', city: 'Mbour' }, updated_at: '2026-10-20T10:42:00Z' };
  local.ouvrir.mockReset().mockResolvedValue({ valeurs: null, photos: [], purge: false, verse: null });
  local.effacer.mockClear();
  api.parDefaut({ data: [] });
  api.sur('GET', ROUTE, () => {
    if (!garde) throw new ApiError(404, { message: 'Aucun brouillon.' });
    return { data: garde };
  });
  api.sur('PUT', ROUTE, ({ corps }) => {
    garde = { id: 1, key: 'k', ...(corps as object), updated_at: '2026-12-19T09:00:00Z' };
    return { data: garde };
  });
  api.sur('DELETE', ROUTE, () => {
    if (suppressionRefusee) throw new ApiError(500, { message: 'Panne.' });
    garde = null;
    return null;
  });
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-19T09:00:00Z') });
});
afterEach(() => vi.useRealTimers());

const monter = (props: { readonly depuisPublication?: boolean } = {}) => rendre(<ToastProvider><PropertyWizard {...props} /></ToastProvider>);
const etape = (n: number) => screen.findByRole('progressbar', { value: { text: `Étape ${n} sur 6` } });
const effacer = () => screen.getByRole('button', { name: 'Effacer ce brouillon' });
const suppressions = () => api.appels().filter((a) => a.methode === 'DELETE' && ROUTE.test(a.chemin));

describe('la date du brouillon repris', () => {
  it('un brouillon d’il y a 60 jours dit son jour et son heure, à l’heure de Dakar', async () => {
    monter();
    expect(await screen.findByTestId('moment-du-brouillon')).toHaveTextContent('brouillon enregistré le 20 oct. à 10:42');
    // La reprise réécrit le brouillon, à l'heure d'aujourd'hui : la ligne garde la date de ce qu'on a repris.
    await act(async () => void (await new Promise((r) => setTimeout(r, 1000))));
    await act(() => api.auRepos());
    expect(screen.getByTestId('moment-du-brouillon')).toHaveTextContent('brouillon enregistré le 20 oct. à 10:42');
  });

  it('un brouillon du jour ne dit que l’heure', async () => {
    garde = { ...garde, updated_at: '2026-12-19T08:15:00Z' };
    monter();
    expect((await screen.findByTestId('moment-du-brouillon')).textContent).toBe('brouillon enregistré à 08:15');
  });
});

describe('« Effacer ce brouillon »', () => {
  it('confirmé : formulaire vierge à l’étape 1, et rien ne revient au rechargement', async () => {
    const user = userEvent.setup();
    const { unmount } = monter();
    await etape(2);
    expect(screen.getByLabelText(/ville/i)).toHaveValue('Mbour');

    await user.click(effacer());
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Effacer' }));

    await etape(1);
    expect(screen.getByRole('radio', { name: /^villa$/i })).not.toBeChecked();
    expect(screen.getByText('Brouillon effacé.')).toHaveAttribute('role', 'status');
    expect(screen.queryByText(/repris votre brouillon/i)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Effacer ce brouillon' })).toBeNull();
    expect(suppressions()).toHaveLength(1);
    // Le brouillon local d'une annonce commencée sans compte n'est pas celui-ci.
    expect(local.effacer).not.toHaveBeenCalled();

    await act(async () => void (await new Promise((r) => setTimeout(r, 900))));
    unmount();
    monter();
    await etape(1);
    expect(screen.getByRole('radio', { name: /^villa$/i })).not.toBeChecked();
  });

  it('« Annuler » : rien n’est perdu', async () => {
    const user = userEvent.setup();
    monter();
    await etape(2);
    await user.click(effacer());
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Annuler' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await api.auRepos();
    expect(suppressions()).toHaveLength(0);
    expect(screen.getByLabelText(/ville/i)).toHaveValue('Mbour');
  });

  it('refusé par le serveur : l’échec se dit, la saisie reste', async () => {
    suppressionRefusee = true;
    const user = userEvent.setup();
    monter();
    await etape(2);
    await user.click(effacer());
    const dialogue = await screen.findByRole('dialog');
    await user.click(within(dialogue).getByRole('button', { name: 'Effacer' }));
    expect(await within(dialogue).findByRole('alert')).toHaveTextContent('n’a pas pu être effacé');
    await user.click(within(dialogue).getByRole('button', { name: 'Annuler' }));
    expect(screen.getByLabelText(/ville/i)).toHaveValue('Mbour');
  });

  it('passé le premier pas, le geste reste offert avec l’aperçu, une seule fois', async () => {
    const user = userEvent.setup();
    monter();
    await etape(2);
    expect(screen.getAllByRole('button', { name: 'Effacer ce brouillon' })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: /^continuer$/i }));
    await etape(3);
    expect(screen.queryByText(/repris votre brouillon/i)).toBeNull();
    expect(within(screen.getByRole('complementary', { name: 'Aperçu de l’annonce' })).getByRole('button', { name: 'Effacer ce brouillon' })).toBeEnabled();
    expect(screen.getAllByRole('button', { name: 'Effacer ce brouillon' })).toHaveLength(1);
  });

  it('sans brouillon enregistré, il n’y a rien à effacer', async () => {
    garde = null;
    monter();
    await etape(1);
    expect(screen.queryByRole('button', { name: 'Effacer ce brouillon' })).toBeNull();
  });

  it('une annonce venue de /publish : ses photos gardées dans ce navigateur partent aussi', async () => {
    const photo = new File(['p'], 'salon.jpg', { type: 'image/jpeg' });
    local.ouvrir.mockResolvedValueOnce({ valeurs: { etape: 1, valeurs: {}, majLe: 0 }, photos: [{ id: 'a', fichier: photo }], purge: false, verse: null });
    const user = userEvent.setup();
    monter({ depuisPublication: true });
    await etape(2);
    await user.click(effacer());
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Effacer' }));
    await etape(1);
    expect(local.effacer).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('photos-ailleurs')).toBeNull();
  });
});
